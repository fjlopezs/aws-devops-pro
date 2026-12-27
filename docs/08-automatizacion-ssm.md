# Automatización a escala: Systems Manager, Config, Step Functions y Lambda

## 1. Qué cubre del exam guide y por qué importa

Este capítulo corresponde al **task statement 2.3** del dominio 2 (Configuration Management and IaC, 17%): diseñar y construir soluciones automatizadas para tareas complejas y entornos a gran escala.

- **Conocimientos**: servicios de AWS para automatizar tareas y procesos; formas de interactuar con infraestructura definida por software.
- **Skills**: automatizar inventario, configuración y parcheo (Systems Manager, AWS Config); desarrollar automatizaciones con Lambda para escenarios complejos (SDKs, Lambda, Step Functions); mantener el software en un estado deseado (State Manager; el exam guide cita también OpsWorks); mantener el cumplimiento del software (Systems Manager).

Systems Manager aparece además en los dominios 4, 5 y 6: remediación automática, respuesta a eventos y parcheo como control de seguridad. La dificultad no está en saber qué es cada herramienta, sino en **distinguirlas entre sí**: Run Command, State Manager, Automation y Maintenance Windows ejecutan cosas, y las preguntas dependen de cuándo, dónde y con qué garantías.

## 2. Mapa de Systems Manager

| Necesidad | Herramienta |
|---|---|
| Ejecutar un comando una vez en muchas máquinas | **Run Command** |
| Mantener una configuración aplicada de forma continua, también en nodos nuevos | **State Manager** |
| Orquestar pasos contra APIs de AWS (y nodos) | **Automation** |
| Ejecutar tareas disruptivas en una ventana horaria | **Maintenance Windows** |
| Parchear y medir cumplimiento de parches | **Patch Manager** |
| Saber qué software hay instalado | **Inventory** |
| Vista de cumplimiento de parches y associations | **Compliance** |
| Shell sin SSH, bastion ni puertos abiertos | **Session Manager** |
| Configuración y secretos sencillos | **Parameter Store** |
| Instalar y versionar paquetes propios o de terceros | **Distributor** |
| Gestionar incidencias operativas con runbooks | **OpsCenter** |
| Configurar todo lo anterior en una organización | **Quick Setup** / consola unificada |
| Ver y administrar nodos con interfaz gráfica | **Fleet Manager** |

### Estado actual de las herramientas (diciembre de 2026)

| Herramienta | Estado |
|---|---|
| Change Manager | Cerrado a clientes nuevos desde el 7 de noviembre de 2025 |
| Incident Manager | Cerrado a clientes nuevos desde el 7 de noviembre de 2025 |
| Application Manager | Cerrado a clientes nuevos |
| Explorer | El dashboard se retira el 31 de diciembre de 2026; OpsData y resource data sync continúan |
| Advanced-instances tier (nodos híbridos) | Eliminado el 30 de junio de 2026 |
| OpsWorks | Fin de vida; AWS dirige la migración a Systems Manager |
| CloudWatch Events | Renombrado a EventBridge |

El examen puede seguir usando estos nombres. Cuando una pregunta mencione OpsWorks para "estado deseado", el equivalente moderno es State Manager.

## 3. Managed nodes: el requisito de todo lo demás

Un **managed node** es cualquier máquina configurada para Systems Manager: EC2, servidores on-premises, VMs de otras nubes o dispositivos edge. Si una instancia no aparece en Fleet Manager, ninguna herramienta la alcanza.

Tres condiciones, y siempre falla una de ellas:

1. **SSM Agent** instalado y en ejecución. Viene preinstalado en Amazon Linux, muchas AMIs de Ubuntu, Windows Server y macOS de AWS.
2. **Permisos de IAM**: instance profile con `AmazonSSMManagedInstanceCore`, o Default Host Management Configuration.
3. **Conectividad de salida por HTTPS (443)** a los endpoints de Systems Manager. No hace falta **ningún puerto de entrada**, porque el agente inicia la conexión.

```mermaid
flowchart LR
  I["Instancia<br/>(SSM Agent)"]:::key
  I -->|"443"| A["<b>ssm</b>.REGION.amazonaws.com<br/>API, inventario, associations"]
  I -->|"443"| B["<b>ssmmessages</b>.REGION.amazonaws.com<br/>Session Manager, mensajes"]
  I -->|"443"| C["<b>ec2messages</b>.REGION.amazonaws.com<br/>mensajería heredada"]
  I -->|"443"| D["<b>s3</b>.REGION.amazonaws.com<br/>parches, agente, salida"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Todo el tráfico es **saliente** desde la instancia; no hace falta abrir puertos de entrada.

### 3.1 Default Host Management Configuration (DHMC)

Permite gestionar instancias EC2 **sin instance profile**. Se activa **por cuenta y Region** y asigna a la cuenta un rol (`AWSSystemsManagerDefaultEC2InstanceManagementRole`) con la policy `AmazonSSMManagedEC2InstanceDefaultPolicy`.

- Requiere **IMDSv2** y SSM Agent **3.2.582.0** o posterior.
- Si la instancia tiene un instance profile con permisos de Systems Manager, el agente usa primero ese.
- Para toda la organización se activa con Quick Setup.
- Los permisos por defecto cubren lo básico; para enviar logs de sesión a S3 o CloudWatch, por ejemplo, hay que ampliar el rol.

Es la respuesta cuando piden "gestionar todas las instancias, actuales y futuras, sin modificar sus roles".

### 3.2 VPC endpoints para subnets privadas

En una VPC sin salida a internet hacen falta **interface endpoints** con private DNS y un security group que permita 443 desde las instancias:

- `com.amazonaws.REGION.ssm`
- `com.amazonaws.REGION.ssmmessages`
- `com.amazonaws.REGION.ec2messages`
- `com.amazonaws.REGION.logs` si se envían logs a CloudWatch
- `com.amazonaws.REGION.kms` si las sesiones o parámetros usan KMS
- **Gateway endpoint de S3**, imprescindible para Patch Manager, para actualizar el agente y para guardar salidas

> Estado actual: desde la versión 3.3.40.0 el agente prefiere `ssmmessages`, y `ec2messages` solo existe en Regions lanzadas antes de 2024. El examen suele esperar los tres primeros.

El error clásico es crear los tres interface endpoints y olvidar el de S3: Session Manager funciona, pero Patch Manager falla.

### 3.3 Hybrid activations

Para servidores fuera de EC2:

1. Crear un **IAM service role** que confíe en `ssm.amazonaws.com` con `AmazonSSMManagedInstanceCore`.
2. Crear una **activation**: devuelve un activation code y un activation ID, con un límite de registros y una caducidad de hasta 30 días.
3. Instalar el agente y registrarlo. El nodo recibe un ID con prefijo **`mi-`** en lugar de `i-`.

```bash
aws ssm create-activation \
  --default-instance-name onprem-web \
  --iam-role SSMServiceRole \
  --registration-limit 50 \
  --expiration-date 2027-01-15T00:00:00Z \
  --region eu-west-1

# En el servidor
sudo ./ssm-setup-cli -register -activation-code "CODE" -activation-id "ID" -region "eu-west-1"
```

La caducidad afecta a **nuevos registros**, no a los nodos ya registrados.

> Estado actual: antes había un standard tier con un máximo de 1.000 nodos híbridos por cuenta y Region, y un advanced tier de pago que además era necesario para usar Session Manager en ellos. Ese modelo se retiró en junio de 2026. Las preguntas antiguas pueden esperar "activar advanced-instances tier". Desde el 30 de septiembre de 2026, Session Manager y Run Command en nodos híbridos se cobran por uso.

### 3.4 Agente actualizado

La forma estándar es una association de State Manager con `AWS-UpdateSSMAgent`, o la opción de actualización automática en Fleet Manager o Quick Setup.

## 4. Documentos de Systems Manager

Un **SSM document** (JSON o YAML) define lo que se ejecuta.

| Tipo | Schema | Lo usan |
|---|---|---|
| Command | 1.2, 2.0, **2.2** | Run Command, State Manager, Maintenance Windows |
| **Automation** (runbook) | **0.3** | Automation, State Manager, Maintenance Windows, Config, OpsCenter |
| Session | 1.0 | Session Manager |
| Package | propio | Distributor |
| Policy | 2.0 | State Manager |
| Change Calendar | iCalendar | Bloqueo de cambios por calendario |

Command document con precondición por plataforma:

```yaml
schemaVersion: "2.2"
description: Instala y configura el agente de CloudWatch
parameters:
  ConfigParameter:
    type: String
    description: Nombre del parametro con la configuracion
    default: /cloudwatch-agent/linux
mainSteps:
  - name: configureLinux
    action: aws:runShellScript
    precondition:
      StringEquals: [platformType, Linux]
    inputs:
      timeoutSeconds: "300"
      runCommand:
        - "set -euo pipefail"
        - "yum install -y amazon-cloudwatch-agent"
        - "/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s -c ssm:{{ ConfigParameter }}"
```

Un Command document se ejecuta **dentro del nodo**; un runbook de Automation se ejecuta **en el servicio** y llama a APIs. Es la distinción más importante de esta sección.

**Versionado y compartición**: cada actualización crea una versión, y la default version se cambia aparte. Un documento se comparte de forma privada con hasta 1.000 cuentas (20 por llamada a la API) o públicamente. Existe un ajuste por cuenta y Region para **bloquear la compartición pública**. Al usar un documento de otra cuenta se referencia por su ARN completo.

```bash
aws ssm modify-document-permission \
  --name Company-HardenLinux \
  --permission-type Share \
  --account-ids-to-add 444455556666
```

## 5. Run Command

Ejecuta un Command document en uno o muchos nodos, sin SSH y con auditoría en CloudTrail.

```bash
aws ssm send-command \
  --document-name AWS-RunShellScript \
  --targets Key=tag:Role,Values=web Key=tag:Environment,Values=prod \
  --parameters 'commands=["systemctl restart nginx"]' \
  --max-concurrency 10% \
  --max-errors 5% \
  --timeout-seconds 120 \
  --output-s3-bucket-name example-ssm-output \
  --cloud-watch-output-config CloudWatchOutputEnabled=true \
  --notification-config NotificationArn=arn:aws:sns:eu-west-1:111122223333:ops,NotificationEvents=Failed,NotificationType=Command \
  --service-role-arn arn:aws:iam::111122223333:role/SSMNotifications
```

### Targets

- Instance IDs, tags o un resource group.
- Hasta **5 claves con 5 valores** cada una. Claves distintas se combinan con **AND**; valores de la misma clave, con **OR**.

### Rate control

- **`max-concurrency`**: número o porcentaje de nodos simultáneos. Por defecto, 50.
- **`max-errors`**: errores tolerados antes de dejar de enviar. Con `3`, se detiene al recibir el **cuarto** error; con `0`, tras el primero.
- Las invocaciones en curso **terminan**, así que el número real de fallos puede superar el umbral. Para un control exacto, concurrencia 1.

### Salida

La consola y la API truncan la salida a **24.000 caracteres**. Para conservarla completa: S3 o CloudWatch Logs. El nodo necesita permisos para escribir en el destino.

### Exit codes y reinicios

Un script es correcto si devuelve 0. Para reiniciar a mitad de un documento y continuar después, el script devuelve **194** en Linux o **3010** en Windows: el agente reinicia y vuelve a ejecutar el script desde el principio, por lo que este debe ser idempotente.

### Permisos

El usuario necesita `ssm:SendCommand` sobre **dos recursos**: el documento y los nodos. Eso permite limitar por documento y por tag con `ssm:resourceTag/...`. Dar `ssm:SendCommand` con `AWS-RunShellScript` sobre todos los nodos equivale a dar root en ellos.

## 6. State Manager

Una **association** vincula un documento, unos targets y una frecuencia, y mantiene el estado. Se diferencia de Run Command en dos cosas: **se repite** y **se aplica a los nodos nuevos** que coinciden con los targets.

```yaml
Resources:
  CloudWatchAgentAssociation:
    Type: AWS::SSM::Association
    Properties:
      AssociationName: cloudwatch-agent-baseline
      Name: AWS-ConfigureAWSPackage
      Parameters:
        action: ["Install"]
        name: ["AmazonCloudWatchAgent"]
      Targets:
        - Key: tag:Environment
          Values: ["prod"]
      ScheduleExpression: rate(1 day)
      MaxConcurrency: "10%"
      MaxErrors: "5%"
      ComplianceSeverity: HIGH
      OutputLocation:
        S3Location:
          OutputS3BucketName: example-ssm-output
          OutputS3KeyPrefix: associations
```

Comportamiento:

- Se ejecuta **al crearse** y después según la expresión. Con `ApplyOnlyAtCronInterval` solo corre en el horario.
- Un nodo nuevo con el tag correcto recibe la association en cuanto se registra. **Excepción**: si el documento es un **runbook de Automation**, los nodos nuevos no se incorporan de forma automática.
- Registra el resultado como **compliance**.
- Máximo de 20 associations por nodo y 2.000 por cuenta y Region.
- Admite `cron()` y `rate()`, por ejemplo `cron(0 2 ? * TUE#3 *)` para el tercer martes. El offset en días exige `ApplyOnlyAtCronInterval`.

Usos típicos: inventario, actualizar el agente, unir instancias al dominio (`AWS-JoinDirectoryServiceDomain`), aplicar playbooks (`AWS-ApplyAnsiblePlaybooks`), recetas de Chef (`AWS-ApplyChefRecipes`) o configuraciones DSC (`AWS-ApplyDSCMofs`).

**Límite importante**: State Manager corrige la deriva **en la siguiente ejecución**, no en el momento en que ocurre. Para reaccionar al instante a un cambio de un recurso de AWS se usa Config o EventBridge.

### State Manager o Maintenance Windows

| | State Manager | Maintenance Windows |
|---|---|---|
| Objetivo | Estado deseado continuo | Tareas en una ventana acordada |
| Nodos nuevos | Automático | Según el target de la ventana |
| Varias tareas ordenadas | No | Sí, por prioridad |
| Corte por tiempo | No | Duration y cutoff |
| Compliance | Sí | No por sí misma |

## 7. Automation

### 7.1 Conceptos

Un runbook encadena pasos que llaman a APIs de AWS, ejecutan scripts, lanzan comandos en nodos, esperan estados o piden aprobación. AWS mantiene cientos de runbooks (`AWS-RestartEC2Instance`, `AWS-CreateImage`, `AWSSupport-*`).

Acciones principales:

| Acción | Uso |
|---|---|
| `aws:executeAwsApi` | Llamar a cualquier API |
| `aws:waitForAwsResourceProperty` | Esperar hasta que un atributo tenga un valor |
| `aws:assertAwsResourceProperty` | Fallar si un atributo no tiene el valor esperado |
| `aws:executeScript` | Ejecutar Python o PowerShell |
| `aws:runCommand` | Ejecutar un Command document en nodos |
| `aws:branch` | Ramificar por condición |
| `aws:approve` | Pausar hasta que alguien apruebe |
| `aws:invokeLambdaFunction`, `aws:executeStateMachine` | Delegar en Lambda o Step Functions |
| `aws:createImage`, `aws:changeInstanceState`, `aws:createStack` | Operaciones frecuentes |
| `aws:executeAutomation` | Runbook hijo |
| `aws:sleep`, `aws:pause` | Esperas |

Control de flujo por paso: `onFailure` (`Abort`, `Continue` o `step:nombre`), `onCancel`, `nextStep`, `isEnd`, `isCritical`, `maxAttempts` y `timeoutSeconds`. `isCritical: false` permite que un paso falle sin que la automatización termine como fallida.

### 7.2 Runbook completo comentado

```yaml
schemaVersion: "0.3"
description: Aisla una instancia sospechosa, toma snapshots y notifica
assumeRole: "{{ AutomationAssumeRole }}"
parameters:
  InstanceId:
    type: AWS::EC2::Instance::Id
  IsolationSecurityGroupId:
    type: String
  TopicArn:
    type: String
  AutomationAssumeRole:
    type: AWS::IAM::Role::Arn
mainSteps:
  - name: getInstance
    action: aws:executeAwsApi
    inputs:
      Service: ec2
      Api: DescribeInstances
      InstanceIds: ["{{ InstanceId }}"]
    outputs:
      - Name: VpcId
        Selector: "$.Reservations[0].Instances[0].VpcId"
        Type: String

  - name: enableTerminationProtection
    action: aws:executeAwsApi
    inputs:
      Service: ec2
      Api: ModifyInstanceAttribute
      InstanceId: "{{ InstanceId }}"
      DisableApiTermination:
        Value: true

  - name: isolate
    action: aws:executeAwsApi
    onFailure: step:notifyFailure
    inputs:
      Service: ec2
      Api: ModifyInstanceAttribute
      InstanceId: "{{ InstanceId }}"
      Groups: ["{{ IsolationSecurityGroupId }}"]

  - name: snapshotVolumes
    action: aws:executeScript
    timeoutSeconds: 300
    inputs:
      Runtime: python3.11
      Handler: handler
      InputPayload:
        InstanceId: "{{ InstanceId }}"
      Script: |
        import boto3

        def handler(event, context):
            ec2 = boto3.client("ec2")
            instance_id = event["InstanceId"]
            snapshots = ec2.create_snapshots(
                InstanceSpecification={"InstanceId": instance_id},
                Description=f"forensics {instance_id}",
            )["Snapshots"]
            return {"SnapshotIds": [s["SnapshotId"] for s in snapshots]}
    outputs:
      - Name: SnapshotIds
        Selector: "$.Payload.SnapshotIds"
        Type: StringList

  - name: notifySuccess
    action: aws:executeAwsApi
    isEnd: true
    inputs:
      Service: sns
      Api: Publish
      TopicArn: "{{ TopicArn }}"
      Message: "Instancia {{ InstanceId }} aislada en {{ getInstance.VpcId }}"

  - name: notifyFailure
    action: aws:executeAwsApi
    isEnd: true
    inputs:
      Service: sns
      Api: Publish
      TopicArn: "{{ TopicArn }}"
      Message: "No se pudo aislar {{ InstanceId }}"
```

### 7.3 `aws:executeScript`

- Runtimes: Python 3.10, 3.11 y 3.12, y PowerShell 7.4.
- **Máximo de 600 segundos** por paso, con 512 MB de memoria. Para trabajos más largos: `aws:invokeLambdaFunction` (hasta 15 minutos), Step Functions o CodeBuild.
- Los scripts no reintentan solos ante throttling: hay que programarlo.
- Para llamar a APIs, el runbook necesita `assumeRole`.

### 7.4 Contexto de permisos

| Modo | Con qué permisos corre | Cuándo |
|---|---|---|
| Sin `assumeRole` | Los del usuario que lo lanza | Tareas manuales de administradores |
| Con `assumeRole` | Los del rol, que confía en `ssm.amazonaws.com` | **Delegar** a usuarios sin permisos directos; EventBridge, Config, State Manager |

Quien lanza un runbook con rol necesita `iam:PassRole` sobre ese rol. Es el patrón para que operadores ejecuten una tarea concreta **sin** tener permisos sobre los recursos. En contexto de usuario, la ejecución está limitada a 12 horas.

### 7.5 Aprobaciones

`aws:approve` pausa la ejecución y notifica por SNS. Parámetros: `Approvers` (users, roles o ARNs), `MinRequiredApprovals`, `Message` y `NotificationArn`. El nombre del SNS topic debe empezar por `Automation`. El timeout por defecto es de 7 días y el máximo, 30. **No funciona en automatizaciones multi-cuenta o multi-Region.**

```yaml
- name: approveReboot
  action: aws:approve
  timeoutSeconds: 86400
  onFailure: Abort
  inputs:
    NotificationArn: arn:aws:sns:eu-west-1:111122223333:AutomationApprovals
    Message: Aprobar el reinicio de la base de datos
    MinRequiredApprovals: 1
    Approvers:
      - arn:aws:iam::111122223333:role/OpsLead
```

### 7.6 Rate control

Al ejecutar un runbook sobre muchos targets se elige un parámetro que recibe cada recurso:

```bash
aws ssm start-automation-execution \
  --document-name AWS-RestartEC2Instance \
  --targets Key=tag:Role,Values=web \
  --target-parameter-name InstanceId \
  --max-concurrency 10 \
  --max-errors 2
```

Cuotas: 100 automatizaciones concurrentes por cuenta y Region (con concurrencia adaptativa opcional hasta 500), 5.000 en cola y 25 ejecuciones de rate control simultáneas.

### 7.7 Multi-cuenta y multi-Region

```mermaid
flowchart TB
  C["Cuenta central<br/>(management o delegated administrator)<br/>AWS-SystemsManager-<br/>AutomationAdministrationRole"]:::key
  C -->|"sts:AssumeRole"| A["Cuenta A<br/>us-east-1, eu-west-1"]
  C -->|"sts:AssumeRole"| B["Cuenta B<br/>us-east-1, eu-west-1"]
  C -->|"sts:AssumeRole"| O["OU Prod<br/>todas sus cuentas"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

En cada cuenta de destino, el rol que se asume es `AWS-SystemsManager-AutomationExecutionRole`.

Pasos:

1. Crear el rol de administración en la cuenta central.
2. Desplegar el rol de ejecución en **todas** las cuentas de destino con StackSets. Debe tener el mismo nombre en todas.
3. **Compartir el runbook personalizado** con las cuentas de destino, si no es de AWS.
4. Lanzar con `--target-locations`.

```bash
aws ssm start-automation-execution \
  --document-name arn:aws:ssm:eu-west-1:111122223333:document/Company-RotateLogs \
  --parameters AutomationAssumeRole=arn:aws:iam::111122223333:role/AWS-SystemsManager-AutomationAdministrationRole \
  --targets Key=tag:Role,Values=web \
  --target-parameter-name InstanceId \
  --target-locations '[{
      "Accounts": ["ou-ab12-example"],
      "Regions": ["us-east-1", "eu-west-1"],
      "TargetLocationMaxConcurrency": "5",
      "TargetLocationMaxErrors": "1",
      "ExecutionRoleName": "AWS-SystemsManager-AutomationExecutionRole"
  }]'
```

Al apuntar a una OU, las OUs hijas **no** se incluyen salvo que se indique `IncludeChildOrganizationUnits: true`. Por defecto se procesa una combinación de cuenta y Region a la vez y no se tolera ningún error.

Para apuntar a OUs desde una cuenta que no es la management account se registra un delegated administrator para `ssm.amazonaws.com`.

### 7.8 Qué puede lanzar un runbook

Consola, CLI o SDK; **EventBridge** (respuesta a eventos); **AWS Config** (remediación); **State Manager** (programado); **Maintenance Windows**; **OpsCenter** (desde un OpsItem); acciones de alarma vía EventBridge.

## 8. Patch Manager

### 8.1 Piezas

| Pieza | Qué define |
|---|---|
| Patch baseline | Qué parches se aprueban, cuándo y con qué severidad |
| Selección de nodos | Patch policy (Quick Setup) o patch group (tag) |
| Ejecución | `AWS-RunPatchBaseline` (`Scan` o `Install`) |
| Cuándo | Patch policy, maintenance window, State Manager o "Patch now" |
| Resultado | Compliance |

### 8.2 Patch baselines

- AWS ofrece una baseline predefinida por sistema operativo. La mayoría aprueba automáticamente a los **7 días** de la publicación los parches de seguridad de severidad Critical e Important; el detalle varía por sistema. En Debian y Ubuntu se aprueban de inmediato, porque los repositorios no dan fechas fiables.
- Una **custom baseline** define: filtros por producto, clasificación y severidad; **auto-approval** a los N días o hasta una fecha; **approved patches** explícitos; **rejected patches**; severidad de compliance y repositorios alternativos en Linux.
- **Rejected gana** sobre approved y sobre las reglas. Con la acción por defecto, `ALLOW_AS_DEPENDENCY`, un paquete rechazado aún se instala en Linux si otro lo necesita como dependencia; con `BLOCK` no se instala nunca.
- Una baseline por sistema operativo se marca como **default**.

```yaml
Resources:
  LinuxProdBaseline:
    Type: AWS::SSM::PatchBaseline
    Properties:
      Name: al2023-prod
      OperatingSystem: AMAZON_LINUX_2023
      ApprovalRules:
        PatchRules:
          - PatchFilterGroup:
              PatchFilters:
                - Key: CLASSIFICATION
                  Values: ["Security"]
                - Key: SEVERITY
                  Values: ["Critical", "Important"]
            ApproveAfterDays: 7
            ComplianceLevel: CRITICAL
      RejectedPatches: ["kernel-6.1.99*"]
      RejectedPatchesAction: BLOCK
```

El patrón **dev, luego prod** se hace con dos baselines: `ApproveAfterDays: 0` en dev y `7` en prod. Los parches llegan a producción una semana después de probarse.

### 8.3 Patch groups y patch policies

**Patch groups** (clásico): tag `Patch Group` (o `PatchGroup`, sin espacio, si se permite el acceso a tags desde instance metadata) en la instancia, y el valor registrado en una baseline. Reglas: un nodo pertenece a **un** patch group; un patch group se asocia a **una** baseline por sistema operativo; si no hay grupo, se usa la baseline default.

**Patch policies** (recomendado hoy): se crean con **Quick Setup** y cubren varias cuentas, OUs y Regions con un solo documento de configuración. Definen programación de scan e install, baselines por sistema operativo y límites de concurrencia y errores. No usan patch groups.

> Estado actual: la consola no muestra patch groups en las combinaciones de cuenta y Region que no los usaban antes del 22 de diciembre de 2022, cuando salieron las patch policies. El examen puede preguntar por los dos métodos: "single account, tags, maintenance window" sugiere patch groups; "all accounts in the organization, least overhead" sugiere patch policy.

### 8.4 `AWS-RunPatchBaseline`

| Parámetro | Valores |
|---|---|
| `Operation` | `Scan` (solo informa) o `Install` (instala y reinicia si hace falta) |
| `RebootOption` | `RebootIfNeeded` (default) o `NoReboot` |
| `SnapshotId` | GUID que fija el mismo conjunto de parches para todos los nodos |
| `InstallOverrideList` | YAML en S3 con la lista exacta de parches |

Matices:

- **`NoReboot`** deja parches en `INSTALLED_PENDING_REBOOT`, que cuenta como **no conforme** hasta el reinicio.
- **SnapshotId**: si todos los nodos deben recibir exactamente los mismos parches aunque se parcheen en días distintos, comparten snapshot. En una maintenance window se genera solo y **no hay que indicarlo**; fuera de ella se pasa un GUID. Dura hasta 3 días.
- **InstallOverrideList** cambia qué se instala, pero el **compliance se sigue calculando con la baseline**.

Variantes: `AWS-RunPatchBaselineWithHooks` ejecuta documentos **antes de instalar, después de instalar y al salir tras el reinicio**. Sirve para sacar el nodo del balanceador, parar una aplicación y validarla después. `AWS-RunPatchBaselineAssociation` se usa con State Manager.

### 8.5 Estados de compliance

| Estado | Conforme |
|---|---|
| `INSTALLED` | Sí |
| `INSTALLED_OTHER` (instalado, fuera de la baseline) | Sí |
| `INSTALLED_REJECTED` (instalado y presente en la lista de rechazados con acción `BLOCK`) | **No** |
| `NOT_APPLICABLE` (solo Windows Server) | No cuenta como incumplimiento |
| `INSTALLED_PENDING_REBOOT` | **No** |
| `MISSING` | **No** |
| `FAILED` | **No** |

El dato refleja el **último scan**. Si se programan scans con baselines distintas (por ejemplo, Quick Setup y una maintenance window propia), el último sobrescribe al anterior y el resultado parece inestable.

### 8.6 Maintenance Windows

- **Schedule** (cron o rate) con **timezone**, y offset opcional para ejecutar días después de un día concreto, como el Patch Tuesday.
- **Duration**: 1 a 24 horas. **Cutoff**: horas antes del final en las que ya no se **inician** tareas. Lo que está en marcha continúa por defecto.
- **Targets** por tag, ID o resource group.
- **Tipos de tarea**: Run Command, Automation, Lambda y Step Functions.
- **Prioridad**: menor número, antes. Misma prioridad, en paralelo.
- Las tareas necesitan un service role si no se usa el rol vinculado al servicio.

```bash
WINDOW_ID=$(aws ssm create-maintenance-window \
  --name prod-patching \
  --schedule "cron(0 3 ? * SUN#2 *)" \
  --schedule-timezone "Europe/Madrid" \
  --duration 4 --cutoff 1 \
  --no-allow-unassociated-targets \
  --query WindowId --output text)

TARGET_ID=$(aws ssm register-target-with-maintenance-window \
  --window-id "$WINDOW_ID" \
  --resource-type INSTANCE \
  --targets "Key=tag:Patch Group,Values=prod" \
  --query WindowTargetId --output text)

aws ssm register-task-with-maintenance-window \
  --window-id "$WINDOW_ID" \
  --task-type RUN_COMMAND \
  --task-arn AWS-RunPatchBaseline \
  --targets "Key=WindowTargetIds,Values=$TARGET_ID" \
  --max-concurrency 20% --max-errors 5% --priority 1 \
  --task-invocation-parameters \
    '{"RunCommand":{"Parameters":{"Operation":["Install"],"RebootOption":["RebootIfNeeded"]}}}'
```

## 9. Inventory y Compliance

### 9.1 Inventory

Recoge metadatos del nodo (aplicaciones, componentes de AWS, configuración de red, servicios, roles de Windows, archivos y registro, y **custom inventory**) con una association que usa `AWS-GatherSoftwareInventory`. La frecuencia mínima es de 30 minutos. No recoge datos de las aplicaciones, solo metadatos. Los datos se conservan **30 días** desde la última actualización.

### 9.2 Resource data sync, Athena y multi-cuenta

```mermaid
flowchart TB
  A["Cuenta A<br/>eu-west-1"] --> R
  B["Cuenta A<br/>us-east-1"] --> R
  C["Cuenta B<br/>eu-west-1"] --> R
  R["resource data sync"]:::key --> S[("S3 central")] --> G["Glue crawler"] --> T["Athena"] --> Q["Quick"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

El **resource data sync** envía los datos a un bucket S3 central y los mantiene al día. Se crea en cada cuenta y Region, y la bucket policy debe permitir a `ssm.amazonaws.com` escribir. La consola de Inventory tiene una vista detallada que usa Athena y Glue sobre ese bucket. Los datos de un nodo terminado siguen en el bucket, lo que hay que tener en cuenta en las consultas.

Consulta orientativa para localizar una versión vulnerable (los nombres de tabla y columna dependen del crawler):

```sql
SELECT resourceid, accountid, name, version
FROM aws_application
WHERE lower(name) LIKE 'openssl%'
  AND version < '3.0.13';
```

La comparación de versiones como texto es aproximada; en la práctica se normaliza.

**Inventory frente a Config**: Inventory dice qué hay instalado ahora. Para tener **historial de cambios** del software, Config graba el tipo `AWS::SSM::ManagedInstanceInventory`. "¿Cuándo se instaló este paquete?" se responde con Config.

### 9.3 Compliance

Agrega el estado de parches, de associations y de **custom compliance** (`PutComplianceItems`). Se consulta por nodo o por tipo. Emite eventos a EventBridge y puede exportarse con resource data sync. La Config rule `ec2-managedinstance-patch-compliance-status-check` evalúa el cumplimiento de parches, y `ec2-instance-managed-by-systems-manager`, si la instancia está gestionada.

## 10. Session Manager

Shell o túnel sin bastion, sin claves SSH y sin puertos de entrada. El acceso se controla con IAM y cada `StartSession` queda en CloudTrail.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ssm:StartSession",
      "Resource": "arn:aws:ec2:eu-west-1:111122223333:instance/*",
      "Condition": {
        "StringLike": { "ssm:resourceTag/Team": ["payments"] }
      }
    },
    {
      "Effect": "Allow",
      "Action": "ssm:StartSession",
      "Resource": "arn:aws:ssm:eu-west-1:111122223333:document/SSM-SessionManagerRunShell"
    },
    {
      "Effect": "Allow",
      "Action": ["ssm:TerminateSession", "ssm:ResumeSession"],
      "Resource": "arn:aws:ssm:*:*:session/*",
      "Condition": {
        "StringEquals": {
          "ssm:resourceTag/aws:ssmmessages:session-id": "${aws:userid}"
        }
      }
    }
  ]
}
```

- **Logging**: el contenido se envía a **S3** al terminar la sesión o a **CloudWatch Logs**, con opción de streaming. Se configura en las preferencias (`SSM-SessionManagerRunShell`) y el **instance profile** necesita permisos de escritura y, si hay cifrado, de KMS.
- **Port forwarding y SSH sobre Session Manager no registran el contenido**, porque el tráfico va dentro del túnel. Solo queda el evento de CloudTrail. Si el enunciado exige registrar comandos, SSH tunelizado no sirve.
- **KMS** cifra los datos de la sesión además del TLS. Tanto el usuario (`kms:GenerateDataKey`) como la instancia (`kms:Decrypt`) necesitan permisos sobre la key.
- **Idle timeout** de 20 minutos por defecto, configurable de 1 a 60, y duración máxima opcional.
- **Run As** usa un usuario concreto del sistema operativo en Linux en lugar de `ssm-user`.
- El cliente necesita el **Session Manager plugin** para la CLI.

```bash
# Llegar a una base de datos privada a traves de una instancia
aws ssm start-session \
  --target i-0123456789abcdef0 \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters '{"host":["db.example.internal"],"portNumber":["5432"],"localPortNumber":["15432"]}'
```

> Estado actual: la experiencia unificada incluye **just-in-time node access**, que sustituye los permisos permanentes por solicitudes con approval policies (automática, manual o de denegación). Es de pago tras el periodo de prueba.

## 11. Parameter Store

| | Standard | Advanced |
|---|---|---|
| Parámetros por cuenta y Region | 10.000 | 100.000 |
| Tamaño máximo | 4 KB | 8 KB |
| Parameter policies | No | Sí, hasta 10 |
| Compartir entre cuentas con RAM | No | **Sí** |
| Coste | Sin cargo de almacenamiento | De pago |

- Se pasa de standard a advanced, pero **no al revés**. **Intelligent-Tiering** elige el tier según haga falta.
- Tipos: `String`, `StringList` y `SecureString` (KMS). Para leer un `SecureString` hacen falta `ssm:GetParameter` y `kms:Decrypt`. Compartirlo con otra cuenta exige una **customer managed key** cuya key policy lo permita.
- Conserva **100 versiones** y admite labels. Se referencia una versión con `nombre:3` o `nombre:label`.
- Jerarquías: `/app/prod/db/url`, leídas de una vez con `GetParametersByPath` y acotables por IAM según la ruta.
- **Throughput**: 40 TPS compartidos por defecto entre las tres APIs de lectura. El higher throughput, de pago, sube `GetParameter` a 10.000 TPS. Ante `ThrottlingException` en arranques masivos: caché (Lambda extension), `GetParametersByPath` o higher throughput.
- `--data-type aws:ec2:image` valida que el valor sea una AMI existente. La validación es **asíncrona**: `PutParameter` responde bien y el resultado llega por EventBridge.

**Parameter policies** (solo advanced):

```json
[
  { "Type": "Expiration", "Version": "1.0",
    "Attributes": { "Timestamp": "2027-06-30T00:00:00.000Z" } },
  { "Type": "ExpirationNotification", "Version": "1.0",
    "Attributes": { "Before": "15", "Unit": "Days" } },
  { "Type": "NoChangeNotification", "Version": "1.0",
    "Attributes": { "After": "60", "Unit": "Days" } }
]
```

`Expiration` **borra** el parámetro. Las otras dos emiten eventos `Parameter Store Policy Action`. **NoChangeNotification avisa de que no se ha rotado; no rota.** Si piden rotación automática gestionada, la respuesta es Secrets Manager.

## 12. Distributor, OpsCenter y Fleet Manager

**Distributor** empaqueta software (ZIP por plataforma más un manifest) y lo publica como documento de tipo Package, con versiones. Se instala con `AWS-ConfigureAWSPackage`: con Run Command una vez, o con **State Manager** para mantenerlo y cubrir nodos nuevos. Incluye paquetes de AWS y de terceros.

**OpsCenter** agrupa incidencias como **OpsItems**, creados desde alarmas de CloudWatch, reglas de EventBridge, Security Hub CSPM o a mano. Cada OpsItem muestra recursos relacionados, permite lanzar runbooks y evita duplicados con una deduplication string.

**Fleet Manager** es la vista de nodos: sistema de archivos, procesos, usuarios, registro de Windows y RDP desde el navegador, sin abrir puertos.

### Incident Manager y Change Manager

> Estado actual: ambos cerrados a clientes nuevos desde el 7 de noviembre de 2025. Los clientes existentes pueden continuar.

- **Incident Manager**: response plans con contacts, escalation plans, engagement por SMS, voz o correo, runbook automático y análisis posterior. Una alarma o una regla de EventBridge crea el incidente. En una pregunta, "on-call, escalation y runbook automático ante una alarma" apunta aquí.
- **Change Manager**: change templates con aprobaciones, que ejecutan runbooks y respetan **Change Calendar**. En una pregunta, "proceso formal de aprobación de cambios operativos" apunta aquí. Sin él: `aws:approve` en el runbook más una comprobación de calendario con `aws:assertAwsResourceProperty`.

**Change Calendar** define periodos `OPEN` o `CLOSED`. Una automatización consulta `GetCalendarState` y se detiene si está cerrado. State Manager también admite calendarios.

## 13. Quick Setup y la consola unificada

**Quick Setup** despliega configuraciones recomendadas en una cuenta o en **toda la organización**, con CloudFormation por debajo, y repara la deriva de forma periódica. Tipos: host management, DHMC, patch policy, Config recording, conformance packs, Distributor, DevOps Guru, resource scheduler (parar y arrancar instancias por tag), OpsCenter y Resource Explorer.

**Host management** configura en un paso el rol, la actualización del agente cada dos semanas, el inventario cada 30 minutos y el scan diario de parches.

> Estado actual: la **experiencia unificada** (noviembre de 2024) da una vista centralizada de los nodos de toda la organización desde un delegated administrator. Muestra también instancias EC2 **no gestionadas**, diagnostica la causa (permisos, red, endpoints) y ofrece runbooks para corregirla.

## 14. AWS Config para inventario y remediación

Config aporta tres cosas que Systems Manager no da: **historial de configuración** de recursos de AWS, **evaluación** contra reglas y **relaciones** entre recursos. El capítulo de seguridad y cumplimiento lo desarrolla; aquí interesa la automatización.

### 14.1 Del hallazgo a la corrección

```mermaid
flowchart TB
  A["Cambio en un recurso"] --> B["Configuration item"] --> C["La Config rule evalúa"] --> D["NON_COMPLIANT"]:::bad
  D --> E["Remediación<br/>runbook de SSM Automation"]:::ok
  D -->|"Config Rules<br/>Compliance Change"| F["EventBridge"] --> G["Lambda / SNS"]
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

- La acción de remediación de una regla es siempre un **runbook de Systems Manager Automation**. Para usar Lambda, el runbook la invoca con `aws:invokeLambdaFunction`, o se pasa por EventBridge.
- **Manual** o **automática**. La automática necesita `AutomationAssumeRole`.
- `MaximumAutomaticAttempts` (5 por defecto) y `RetryAttemptSeconds` (60 por defecto) definen cuántos intentos caben en qué ventana. Si se agotan, Config crea una **remediation exception** para ese recurso y deja de intentarlo.
- `RESOURCE_ID` pasa al runbook el identificador del recurso no conforme.

### 14.2 Config, EventBridge o State Manager

| Necesidad | Elige |
|---|---|
| Que un security group con 22 abierto se corrija, y ver el historial | Config rule + remediación |
| Reaccionar en segundos a una llamada de API concreta | EventBridge sobre el evento de CloudTrail + Lambda o Automation |
| Que un paquete o servicio **dentro** del sistema operativo esté siempre presente | State Manager |
| Evaluar en periodos regulares algo que no genera cambios | Config rule periódica |

## 15. Step Functions a fondo

### 15.1 Standard y Express

| | Standard | Express |
|---|---|---|
| Duración máxima | **1 año** | **5 minutos** |
| Semántica | Exactly-once | At-least-once (asíncrono); at-most-once (síncrono) |
| Cobro | Por transición de estado | Por ejecuciones, duración y memoria |
| Historial | En el servicio, 90 días; máximo 25.000 eventos | En CloudWatch Logs, si se activa |
| `.sync` y `.waitForTaskToken` | Sí | **No** |
| Distributed Map | Sí | No como padre; sí como ejecuciones hijas |
| Uso | Procesos largos, no idempotentes, aprobaciones | Gran volumen, ingestión de eventos, APIs |

El tipo **no se puede cambiar** después de crear la state machine. Un patrón frecuente es una Standard que lanza Express anidadas para las partes de mucho volumen.

### 15.2 Estados

- **Task**: hace trabajo. **Choice**: ramifica. **Parallel**: ramas fijas simultáneas. **Map**: el mismo flujo para cada elemento. **Wait**, **Pass**, **Succeed** y **Fail**.
- Datos: con JSONPath, `InputPath`, `Parameters`, `ResultSelector`, `ResultPath` y `OutputPath`; con JSONata, `Arguments`, `Assign` y `Output`.
- `ResultPath: "$.error"` en un `Catch` conserva la entrada original junto al error. Sin él, el error **sustituye** a la entrada.
- El payload entre estados está limitado a **256 KiB**: para más, se guarda en S3 y se pasa la referencia.

### 15.3 Integraciones

| Patrón | Sufijo | Comportamiento |
|---|---|---|
| Request response | ninguno | Llama y continúa al recibir la respuesta HTTP |
| Run a job | `.sync` | Espera a que el trabajo termine (CodeBuild, Batch, ECS, Glue, otra state machine...) |
| Callback | `.waitForTaskToken` | Pausa hasta `SendTaskSuccess` o `SendTaskFailure` |

Las **AWS SDK integrations** (`arn:aws:states:::aws-sdk:servicio:accion`) llaman a casi cualquier API sin Lambda. No admiten `.sync`: para esperar se hace un bucle con Wait y Choice, o se usa la integración optimizada si existe.

Fallo típico: usar `startBuild` sin `.sync` y ver que el flujo sigue antes de que acabe el build. Con `.sync`, el rol necesita además permisos de EventBridge (`events:PutRule`, `events:PutTargets`, `events:DescribeRule`) para seguir el trabajo.

### 15.4 Errores: Retry y Catch

```json
{
  "Type": "Task",
  "Resource": "arn:aws:states:::lambda:invoke",
  "Parameters": {
    "FunctionName": "arn:aws:lambda:eu-west-1:111122223333:function:provision:live",
    "Payload.$": "$"
  },
  "TimeoutSeconds": 120,
  "Retry": [
    {
      "ErrorEquals": [
        "Lambda.ServiceException",
        "Lambda.SdkClientException",
        "Lambda.TooManyRequestsException"
      ],
      "IntervalSeconds": 2,
      "MaxAttempts": 6,
      "BackoffRate": 2,
      "MaxDelaySeconds": 60,
      "JitterStrategy": "FULL"
    },
    { "ErrorEquals": ["ValidationError"], "MaxAttempts": 0 }
  ],
  "Catch": [
    {
      "ErrorEquals": ["States.ALL"],
      "ResultPath": "$.error",
      "Next": "Rollback"
    }
  ],
  "Next": "Configure"
}
```

- `Retry` y `Catch` valen en Task, Parallel y Map. Primero se agotan los reintentos y después actúa `Catch`.
- Valores por defecto: `IntervalSeconds` 1, `MaxAttempts` 3, `BackoffRate` 2.0.
- `States.ALL` va solo y en el último lugar. **No captura** `States.DataLimitExceeded` ni `States.Runtime`.
- `States.TaskFailed` abarca cualquier error de tarea excepto `States.Timeout`.
- Cada reintento cuenta como transición facturada en Standard.
- Sin `TimeoutSeconds`, una tarea que no responde puede dejar la ejecución colgada mucho tiempo.
- **Redrive** reanuda una ejecución Standard fallida desde el paso que falló, sin repetir los correctos.
- **Saga**: cada paso que crea algo tiene un `Catch` que lleva a su compensación.

### 15.5 Callback con task token

Para aprobaciones humanas o sistemas externos:

```json
{
  "RequestApproval": {
    "Type": "Task",
    "Resource": "arn:aws:states:::sqs:sendMessage.waitForTaskToken",
    "Parameters": {
      "QueueUrl": "https://sqs.eu-west-1.amazonaws.com/111122223333/approvals",
      "MessageBody": {
        "change.$": "$.change",
        "taskToken.$": "$$.Task.Token"
      }
    },
    "HeartbeatSeconds": 3600,
    "TimeoutSeconds": 604800,
    "Catch": [
      { "ErrorEquals": ["States.Timeout", "States.HeartbeatTimeout"], "Next": "Expired" }
    ],
    "Next": "Apply"
  }
}
```

El sistema externo llama a `SendTaskSuccess --task-token`, y a `SendTaskHeartbeat` si el trabajo es largo. Durante la espera no se paga cómputo, solo la transición. Solo funciona en Standard.

### 15.6 Map: inline y distributed

| | Inline | Distributed |
|---|---|---|
| Concurrencia | Hasta 40 | Hasta **10.000** ejecuciones hijas |
| Entrada | Array en el estado (256 KiB) | Array, JSON, CSV o listado de objetos en **S3** |
| Historial | En la ejecución padre | Cada hija tiene el suyo |

Distributed Map se elige con conjuntos de datos grandes, más de 40 iteraciones paralelas o riesgo de pasar de 25.000 eventos.

```json
{
  "Type": "Map",
  "ItemProcessor": {
    "ProcessorConfig": { "Mode": "DISTRIBUTED", "ExecutionType": "EXPRESS" },
    "StartAt": "TagResource",
    "States": {
      "TagResource": {
        "Type": "Task",
        "Resource": "arn:aws:states:::lambda:invoke",
        "Parameters": {
          "FunctionName": "tag-resource",
          "Payload.$": "$"
        },
        "End": true
      }
    }
  },
  "ItemReader": {
    "Resource": "arn:aws:states:::s3:getObject",
    "ReaderConfig": { "InputType": "CSV", "CSVHeaderLocation": "FIRST_ROW" },
    "Parameters": { "Bucket": "example-inventory", "Key": "resources.csv" }
  },
  "ItemBatcher": { "MaxItemsPerBatch": 100 },
  "MaxConcurrency": 200,
  "ToleratedFailurePercentage": 5,
  "ResultWriter": {
    "Resource": "arn:aws:states:::s3:putObject",
    "Parameters": { "Bucket": "example-results", "Prefix": "tagging" }
  },
  "End": true
}
```

El rol necesita `states:StartExecution` sobre la propia state machine. Limita `MaxConcurrency` para no saturar los servicios de destino.

### 15.7 Versiones, aliases y cross-account

- Una **version** es inmutable. Un **alias** apunta a una o dos versiones con pesos, lo que permite despliegues canary o lineales. En CloudFormation, `AWS::StepFunctions::StateMachineAlias` con `DeploymentPreference` (`LINEAR`, `CANARY`, `ALL_AT_ONCE`) y alarmas para revertir.
- Los disparadores deben invocar el **ARN del alias**, no el de la state machine.
- **Cross-account**: campo `Credentials` con `RoleArn` en el Task. Step Functions asume ese rol en la otra cuenta. No permite llamar a recursos de otra Region de forma directa.

```json
{
  "Type": "Task",
  "Resource": "arn:aws:states:::aws-sdk:ec2:describeInstances",
  "Credentials": { "RoleArn.$": "States.Format('arn:aws:iam::{}:role/automation-target', $.accountId)" },
  "End": true
}
```

## 16. Lambda para automatización

### 16.1 Código que aguanta en producción

```python
import os

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

# Los clientes se crean fuera del handler para reutilizarlos entre invocaciones
CONFIG = Config(retries={"mode": "adaptive", "max_attempts": 8})
STS = boto3.client("sts", config=CONFIG)
DDB = boto3.client("dynamodb", config=CONFIG)


def session_for(account_id: str) -> boto3.Session:
    creds = STS.assume_role(
        RoleArn=f"arn:aws:iam::{account_id}:role/automation-target",
        RoleSessionName="tag-enforcer",
    )["Credentials"]
    return boto3.Session(
        aws_access_key_id=creds["AccessKeyId"],
        aws_secret_access_key=creds["SecretAccessKey"],
        aws_session_token=creds["SessionToken"],
    )


def already_processed(event_id: str) -> bool:
    """La escritura condicional hace idempotente la funcion."""
    try:
        DDB.put_item(
            TableName=os.environ["IDEMPOTENCY_TABLE"],
            Item={"id": {"S": event_id}},
            ConditionExpression="attribute_not_exists(id)",
        )
        return False
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return True
        raise


def handler(event, context):
    if already_processed(event["id"]):
        return {"skipped": True}

    ec2 = session_for(event["account"]).client("ec2", config=CONFIG)
    untagged = []
    # Sin paginador solo se veria la primera pagina de resultados
    for page in ec2.get_paginator("describe_instances").paginate():
        for reservation in page["Reservations"]:
            for instance in reservation["Instances"]:
                keys = {t["Key"] for t in instance.get("Tags", [])}
                if "CostCenter" not in keys:
                    untagged.append(instance["InstanceId"])

    # create_tags admite un numero limitado de recursos por llamada
    for i in range(0, len(untagged), 100):
        ec2.create_tags(
            Resources=untagged[i : i + 100],
            Tags=[{"Key": "CostCenter", "Value": "unassigned"}],
        )
    return {"tagged": len(untagged)}
```

Cuatro ideas del ejemplo que se preguntan:

- **Paginación**: las APIs `List*` y `Describe*` devuelven resultados parciales. "La función solo procesa parte de los recursos" suele ser falta de paginación.
- **Reintentos con backoff**: los SDK reintentan; los modos `standard` y `adaptive` se comportan mejor ante throttling que el `legacy`.
- **Idempotencia**: EventBridge, SQS standard y la invocación asíncrona entregan **al menos una vez**.
- **Cross-account**: STS con un rol en cada cuenta.

El ejemplo registra el evento antes de trabajar. Si el trabajo falla después, el reintento se saltaría. En producción se guarda un estado (`IN_PROGRESS`, `COMPLETED`) con caducidad, que es lo que hace el módulo de idempotencia de Powertools for AWS Lambda.

### 16.2 Invocación asíncrona

- EventBridge, SNS y S3 invocan de forma **asíncrona**. Lambda encola el evento y responde 202.
- **Errores de la función**: 2 reintentos por defecto (configurable de 0 a 2).
- **Throttling y errores del sistema**: reintenta hasta **6 horas** (configurable de 60 a 21.600 segundos).
- Agotados los intentos, el evento se **descarta** si no hay DLQ ni destination.

| | Dead-letter queue | Destinations |
|---|---|---|
| Cuándo | Solo fallo | Éxito y fallo, por separado |
| Contenido | El evento original | Evento, respuesta, error, número de intentos |
| Destinos | SQS, SNS | SQS, SNS, Lambda, EventBridge; **S3 solo para fallo** |

AWS recomienda destinations. **No confundas** la DLQ de la función con la de la cola SQS: cuando Lambda **consume de SQS**, la DLQ se configura en la **cola de origen** con una redrive policy, porque esa invocación no es asíncrona.

### 16.3 Concurrencia

- 1.000 ejecuciones concurrentes por cuenta y Region por defecto, ampliable. Siempre quedan 100 sin reservar.
- **Reserved concurrency**: garantiza y a la vez **limita** una función. Sirve para proteger una base de datos. Con valor 0, la función se detiene.
- **Provisioned concurrency**: entornos ya inicializados, sin cold start. De pago.
- Cada función escala hasta 1.000 entornos nuevos cada 10 segundos.

### 16.4 Límite de 15 minutos

900 segundos como máximo. Para más: Step Functions con varios pasos, CodeBuild, ECS, Batch, Automation o durable functions.

### 16.5 Lambda durable functions

> Novedad: las **durable functions** guardan checkpoints del progreso y, tras una espera o un fallo, **reejecutan** el handler saltando los pasos completados. Una ejecución dura hasta **1 año**, sin pagar cómputo durante las esperas.

Restricciones: el código entre pasos debe ser **determinista**, la configuración durable solo se activa **al crear** la función, se invoca con un **ARN cualificado** (versión o alias) y el rol necesita permisos de checkpoint (`AWSLambdaBasicDurableExecutionRolePolicy`).

| Elige durable functions | Elige Step Functions |
|---|---|
| La lógica vive sobre todo en Lambda | Se orquestan muchos servicios de AWS |
| El equipo prefiere código y pruebas unitarias | Se necesita ver el flujo de forma gráfica |
| Transacciones y estado de aplicación | Procesos entre equipos, integraciones nativas |

## 17. EventBridge Scheduler

Servicio de programación independiente de las event bus rules.

| | EventBridge Scheduler | Scheduled rules |
|---|---|---|
| Cuota | 1 millón de schedules por cuenta y Region | 300 reglas por bus |
| Zona horaria | Sí, con cambio de hora | Solo UTC |
| Una sola vez | `at(...)` | No |
| Ventana flexible | Sí | No |
| Targets | Más de 270 servicios con universal targets | Conjunto limitado |
| Reintentos | Hasta 24 horas y 185 intentos, DLQ opcional | Hasta 24 horas y 185 intentos |

```bash
aws scheduler create-schedule \
  --name stop-dev-instances \
  --schedule-expression "cron(0 20 ? * MON-FRI *)" \
  --schedule-expression-timezone "America/Mexico_City" \
  --flexible-time-window Mode=FLEXIBLE,MaximumWindowInMinutes=15 \
  --target '{
    "Arn": "arn:aws:scheduler:::aws-sdk:ec2:stopInstances",
    "RoleArn": "arn:aws:iam::111122223333:role/scheduler-ec2",
    "Input": "{\"InstanceIds\":[\"i-0123456789abcdef0\"]}",
    "DeadLetterConfig": { "Arn": "arn:aws:sqs:eu-west-1:111122223333:scheduler-dlq" }
  }'
```

La entrega es at-least-once y la precisión, de un minuto. Sin DLQ, un evento que agota sus reintentos se pierde.

## 18. Compute Optimizer y Trusted Advisor

**Compute Optimizer** analiza métricas y recomienda tamaños para EC2, Auto Scaling groups, EBS, Lambda, ECS en Fargate y RDS, entre otros. Usa 14 días de historial; las **enhanced infrastructure metrics**, de pago, lo amplían a 93. Para tener en cuenta la **memoria** de EC2 hace falta el CloudWatch agent. Admite organización y delegated administrator.

> Estado actual: incluye automatización de algunas recomendaciones de EBS, como borrar volúmenes sin adjuntar (con snapshot previo) y actualizar el tipo de volumen, con reglas a nivel de organización.

**Trusted Advisor** revisa coste, rendimiento, seguridad, tolerancia a fallos, límites de servicio y excelencia operativa.

- Con los planes básicos solo hay un subconjunto de checks de seguridad y los de límites de servicio. El conjunto completo y la API requieren **Business Support+** o superior (antes, Business o Enterprise).
- La API de Support usa **us-east-1**.
- Los cambios de estado de un check llegan a EventBridge, lo que permite automatizar la respuesta.

| Pregunta | Herramienta |
|---|---|
| "Tamaño óptimo de instancias según uso" | Compute Optimizer |
| "Aviso al acercarse a cuotas en muchos servicios" | Trusted Advisor o alarmas de Service Quotas |
| "Evaluar la configuración con reglas propias" | Config |

## 19. Parcheo: mutable frente a inmutable

| | Mutable (Patch Manager) | Inmutable (golden AMI) |
|---|---|---|
| Qué cambia | El servidor en ejecución | Se sustituye el servidor |
| Adecuado para | Servidores con estado, on-premises, licencias por host | Auto Scaling groups, flotas sin estado |
| Deriva | Se acumula y hay que medirla | Desaparece con cada reemplazo |
| Rollback | Difícil | Volver a la AMI anterior |
| Riesgo típico | Un nodo nuevo del ASG nace **sin parchear** desde la AMI antigua | Pipeline más largo |

El último punto es una pregunta habitual: Patch Manager parchea las instancias de un ASG, pero el siguiente scale-out las lanza con la AMI vieja. La solución es actualizar la AMI, no parchear más a menudo.

### Pipeline de golden AMI

```mermaid
flowchart TB
  subgraph IB["EC2 Image Builder (schedule o cambio de componente)"]
    A["Parent image + componentes de build<br/>parches, agentes, hardening"] --> B["Componentes de test +<br/>escaneo con Inspector"] --> C["Distribución: copia a Regions y cuentas,<br/>cifrado con KMS, permisos de lanzamiento"]
  end
  C --> P["Parameter Store<br/>/golden/al2023/latest<br/>data type aws:ec2:image"]:::key
  L["Launch template con ImageId =<br/>resolve:ssm:/golden/al2023/latest"] -->|"lee"| P
  P -->|"EventBridge:<br/>Parameter Store Change"| R["Auto Scaling instance refresh<br/>MinHealthyPercentage, checkpoints,<br/>auto rollback"]
  R -->|"usa"| L
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- **EC2 Image Builder** es la opción gestionada. Alternativa: runbooks como `AWS-UpdateLinuxAmi` o `AWS-CreateImage`.
- El launch template que usa `resolve:ssm:` toma el valor **al lanzar cada instancia**, pero las existentes **no se reemplazan solas**: hace falta un instance refresh.
- Para compartir una AMI cifrada entre cuentas se necesita una **customer managed key** con permisos para la cuenta de destino. Con la key por defecto de EBS no se puede.
- Config `approved-amis-by-id` o `approved-amis-by-tag` detecta instancias con AMIs no aprobadas; **Allowed AMIs** en una EC2 policy de Organizations lo impide.

## 20. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la alternativa |
|---|---|---|
| Ejecutar un script una vez en 500 instancias, por lotes | Run Command con `max-concurrency` y `max-errors` | State Manager es para estado continuo |
| El agente debe estar en todas las instancias, también en las que se creen | State Manager | Run Command solo alcanza a las que existen |
| Parchear los domingos de 2 a 6, sin empezar nada en la última hora | Maintenance window con cutoff de 1 hora | State Manager admite `Duration`, que cancela lo que siga en curso, pero no un cutoff que impida empezar tareas |
| Parchear toda la organización con una sola configuración | Patch policy de Quick Setup | Patch groups exigen configurar cada cuenta |
| Sacar el nodo del ALB, parchear y devolverlo | `AWS-RunPatchBaselineWithHooks` o un runbook | `AWS-RunPatchBaseline` no tiene hooks |
| Operadores que ejecutan una tarea sin permisos directos | Runbook de Automation con `assumeRole` | Dar permisos de EC2 incumple least privilege |
| Runbook en 40 cuentas y 3 Regions | Automation con `TargetLocations` | Una Lambda propia hay que mantenerla |
| Sin puertos abiertos, sin bastion, con auditoría de comandos | Session Manager con logs a S3 o CloudWatch Logs | SSH sobre Session Manager no registra comandos |
| Acceso a una base de datos privada desde un portátil | Port forwarding a remote host | Un bastion exige puertos y claves |
| Rotación automática de credenciales de RDS | Secrets Manager | Parameter Store no rota |
| Configuración no secreta con jerarquía y bajo coste | Parameter Store standard | Secrets Manager cobra por secreto |
| Qué versión de un paquete hay en 30 cuentas, con SQL | Inventory + resource data sync + Athena | Config no está pensado para esa consulta |
| Cuándo cambió el software instalado | Config sobre el inventario de managed instances | Inventory solo guarda el estado actual |
| Proceso de 3 días con aprobación humana | Step Functions Standard con task token | Express dura 5 minutos |
| 100.000 eventos por segundo, cortos e idempotentes | Step Functions Express | Standard cobra por transición |
| Procesar millones de objetos de S3 en paralelo | Distributed Map | Inline llega a 40 iteraciones |
| Esperar a que acabe CodeBuild | `.sync` | Request response sigue sin esperar |
| Conservar eventos fallidos con el detalle del error | Lambda destination on-failure | La DLQ solo guarda el evento |
| Tarea única dentro de 30 días, en hora local | EventBridge Scheduler | Las reglas no tienen ejecución única ni zona horaria |
| Instancias de un ASG siempre parcheadas | Golden AMI + instance refresh | Parchear en caliente no cubre las nuevas |

## 21. Trampas típicas

1. **"La instancia no aparece en Systems Manager, hay que abrir el puerto 22"**: nunca hacen falta puertos de entrada.
2. **Interface endpoints sin el gateway de S3**: Session Manager va, Patch Manager no.
3. **State Manager con runbooks de Automation** y nodos nuevos: no se incorporan solos.
4. **Umbral de errores como tope exacto**: las ejecuciones en curso terminan.
5. **`aws:approve` en ejecuciones multi-cuenta**: no está soportado.
6. **`NoReboot`** y luego sorpresa porque el nodo no es conforme.
7. **Cambiar `InstallOverrideList` para arreglar el compliance**: el compliance usa la baseline.
8. **`SnapshotId` en una maintenance window**: no se indica.
9. **`aws:executeScript` para tareas de más de 10 minutos**: no llega.
10. **Olvidar compartir el runbook** con las cuentas de destino.
11. **`NoChangeNotification` como rotación**: solo avisa.
12. **`SecureString` compartido con la key `aws/ssm`**: no funciona entre cuentas.
13. **Express con `.sync` o `.waitForTaskToken`**: no soportado.
14. **`States.ALL` captura todo**: no `DataLimitExceeded` ni `Runtime`.
15. **DLQ en la función Lambda para un origen SQS**: va en la cola.
16. **Reserved concurrency para eliminar cold starts**: eso es provisioned concurrency.
17. **Actualizar el parámetro de la AMI y esperar que cambien las instancias**: falta el instance refresh.
18. **Config aplica la remediación con Lambda directamente**: es con un runbook de Automation.

## 22. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| Instancia ausente en Fleet Manager | Agente parado, sin permisos o sin salida a los endpoints | `AWSSupport-TroubleshootManagedInstance`, `ssm-cli get-diagnostics` o el diagnóstico de la consola unificada |
| Ausente aunque el rol es correcto | Rol añadido tras el arranque y agente sin refrescar | Reiniciar el agente o esperar |
| DHMC activo pero la instancia no se registra | IMDSv1, agente antiguo o instance profile con permisos parciales | Exigir IMDSv2, actualizar el agente, revisar el perfil |
| Run Command en `Delivery Timed Out` | Nodo apagado o agente sin conexión | Comprobar `PingStatus` en `describe-instance-information` |
| Salida de comando cortada | Límite de 24.000 caracteres | Enviar a S3 o CloudWatch Logs |
| Patch Manager falla en subnet privada | Sin ruta a S3 o a los repositorios | Gateway endpoint de S3; repositorio alternativo o proxy |
| Nodo no conforme tras instalar | `INSTALLED_PENDING_REBOOT` | Reiniciar y repetir el scan |
| El compliance oscila | Dos scans con baselines distintas | Dejar un solo mecanismo |
| Sesión termina con error de handshake de KMS | Falta `kms:Decrypt` en la instancia o no hay ruta a KMS | Añadir permisos y endpoint `kms` |
| No hay logs de sesión | El instance profile no puede escribir en S3 o CloudWatch, o la sesión es de port forwarding | Añadir permisos; usar una sesión de shell |
| Automation multi-cuenta: `AccessDenied` | Falta el rol de ejecución o su trust policy | Desplegarlo con StackSets con el nombre exacto |
| Automation multi-cuenta: documento no encontrado | Runbook personalizado sin compartir | Compartirlo y usar el ARN |
| Config no vuelve a remediar un recurso | Existe una remediation exception | Corregir la causa y borrar la excepción |
| La ejecución de Step Functions falla con 25.000 eventos | Límite de historial | Distributed Map o state machines anidadas |
| Una tarea `.sync` tarda en darse por terminada, o falla por permisos | Faltan permisos de EventBridge en el rol (Step Functions recurre a polling, con retraso) o los de `Describe`/`Get` del servicio | Añadir `events:PutRule`, `PutTargets` y `DescribeRule` |
| Lambda procesa duplicados | Entrega at-least-once | Idempotencia con escritura condicional |
| `ThrottlingException` en `GetParameter` | 40 TPS compartidos | Caché, `GetParametersByPath` o higher throughput |

## 23. Laboratorio opcional

Usa una cuenta de pruebas. Coste bajo, pero no nulo: dos instancias pequeñas, volúmenes y, si los creas, interface endpoints, que se cobran por hora.

1. Activar DHMC en una Region y lanzar una instancia Amazon Linux 2023 **sin** instance profile, con tag `Environment=lab`. Comprobar que aparece en Fleet Manager.
2. Abrir una sesión con Session Manager. Verificar que el security group no tiene reglas de entrada.
3. Lanzar `AWS-RunShellScript` con Run Command sobre el tag, con `--max-concurrency 1`.
4. Crear una association que instale el CloudWatch agent en `Environment=lab`. Lanzar una **segunda** instancia con el mismo tag y observar que lo recibe sola.
5. Crear una patch baseline propia y ejecutar `AWS-RunPatchBaseline` con `Scan`. Revisar Compliance. Repetir con `Install` y `NoReboot`, y observar `INSTALLED_PENDING_REBOOT`.
6. Escribir un runbook con `aws:approve` y un paso que pare la instancia. Aprobarlo.
7. Activar la Config rule `s3-bucket-versioning-enabled` con remediación `AWS-ConfigureS3BucketVersioning` y crear un bucket sin versioning.
8. Crear una state machine Standard con `.waitForTaskToken` y completarla desde la CLI con `send-task-success`.

Limpieza: borrar associations, runbook, baseline, regla de Config, buckets y state machine; terminar las instancias; eliminar endpoints; desactivar DHMC y Config si no se usaban.

## 24. Repaso rápido

- Managed node = agente + permisos + 443 de salida. Ningún puerto de entrada.
- DHMC: por cuenta y Region, IMDSv2, agente 3.2.582.0 o posterior.
- Endpoints: `ssm`, `ssmmessages`, `ec2messages` y S3 gateway; `kms` y `logs` si se usan.
- Nodos híbridos: activation code + ID, prefijo `mi-`.
- Command document 2.2; runbook 0.3.
- Run Command: 50 de concurrencia por defecto, 5 claves por 5 valores, salida de 24.000 caracteres.
- Exit code 194 (Linux) y 3010 (Windows) para reiniciar y continuar.
- State Manager = continuo y nodos nuevos, salvo con runbooks.
- `aws:executeScript`: 600 segundos. `aws:approve`: 7 días por defecto, 30 como máximo, no multi-cuenta.
- Multi-cuenta: AdministrationRole en la central y ExecutionRole en cada destino.
- Patch: `Scan` o `Install`; rejected gana; compliance según la baseline y el último scan.
- Maintenance window: 1 a 24 horas; cutoff impide **iniciar** tareas.
- Inventory: 30 días; historial largo con Config o S3.
- Session Manager: port forwarding y SSH no registran contenido.
- Parameter Store: 4 KB y 10.000 (standard); 8 KB y 100.000 (advanced). RAM solo advanced. No hay rotación.
- Config remedia con runbooks de Automation.
- Standard: 1 año, exactly-once. Express: 5 minutos, sin `.sync` ni callback.
- Distributed Map: 10.000 en paralelo, entrada desde S3.
- Lambda asíncrona: 2 reintentos por error, hasta 6 horas por throttling.
- Destinations dan más contexto que una DLQ. S3 solo en fallo.
- EventBridge Scheduler: zonas horarias, one-time, 1 millón de schedules.
- ASG: golden AMI + `resolve:ssm` + instance refresh.
- Change Manager e Incident Manager: cerrados a clientes nuevos.

## 25. Fuentes

- https://docs.aws.amazon.com/systems-manager/latest/userguide/what-is-systems-manager.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-instance-permissions.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/fleet-manager-default-host-management-configuration.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-setting-up-messageAPIs.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/activations.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/documents-ssm-sharing.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/send-commands-multiple.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/send-commands-reboot.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/state-manager-associations-creating.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-state-manager-targets-and-rate-controls.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-multiple-accounts-regions.html
- https://docs.aws.amazon.com/systems-manager/latest/APIReference/API_TargetLocation.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-scale-controls.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-branch-condition.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-action-approve.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-action-executeScript.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-policies.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-aws-runpatchbaseline.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-aws-runpatchbaselinewithhooks.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-predefined-and-custom-patch-baselines.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-compliance-states.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/maintenance-windows-schedule-options.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/inventory-create-resource-data-sync.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-inventory-query.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/getting-started-restrict-access-examples.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-logging.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/session-preferences-enable-encryption.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-just-in-time-node-access.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-shared-parameters.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/reference-eventbridge-events.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/distributor-working-with-packages-deploy.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/quick-setup-config-types.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/change-manager-availability-change.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/application-manager-availability-change.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/changes-to-explorer.html
- https://docs.aws.amazon.com/general/latest/gr/ssm.html
- https://aws.amazon.com/blogs/mt/migrate-your-aws-opsworks-stacks-to-aws-systems-manager/
- https://docs.aws.amazon.com/config/latest/APIReference/API_PutRemediationExceptions.html
- https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html
- https://docs.aws.amazon.com/step-functions/latest/dg/concepts-error-handling.html
- https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html
- https://docs.aws.amazon.com/step-functions/latest/dg/state-map.html
- https://docs.aws.amazon.com/step-functions/latest/dg/tutorial-access-cross-acct-resources.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-stepfunctions-statemachinealias.html
- https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html
- https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html
- https://docs.aws.amazon.com/lambda/latest/dg/durable-basic-concepts.html
- https://docs.aws.amazon.com/lambda/latest/dg/durable-step-functions.html
- https://docs.aws.amazon.com/scheduler/latest/UserGuide/what-is-scheduler.html
- https://aws.amazon.com/blogs/compute/introducing-amazon-eventbridge-scheduler/
- https://docs.aws.amazon.com/compute-optimizer/latest/ug/enhanced-infrastructure-metrics.html
- https://aws.amazon.com/premiumsupport/faqs/
- https://docs.aws.amazon.com/awssupport/latest/user/cloudwatch-ta.html
- https://aws.amazon.com/blogs/compute/simplify-ami-discovery-with-amazon-ec2-and-ssm-parameter-store/
