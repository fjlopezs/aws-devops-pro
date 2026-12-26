# Dominio 1.4 (parte A): AWS CodeDeploy en profundidad

## 1. Qué cubre este capítulo y por qué importa

La tarea 1.4 del examen DOP-C02 ("Implement deployment strategies for instance, container, and serverless environments") es la que más preguntas concentra dentro del Dominio 1, y CodeDeploy es su servicio central. Este capítulo cubre CodeDeploy por plataforma: AppSpec, hooks, configuraciones, integración con Auto Scaling y Elastic Load Balancing, rollback, agente y diagnóstico. La parte B ("Estrategias de despliegue") cubre las estrategias en general y el resto de servicios: ECS nativo, EKS, Lambda con SAM, Elastic Beanstalk, instance refresh y API Gateway.

De la guía del examen se tratan aquí: métodos de despliegue por plataforma, configuración de agentes de despliegue, permisos de acceso a repositorios de artefactos, y resolución de problemas de despliegue.

## 2. Conceptos y plataformas

| Concepto | Qué es |
|---|---|
| **Application** | Contenedor lógico asociado a una sola compute platform |
| **Compute platform** | `Server` (EC2/On-Premises), `ECS` o `Lambda` |
| **Deployment group** | A qué se despliega y cómo: destinos, configuración, load balancer, alarmas, triggers, rollback |
| **Deployment configuration** | Ritmo del despliegue: hosts sanos mínimos o desplazamiento de tráfico |
| **Revision** | Lo que se despliega: bundle con `appspec.yml` (EC2) o solo el AppSpec (ECS y Lambda) |
| **Target revision** | La revisión más reciente desplegada con éxito en el grupo; es la que reciben las instancias nuevas del ASG |
| **Service role** | Rol que asume CodeDeploy para operar sobre EC2, ASG, ELB, ECS, Lambda, SNS y CloudWatch |

| Característica | EC2/On-Premises | ECS | Lambda |
|---|---|---|---|
| In-place | Sí | No | No |
| Blue/green | Sí, **solo instancias EC2** | Sí (única opción) | Sí (única opción) |
| Canary y linear | No | Sí | Sí |
| Agente | **Sí** | No | No |
| Origen de la revisión | S3 o GitHub | AppSpec en S3 o en línea | AppSpec en S3 o en línea |
| Formato del AppSpec | YAML | YAML o JSON | YAML o JSON |
| Hooks | Scripts en la instancia | Funciones Lambda | Funciones Lambda |

Consecuencias directas para el examen:

- "Canary en EC2 con CodeDeploy" no existe como configuración predefinida. Con EC2 se consigue algo similar con un ALB y weighted target groups, o con un segundo deployment group pequeño.
- "Blue/green en servidores on-premises con CodeDeploy" es incorrecto.
- "Instalar el agente en Fargate o Lambda" es incorrecto.

El modelo del agente es **pull**: hace polling saliente por HTTPS 443 hacia CodeDeploy. No hay que abrir puertos de entrada.

## 3. AppSpec para EC2/On-Premises

El fichero debe llamarse `appspec.yml` y estar en la **raíz del bundle**. Es YAML estricto: tabuladores o mala indentación hacen fallar el despliegue.

```yaml
version: 0.0            # único valor admitido
os: linux               # linux | windows
files:
  - source: /app        # relativo a la raíz del bundle
    destination: /var/www/app
  - source: config/app.conf
    destination: /etc/app
file_exists_behavior: OVERWRITE   # DISALLOW (por defecto) | OVERWRITE | RETAIN
permissions:            # solo Amazon Linux, Ubuntu, RHEL y macOS
  - object: /var/www/app
    pattern: "**"
    owner: app
    group: app
    mode: 755
    type:
      - directory
  - object: /var/www/app
    pattern: "*.sh"
    owner: app
    group: app
    mode: 750
    type:
      - file
hooks:
  ApplicationStop:
    - location: scripts/stop.sh
      timeout: 120
      runas: root
  BeforeInstall:
    - location: scripts/install_deps.sh
      timeout: 600
      runas: root
  AfterInstall:
    - location: scripts/configure.sh
      timeout: 300
      runas: root
  ApplicationStart:
    - location: scripts/start.sh
      timeout: 120
      runas: root
  ValidateService:
    - location: scripts/smoke_test.sh
      timeout: 180
      runas: app
```

Detalles:

- `location` es obligatorio y relativo a la raíz del bundle.
- `timeout` por defecto 3.600 s. La suma de los scripts de un mismo evento no puede superar 3.600 s.
- `runas` funciona en Amazon Linux y Ubuntu, con un usuario que no exija contraseña.
- `mode` no admite notación simbólica (`u+x`). Si lleva cero inicial, va entre comillas: `"0644"`.
- Un script que devuelve un código distinto de 0 hace fallar el evento, y con él el despliegue en esa instancia.

### 3.1 file_exists_behavior

Define qué hacer si en el destino ya existe un fichero **que no puso el último despliegue correcto**.

| Valor | Resultado |
|---|---|
| `DISALLOW` | Falla con `The deployment failed because a specified file already exists at this location` |
| `OVERWRITE` | Sustituye el fichero existente |
| `RETAIN` | Conserva el fichero existente y no copia el de la revisión |

También se puede fijar por despliegue: `aws deploy create-deployment --file-exists-behavior OVERWRITE`. En la consola aparece como opción al crear el despliegue.

Advertencia sobre rollback: si un despliegue con `OVERWRITE` sustituye un fichero ajeno y falla, el rollback no recupera el contenido original, porque CodeDeploy no guarda copia de ficheros que no gestiona.

### 3.2 Variables de entorno de los scripts

`APPLICATION_NAME`, `DEPLOYMENT_ID`, `DEPLOYMENT_GROUP_NAME`, `DEPLOYMENT_GROUP_ID` y `LIFECYCLE_EVENT`. En bundles de S3 se añaden `BUNDLE_BUCKET`, `BUNDLE_KEY`, `BUNDLE_VERSION` y `BUNDLE_ETAG`; en GitHub, `BUNDLE_COMMIT`.

Uso típico: **un único artefacto para todos los entornos**, que se configura según el deployment group:

```bash
#!/bin/bash
# scripts/configure.sh, hook AfterInstall
set -euo pipefail
case "$DEPLOYMENT_GROUP_NAME" in
  production) LOG_LEVEL=warn  ;;
  staging)    LOG_LEVEL=debug ;;
  *)          LOG_LEVEL=info  ;;
esac
sed -i "s/__LOG_LEVEL__/${LOG_LEVEL}/" /etc/app/app.conf
```

Es la respuesta correcta cuando se pide "menos esfuerzo" y "la misma revisión" con configuraciones distintas por grupo. Crear una revisión por entorno es el distractor.

## 4. Hooks de EC2/On-Premises: orden exacto

### 4.1 In-place

```mermaid
flowchart LR
  subgraph P1["Salida del LB (solo con LB)"]
    direction TB
    A1["BeforeBlockTraffic"] --> A2["BlockTraffic<br/>da de baja la instancia"]:::res --> A3["AfterBlockTraffic"]
  end
  subgraph P2["Instalación"]
    direction TB
    B1["ApplicationStop<br/>script de la revisión ANTERIOR"] --> B2["DownloadBundle<br/>el agente descarga la revisión"]:::res --> B3["BeforeInstall"] --> B4["Install<br/>el agente copia los ficheros"]:::res --> B5["AfterInstall"] --> B6["ApplicationStart"] --> B7["ValidateService"]
  end
  subgraph P3["Entrada al LB (solo con LB)"]
    direction TB
    C1["BeforeAllowTraffic"] --> C2["AllowTraffic<br/>registra la instancia"]:::res --> C3["AfterAllowTraffic"]
  end
  P1 --> P2 --> P3
  classDef res stroke-dasharray:5 4
```

Los eventos con borde discontinuo son reservados y **no admiten scripts**: `BlockTraffic`, `DownloadBundle`, `Install` y `AllowTraffic`. En los demás puedes ejecutar los tuyos. Los eventos de salida y entrada al LB solo existen si el deployment group tiene un CLB, ALB o NLB.

Regla para memorizar: **no aceptan scripts** `Start`, `DownloadBundle`, `Install`, `BlockTraffic`, `AllowTraffic` y `End`.

| Hook | Uso típico |
|---|---|
| BeforeBlockTraffic | Tareas antes de salir del balanceador |
| AfterBlockTraffic | Esperar a que terminen trabajos en curso |
| ApplicationStop | Parar el servicio, preparar el despliegue |
| BeforeInstall | Instalar dependencias, descifrar ficheros, hacer backup de la versión actual |
| AfterInstall | Configurar la aplicación, cambiar permisos |
| ApplicationStart | Arrancar los servicios detenidos |
| ValidateService | Comprobar que el despliegue funciona. **Último hook antes de recibir tráfico si no hay LB** |
| BeforeAllowTraffic | Calentar cachés, pruebas previas al registro |
| AfterAllowTraffic | Comprobación con tráfico real |

### 4.2 Particularidades de ApplicationStop

- En el **primer** despliegue no se ejecuta: no hay revisión anterior.
- Usa el AppSpec y los scripts de la **última revisión desplegada con éxito**, no los de la nueva. Lo mismo ocurre con `BeforeBlockTraffic` y `AfterBlockTraffic`.
- Consecuencia: si el script `ApplicationStop` antiguo tiene un error, **corregirlo en la revisión nueva no arregla el despliegue**, porque se ejecuta el viejo.

Soluciones, de la recomendable a la más invasiva:

1. `aws deploy create-deployment --ignore-application-stop-failures ...`
2. Borrar en la instancia `/opt/codedeploy-agent/deployment-root/deployment-instructions/<deployment-group-id>_last_successful_install`, para que el agente crea que no hay despliegue previo.
3. Sustituir la instancia.

### 4.3 Blue/green en EC2

```mermaid
flowchart LR
  subgraph G["Instancias de REEMPLAZO (green)"]
    direction TB
    A["ApplicationStop"] --> B["DownloadBundle"]:::res --> C["BeforeInstall"] --> D["Install"]:::res --> E["AfterInstall"] --> F["ApplicationStart"] --> H["ValidateService"] --> I["BeforeAllowTraffic"] --> J["AllowTraffic"]:::res --> K["AfterAllowTraffic"]
  end
  subgraph O["Instancias ORIGINALES (blue)"]
    direction TB
    L["BeforeBlockTraffic"] --> M["BlockTraffic"]:::res --> N["AfterBlockTraffic"]
  end
  G -->|"después"| O
  classDef res stroke-dasharray:5 4
```

Borde discontinuo: evento reservado, no admite scripts.

Primero entra tráfico en el entorno nuevo y después sale del original. En un **rollback** de blue/green se invierte: las originales ejecutan BeforeAllowTraffic, AllowTraffic y AfterAllowTraffic, y las de reemplazo BeforeBlockTraffic, BlockTraffic y AfterBlockTraffic.

### 4.4 Lanzamiento y terminación por Auto Scaling

| Evento del ASG | Hooks que se ejecutan |
|---|---|
| Lanzamiento | ApplicationStop, DownloadBundle, BeforeInstall, Install, AfterInstall, ApplicationStart, ValidateService, BeforeAllowTraffic, AllowTraffic, AfterAllowTraffic |
| Terminación (si se activa el termination hook) | BeforeBlockTraffic, BlockTraffic, AfterBlockTraffic, ApplicationStop |

El despliegue de terminación es la forma soportada de ejecutar limpieza (volcar logs, drenar colas) cuando el ASG reduce capacidad.

## 5. AppSpec y hooks para ECS

```yaml
version: 0.0
Resources:
  - TargetService:
      Type: AWS::ECS::Service
      Properties:
        # CodePipeline sustituye <TASK_DEFINITION> por el ARN que registra
        TaskDefinition: "arn:aws:ecs:us-east-1:111122223333:task-definition/web:42"
        LoadBalancerInfo:
          ContainerName: "web"
          ContainerPort: 8080
        # Opcionales
        PlatformVersion: "LATEST"
        NetworkConfiguration:
          AwsvpcConfiguration:
            Subnets: ["subnet-0aaa1111", "subnet-0bbb2222"]
            SecurityGroups: ["sg-0ccc3333"]
            AssignPublicIp: "DISABLED"
Hooks:
  - BeforeInstall: "validate-before-install"
  - AfterInstall: "validate-after-install"
  - AfterAllowTestTraffic: "run-integration-tests"
  - BeforeAllowTraffic: "final-check"
  - AfterAllowTraffic: "smoke-test-production"
```

Orden, con los eventos no programables marcados:

```mermaid
flowchart TB
  A["<b>BeforeInstall</b> (Lambda)<br/>antes de crear el task set green"] --> B["<b>Install</b><br/>crea el task set green"]:::res --> C["<b>AfterInstall</b> (Lambda)<br/>green existe, sin tráfico"] --> D["<b>AllowTestTraffic</b><br/>el test listener apunta a green"]:::res --> E["<b>AfterAllowTestTraffic</b> (Lambda)<br/>pruebas contra el test listener"]:::key --> F["<b>BeforeAllowTraffic</b> (Lambda)<br/>justo antes de mover producción"] --> G["<b>AllowTraffic</b><br/>producción se desplaza a green"]:::res --> H["<b>AfterAllowTraffic</b> (Lambda)<br/>comprobación con tráfico real"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef res stroke-dasharray:5 4
```

Borde discontinuo: evento no programable.

La pregunta clásica: "ejecutar pruebas de integración contra la nueva versión **antes** de que reciba tráfico de producción". Respuesta: **test listener** más hook **`AfterAllowTestTraffic`**. `AfterInstall` es el distractor: el task set existe, pero el test listener todavía no lo dirige.

Requisitos del despliegue blue/green de ECS con CodeDeploy:

- Servicio con deployment controller `CODE_DEPLOY`. **El controller se fija en el servicio**: con él, no se actualiza la task definition con `update-service`, sino mediante despliegues de CodeDeploy.
- ALB o NLB, **dos target groups**, un production listener y, opcionalmente, un test listener en otro puerto. No se admite CLB.
- Con **NLB solo se admite `CodeDeployDefault.ECSAllAtOnce`**. Canary y linear exigen ALB.
- Rol de CodeDeploy (`ecsCodeDeployRole`, política `AWSCodeDeployRoleForECS`) con `iam:PassRole` sobre el task role y el task execution role.
- No admite la estrategia de scheduling `DAEMON`.
- Un solo deployment group por servicio de ECS.

Tras mover el tráfico, el task set original se conserva el tiempo indicado en `terminateBlueInstancesOnDeploymentSuccess`. Durante esa ventana, el rollback es inmediato: solo se redirige el listener. Pasada la ventana, hay que redesplegar.

**Interacción con service auto scaling**: el escalado no se bloquea durante el despliegue. El task set green dispone de hasta una hora para estabilizarse; si se produce escalado durante el desplazamiento y no se recupera el estado estable en 5 minutos, el despliegue falla.

Estado actual: AWS recomienda para servicios nuevos el **blue/green nativo de ECS**, que no necesita CodeDeploy. El examen puede preguntar por ambos. Se compara en la parte B.

## 6. AppSpec y hooks para Lambda

```yaml
version: 0.0
Resources:
  - checkoutFunction:
      Type: AWS::Lambda::Function
      Properties:
        Name: "checkout"
        Alias: "live"
        CurrentVersion: "7"
        TargetVersion: "8"
Hooks:
  - BeforeAllowTraffic: "checkout-pre-traffic"
  - AfterAllowTraffic: "checkout-post-traffic"
```

Las cuatro propiedades son obligatorias. CodeDeploy mueve el peso del **alias** de una versión a otra. Los clientes deben invocar el ARN del alias; si invocan `$LATEST` o la función sin qualifier, el desplazamiento no les afecta.

Orden: `BeforeAllowTraffic` → `AllowTraffic` (no programable) → `AfterAllowTraffic`.

### 6.1 La función hook

Tanto en ECS como en Lambda, el hook es una función que recibe `DeploymentId` y `LifecycleEventHookExecutionId`, y **debe devolver el resultado llamando a la API de CodeDeploy**. Terminar sin error no basta.

```python
import boto3

codedeploy = boto3.client("codedeploy")
lambda_client = boto3.client("lambda")


def handler(event, context):
    status = "Failed"
    try:
        # Invoca la versión NUEVA con su qualifier, no el alias
        response = lambda_client.invoke(
            FunctionName="checkout:8",
            Payload=b'{"test": true}',
        )
        if response["StatusCode"] == 200 and "FunctionError" not in response:
            status = "Succeeded"
    finally:
        codedeploy.put_lifecycle_event_hook_execution_status(
            deploymentId=event["DeploymentId"],
            lifecycleEventHookExecutionId=event["LifecycleEventHookExecutionId"],
            status=status,  # Succeeded | Failed
        )
```

- Permiso necesario en el rol de la función: `codedeploy:PutLifecycleEventHookExecutionStatus`.
- Sin respuesta **en una hora**, el despliegue falla.
- Síntoma típico: el despliegue se queda en `BeforeAllowTraffic` "In progress" durante una hora. Causa: falta la llamada o el permiso.

## 7. Deployment configurations

### 7.1 EC2/On-Premises

| Configuración | Ritmo | Cuándo se considera correcto |
|---|---|---|
| `CodeDeployDefault.OneAtATime` (**por defecto**) | Una instancia cada vez | Si todas se actualizan; se tolera el fallo de la **última** |
| `CodeDeployDefault.HalfAtATime` | Hasta la mitad (redondeo hacia abajo) | Si al menos la mitad (redondeo hacia arriba) se actualiza |
| `CodeDeployDefault.AllAtOnce` | Todas las posibles a la vez | Si **al menos una** se actualiza |

Trampa: con `AllAtOnce`, un despliegue en el que fallan 9 de 10 instancias figura como **Succeeded**. No es una configuración segura para producción.

### 7.2 Minimum healthy hosts

Se define como `HOST_COUNT` (número) o `FLEET_PERCENT` (porcentaje, redondeado **hacia arriba**). Determina dos cosas:

1. **Cuántas instancias se despliegan a la vez**: total menos el mínimo sano.
2. **Cuándo se declara el fallo**: en cuanto continuar rompería el mínimo.

Ejemplos con 10 instancias:

| Mínimo sano | A la vez | Resultado |
|---|---|---|
| 0 | 10 | Todas a la vez |
| 3 | 7, luego 3 | Dos tandas |
| 50 % (5) | 5 | Dos tandas |
| 9 | 1 | Una a una |
| 95 % → redondea a 10 | 0 | **Falla de inmediato**: no puede tocar ninguna |
| 10 | 0 | Falla de inmediato |

Otras reglas:

- Al menos una instancia debe actualizarse con éxito para que el despliegue lo sea.
- Una instancia parada cuenta como fallida.
- CodeDeploy despliega primero en las instancias no sanas, después en las de revisión desconocida, luego en las que tienen una revisión antigua y por último en las actuales.
- En blue/green, el mínimo se aplica al entorno de reemplazo.
- El estado de salud de CodeDeploy (si el último despliegue funcionó) no es el health check del ELB ni el del ASG.

```bash
aws deploy create-deployment-config \
  --deployment-config-name Keep75Percent \
  --minimum-healthy-hosts type=FLEET_PERCENT,value=75
```

**Configuración zonal**: una configuración personalizada puede desplegar en una Availability Zone cada vez, con un tiempo de vigilancia entre zonas (`monitorDurationInSeconds`, `firstZoneMonitorDurationInSeconds`) y un mínimo por zona (`minimumHealthyHostsPerZone`). Es la respuesta a "limitar el impacto de un despliegue defectuoso a una sola AZ".

### 7.3 ECS

| Configuración | Comportamiento |
|---|---|
| `CodeDeployDefault.ECSLinear10PercentEvery1Minutes` | 10 % cada minuto |
| `CodeDeployDefault.ECSLinear10PercentEvery3Minutes` | 10 % cada 3 minutos |
| `CodeDeployDefault.ECSCanary10Percent5Minutes` | 10 %, y el 90 % restante a los 5 minutos |
| `CodeDeployDefault.ECSCanary10Percent15Minutes` | 10 %, y el 90 % restante a los 15 minutos |
| `CodeDeployDefault.ECSAllAtOnce` | 100 % de una vez |

### 7.4 Lambda

| Configuración | Comportamiento |
|---|---|
| `CodeDeployDefault.LambdaCanary10Percent5Minutes` / `10Minutes` / `15Minutes` / `30Minutes` | 10 %, y el resto tras el intervalo |
| `CodeDeployDefault.LambdaLinear10PercentEvery1Minute` / `2Minutes` / `3Minutes` / `10Minutes` | 10 % en cada intervalo |
| `CodeDeployDefault.LambdaAllAtOnce` | 100 % de una vez |

Cálculo rápido: `Linear10PercentEvery3Minutes` completa el 100 % en 27 minutos, porque el primer 10 % se mueve al inicio y quedan nueve incrementos.

Para otros porcentajes, en ECS y Lambda se crea una configuración personalizada:

```bash
aws deploy create-deployment-config \
  --deployment-config-name Canary5Percent30Min \
  --compute-platform Lambda \
  --traffic-routing-config '{
    "type": "TimeBasedCanary",
    "timeBasedCanary": {"canaryPercentage": 5, "canaryInterval": 30}
  }'
```

**Canary** son dos incrementos; **linear**, incrementos iguales con intervalos iguales. Si el enunciado dice "10 % durante 10 minutos y después todo", es canary. Si dice "aumentar un 10 % cada 10 minutos", es linear.

## 8. Deployment groups

Un deployment group de EC2/On-Premises selecciona destinos con:

- **Tags** de EC2 o de instancias on-premises.
- **Auto Scaling groups** (hasta 10).
- Una combinación de ambos.

### 8.1 Tag groups: OR dentro, AND entre grupos

- Dentro de **un** tag group, basta con que la instancia tenga **cualquiera** de los tags (OR).
- Con **varios** tag groups (hasta 3), la instancia debe coincidir con **todos** (AND).

| Requisito | Configuración |
|---|---|
| Instancias de `Env=prod` o `Env=staging` | Un tag group con los dos tags |
| Instancias con `Env=prod` **y** `Role=web` | Dos tag groups, uno con cada tag |

Es un fallo habitual: poner `Env=prod` y `Role=web` en el mismo grupo despliega también en las bases de datos de producción y en los servidores web de staging. Cada grupo admite hasta 10 tags. Los ASG se seleccionan por nombre, no por tags.

### 8.2 Creación completa

```bash
aws deploy create-deployment-group \
  --application-name shop \
  --deployment-group-name production \
  --service-role-arn arn:aws:iam::111122223333:role/CodeDeployServiceRole \
  --deployment-config-name CodeDeployDefault.HalfAtATime \
  --auto-scaling-groups shop-asg \
  --deployment-style deploymentType=IN_PLACE,deploymentOption=WITH_TRAFFIC_CONTROL \
  --load-balancer-info 'targetGroupInfoList=[{name=shop-tg}]' \
  --alarm-configuration 'enabled=true,ignorePollAlarmFailure=false,alarms=[{name=shop-5xx},{name=shop-latency}]' \
  --auto-rollback-configuration enabled=true,events=DEPLOYMENT_FAILURE,DEPLOYMENT_STOP_ON_ALARM \
  --trigger-configurations 'triggerName=ops,triggerTargetArn=arn:aws:sns:us-east-1:111122223333:deployments,triggerEvents=DeploymentFailure,DeploymentRollback'
```

`WITH_TRAFFIC_CONTROL` indica que CodeDeploy gestiona el load balancer. Sin él, los eventos de tráfico no se ejecutan.

### 8.3 Permisos

| Identidad | Necesita |
|---|---|
| **Service role** de CodeDeploy (EC2) | Política administrada `AWSCodeDeployRole`. Si el ASG usa launch template: además `ec2:RunInstances`, `ec2:CreateTags` e `iam:PassRole` |
| **Service role** (ECS) | `AWSCodeDeployRoleForECS` o `AWSCodeDeployRoleForECSLimited` |
| **Service role** (Lambda) | `AWSCodeDeployRoleForLambda` o su variante limitada |
| **Instance profile** | Lectura (`s3:Get*`, `s3:List*`) del bucket de revisiones y de los buckets `aws-codedeploy-<region>` del agente; `kms:Decrypt` si hay CMK |
| **Quien despliega** (usuario o pipeline) | `codedeploy:CreateDeployment`, `GetDeployment`, `GetDeploymentConfig`, `RegisterApplicationRevision`, `GetApplicationRevision` |

No confundas los dos roles: **el service role no descarga la revisión**; lo hace el agente con el instance profile. Si falla `DownloadBundle` por permisos, revisa el instance profile.

El blue/green con ASG y launch template exige los permisos extra de EC2 en el service role porque CodeDeploy crea un ASG nuevo. Su ausencia da errores de autorización al aprovisionar el entorno de reemplazo.

## 9. Integración con Elastic Load Balancing

- Blue/green: el load balancer es **obligatorio**.
- In-place: opcional, pero sin él los usuarios pueden recibir errores mientras se actualiza una instancia.
- En in-place con LB, cada instancia se da de baja, se actualiza y se vuelve a registrar. CodeDeploy espera **hasta 1 hora** a que esté sana en el balanceador.
- El tiempo de `BlockTraffic` depende del **deregistration delay** del target group (300 s por defecto). Si los despliegues son lentos y las conexiones son cortas, reducirlo es la mejora con mejor relación esfuerzo/resultado.
- `AllowTraffic` tarda lo que tarde el health check en superar el umbral: `HealthCheckIntervalSeconds` × `HealthyThresholdCount`.
- Target groups de tipo `instance` para EC2.

Si `AllowTraffic` falla **sin ningún log en la instancia**, el problema casi siempre está en el health check del target group: ruta, puerto, código esperado o security group.

## 10. Integración con Auto Scaling

### 10.1 Cómo funciona

Al asociar un ASG, CodeDeploy instala en él un **lifecycle hook de lanzamiento**:

```mermaid
flowchart TB
  A["El ASG lanza una instancia"] --> B["Pending:Wait"] --> C["CodeDeploy despliega<br/>la target revision"]:::key
  C -->|"éxito: CONTINUE"| D["InService"]:::ok
  C -->|"fallo: ABANDON"| E["La instancia se termina<br/>y el ASG lanza otra"]:::bad
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Consecuencia: si la última revisión está rota o el agente no arranca, el ASG entra en un **bucle de lanzar y terminar**. Se ve en la actividad del ASG y en decenas de despliegues fallidos iniciados por `autoscaling`.

Recomendaciones:

- Un ASG debe pertenecer a **un solo deployment group**. Con varios, se compite por el lifecycle hook y se producen despliegues concurrentes que fallan.
- No hay orden garantizado entre tus lifecycle hooks y el de CodeDeploy.
- Si usas cfn-init, haz que el agente de CodeDeploy arranque **al final**, para que el despliegue no empiece antes de que la instancia esté configurada.
- Si se borra a mano el lifecycle hook, las instancias nuevas dejan de recibir la aplicación. Se recrea quitando y volviendo a añadir el ASG al deployment group.

### 10.2 Instancias lanzadas durante un despliegue

Pregunta clásica: "tras un despliegue correcto, algunas instancias ejecutan la versión anterior". Si el ASG escala hacia fuera durante un despliegue in-place, las instancias nuevas reciben la **última revisión desplegada con éxito**, es decir, la antigua, porque la nueva todavía no lo es.

Comportamiento actual: CodeDeploy inicia automáticamente un **despliegue de seguimiento** que actualiza las instancias desfasadas. Lo controla `outdatedInstancesStrategy`:

- `UPDATE` (por defecto): lanza el despliegue de seguimiento.
- `IGNORE`: las deja con la revisión antigua. Solo se configura con API o CLI.

Para evitar la mezcla se pueden suspender procesos del ASG durante el despliegue. CodeDeploy puede suspender y reanudar por sí mismo `ScheduledActions` y `Terminate` en despliegues in-place si se configura en el deployment group. Los scripts antiguos de ejemplo (`common_functions.sh` con `HANDLE_PROCS=true`) suspenden `AZRebalance`, `AlarmNotification`, `ScheduledActions` y `ReplaceUnhealthy`.

### 10.3 Blue/green con ASG

Dos maneras de aprovisionar el entorno de reemplazo:

1. **Automatically copy Amazon EC2 Auto Scaling group**: CodeDeploy crea un ASG nuevo, llamado `CodeDeploy_<deployment-group>_<deployment-id>`, a partir del existente.
2. **Manually provision instances**: tú indicas las instancias mediante tags o ASG.

Opciones de tráfico y de terminación:

| Opción | Valores | Notas |
|---|---|---|
| Reroute | Inmediato o esperar aprobación (`STOP_DEPLOYMENT` si vence el plazo) | Se continúa con `continue-deployment`; la espera máxima es de 48 h |
| Instancias originales | Terminar tras N minutos o conservarlas | Conservarlas facilita el rollback rápido y duplica el coste |

La baja de las instancias originales se hace de una vez, sea cual sea la deployment configuration.

**Efecto sobre CloudFormation y Terraform**: con la copia automática, el ASG original gestionado por la plantilla deja de existir y aparece otro fuera de su control. Es motivo de drift y de actualizaciones de stack fallidas. Alternativa: aprovisionar manualmente el entorno de reemplazo, o usar instance refresh.

## 11. Rollback

### 11.1 Qué es

Un rollback de CodeDeploy es **un despliegue nuevo, con un deployment ID nuevo**, de la última revisión correcta. No restaura una instantánea.

| Tipo | Cómo se inicia |
|---|---|
| Automático por fallo | `DEPLOYMENT_FAILURE` |
| Automático por alarma | `DEPLOYMENT_STOP_ON_ALARM` |
| Automático al detener manualmente | `DEPLOYMENT_STOP_ON_REQUEST` |
| Manual | Crear un despliegue con una revisión anterior |

El rollback automático se configura en el deployment group y se puede modificar en un despliegue concreto. Está desactivado si no se configura.

### 11.2 Qué se revierte y qué no

- El agente guarda la lista de ficheros que instaló en `<deployment-group-id>-cleanup` y los borra antes de instalar la revisión siguiente.
- **No** se revierten: ficheros creados por los scripts, paquetes instalados, cambios de configuración del sistema ni **migraciones de base de datos**.
- Quitar una instancia del deployment group no desinstala nada.

Para bases de datos, la solución es de diseño: migraciones compatibles hacia atrás (patrón expand and contract), no confiar en el rollback de CodeDeploy.

### 11.3 Rollback por plataforma

| Plataforma | Mecanismo | Rapidez |
|---|---|---|
| EC2 in-place | Redespliegue de la revisión anterior en cada instancia | Lento |
| EC2 blue/green | Vuelve a registrar las instancias originales, si existen | Rápido |
| ECS | Devuelve el listener al task set original, si aún no terminó | Rápido |
| Lambda | Devuelve el 100 % del peso del alias a la versión anterior | Casi inmediato |

### 11.4 Alarmas

- Hasta 50 alarmas por deployment group. Deben existir previamente.
- Si una alarma entra en `ALARM` durante el despliegue, este se **detiene**. Para que además revierta hay que activar `DEPLOYMENT_STOP_ON_ALARM` en la configuración de rollback. Detener y revertir son dos ajustes distintos.
- `ignorePollAlarmFailure`: si CodeDeploy no puede leer el estado de la alarma, `true` continúa y `false` (por defecto) detiene el despliegue.
- El service role necesita `cloudwatch:DescribeAlarms`.
- Una alarma con datos escasos conviene configurarla con `TreatMissingData: notBreaching`.

En Lambda y ECS con canary, la alarma solo ayuda si puede dispararse **dentro** del intervalo. Una alarma con 3 periodos de 5 minutos no detectará nada en `Canary10Percent5Minutes`.

## 12. Notificaciones

| Mecanismo | Eventos | Cuándo |
|---|---|---|
| **Triggers de SNS** del deployment group | `DeploymentStart`, `DeploymentSuccess`, `DeploymentFailure`, `DeploymentStop`, `DeploymentRollback`, `DeploymentReady` e `InstanceStart`, `InstanceSuccess`, `InstanceFailure`, `InstanceReady` | Aviso sencillo, también por instancia. Máximo 10 triggers |
| **EventBridge** | `CodeDeploy Deployment State-change Notification`, `CodeDeploy Instance State-change Notification` | Automatizar: Lambda, Step Functions, Automation |
| **CodeStar Notifications** | Eventos de despliegue | Mensajes a chat con Amazon Q Developer in chat applications (antes AWS Chatbot) |

Los eventos de instancia solo existen para EC2/On-Premises. El service role necesita `sns:Publish` sobre el topic; si este está cifrado con una CMK, también permisos sobre la clave.

## 13. El agente de CodeDeploy

### 13.1 Instalación

| Método | Ventaja |
|---|---|
| **Systems Manager Distributor** | Recomendado: instalación y actualización centralizadas, con programación |
| User data o cfn-init | Simple; la versión queda fijada al lanzamiento |
| Dentro de la golden AMI | Arranque más rápido, pero la versión puede quedar obsoleta |
| Manual | Laboratorios |

```bash
aws ssm create-association \
  --name AWS-ConfigureAWSPackage \
  --association-name codedeploy-agent \
  --targets Key=tag:Env,Values=production \
  --parameters '{"action":["Install"],"name":["AWSCodeDeployAgentV2"]}' \
  --schedule-expression "rate(14 days)"
```

- Al crear un deployment group en la consola se puede elegir: nunca instalar, solo una vez, o ahora y con actualizaciones programadas. La última crea una asociación de State Manager.
- La instancia necesita SSM Agent y `AmazonSSMManagedInstanceCore`.

Estado actual: existe la versión 2.x del agente, que se instala con el paquete `AWSCodeDeployAgentV2`. El paquete `AWSCodeDeployAgent` corresponde a las versiones 1.8.x y anteriores. El examen no suele entrar en versiones.

### 13.2 Ficheros importantes

| Elemento | Linux | Windows |
|---|---|---|
| Configuración | `/etc/codedeploy-agent/conf/codedeployagent.yml` | `C:\ProgramData\Amazon\CodeDeploy\conf.yml` |
| Log del agente | `/var/log/aws/codedeploy-agent/codedeploy-agent.log` | `C:\ProgramData\Amazon\CodeDeploy\log\codedeploy-agent-log.txt` |
| Log de scripts del despliegue | `/opt/codedeploy-agent/deployment-root/<dg-id>/<deployment-id>/logs/scripts.log` | `C:\ProgramData\Amazon\CodeDeploy\<dg-id>\<deployment-id>\logs\scripts.log` |
| Revisión descomprimida | `.../<deployment-id>/deployment-archive` | igual, bajo la raíz de Windows |

**`scripts.log` es el primer sitio donde mirar** cuando falla un hook. Para centralizarlo, se envía con el CloudWatch agent.

Opciones de configuración:

| Opción | Uso |
|---|---|
| `:max_revisions:` | Revisiones archivadas que conserva (5 por defecto, además de la actual). Bajarlo si se llena el disco |
| `:proxy_uri:` | Proxy HTTP para la salida |
| `:enable_auth_policy: true` | Necesario para usar VPC endpoints |
| `:log_aws_wire:` | Trazas de red; solo para diagnóstico, contiene datos sensibles |

### 13.3 VPC privada

Sin salida a internet hacen falta los endpoints `codedeploy` (API), `codedeploy-commands-secure` (canal del agente) y el gateway de S3 para la revisión, además de `:enable_auth_policy: true` y las acciones `codedeploy-commands-secure:GetDeploymentSpecification`, `PollHostCommand`, `PutHostCommandAcknowledgement` y `PutHostCommandComplete` en el instance profile. Para despliegues de ECS o Lambda basta con el endpoint `codedeploy`.

### 13.4 Instancias on-premises

1. Obtener una identidad:
   - **IAM session ARN** con credenciales temporales de STS renovadas periódicamente. Es lo recomendado para producción y flotas grandes.
   - IAM user con clave estática (`aws deploy register`). Más sencillo, pero no recomendado salvo pruebas.
2. Escribir el fichero `codedeploy.onpremises.yml` con la identidad y la Región.
3. Registrar la instancia: `aws deploy register-on-premises-instance --instance-name ... --iam-session-arn ...`.
4. Instalar el agente.
5. **Etiquetarla**: `aws deploy add-tags-to-on-premises-instances`. Los tags on-premises son propios de CodeDeploy, no de EC2.
6. Usar esos tags en el deployment group.

Limitaciones: sin blue/green ni Auto Scaling. Si se quiere instalar el agente con SSM, la máquina debe estar registrada antes en Systems Manager mediante una hybrid activation, que es un registro **distinto** del de CodeDeploy.

## 14. CodeDeploy con CloudFormation y multi-cuenta

- `AWS::CodeDeploy::Application`, `DeploymentGroup` y `DeploymentConfig` se gestionan como cualquier recurso.
- Lambda: el atributo `UpdatePolicy` con `CodeDeployLambdaAliasUpdate` sobre `AWS::Lambda::Alias` hace que un cambio de versión en el stack se despliegue con CodeDeploy. Es lo que genera SAM.
- ECS: la transformación `AWS::CodeDeployBlueGreen` y la sección `Hooks` permiten blue/green desde una plantilla. Limitación: no admite configuraciones canary o linear personalizadas.

```yaml
Alias:
  Type: AWS::Lambda::Alias
  Properties:
    FunctionName: !Ref CheckoutFunction
    FunctionVersion: !GetAtt CheckoutVersion.Version
    Name: live
  UpdatePolicy:
    CodeDeployLambdaAliasUpdate:
      ApplicationName: !Ref CodeDeployApp
      DeploymentGroupName: !Ref CodeDeployGroup
      BeforeAllowTrafficHook: !Ref PreTrafficHook
```

**Cross-account** desde CodePipeline:

```mermaid
flowchart TB
  subgraph A["Cuenta de herramientas"]
    P["CodePipeline<br/>(pipeline role)"]
    S[("Artifact bucket<br/>+ CMK")]
  end
  subgraph B["Cuenta de producción"]
    R["Cross-account role<br/>codedeploy:*, s3:Get*,<br/>kms:Decrypt"]:::key
    D["CodeDeploy application<br/>y deployment group"]
    I["Instance profile de EC2<br/>s3:Get*, kms:Decrypt"]
    R --> D --> I
  end
  P -->|"AssumeRole"| R
  I -->|"lectura"| S
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

El bucket policy y la key policy deben admitir **tanto** el rol cross-account **como** el instance profile. Olvidar el segundo hace que el pipeline arranque el despliegue y falle en `DownloadBundle`.

CodeDeploy es regional: un despliegue multi-Región requiere application y deployment group en cada una, y la revisión en un bucket de la misma Región que las instancias.

## 15. Cuotas

| Recurso | Límite |
|---|---|
| Despliegues concurrentes por deployment group | 1 |
| Aplicaciones por cuenta y Región | 1.000 |
| Deployment groups por aplicación | 1.000 |
| ASG por deployment group | 10 |
| Alarmas por deployment group | 50 |
| Triggers por deployment group | 10 |
| Deployment groups por servicio de ECS | 1 |
| Duración máxima, EC2 in-place | 12 h |
| Duración máxima, EC2 blue/green | 109 h |
| Duración máxima, Lambda | 50 h |
| Tiempo máximo entre el primer y el último desplazamiento, canary/linear | 2.880 min |
| Inicio de un lifecycle event | 5 min |
| Duración de un lifecycle event | 3.600 s |

## 16. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la alternativa |
|---|---|---|
| Actualizar servidores on-premises | In-place con agente e instancias registradas | Blue/green solo admite EC2 |
| Rollback inmediato en EC2 y capacidad completa | Blue/green, conservando las originales un tiempo | In-place necesita redesplegar |
| Pruebas antes de recibir tráfico de producción en ECS | Test listener y `AfterAllowTestTraffic` | `AfterInstall` corre antes del tráfico de prueba |
| 10 % de tráfico y luego el resto en Lambda | `LambdaCanary10Percent...` | Linear reparte en incrementos iguales |
| Ritmo no predefinido (por ejemplo, 5 % y 30 min) | Deployment configuration personalizada | Editar las predefinidas no es posible |
| La misma revisión con distinta configuración por entorno | `DEPLOYMENT_GROUP_NAME` en un hook | Una revisión por entorno rompe "build once" |
| Falla `ApplicationStop` por un script antiguo | `--ignore-application-stop-failures` | Arreglar el script nuevo no afecta: corre el anterior |
| Limpieza al reducir capacidad | Termination hook de CodeDeploy | User data no se ejecuta al terminar |
| Mantener el 75 % de capacidad | `FLEET_PERCENT` 75 | `HalfAtATime` deja solo el 50 % |
| Limitar el impacto a una AZ | Configuración zonal | `OneAtATime` no controla la zona |
| Canary en ECS con NLB | Cambiar a ALB o usar all-at-once | NLB no reparte pesos con CodeDeploy |
| Detener y revertir ante errores 5xx | Alarma + `DEPLOYMENT_STOP_ON_ALARM` | La alarma sola únicamente detiene |

## 17. Trampas y distractores típicos

1. Hooks inexistentes o reservados como respuesta: `DownloadBundle`, `Install`, `BlockTraffic` y `AllowTraffic` no aceptan scripts.
2. Mezclar hooks: `ValidateService` y `ApplicationStart` son solo de EC2; `AfterAllowTestTraffic`, solo de ECS.
3. Pensar que un hook de Lambda acaba bien porque la función termina sin error.
4. Atribuir la descarga del bundle al service role.
5. Creer que `AllAtOnce` falla si falla una instancia.
6. Olvidar que los porcentajes de mínimo sano se redondean hacia arriba.
7. Suponer que el rollback restaura la base de datos.
8. Usar CLB con ECS, o canary con NLB.
9. Abrir puertos de entrada para el agente.
10. Asociar el mismo ASG a varios deployment groups.
11. `appspec.yml` dentro de un subdirectorio del zip. Suele ocurrir al comprimir la carpeta en vez de su contenido.
12. `buildspec.yml` (CodeBuild) frente a `appspec.yml` (CodeDeploy): intercambiados en las opciones.

## 18. Troubleshooting

### 18.1 Tabla

| Síntoma | Causa | Solución |
|---|---|---|
| Todos los eventos en `Skipped`, error `HEALTH_CONSTRAINTS` | Agente no instalado o parado, sin salida 443, sin instance profile, proxy | Revisar el estado del agente, la ruta a CodeDeploy y el rol |
| `Missing credentials` en el log del agente | Instance profile ausente, o añadido después de arrancar el agente | Asociar el rol y **reiniciar el agente** |
| `InvalidSignatureException - Signature expired` | Reloj desincronizado | Configurar NTP o Amazon Time Sync |
| `The overall deployment failed because too many individual instances failed...` | Se rompió el mínimo de hosts sanos | Mirar el primer fallo individual; revisar la configuración |
| `specified file already exists at this location` | Fichero previo ajeno, o deployment group recreado con otro ID | `OVERWRITE`/`RETAIN`, o limpiar en `BeforeInstall` |
| Falla `ApplicationStop` repetidamente | Script defectuoso de la revisión anterior | `--ignore-application-stop-failures` |
| `DownloadBundle` falla con 403 | Instance profile sin `s3:Get*` o sin `kms:Decrypt` | Corregir permisos |
| `UnknownError: not opened for reading` | Permisos de S3 o bucket en otra Región | Bucket en la misma Región y permisos |
| `AllowTraffic` falla sin logs | Health check del target group | Corregir ruta, puerto, códigos y SG |
| `BlockTraffic` tarda 5 minutos por instancia | Deregistration delay de 300 s | Reducirlo |
| Un script termina, pero el evento espera hasta el timeout | Proceso en segundo plano que mantiene abiertas las salidas | `cmd > /dev/null 2> /dev/null < /dev/null &` |
| El script no encuentra ficheros con ruta relativa | El directorio de trabajo no es el del bundle | Rutas absolutas o basadas en `dirname "$0"` |
| Disco lleno en `/opt/codedeploy-agent` | Demasiadas revisiones archivadas | Reducir `:max_revisions:` |
| ASG en bucle de lanzar y terminar | Falla el despliegue de lanzamiento | Corregir la revisión; suspender `Launch` mientras se investiga |
| Instancias con versión antigua tras un scale-out | Lanzadas durante el despliegue | Despliegue de seguimiento (`UPDATE`) o volver a desplegar |
| Hook de Lambda o ECS parado una hora | Falta `PutLifecycleEventHookExecutionStatus` | Añadir la llamada y el permiso |
| Despliegue de ECS falla: la función hook no se encuentra | Nombre erróneo o el rol no puede invocarla | Corregir el nombre o el rol. `AWSCodeDeployRoleForECS` permite invocar cualquier función; `AWSCodeDeployRoleForECSLimited` y `AWSCodeDeployRoleForLambda` solo las que empiezan por `CodeDeployHook_` |
| `DeploymentLimitExceededException` | Ya hay un despliegue activo en el grupo | Esperar o detener el anterior |

### 18.2 Orden de diagnóstico

```mermaid
flowchart LR
  Q["Consola o get-deployment:<br/>¿qué evento falló<br/>y en qué instancia?"]:::key
  Q --> A["Todos Skipped"] --> A1["Agente, red,<br/>instance profile"]
  Q --> B["DownloadBundle"] --> B1["S3, KMS, Región"]
  Q --> C["Install"] --> C1["file_exists_behavior,<br/>rutas, disco"]
  Q --> D["Un hook con script"] --> D1["scripts.log de<br/>ese despliegue"]
  Q --> E["AllowTraffic"] --> E1["Health check del<br/>target group"]
  Q --> F["Hook de ECS<br/>o Lambda"] --> F1["CloudWatch Logs de<br/>la función hook"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

```bash
aws deploy get-deployment --deployment-id d-EXAMPLE111 \
  --query 'deploymentInfo.[status,errorInformation]'
aws deploy get-deployment-target --deployment-id d-EXAMPLE111 --target-id i-0123456789abcdef0 \
  --query 'deploymentTarget.instanceTarget.lifecycleEvents[?status==`Failed`]'

# En la instancia
sudo systemctl status codedeploy-agent
sudo tail -100 /var/log/aws/codedeploy-agent/codedeploy-agent.log
sudo tail -100 /opt/codedeploy-agent/deployment-root/*/d-EXAMPLE111/logs/scripts.log
```

También existe el runbook de Systems Manager Automation `AWSSupport-TroubleshootCodeDeploy`.

## 19. Laboratorio opcional

Coste: tres instancias `t3.micro`, un ALB y un bucket. Cuesta poco si se borra el mismo día; el ALB se factura por hora.

1. Crea un ASG de 3 instancias con Amazon Linux 2023, un ALB, un instance profile con lectura del bucket y `AmazonSSMManagedInstanceCore`.
2. Instala el agente con la asociación de State Manager del apartado 13.1.
3. Crea la application y el deployment group con el ALB y `OneAtATime`.
4. Empaqueta y despliega:

```bash
aws deploy push --application-name shop --s3-location s3://my-artifacts/shop.zip --source ./src
aws deploy create-deployment --application-name shop --deployment-group-name production \
  --s3-location bucket=my-artifacts,key=shop.zip,bundleType=zip
```

5. Observa el orden de los eventos en una instancia.
6. Rompe `ValidateService` (`exit 1`) y despliega con rollback automático. Comprueba que el rollback tiene otro deployment ID.
7. Publica una versión correcta cuyo `ApplicationStop` devuelva 1, y después otra más. La segunda falla por el script de la primera; resuélvelo con `--ignore-application-stop-failures`.
8. Inicia un despliegue y aumenta la capacidad del ASG a mitad. Observa el despliegue de seguimiento.

Limpieza: application de CodeDeploy, ASG, launch template, ALB, target group, asociación de SSM, bucket y roles.

## 20. Repaso rápido

- Agente solo en EC2/On-Premises; polling saliente por 443.
- Lambda y ECS: siempre blue/green. On-premises: siempre in-place.
- In-place sin LB: ApplicationStop, DownloadBundle, BeforeInstall, Install, AfterInstall, ApplicationStart, ValidateService.
- Con LB: los tres Block al principio y los tres Allow al final.
- Sin scripts: DownloadBundle, Install, BlockTraffic, AllowTraffic.
- `ApplicationStop` usa la revisión anterior.
- ECS: pruebas en `AfterAllowTestTraffic`.
- Hooks de Lambda y ECS: `PutLifecycleEventHookExecutionStatus` en menos de una hora.
- Por defecto `OneAtATime`. `AllAtOnce` es correcto con una sola instancia buena.
- Mínimo sano en porcentaje: redondeo hacia arriba.
- NLB con ECS: solo all-at-once.
- `file_exists_behavior`: DISALLOW por defecto.
- Rollback = despliegue nuevo de la última revisión correcta.
- Instance profile descarga; service role orquesta.
- Bucket de la revisión en la misma Región que las instancias.
- Logs: `scripts.log` por despliegue y `codedeploy-agent.log`.

## 21. Fuentes

- https://docs.aws.amazon.com/codedeploy/latest/userguide/welcome.html
- https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCodeDeployRoleForECS.html
- https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCodeDeployRoleForECSLimited.html
- https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCodeDeployRoleForLambda.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-resources.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-files.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-permissions.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-configurations.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/instances-health.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-auto-scaling.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-auto-scaling-suspend-processes.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-elastic-load-balancing.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-create-prerequisites.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-rollback-and-redeploy.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-configure-advanced-options.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-create-blue-green.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-ecs.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/limits.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/instances-tagging.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/vpc-endpoints.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/monitoring-cloudwatch-events.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/codedeploy_IAM_role.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/codedeploy-agent.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/codedeploy-agent-operations-install-ssm.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-agent-configuration.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/getting-started-create-iam-instance-profile.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/on-premises-instances-register.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/monitoring-sns-event-notifications-create-trigger.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-bluegreen.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatepolicy.html
