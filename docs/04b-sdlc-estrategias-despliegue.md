# Dominio 1.4 (parte B): estrategias de despliegue

## 1. Qué cubre este capítulo y por qué importa

Completa la tarea 1.4 del examen DOP-C02. La parte A trata CodeDeploy; aquí se cubren las estrategias en abstracto y su implementación en Amazon ECS, Amazon EKS, AWS Lambda, Elastic Beanstalk, EC2 Auto Scaling, CloudFormation, API Gateway y AppConfig, además de los patrones de almacenamiento y el diagnóstico de fallos.

Las preguntas suelen dar un conjunto de restricciones (sin downtime, sin perder capacidad, rollback en minutos, coste mínimo, menor esfuerzo operativo) y pedir la única combinación de servicio y estrategia que las cumple todas. Leer la restricción que elimina opciones es más importante que recordar definiciones.

## 2. Las estrategias

| Estrategia | Cómo funciona | Downtime | Capacidad durante el despliegue | Rollback | Coste extra |
|---|---|---|---|---|---|
| **All-at-once** | Actualiza todo a la vez | Sí (en in-place) | Cae a cero | Redesplegar | Ninguno |
| **In-place** | Reutiliza las instancias existentes | Según el ritmo | Reducida | Redesplegar | Ninguno |
| **Rolling** | Por lotes, sobre lo existente | No | Reducida en un lote | Redesplegar por lotes | Ninguno |
| **Rolling with additional batch** | Añade un lote antes de empezar | No | Completa | Redesplegar por lotes | Un lote temporal |
| **Immutable** | Instancias nuevas; las antiguas no se tocan | No | Completa o doble | Terminar las nuevas | Hasta el doble, temporal |
| **Blue/green** | Dos entornos completos y cambio de tráfico | No | Doble | Devolver el tráfico | El doble mientras conviven |
| **Canary** | Un porcentaje pequeño, una espera, y el resto | No | Completa | Devolver el tráfico | Según la plataforma |
| **Linear** | Incrementos iguales a intervalos iguales | No | Completa | Devolver el tráfico | Según la plataforma |
| **Traffic splitting** | Canary integrado en Elastic Beanstalk | No | Completa | Devolver el tráfico | Hasta el doble, temporal |
| **Feature flags** | Código desplegado pero inactivo; se activa por configuración | No | Completa | Apagar el flag | Mínimo |

Distinciones que evitan errores:

- **Immutable y blue/green** crean recursos nuevos, pero en immutable el entorno es el mismo (las instancias nuevas entran detrás del mismo balanceador y se integran en él). En blue/green son dos entornos separados y el corte es explícito.
- **Canary es una forma de mover tráfico**, compatible con blue/green por debajo: en ECS y Lambda hay dos versiones completas y cambia el reparto.
- **Rolling mezcla versiones** durante el despliegue. Si la aplicación no tolera dos versiones a la vez (sesiones, esquema de base de datos, contrato de API), rolling, canary y linear quedan descartados. Hace falta blue/green con corte completo, o rediseñar la compatibilidad.
- **Deploy no es release**. Un feature flag permite desplegar hoy y activar mañana, por usuario o por porcentaje, y desactivar sin redesplegar.

### 2.1 Cómo elegir a partir de las restricciones

```mermaid
flowchart TB
  A{"¿Se tolera<br/>downtime?"} -->|"sí, rapidez y<br/>coste mínimo"| R1["all-at-once"]:::ok
  A -->|"no"| B{"¿Rollback en<br/>segundos o minutos?"}
  B -->|"sí"| C{"¿Qué<br/>necesitas?"}
  B -->|"no es crítico"| D{"¿Mantener el 100%<br/>de capacidad?"}
  C -->|"validar con tráfico<br/>real limitado"| R2["canary / linear /<br/>traffic splitting"]:::ok
  C -->|"corte completo o<br/>cambio incompatible"| R3["blue/green"]:::ok
  D -->|"sí"| R4["rolling with additional<br/>batch / immutable"]:::ok
  D -->|"no"| R5["rolling"]:::ok
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
```

### 2.2 Bases de datos

Ninguna estrategia revierte un cambio de esquema. El patrón es **expand and contract**:

1. **Expand**: añadir columnas o tablas de forma compatible. La versión antigua sigue funcionando.
2. Desplegar la aplicación, que escribe en ambos formatos si es necesario.
3. Migrar los datos.
4. **Contract**: retirar lo antiguo cuando ya no haya posibilidad de rollback.

En blue/green, ambos entornos comparten normalmente la base de datos. Para cambios del propio motor (versión mayor, parámetros), RDS y Aurora ofrecen **RDS Blue/Green Deployments**, que crea un entorno staging replicado y hace un switchover.

### 2.3 Mecanismos para mover tráfico

| Mecanismo | Granularidad | Rapidez del rollback | Observaciones |
|---|---|---|---|
| ALB weighted target groups | Por petición | Inmediata | Stickiness opcional a nivel de target group |
| Route 53 weighted records | Por resolución DNS | Limitada por el TTL y las cachés | Sirve entre Regiones y entre balanceadores |
| CNAME swap de Elastic Beanstalk | Todo o nada | Limitada por el TTL | Integrado en el servicio |
| Alias de Lambda con pesos | Por invocación | Inmediata | Dos versiones como máximo |
| Canary de API Gateway | Por petición | Inmediata | Solo REST APIs |
| CloudFront continuous deployment | Por petición o por cabecera | Inmediata | Staging distribution para probar cambios de configuración de la CDN |
| AWS Global Accelerator (traffic dial) | Por endpoint group (Región) | Rápida, sin depender del DNS | Multi-Región; solo afecta a conexiones nuevas |

"Los clientes cachean el DNS y siguen llegando al entorno antiguo" descarta Route 53 y el CNAME swap, y apunta a ALB weighted target groups.

## 3. Amazon ECS

### 3.1 Deployment controllers

| Controller | Estrategias | Quién lo gestiona |
|---|---|---|
| `ECS` | Rolling, blue/green, linear y canary **nativos** | ECS |
| `CODE_DEPLOY` | Blue/green con all-at-once, canary y linear | CodeDeploy |
| `EXTERNAL` | Lo que implemente un tercero, mediante task sets | Herramienta externa |

### 3.2 Rolling update

Dos parámetros controlan el ritmo, ambos como porcentaje de `desiredCount`:

- `minimumHealthyPercent`: tareas que deben seguir en `RUNNING`. Se redondea **hacia arriba**.
- `maximumPercent`: tope de tareas en `RUNNING` o `PENDING`. Se redondea **hacia abajo**.

| desired | min / max | Comportamiento |
|---|---|---|
| 4 | 100 / 200 | Lanza 4 nuevas, después retira 4. Sin pérdida de capacidad |
| 4 | 50 / 100 | Para 2, lanza 2, y repite. Sin capacidad extra, útil en clústeres EC2 llenos |
| 2 | 75 / 100 | Mínimo = 2 (1,5 redondeado) y máximo = 2: **bloqueado** |
| 3 | 100 / 125 | Máximo = 3 (3,75 redondeado): **bloqueado** |
| 1 | 0 / 100 | Para la única tarea y lanza otra: hay downtime |

"El despliegue no avanza y no hay errores en la aplicación" con pocas tareas suele ser este redondeo. En EC2 también puede ser falta de CPU, memoria o puertos en el clúster (`unable to place a task`); la solución es un capacity provider con managed scaling, o reducir `minimumHealthyPercent`.

### 3.3 Deployment circuit breaker

Sin él, un despliegue rolling cuyas tareas nunca arrancan sigue intentándolo indefinidamente. Con él, ECS lo marca como `FAILED` al superar un umbral de tareas fallidas.

```yaml
Service:
  Type: AWS::ECS::Service
  Properties:
    Cluster: !Ref Cluster
    TaskDefinition: !Ref TaskDefinition
    DesiredCount: 6
    HealthCheckGracePeriodSeconds: 60
    DeploymentConfiguration:
      MinimumHealthyPercent: 100
      MaximumPercent: 200
      DeploymentCircuitBreaker:
        Enable: true
        Rollback: true
      Alarms:
        AlarmNames:
          - !Ref Target5xxAlarm
        Enable: true
        Rollback: true
```

- `rollback: true` vuelve al último despliegue en estado `COMPLETED`. Si no hay ninguno (primer despliegue), no hay a dónde volver y el despliegue se detiene.
- El umbral por defecto es proporcional al número de tareas deseadas, con un mínimo de 3 y un máximo de 200 fallos. Estado actual: el umbral es configurable.
- Emite a EventBridge `SERVICE_DEPLOYMENT_FAILED`.

**Circuit breaker frente a alarmas**:

| Mecanismo | Detecta |
|---|---|
| Circuit breaker | Tareas que no arrancan o no pasan el health check |
| CloudWatch alarms | Tareas que arrancan bien pero dan errores o latencia |

Se pueden combinar. Detalle: si una alarma ya está en `ALARM` al empezar, ECS la ignora durante ese despliegue.

### 3.4 Blue/green, linear y canary nativos

Estado actual: ECS incorpora estas estrategias con el controller `ECS`, sin CodeDeploy, y AWS las recomienda para servicios nuevos. Usan **service revisions** en vez de task sets.

```bash
aws ecs update-service \
  --cluster production --service payments \
  --task-definition payments:43 \
  --deployment-configuration '{
    "strategy": "CANARY",
    "canaryConfiguration": {"canaryPercent": 5, "canaryBakeTimeInMinutes": 20},
    "bakeTimeInMinutes": 15,
    "maximumPercent": 200,
    "minimumHealthyPercent": 100,
    "alarms": {"alarmNames": ["payments-errors"], "enable": true, "rollback": true}
  }'
```

| `strategy` | Configuración | Comportamiento |
|---|---|---|
| `ROLLING` | min/max percent | Sustitución de tareas |
| `BLUE_GREEN` | `bakeTimeInMinutes` | 100 % del tráfico de una vez, conservando blue durante el bake time |
| `LINEAR` | `linearConfiguration`: `stepPercent`, `stepBakeTimeInMinutes` | Incrementos iguales |
| `CANARY` | `canaryConfiguration`: `canaryPercent`, `canaryBakeTimeInMinutes` | Un porcentaje y después el resto |

Requisitos con ALB: dos target groups, una production listener rule, una test listener rule opcional y un rol de infraestructura para que ECS cambie los pesos. Se indican en `loadBalancers[].advancedConfiguration` (`alternateTargetGroupArn`, `productionListenerRule`, `testListenerRule`, `roleArn`). También funciona con NLB, Service Connect y VPC Lattice. Un servicio sin gestión de tráfico puede usar blue/green, pero sin desplazamiento gradual.

**Lifecycle stages**, en orden:

```mermaid
flowchart LR
  subgraph P1["1: Escalar"]
    direction TB
    A["RECONCILE_SERVICE<br/>solo si hay más de una<br/>revisión activa"] --> B["PRE_SCALE_UP"] --> C["SCALE_UP"]:::res --> D["POST_SCALE_UP"]
  end
  subgraph P2["2: Tráfico de test"]
    direction TB
    E["TEST_TRAFFIC_SHIFT"] --> F["POST_TEST_TRAFFIC_SHIFT<br/>pruebas contra el<br/>tráfico de test"]:::key
  end
  subgraph P3["3: Producción"]
    direction TB
    G["PRE_PRODUCTION_<br/>TRAFFIC_SHIFT"] --> H["PRODUCTION_<br/>TRAFFIC_SHIFT"] --> I["POST_PRODUCTION_<br/>TRAFFIC_SHIFT"] --> J["BAKE_TIME"]:::res --> K["CLEAN_UP"]:::res
  end
  P1 --> P2 --> P3
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef res stroke-dasharray:5 4
```

Borde discontinuo: etapa sin hook (`SCALE_UP`, `BAKE_TIME`, `CLEAN_UP`).

Hooks:

- **Lambda**: devuelve `hookStatus` con `SUCCEEDED`, `FAILED` o `IN_PROGRESS`. Con `IN_PROGRESS`, ECS vuelve a llamar. A diferencia de CodeDeploy, **no** hay que llamar a ninguna API: basta el valor de retorno.
- **Pause**: detiene el despliegue hasta que alguien llama a `ContinueServiceDeployment`. Sirve como aprobación manual. Tiene timeout de hasta 14 días y una acción por defecto (`ROLLBACK` o `CONTINUE`).

| Aspecto | CodeDeploy (`CODE_DEPLOY`) | ECS nativo (`ECS`) |
|---|---|---|
| Recursos adicionales | Application, deployment group, AppSpec | Ninguno |
| Hooks | En el AppSpec, con `PutLifecycleEventHookExecutionStatus` | En el servicio, con `hookStatus` |
| Pruebas previas | `AfterAllowTestTraffic` | `POST_TEST_TRAFFIC_SHIFT` |
| Unidad | Task set | Service revision |
| Balanceadores | ALB, NLB (solo all-at-once) | ALB, NLB, Service Connect, VPC Lattice |
| Acción de CodePipeline | Amazon ECS (Blue/Green) | Amazon ECS estándar o CloudFormation |

Nota sobre la documentación: una página indica que las alarmas y el circuit breaker solo aplican a rolling, mientras que las páginas de blue/green y el blog oficial muestran alarmas con linear y canary. Para el examen: las alarmas con rollback son válidas en ambos casos; el circuit breaker es la respuesta asociada a **rolling**.

### 3.5 Tags e imágenes

ECS resuelve el tag a un digest al desplegar (`versionConsistency`), de modo que todas las tareas de un despliegue usan la misma imagen. Subir una imagen nueva a `latest` no cambia nada hasta forzar un despliegue con `--force-new-deployment` o registrar otra task definition.

## 4. Amazon EKS

### 4.1 Estrategias de Kubernetes

| Estrategia | Implementación | Notas |
|---|---|---|
| Rolling | `Deployment` con `RollingUpdate` (`maxUnavailable`, `maxSurge`) | Por defecto. Necesita una readiness probe correcta |
| Recreate | `strategy.type: Recreate` | Downtime; evita convivencia de versiones |
| Blue/green | Dos Deployments y cambio del `selector` del Service, o Argo Rollouts | Corte inmediato |
| Canary | Argo Rollouts o Flagger con ALB, o pesos en el Ingress | Kubernetes no lo ofrece de serie con porcentaje de tráfico |

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 6
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0      # nunca por debajo de 6 pods listos
      maxSurge: 2            # hasta 8 durante el despliegue
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: web
          image: 111122223333.dkr.ecr.us-east-1.amazonaws.com/web:3f9c2a1b
          ports:
            - containerPort: 8080
          readinessProbe:       # sin ella, un pod roto recibe tráfico
            httpGet: { path: /healthz, port: 8080 }
            periodSeconds: 5
          lifecycle:
            preStop:            # margen para salir del target group
              exec: { command: ["sleep", "15"] }
```

`kubectl rollout undo deployment/web` revierte a la ReplicaSet anterior. Kubernetes **no revierte solo**: si la readiness probe no pasa, el rollout se queda detenido hasta que alguien (o Helm con `--atomic`, o Argo Rollouts) actúe.

CodeDeploy **no** despliega en EKS. En un pipeline se usa CodeBuild con `kubectl` o `helm`, la acción de despliegue a EKS de CodePipeline, o GitOps.

### 4.2 Helm y GitOps

- **Helm**: `helm upgrade --install --atomic --timeout 5m` instala o actualiza, y revierte si falla. Los charts se pueden guardar como artefactos OCI en ECR.
- **GitOps** (Argo CD, Flux): un controlador en el clúster compara el estado con un repositorio Git y lo reconcilia. El pipeline de CI termina con un commit que cambia el tag de la imagen; no necesita credenciales del clúster. El rollback es un `git revert`, y el drift se corrige solo.

Estado actual: Amazon EKS ofrece Argo CD como **EKS Capability** administrada, que se ejecuta fuera de los nodos del clúster.

"Auditar todo cambio, corregir drift y no dar acceso al clúster desde el sistema de CI" apunta a GitOps.

### 4.3 Actualización de managed node groups

Fases: preparación, scale up, upgrade y scale down.

- `updateConfig.maxUnavailable` (1 por defecto) o `maxUnavailablePercentage` define cuántos nodos se actualizan en paralelo; máximo 100.
- Estrategia **default**: crea nodos nuevos antes de retirar los antiguos. Estrategia **minimal**: retira primero, para cuando no hay capacidad extra (GPU, reservas).
- Los nodos nuevos deben unirse en 15 minutos; si no, `NodeCreationFailure`.
- Los pods deben desalojarse en 15 minutos; si no, **`PodEvictionFailure`**. Causa habitual: un PodDisruptionBudget que no permite ninguna interrupción. Soluciones: ajustar el PDB o el número de réplicas, o usar la opción **force**, que ignora el PDB.

Alternativa de mayor aislamiento: un node group nuevo (blue/green de nodos), `kubectl cordon` y `drain` del antiguo, y después borrarlo.

Orden de actualización del clúster: primero el control plane (una versión menor cada vez), después los add-ons y los nodos.

## 5. AWS Lambda

### 5.1 Versiones y alias

- `$LATEST` es mutable. `publish-version` crea una versión numerada **inmutable** (código y configuración).
- Un **alias** apunta a una versión, o a dos con pesos. Tiene ARN propio: los clientes, event source mappings y permisos deben usar ese ARN.
- Reglas del reparto de tráfico: máximo **dos** versiones, ambas publicadas (no `$LATEST`), con el mismo execution role y la misma configuración de DLQ.

```bash
VERSION=$(aws lambda publish-version --function-name checkout --query Version --output text)

# 5 % a la nueva, 95 % a la actual
aws lambda update-alias --function-name checkout --name live \
  --routing-config "AdditionalVersionWeights={\"$VERSION\"=0.05}"

# Promocionar
aws lambda update-alias --function-name checkout --name live \
  --function-version "$VERSION" --routing-config 'AdditionalVersionWeights={}'
```

- El reparto es probabilístico: con poco tráfico, los porcentajes reales pueden diferir mucho.
- Para saber qué versión respondió: cabecera `x-amz-executed-version` en invocaciones síncronas, y la dimensión `ExecutedVersion` en CloudWatch.
- La provisioned concurrency se asigna a una versión o alias; en un despliegue gradual hay que prever la de la versión nueva.

### 5.2 AWS SAM

SAM crea por ti la versión, el alias, la aplicación de CodeDeploy y el deployment group:

```yaml
Transform: AWS::Serverless-2016-10-31
Resources:
  Checkout:
    Type: AWS::Serverless::Function
    Properties:
      Handler: app.handler
      Runtime: python3.13
      CodeUri: src/
      AutoPublishAlias: live            # publica una versión al cambiar CodeUri
      DeploymentPreference:
        Type: Canary10Percent10Minutes  # sin el prefijo CodeDeployDefault.Lambda
        Alarms:
          - !Ref CheckoutErrors
        Hooks:
          PreTraffic: !Ref PreTrafficCheck
          PostTraffic: !Ref PostTrafficCheck

  PreTrafficCheck:
    Type: AWS::Serverless::Function
    Properties:
      Handler: hooks.pre_traffic
      Runtime: python3.13
      CodeUri: hooks/
      FunctionName: CodeDeployHook_checkoutPreTraffic
      DeploymentPreference:
        Enabled: false                  # el hook no se despliega gradualmente
      Policies:
        - Version: "2012-10-17"
          Statement:
            - Effect: Allow
              Action: codedeploy:PutLifecycleEventHookExecutionStatus
              Resource: "*"
            - Effect: Allow
              Action: lambda:InvokeFunction
              Resource: !Sub "arn:aws:lambda:${AWS::Region}:${AWS::AccountId}:function:*"

  CheckoutErrors:
    Type: AWS::CloudWatch::Alarm
    Properties:
      Namespace: AWS/Lambda
      MetricName: Errors
      Dimensions:
        - { Name: FunctionName, Value: !Ref Checkout }
        - { Name: Resource, Value: !Sub "${Checkout}:live" }
      Statistic: Sum
      Period: 60
      EvaluationPeriods: 2
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      TreatMissingData: notBreaching
```

- El prefijo `CodeDeployHook_` importa: la política administrada del rol que SAM crea para CodeDeploy solo permite invocar funciones con ese prefijo.
- El **primer** despliegue no es gradual: antes debe existir un alias con una versión.
- Por defecto, `AutoPublishAlias` publica una versión nueva solo si cambian el código, `Environment`, `MemorySize` o `SnapStart` en el template. Con `AutoPublishAliasAllProperties: true` lo hace ante cualquier propiedad modificada.
- SAM compara el template sin resolver los intrinsics. Si solo cambia el valor de un parámetro usado con `!Ref`, no se publica versión y el cambio queda en `$LATEST`. La solución es añadir el transform `AWS::LanguageExtensions` antes de `AWS::Serverless-2016-10-31`.
- Un fallo o una alarma provoca que CodeDeploy revierta el alias **y** que CloudFormation revierta el stack.

## 6. AWS Elastic Beanstalk

Estado actual: en 2026 se anunció **Cluster Mode**, que ejecuta entornos sobre EKS; el modo clásico sobre EC2 se llama ahora Standard. Immutable, traffic splitting, rolling with additional batch y saved configurations son del modo Standard. Todo lo que sigue se refiere a él, que es lo que pregunta el examen.

### 6.1 Deployment policies

| Policy | Downtime | Capacidad | Rollback si falla | Dónde se despliega | Coste extra |
|---|---|---|---|---|---|
| **All at once** | **Sí** | 0 durante el cambio | Redesplegar a mano | Instancias existentes | No |
| **Rolling** | No | Reducida en un lote | Redesplegar a mano | Instancias existentes | No |
| **Rolling with additional batch** | No | Completa | Redesplegar a mano | Nuevas (primer lote) y existentes | Un lote |
| **Immutable** | No | Hasta el doble | **Terminar las nuevas** | ASG temporal | Hasta el doble |
| **Traffic splitting** | No | Completa | **Devolver tráfico y terminar las nuevas** | ASG temporal | Hasta el doble |
| **Blue/green** (swap URL) | No | Dos entornos | **Volver a intercambiar** | Entorno nuevo | El doble |

Datos clave:

- All at once es el valor por defecto de la consola y la API. La EB CLI crea entornos escalables con Rolling.
- Los entornos de **una sola instancia** solo admiten All at once e Immutable.
- Traffic splitting exige **Application Load Balancer**.
- Si un rolling falla a medias, **los lotes ya completados se quedan con la versión nueva** y el resto con la antigua. Hay que desplegar una versión correcta. Las instancias que se terminen se sustituyen con la última versión desplegada con éxito.
- Immutable y traffic splitting sustituyen todas las instancias: se pierden los créditos de ráfaga de EC2 acumulados.
- Immutable lanza primero **una** instancia; si pasa los health checks, lanza el resto. Al fallar, los logs de las instancias nuevas quedan una hora en S3.
- Immutable no se puede combinar con ciertos cambios de configuración de recursos en la misma operación: haz dos actualizaciones, o un blue/green.
- Con enhanced health, cada instancia necesita 12 comprobaciones seguidas correctas en 2 minutos (web) o 18 en 3 minutos (worker).

```yaml
# .ebextensions/deploy.config
option_settings:
  aws:elasticbeanstalk:command:
    DeploymentPolicy: TrafficSplitting
    Timeout: "600"
  aws:elasticbeanstalk:trafficsplitting:
    NewVersionPercent: "15"
    EvaluationTime: "10"
```

Las deployment policies afectan a **versiones de la aplicación**. Los cambios de **configuración** que sustituyen instancias (instance type, AMI) siguen otra opción, `aws:autoscaling:updatepolicy:rollingupdate`, con `RollingUpdateType` igual a `Health`, `Time` o `Immutable`.

### 6.2 Blue/green con Swap environment URLs

1. Clonar el entorno (o crear otro, por ejemplo con una plataforma nueva).
2. Desplegar y probar la versión nueva en su propia URL.
3. **Swap environment URLs**: intercambia los CNAME.
4. Mantener el entorno antiguo hasta que expire el TTL de DNS.
5. Terminar el antiguo.

Es **la opción obligada** para cambiar de rama de plataforma mayor (por ejemplo, de una versión de runtime a otra incompatible) sin downtime.

Requisito: la base de datos debe estar **fuera** del entorno.

### 6.3 Base de datos desacoplada

Una base de datos creada dentro del entorno comparte su ciclo de vida: al terminar el entorno se aplica su deletion policy (`Snapshot`, `Delete` o `Retain`).

Para desacoplar una existente:

1. Tomar un snapshot y activar la protección contra borrado.
2. Cambiar la deletion policy a `Retain` y desacoplar la base de datos.
3. Crear el entorno nuevo sin base de datos, con el endpoint en variables de entorno o en Secrets Manager.
4. Ajustar el security group de RDS para admitir al entorno nuevo.
5. Swap de URL y retirada del antiguo.

### 6.4 .ebextensions

Ficheros YAML o JSON con extensión `.config` en el directorio `.ebextensions` de la raíz del bundle. Se procesan por orden alfabético. Las claves se aplican así:

```mermaid
flowchart LR
  subgraph P1["Sistema"]
    direction TB
    A["packages"] --> B["groups"] --> C["users"]
  end
  subgraph P2["Contenido"]
    direction TB
    D["sources"] --> E["files"]
  end
  subgraph P3["Ejecución"]
    direction TB
    F["commands"] --> G["services"] --> H["container_commands"]
  end
  P1 --> P2 --> P3
```

| Clave | Cuándo se ejecuta | Uso |
|---|---|---|
| `option_settings` | Al configurar el entorno | Opciones y variables |
| `Resources` | CloudFormation | Recursos adicionales (SQS, alarmas, DynamoDB) |
| `commands` | **Antes** de extraer la aplicación | Preparar el sistema |
| `container_commands` | **Después** de extraer, **antes** de desplegar; en el directorio de staging, como root | Migraciones, ajustes del código |

```yaml
container_commands:
  01_migrate:
    command: "python manage.py migrate --noinput"
    leader_only: true
  02_static:
    command: "python manage.py collectstatic --noinput"
```

`leader_only: true` ejecuta el comando en **una sola instancia** por despliegue. Es la respuesta a "la migración se ejecuta varias veces, una por instancia". Matices:

- Solo hay líder en la creación del entorno y en los despliegues, no cuando el ASG añade instancias.
- No se puede combinar con `test`: con `leader_only`, `test` no se evalúa.
- `commands` no admite `leader_only`.

### 6.5 Platform hooks

En Amazon Linux 2 y 2023 se prefieren a los scripts dentro de `.ebextensions`:

```text
.platform/
  hooks/
    prebuild/      tras descargar y extraer, antes de construir la aplicación y configurar el proxy
    predeploy/     tras configurar, antes de activar la versión
    postdeploy/    con la aplicación y el proxy ya en marcha
  confighooks/     los mismos subdirectorios, para cambios de configuración
  nginx/conf.d/    fragmentos de configuración de nginx
```

Se ejecutan en orden lexicográfico, como root, y un código de salida distinto de cero hace fallar el despliegue. Los `confighooks` son necesarios porque un cambio de configuración no ejecuta los `hooks` de despliegue.

`Buildfile` sirve para comandos de build y `Procfile` para los procesos de larga duración.

### 6.6 Worker tier

```mermaid
flowchart TB
  W["Web tier"] -->|"SendMessage"| Q[["SQS"]]
  subgraph WK["Cada worker"]
    D["sqsd (daemon)"]:::key -->|"POST http://localhost/"| APP["Aplicación HTTP local"]
  end
  D -->|"poll"| Q
  APP -->|"200 OK"| OK["sqsd borra el mensaje"]:::ok
  APP -->|"otro código"| KO["Reintento tras<br/>ErrorVisibilityTimeout"]:::bad
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

- La aplicación no usa el SDK de SQS: recibe peticiones HTTP.
- Tras `MaxRetries`, el mensaje pasa a la dead-letter queue.
- `cron.yaml` define tareas periódicas. sqsd elige un líder para que cada tarea se encole **una sola vez** aunque haya varias instancias. No funciona con colas FIFO.
- Si el proceso tarda más que `InactivityTimeout` o que el visibility timeout, el mensaje se procesa dos veces.

"Peticiones que tardan minutos y agotan el timeout del ALB" en Beanstalk apunta a mover ese trabajo a un worker tier.

### 6.7 Precedencia, saved configurations y actualizaciones

- Precedencia, de mayor a menor: ajustes aplicados directamente al entorno (consola, CLI, API), **saved configurations**, `.ebextensions` y valores por defecto. Por eso un cambio en `.ebextensions` "no hace efecto" si la opción se fijó antes desde la consola. La EB CLI y la consola aplican además valores recomendados, que hay que quitar para usar ficheros.
- Las **saved configurations** guardan los ajustes de un entorno en S3 como YAML y permiten crear entornos idénticos.
- **Managed platform updates**: actualizan versiones **minor y patch** de la plataforma en una ventana semanal de 2 horas, con immutable updates. No cambian de rama de plataforma. Exigen enhanced health y un service role.
- Conviene una **application version lifecycle policy** para no alcanzar el límite de versiones guardadas.

## 7. EC2 Auto Scaling y CloudFormation

### 7.1 Instance refresh

Sustituye las instancias de un ASG de forma gradual para aplicar una AMI, user data o tipo de instancia nuevos.

| Preferencia | Por defecto | Uso |
|---|---|---|
| `MinHealthyPercentage` | 90 | Capacidad mínima |
| `MaxHealthyPercentage` | 100 | Con más de 100, lanza antes de terminar |
| `InstanceWarmup` | El del grupo | Espera antes de contar la instancia como lista |
| `SkipMatching` | `false` en CLI, `true` en consola | No sustituye instancias que ya coinciden |
| `CheckpointPercentages` y `CheckpointDelay` | Sin checkpoints; retardo de 1 h | Canary: parar en el 10 %, 50 %, 100 % |
| `AutoRollback` | `false` | Volver a la configuración anterior |
| `AlarmSpecification` | Ninguna | Hasta 10 alarmas que hacen fallar el refresh |
| `BakeTime` | Ninguno | Observación al final |

```bash
aws autoscaling start-instance-refresh \
  --auto-scaling-group-name web-asg \
  --desired-configuration '{"LaunchTemplate":{"LaunchTemplateId":"lt-0123456789abcdef0","Version":"12"}}' \
  --preferences '{
    "MinHealthyPercentage": 100,
    "MaxHealthyPercentage": 110,
    "CheckpointPercentages": [10, 50, 100],
    "CheckpointDelay": 900,
    "AutoRollback": true,
    "AlarmSpecification": {"Alarms": ["web-5xx"]}
  }'
```

- El rollback exige una **desired configuration** con una versión **numerada** del launch template: no sirve con `$Latest`, `$Default` ni AMI resuelta desde SSM. Solo es posible mientras el refresh está en curso.
- No arranca si alguna alarma está en `ALARM` o `INSUFFICIENT_DATA`.
- `MaxHealthyPercentage` menos `MinHealthyPercentage` no puede superar 100.
- Skip matching no detecta cambios en el código que descarga el user data.
- Estado actual: existe una estrategia que sustituye solo el volumen raíz, sin cambiar la instancia.

### 7.2 UpdatePolicy de CloudFormation

Cambiar el launch template de un ASG en una plantilla **no** sustituye las instancias existentes si no hay `UpdatePolicy`.

| Policy | Comportamiento | Rollback |
|---|---|---|
| `AutoScalingRollingUpdate` | Por lotes en el mismo ASG. Termina antes de lanzar | El stack vuelve atrás con otro rolling |
| `AutoScalingReplacingUpdate` (`WillReplace: true`) | Crea un ASG nuevo completo y borra el antiguo al acabar | Borra el ASG nuevo: rápido |
| `AutoScalingInstanceRefresh` | Ejecuta un instance refresh (alarmas, checkpoints, lanzar antes de terminar) | Rollback del stack con otro refresh |

```yaml
WebASG:
  Type: AWS::AutoScaling::AutoScalingGroup
  CreationPolicy:
    ResourceSignal: { Count: 4, Timeout: PT15M }
  UpdatePolicy:
    AutoScalingRollingUpdate:
      MinInstancesInService: 4      # MaxSize debe ser mayor que este valor
      MaxBatchSize: 2
      PauseTime: PT15M              # con señales, es el tiempo máximo de espera
      WaitOnResourceSignals: true   # espera a cfn-signal de cada instancia
      SuspendProcesses:
        - HealthCheck
        - ReplaceUnhealthy
        - AZRebalance
        - AlarmNotification
        - ScheduledActions
  Properties:
    MinSize: "4"
    MaxSize: "8"
    VPCZoneIdentifier: !Ref Subnets
    LaunchTemplate:
      LaunchTemplateId: !Ref LaunchTemplate
      Version: !GetAtt LaunchTemplate.LatestVersionNumber
```

- Sin `WaitOnResourceSignals`, CloudFormation solo espera `PauseTime` y da por buena una instancia aunque la aplicación no arranque.
- `AutoScalingRollingUpdate` y `AutoScalingInstanceRefresh` no pueden coexistir en el mismo ASG.
- Con instance refresh no se usa `cfn-signal`; la disponibilidad se controla con health checks, warmup o lifecycle hooks.
- "Immutable con CloudFormation" suele significar `AutoScalingReplacingUpdate`.

### 7.3 Lifecycle hooks y warm pools

- Hook de **lanzamiento** (`Pending:Wait`): esperar a que la aplicación esté lista antes de `InService`.
- Hook de **terminación** (`Terminating:Wait`): subir logs, drenar conexiones.
- **Warm pool**: instancias preinicializadas y paradas, para aplicaciones con arranque lento.

## 8. Amazon API Gateway

**Canary release** (REST APIs) sobre un stage:

- `canarySettings`: `percentTraffic` (0 a 100), el deployment nuevo, stage variables propias y caché propia opcional.
- Logs y métricas separados, en el log group `API-Gateway-Execution-Logs/{api-id}/{stage}/Canary`.
- **Promover** convierte el deployment canary en el del stage; **desactivarlo** devuelve todo el tráfico.

Uso combinado con Lambda: una stage variable indica el alias, de modo que el canary de API Gateway llame a `beta` mientras el resto llama a `live`. Cada alias necesita su propio permiso `lambda:InvokeFunction` para API Gateway.

Cuál elegir: si cambia la **API** (modelos, mapping templates, autorizadores), canary de API Gateway. Si cambia solo el **código de la función**, alias con pesos y CodeDeploy.

Un cambio en la API no llega a los clientes hasta crear un **deployment** hacia el stage. Con CloudFormation, el recurso `AWS::ApiGateway::Deployment` es inmutable y no se regenera solo: hace falta un logical ID nuevo en cada cambio. SAM lo resuelve.

## 9. Feature flags con AWS AppConfig

AppConfig despliega **configuración**, no código:

```mermaid
flowchart TB
  A["Application"] --> E["Environment<br/>(con alarmas)"]
  A --> C["Configuration profile"] --> V["Version"]
  S["Deployment strategy<br/>tipo, growth factor,<br/>duración, bake time"]
  E --> D["Deployment"]:::key
  V --> D
  S --> D
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- **Deployment strategy**: `Linear` o `Exponential`, porcentaje por paso, duración y **bake time**, durante el que se vigilan las alarmas.
- **Validators**: JSON Schema o una función Lambda. Impiden desplegar una configuración inválida.
- **Rollback automático** si una alarma de CloudWatch del environment salta durante el despliegue o el bake time. Requiere un rol que permita leer las alarmas.
- Los clientes leen a través del AppConfig Agent o de la extensión de Lambda, que cachean localmente.

| Necesidad | Servicio |
|---|---|
| Activar una función por porcentaje, con validación y rollback | AppConfig |
| Un valor de configuración simple | SSM Parameter Store |
| Credenciales con rotación | Secrets Manager |

Pista: "sin redesplegar", "desactivar de inmediato", "activar para el 5 % de usuarios". Parameter Store no ofrece despliegue gradual ni rollback por alarmas.

## 10. App Runner

App Runner despliega contenedores o código con rolling interno y balanceo incluido, con despliegue automático al detectar una imagen nueva en ECR.

Estado actual: **cerrado a clientes nuevos desde el 30 de abril de 2026**; AWS recomienda Amazon ECS Express Mode. Si aparece en el examen, será como opción de "mínimo esfuerzo operativo para un contenedor web".

## 11. Patrones de almacenamiento en los despliegues

La guía del examen menciona estrategias de almacenamiento para despliegues.

| Almacenamiento | Encaja cuando | Riesgo en despliegues |
|---|---|---|
| **Amazon S3** | Artefactos, contenido estático, bundles | Al servir estáticos, conserva los de la versión anterior: usa nombres con hash |
| **Amazon EFS** | Contenido compartido entre instancias, tareas o Lambda | Es compartido: blue y green ven los mismos ficheros. Un cambio de contenido afecta a ambos |
| **Amazon EBS** | Datos por instancia, bases de datos autogestionadas | Ligado a una AZ y, en general, a una instancia. Se pierde con la instancia si `DeleteOnTermination` |
| **Instance store** | Caché o datos temporales | Se pierde al parar o terminar |

Patrones:

- **Instancias sin estado**: sesiones en ElastiCache o DynamoDB, ficheros en S3 o EFS. Es el requisito previo de immutable y blue/green.
- **EFS en blue/green**: guardar cada versión en un directorio distinto (`/releases/42`) y montar la ruta que toque, o usar access points diferentes. Así el rollback no depende de restaurar ficheros.
- **EFS y arranque rápido**: con el código en EFS, las instancias nuevas no necesitan despliegue, a cambio de latencia y de un punto compartido.
- **Montaje**: security group con NFS (2049) desde los clientes y un mount target en cada AZ. Un despliegue que falla solo en una AZ sugiere que falta uno.

## 12. Permisos para llegar a los artefactos

| Plataforma | Quién descarga | Permisos |
|---|---|---|
| EC2 con CodeDeploy | Instance profile | `s3:GetObject`, `kms:Decrypt` |
| ECS | Task execution role | Pull de ECR, `logs:*` de escritura, `secretsmanager:GetSecretValue` si aplica |
| EKS | Rol del nodo o Fargate pod execution role | `AmazonEC2ContainerRegistryPullOnly` o equivalente |
| Lambda (zip) | Quien crea o actualiza la función | `s3:GetObject` sobre el zip |
| Lambda (imagen) | Servicio Lambda | Repository policy |
| Beanstalk | Instance profile | `AWSElasticBeanstalkWebTier` / `WorkerTier` |
| CloudFormation | Rol de ejecución o identidad que llama | Lectura de plantillas y artefactos |

En cross-account siempre se cumple la misma fórmula: identidad + política del recurso + clave KMS.

## 13. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la alternativa |
|---|---|---|
| Beanstalk, sin perder capacidad, coste mínimo | Rolling with additional batch | Immutable duplica instancias |
| Beanstalk, rollback rápido sin instancias mezcladas | Immutable | Rolling deja una flota mixta al fallar |
| Beanstalk, probar con el 10 % de usuarios | Traffic splitting (ALB) | Swap URL mueve todo |
| Beanstalk, cambio de plataforma mayor | Blue/green con swap URL | Managed updates no cambia de rama |
| Migración de base de datos una sola vez por despliegue | `container_commands` con `leader_only` | `commands` corre en todas las instancias |
| ECS rolling que no se queda reintentando | Circuit breaker con rollback | Las alarmas no detectan bien tareas que no arrancan |
| ECS, errores de negocio tras desplegar | CloudWatch alarms con rollback | El circuit breaker solo ve el estado de las tareas |
| ECS, blue/green con mínimo esfuerzo | Blue/green nativo | CodeDeploy añade recursos |
| Lambda gradual con rollback y poco código | SAM `DeploymentPreference` con alarmas | Mover pesos con scripts |
| AMI nueva en un ASG, gradual y con alarmas | Instance refresh con rollback | Terminar instancias a mano |
| CloudFormation, ASG nuevo antes de borrar el antiguo | `AutoScalingReplacingUpdate` | Rolling termina antes de lanzar |
| Activar una función sin desplegar | AppConfig | Un canary de código exige despliegue |
| EKS, auditoría en Git y corrección de drift | Argo CD o Flux | `kubectl` desde CI no corrige drift |
| Canary de cambios en la definición de la API | API Gateway canary | El alias de Lambda no versiona la API |
| Clientes que ignoran el TTL | ALB weighted target groups | Route 53 depende del DNS |

## 14. Trampas y distractores típicos

1. Swap URL de Beanstalk es un cambio de **DNS**: no es instantáneo para todos los clientes.
2. "Rolling" en Beanstalk **reduce** capacidad. "With additional batch" no.
3. Traffic splitting con NLB o CLB: no se puede.
4. `leader_only` en `commands`: no existe ahí.
5. Alias de Lambda con pesos hacia `$LATEST` o entre tres versiones: no se puede.
6. Circuit breaker como solución a errores 5xx de una aplicación que arranca bien.
7. Actualizar el launch template y esperar que la flota cambie sola.
8. Rollback automático de instance refresh con `$Latest`.
9. CodeDeploy para EKS.
10. Blue/green sin haber desacoplado RDS del entorno de Beanstalk.
11. Confiar en que un rollback deshaga la migración del esquema.
12. Canary con una alarma cuyo periodo es más largo que el intervalo del canary.
13. Un canary con tráfico mínimo: 10 % de 20 peticiones por hora no da información.

## 15. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| ECS: despliegue parado sin errores de aplicación | Redondeo de min/max percent o falta de capacidad | Ajustar porcentajes; capacity provider |
| ECS: las tareas arrancan y se paran en bucle, `failed ELB health checks` | Arranque lento, ruta o puerto erróneos | `healthCheckGracePeriodSeconds`; corregir health check y SG |
| ECS: `CannotPullContainerError` | Red, permisos o tag inexistente | Revisar endpoints/NAT, execution role y tag |
| ECS: `ResourceInitializationError: unable to pull secrets` | Execution role o ruta a Secrets Manager | Permisos y endpoint o NAT |
| ECS: el circuit breaker no revierte | No hay ningún despliegue `COMPLETED` previo | Corregir y redesplegar |
| Lambda: la versión nueva no recibe tráfico | El cliente invoca `$LATEST` o un ARN sin alias | Invocar el alias |
| API Gateway: 500 tras pasar a un alias | Falta `lambda add-permission` con `--qualifier` | Añadir el permiso al alias |
| SAM: no se inicia un despliegue gradual | No cambió el código, o es el primer despliegue | Verificar que se publica otra versión |
| Beanstalk: el despliegue termina, pero el entorno está en Severe | Falla la aplicación o el health check | `eb logs`, health check URL |
| Beanstalk: `container_commands` falla | Código de salida distinto de 0 | `/var/log/cfn-init-cmd.log` y `eb-engine.log` |
| Beanstalk: `.ebextensions` sin efecto | Opción fijada en la consola con más precedencia | Quitar el ajuste directo |
| Beanstalk: las instancias tienen versiones distintas | Rolling fallido a medias | Desplegar una versión correcta |
| ASG: el refresh no avanza | Instancias no sanas, en standby o protegidas | Revisar health checks y las opciones `StandbyInstances` y `ScaleInProtectedInstances` |
| CloudFormation: `Received 0 SUCCESS signal(s) out of 1` | La instancia no envía `cfn-signal`: error en user data o sin red | `cloud-init-output.log`; NAT o endpoint |
| EKS: `PodEvictionFailure` | PDB demasiado estricto | Ajustar PDB, más réplicas, o force |
| EKS: rollout detenido, `ImagePullBackOff` | Imagen o permisos del nodo | Corregir; `kubectl rollout undo` |
| Errores 502/503 breves en cada despliegue | Conexiones cortadas al retirar destinos | Deregistration delay, gestión de SIGTERM, `preStop` |
| El canary no revierte pese a los errores | Alarma lenta, sin datos o sobre otra dimensión | Periodo corto; dimensión de alias o target group correcta |

Método general:

```mermaid
flowchart TB
  A["¿Qué falló primero?<br/>eventos del servicio, del stack<br/>o del despliegue"]:::key --> B["¿La unidad<br/>arrancó?"]
  B -->|"no"| B1["Imagen, permisos,<br/>red, configuración"]
  B -->|"sí"| C["¿Pasa el<br/>health check?"]
  C -->|"no"| C1["Ruta, puerto, SG,<br/>grace period"]
  C -->|"sí"| D["¿Falla con<br/>tráfico real?"]
  D -->|"sí"| D1["Dependencias, configuración,<br/>versión de datos"]
  D1 --> E["¿El rollback funcionó?<br/>¿Qué queda sin revertir<br/>(esquema, ficheros, colas)?"]
  B1 --> E
  C1 --> E
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

## 16. Laboratorio opcional

Coste: bajo si se borra el mismo día. El primero es casi gratuito; el segundo crea instancias EC2 y un ALB, que se facturan por hora.

**A. Canary de Lambda con rollback**

1. `sam init`, añade `AutoPublishAlias` y `DeploymentPreference: Canary10Percent5Minutes` con la alarma del apartado 5.2.
2. Despliega dos veces: la primera crea el alias; la segunda es gradual.
3. Introduce una excepción en el código, despliega e invoca el alias en bucle.
4. Observa la alarma, el rollback de CodeDeploy y el del stack.

**B. Policies de Elastic Beanstalk**

1. Crea un entorno con ALB y 4 instancias.
2. Despliega con `Rolling`, `RollingWithAdditionalBatch`, `Immutable` y `TrafficSplitting`, observando número de instancias y eventos.
3. Rompe la aplicación y despliega con Rolling y con Immutable. Compara el estado final de la flota.
4. Clona el entorno y haz un swap de URL.

Limpieza: `sam delete`; terminar los dos entornos, borrar la aplicación y sus versiones en S3.

## 17. Repaso rápido

- Rolling reduce capacidad; additional batch la mantiene; immutable y traffic splitting usan un ASG temporal.
- Beanstalk de una instancia: solo All at once e Immutable.
- Traffic splitting: ALB obligatorio.
- `leader_only`: solo en `container_commands`.
- Orden: `commands` antes de extraer, `container_commands` después y antes de desplegar.
- Precedencia en Beanstalk: ajuste directo, saved configuration, `.ebextensions`.
- Managed updates: minor y patch, ventana de 2 horas.
- ECS: mínimo redondea hacia arriba, máximo hacia abajo.
- Circuit breaker: tareas que no arrancan. Alarmas: métricas de la aplicación.
- ECS nativo: `ROLLING`, `BLUE_GREEN`, `LINEAR`, `CANARY`. Pruebas en `POST_TEST_TRAFFIC_SHIFT`.
- Alias de Lambda: dos versiones publicadas como máximo.
- SAM: `AutoPublishAlias` + `DeploymentPreference`; hooks con prefijo `CodeDeployHook_`.
- Instance refresh: 90 % por defecto; rollback con versión numerada.
- `AutoScalingReplacingUpdate` = ASG nuevo; `AutoScalingRollingUpdate` = lotes.
- API Gateway canary: REST, con logs separados.
- AppConfig: validators, bake time y rollback por alarma.
- Managed node groups: 15 minutos para desalojar pods, si no `PodEvictionFailure`.

## 18. Fuentes

Amazon ECS:

- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-ecs.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-alarm-failure.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-blue-green.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/blue-green-deployment-how-it-works.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/blue-green-deployment-implementation.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/canary-deployment.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-linear.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-lifecycle-hooks.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/alb-resources-for-blue-green.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/migrate-codedeploy-to-ecs-bluegreen.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/troubleshooting.html
- https://aws.amazon.com/blogs/containers/migrating-from-aws-codedeploy-to-amazon-ecs-for-blue-green-deployments/
- https://aws.amazon.com/blogs/containers/gradual-deployments-in-amazon-ecs-with-linear-and-canary-strategies/

Amazon EKS:

- https://docs.aws.amazon.com/eks/latest/userguide/managed-node-update-behavior.html
- https://docs.aws.amazon.com/eks/latest/userguide/argocd-comparison.html
- https://aws.amazon.com/blogs/architecture/use-amazon-eks-and-argo-rollouts-for-progressive-delivery/

Lambda, SAM, API Gateway y AppConfig:

- https://docs.aws.amazon.com/lambda/latest/dg/configuring-alias-routing.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/automating-updates-to-serverless-apps.html
- https://docs.aws.amazon.com/apigateway/latest/developerguide/canary-release.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/deploying-feature-flags.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-deployment-strategy.html

Elastic Beanstalk:

- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.deploy-existing-version.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environmentmgmt-updates-immutable.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.CNAMESwap.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.managing.db.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/customize-containers-ec2.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/platforms-linux-extend.hooks.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features-managing-env-tiers.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environment-configuration-savedconfig.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environment-platform-update-managed.html
- https://aws.amazon.com/about-aws/whats-new/2026/09/elastic-beanstalk-cluster-mode/

Auto Scaling, CloudFormation y otros:

- https://docs.aws.amazon.com/autoscaling/ec2/userguide/asg-instance-refresh.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-overview.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-rollback.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/understand-instance-refresh-default-values.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/using-systems-manager-parameters.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatepolicy.html
- https://repost.aws/knowledge-center/auto-scaling-group-rolling-updates
- https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html
- https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoint-groups-traffic-dial.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cloudfront-continuousdeploymentpolicy.html
- https://aws.amazon.com/blogs/devops/blue-green-deployment-with-aws-developer-tools-on-amazon-ec2-using-amazon-efs-to-host-application-source-code/
