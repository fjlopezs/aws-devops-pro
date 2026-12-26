# CloudFormation II: operación, gobierno, StackSets y extensibilidad

## 1. Qué cubre este capítulo y por qué importa

Continúa "CloudFormation I" y completa la **task 2.1**. Aquí está la parte operativa que el examen plantea en forma de escenario: un update que falla en producción, un stack atascado en `UPDATE_ROLLBACK_FAILED`, una baseline que hay que desplegar en 80 cuentas, un equipo que solo debe crear recursos a través de CloudFormation, o un recurso creado a mano que hay que adoptar sin recrearlo.

Preguntas que hay que poder responder sin dudar:

- Qué mecanismo **previsualiza**, cuál **bloquea** y cuál **revierte**.
- Cuándo usar nested stacks, exports, StackSets o modules.
- Qué hace cada estado del stack y qué acciones admite.
- Cómo dar permisos mínimos a quien despliega.

## 2. Change sets

Un change set calcula qué recursos se añadirían, modificarían, reemplazarían o quitarían.

```bash
aws cloudformation create-change-set --stack-name web \
  --change-set-name release-42 \
  --template-url https://example-bucket.s3.us-east-1.amazonaws.com/web.yaml \
  --parameters ParameterKey=Environment,UsePreviousValue=true \
  --capabilities CAPABILITY_NAMED_IAM \
  --include-nested-stacks

aws cloudformation describe-change-set --stack-name web --change-set-name release-42 \
  --query 'Changes[].ResourceChange.{Accion:Action,Id:LogicalResourceId,Reemplazo:Replacement,Ambito:Scope}'

aws cloudformation execute-change-set --stack-name web --change-set-name release-42
```

Cómo leer la salida:

- `Action`: `Add`, `Modify`, `Remove`, `Import`, `Dynamic`.
- `Replacement`: `True`, `False` o `Conditional`. `Conditional` significa que no se puede saber hasta ejecutar, porque depende de un valor que cambiará.
- `Scope` y `Details` indican si el cambio viene de `Properties`, `Tags`, `Metadata` o de un atributo.

Tipos (`--change-set-type`): `CREATE` (crea un stack en `REVIEW_IN_PROGRESS` hasta que se ejecuta), `UPDATE` e `IMPORT`.

Reglas:

- Un change set **no garantiza** el éxito. No comprueba todos los permisos, quotas ni limitaciones del servicio.
- Ejecutar uno borra **todos** los demás change sets del stack, porque quedan obsoletos.
- Los valores de SSM se fijan al crear el change set.
- `aws cloudformation deploy` crea y ejecuta un change set en un paso. Con `--no-execute-changeset` lo deja para revisión.
- No se puede crear en un stack en `UPDATE_ROLLBACK_FAILED`.

**Pre-deployment validation**: CloudFormation valida sintaxis de propiedades, conflictos de nombres con recursos existentes y buckets no vacíos que se van a borrar. En modo FAIL detiene la operación; en modo WARN (caso del bucket) solo avisa. Desde el estado `FAILED` el change set no se puede ejecutar.

### 2.1 Change sets con drift

El change set normal compara el template nuevo con el **template anterior**. Si alguien cambió un security group a mano, el change set no lo ve. **Estado actual**: existe el modo *drift-aware*, que hace una comparación de tres vías (estado real, despliegue anterior, estado deseado) y puede devolver los recursos al template:

```bash
aws cloudformation create-change-set --stack-name web --change-set-name fix-drift \
  --use-previous-template --deployment-mode REVERT_DRIFT
```

Es lo más parecido a `terraform plan`. El examen puede no incluirlo todavía: la respuesta tradicional es drift detection y después un update.

### 2.2 Change sets en CodePipeline

Es el patrón de aprobación manual por excelencia:

```mermaid
flowchart TB
  A["Source"] --> B["Build<br/>cfn-lint, cfn-guard"] --> C["CHANGE_SET_REPLACE"] --> D["Manual approval"]:::key --> E["CHANGE_SET_EXECUTE"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

| ActionMode | Hace |
|---|---|
| `CHANGE_SET_REPLACE` | Crea el change set; si existe, lo borra y lo vuelve a crear |
| `CHANGE_SET_EXECUTE` | Ejecuta el change set |
| `CREATE_UPDATE` | Crea o actualiza el stack directamente. No reemplaza un stack fallido |
| `REPLACE_ON_FAILURE` | Si el stack está en estado fallido, lo borra y lo recrea. AWS lo recomienda solo para pruebas |
| `DELETE_ONLY` | Borra el stack |

La acción usa un `RoleArn` (el service role de CloudFormation), y el role del pipeline necesita `iam:PassRole` sobre él. `TemplateConfiguration` apunta a un JSON del artifact con `Parameters`, `Tags` y `StackPolicy`; `ParameterOverrides` tiene prioridad sobre él.

## 3. Protecciones: stack policy, termination protection, IAM

### 3.1 Stack policy

Documento JSON que controla qué recursos pueden modificarse **durante un update del stack**.

```json
{
  "Statement": [
    { "Effect": "Allow", "Action": "Update:*", "Principal": "*", "Resource": "*" },
    {
      "Effect": "Deny",
      "Action": ["Update:Replace", "Update:Delete"],
      "Principal": "*",
      "Resource": "*",
      "Condition": { "StringEquals": { "ResourceType": ["AWS::RDS::DBInstance"] } }
    }
  ]
}
```

- Al asignar una stack policy, todo queda **denegado por defecto** salvo lo que se permite. Olvidar el `Allow` general bloquea todo el stack.
- Acciones: `Update:Modify`, `Update:Replace`, `Update:Delete`, `Update:*`. `Principal` solo admite `"*"`: no distingue usuarios.
- `Resource` usa `LogicalResourceId/NombreLogico`.
- No protege contra borrar el stack ni contra cambios fuera de CloudFormation.
- Una vez puesta no se puede quitar, solo cambiar (por ejemplo, por una que lo permita todo).
- En stacks existentes se pone con CLI o API (`set-stack-policy`).
- Para un cambio puntual en un recurso protegido se pasa una política **temporal** en el mismo update, sin tocar la permanente:

```bash
aws cloudformation update-stack --stack-name web --use-previous-template \
  --stack-policy-during-update-body file://allow-db.json
```

### 3.2 Termination protection

```bash
aws cloudformation update-termination-protection \
  --stack-name web --enable-termination-protection
```

Desactivada por defecto. Impide `DeleteStack`; no impide updates que borren recursos. En nested stacks se configura en el root y se hereda. En StackSets, hace fallar el borrado de instancias.

### 3.3 Permisos de IAM sobre stacks

Condition keys útiles: `cloudformation:TemplateUrl` (solo templates de un bucket aprobado), `cloudformation:ResourceTypes`, `cloudformation:StackPolicyUrl`, `cloudformation:RoleArn`, `cloudformation:ChangeSetName`, `cloudformation:ImportResourceTypes`. Ejemplo: permitir updates solo mediante change sets.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["cloudformation:CreateChangeSet", "cloudformation:DescribeChangeSet",
                 "cloudformation:ExecuteChangeSet", "cloudformation:DescribeStack*"],
      "Resource": "arn:aws:cloudformation:us-east-1:111122223333:stack/app-*/*"
    },
    {
      "Effect": "Deny",
      "Action": ["cloudformation:UpdateStack", "cloudformation:DeleteStack"],
      "Resource": "arn:aws:cloudformation:us-east-1:111122223333:stack/app-*/*"
    }
  ]
}
```

### 3.4 Qué protege cada cosa

| Riesgo | Mecanismo |
|---|---|
| Alguien borra el stack | Termination protection, o `Deny` de `cloudformation:DeleteStack` |
| Un update reemplaza la base de datos | Stack policy con `Deny` de `Update:Replace` |
| Un update quita la base de datos del template | Stack policy con `Deny` de `Update:Delete`, y `DeletionPolicy: Retain` |
| Alguien cambia el recurso por consola | IAM o SCP; drift detection para detectarlo |
| Se pierden datos al borrar o reemplazar | `DeletionPolicy` y `UpdateReplacePolicy` |
| Se despliega un recurso que incumple la norma | Hooks (preventivo), cfn-guard en CI, AWS Config (detectivo) |

## 4. Service role, PassRole y capabilities

### 4.1 Service role

Sin service role, CloudFormation usa una sesión derivada de las credenciales de **quien llama**, así que esa persona necesita permisos sobre EC2, RDS, IAM y todo lo que cree. Con `--role-arn`, CloudFormation asume un role que confía en `cloudformation.amazonaws.com`, y el usuario solo necesita permisos de CloudFormation y `iam:PassRole`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "cloudformation:*",
      "Resource": "arn:aws:cloudformation:*:111122223333:stack/app-*/*" },
    { "Effect": "Allow", "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::111122223333:role/cfn-app-deploy",
      "Condition": { "StringEquals": { "iam:PassedToService": "cloudformation.amazonaws.com" } } }
  ]
}
```

Consecuencias:

- El role queda **asociado al stack** y se usa en todas las operaciones siguientes, aunque no se vuelva a pasar. No se puede quitar, solo sustituir por otro.
- Cualquier usuario con permiso para operar ese stack usa el role, **aunque no tenga `iam:PassRole`**. Es una vía de escalado de privilegios: el role debe tener permisos mínimos.
- Resuelve la expiración de credenciales en operaciones largas ("security token expired").
- Es la respuesta a "los desarrolladores solo deben crear recursos por CloudFormation, no directamente".

### 4.2 Capabilities

| Capability | Cuándo |
|---|---|
| `CAPABILITY_IAM` | El template crea recursos de IAM sin nombre fijo |
| `CAPABILITY_NAMED_IAM` | Recursos de IAM con nombre propio. Incluye el caso anterior |
| `CAPABILITY_AUTO_EXPAND` | Crear o actualizar **directamente** un stack con macros, o nested stacks que las contienen |

Sin ellas: `InsufficientCapabilitiesException: Requires capabilities : [CAPABILITY_NAMED_IAM]`. Son un acuse de recibo, no un permiso.

## 5. Fallos y rollback

### 5.1 Comportamiento por defecto

- **Create** falla: rollback, se borra lo creado, el stack queda en `ROLLBACK_COMPLETE`. Desde ahí **solo se puede borrar**.
- **Update** falla: vuelve al template anterior y queda en `UPDATE_ROLLBACK_COMPLETE`, un estado sano que admite otro update.

Opciones:

| Opción | Efecto |
|---|---|
| `--on-failure ROLLBACK / DELETE / DO_NOTHING` | Solo en create |
| `--disable-rollback` | "Preserve successfully provisioned resources": deja lo que funcionó y para en `CREATE_FAILED` o `UPDATE_FAILED`. Permite reintentar, actualizar o hacer `rollback-stack` |
| `--retain-except-on-create` | En el rollback, borra los recursos recién creados aunque tengan `Retain` |

Con `--disable-rollback` no se admiten updates que impliquen reemplazo (*immutable updates*).

### 5.2 Rollback triggers

CloudFormation vigila alarmas **durante la operación y un tiempo después**. Si alguna pasa a `ALARM`, revierte todo.

```bash
aws cloudformation update-stack --stack-name web --template-body file://web.yaml \
  --rollback-configuration '{
    "RollbackTriggers":[{"Arn":"arn:aws:cloudwatch:us-east-1:111122223333:alarm:web-5xx",
                         "Type":"AWS::CloudWatch::Alarm"}],
    "MonitoringTimeInMinutes":15}'
```

- Hasta 5 triggers, de tipo `AWS::CloudWatch::Alarm` o `AWS::CloudWatch::CompositeAlarm`.
- `MonitoringTimeInMinutes` de 0 a 180, 0 por defecto. Es el tiempo **después** de desplegar todos los recursos y antes del cleanup.
- `INSUFFICIENT_DATA` no dispara el rollback. Si la ausencia de datos es mala señal, la alarma debe tratar *missing data* como `breaching`.
- Si la alarma no existe, la operación falla.

Escenario: "revertir la infraestructura automáticamente si suben los 5xx durante 15 minutos tras el update". Son rollback triggers, no CodeDeploy, si el despliegue es un stack update.

### 5.3 UPDATE_ROLLBACK_FAILED

Ocurre cuando CloudFormation no puede volver al estado anterior. Causas:

- Un recurso se cambió o borró fuera de CloudFormation.
- Faltan permisos (cambió el service role o el usuario).
- No llegan señales durante el rollback del ASG.
- Un recurso no se estabiliza, o se alcanzó una quota.
- Una custom resource Lambda que ya no responde.

El stack **no admite updates** en este estado. Procedimiento:

1. Leer en Events el primer `UPDATE_FAILED` **de la fase de rollback**.
2. Arreglar la causa: recrear el recurso con el mismo nombre, devolver el permiso, enviar la señal a mano con `aws cloudformation signal-resource`.
3. Continuar:

```bash
aws cloudformation continue-update-rollback --stack-name web
# Si no se puede arreglar, omitir el recurso (deja inconsistencia)
aws cloudformation continue-update-rollback --stack-name web \
  --resources-to-skip AppNested.WorkerQueue
```

4. Si se omitió algo, el recurso se marca `UPDATE_COMPLETE` aunque su estado real difiere del template. Hay que reconciliarlo (corregir a mano, reimportar o ajustar el template) antes del siguiente update.

En nested stacks, la operación se lanza desde el **root**, y los recursos se nombran `NombreDelNested.LogicalId`. **Estado actual**: hay una opción `--force-rollback`, excluyente con `--resources-to-skip`.

Distractor habitual: "borrar el stack y volver a crearlo". Pierde datos y causa caída.

### 5.4 DELETE_FAILED

Causas: bucket no vacío, security group en uso por una ENI, export importado por otro stack, custom resource sin respuesta, termination protection. Soluciones: arreglar la causa y volver a borrar, o `--retain-resources LogicalId` (solo válido si el stack ya está en `DELETE_FAILED`), o `--deletion-mode FORCE_DELETE_STACK`, que deja en la cuenta los recursos que no pudo borrar.

### 5.5 Estados y qué admiten

| Estado | Significado | Siguiente paso |
|---|---|---|
| `REVIEW_IN_PROGRESS` | Change set `CREATE` sin ejecutar | Ejecutar o borrar el stack |
| `CREATE_FAILED` | Creación fallida con rollback desactivado | Retry, update, rollback o delete |
| `ROLLBACK_COMPLETE` | Creación revertida | **Solo delete** |
| `ROLLBACK_FAILED` | No pudo borrar lo creado | Delete, reteniendo recursos si hace falta |
| `UPDATE_COMPLETE_CLEANUP_IN_PROGRESS` | Update correcto, borrando lo viejo | Esperar |
| `UPDATE_ROLLBACK_COMPLETE` | Update revertido | Nuevo update |
| `UPDATE_ROLLBACK_FAILED` | Rollback fallido | `ContinueUpdateRollback` (o delete) |
| `UPDATE_FAILED` | Update fallido con rollback desactivado | Retry, update o rollback |
| `DELETE_FAILED` | Borrado fallido | Reintentar, retener, forzar |
| `IMPORT_COMPLETE` / `IMPORT_ROLLBACK_*` | Resultado de un import | Ejecutar drift detection tras importar |

### 5.6 Express mode

**Estado actual**: `--deployment-config '{"mode":"EXPRESS"}'` da por terminada la operación sin esperar a la estabilización completa. Desactiva el rollback por defecto. Está pensado para iterar en desarrollo; no es la respuesta para producción cuando otros recursos dependen de que el anterior esté operativo.

## 6. Drift detection

Compara la configuración real con la esperada por el template.

```bash
ID=$(aws cloudformation detect-stack-drift --stack-name web --query StackDriftDetectionId --output text)
aws cloudformation describe-stack-drift-detection-status --stack-drift-detection-id "$ID"
aws cloudformation describe-stack-resource-drifts --stack-name web \
  --stack-resource-drift-status-filters MODIFIED DELETED
```

- Estado del stack: `DRIFTED`, `IN_SYNC`, `NOT_CHECKED`. Del recurso: `MODIFIED`, `DELETED`, `IN_SYNC`, `NOT_CHECKED`. De la propiedad: `ADD`, `REMOVE`, `NOT_EQUAL`.
- Solo compara propiedades **definidas explícitamente** en el template. Las que toman el valor por defecto no se evalúan. Si algo importa, hay que declararlo.
- No revisa nested stacks desde el padre: se ejecuta en cada uno.
- Solo tipos que lo soportan. No compara dynamic references, `KMSKeyId` ni el código de una Lambda.
- **Es a demanda**: no es continuo ni corrige. Requiere permisos de lectura de los recursos.
- Los recursos creados fuera del stack no aparecen.

### Automatizar la detección

- AWS Config managed rule `cloudformation-stack-drift-detection-check`: ejecuta la detección en los stacks de la cuenta y marca `NON_COMPLIANT`. Se combina con EventBridge y SNS, o con una remediation de Systems Manager. En cuentas con muchos stacks puede agotar sus 15 minutos: conviene limitarla por tags.
- EventBridge Scheduler + Lambda que llama a `DetectStackDrift`. CloudFormation emite `CloudFormation Drift Detection Status Change`:

```json
{
  "source": ["aws.cloudformation"],
  "detail-type": ["CloudFormation Drift Detection Status Change"],
  "detail": { "status-details": { "stack-drift-status": ["DRIFTED"] } }
}
```

### Corregir el drift

| Situación | Acción |
|---|---|
| El cambio manual es correcto | Llevarlo al template y actualizar |
| El cambio manual es incorrecto | Revertirlo a mano, o change set con `REVERT_DRIFT` |
| Volver a ejecutar el **mismo** template | "No updates are to be performed": no corrige nada |
| El recurso se borró fuera | `DeletionPolicy: Retain`, quitarlo del template, y volver a crearlo o importar otro |
| La configuración es irreconciliable | Quitar con `Retain` y reimportar con el template corregido |

## 7. Reutilizar y componer

### 7.1 Nested stacks

```yaml
Resources:
  Network:
    Type: AWS::CloudFormation::Stack
    Properties:
      TemplateURL: https://example-bucket.s3.us-east-1.amazonaws.com/network.yaml
      Parameters: { VpcCidr: 10.20.0.0/16 }
      TimeoutInMinutes: 30
  App:
    Type: AWS::CloudFormation::Stack
    Properties:
      TemplateURL: https://example-bucket.s3.us-east-1.amazonaws.com/app.yaml
      Parameters:
        SubnetIds: !GetAtt Network.Outputs.PrivateSubnetIds   # lista unida con Join
```

- El ciclo de vida es único: se crean, actualizan, revierten y borran con el root. **Todas las operaciones se lanzan desde el root**; actualizar un hijo directamente lo desincroniza.
- `TemplateURL` debe ser de S3. `aws cloudformation package` sube los templates locales y reescribe las rutas:

```bash
aws cloudformation package --template-file root.yaml \
  --s3-bucket example-artifacts --output-template-file packaged.yaml
aws cloudformation deploy --template-file packaged.yaml --stack-name app \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND
```

- Si cambia el contenido de S3 con la misma URL, un update del root detecta el cambio en el hijo.
- Un fallo en un hijo revierte todo el árbol.

### 7.2 Comparación

| Mecanismo | Relación | Alcance | Elige cuando |
|---|---|---|---|
| **Nested stacks** | Padre-hijo, un ciclo de vida | Una cuenta y Region | Una sola aplicación, mismo equipo, componentes reutilizados, o más de 500 recursos |
| **Exports / ImportValue** | Productor-consumidor, ciclos independientes | Una cuenta y Region | Red compartida por varias aplicaciones de equipos distintos |
| **StackSets** | Mismo template replicado | Varias cuentas y Regions | Baseline de seguridad, logging, roles |
| **Modules** (registry) | Fragmento que se expande en el template | Registrados por cuenta y Region | Imponer patrones con valores por defecto, sin crear otro stack |
| **Macros** | Transformación del texto | Por Region | Lógica que CloudFormation no expresa |
| **Fn::GetStackOutput** | Referencia débil | Cross-account y cross-Region | Leer un valor sin acoplar |

Los **modules** terminan en `::MODULE` (por ejemplo `MyOrg::S3::SecureBucket::MODULE`), se publican en el CloudFormation registry con versiones, y sus recursos aparecen en el processed template con el prefijo del logical ID del module. Son lo más cercano a un `module` de Terraform: los recursos pertenecen al stack que los usa.

## 8. StackSets a fondo

Un StackSet define un template y sus parameters en la **administrator account**; las *stack instances* son referencias a stacks en las **target accounts** y Regions. El StackSet es regional: se administra desde la Region donde se creó.

```mermaid
flowchart TB
  subgraph AD["Administrator account (us-east-1)"]
    S["StackSet: org-baseline"]:::key
  end
  S --> I1["stack instance<br/>A / us-east-1"] --> K1["stack"]
  S --> I2["stack instance<br/>A / us-west-2"] --> K2["stack"]
  S --> I3["stack instance<br/>B / us-east-1"] --> K3["stack"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Cada stack vive en su target account y Región; la stack instance es la referencia que guarda el StackSet.

### 8.1 Modelos de permisos

| | Self-managed | Service-managed |
|---|---|---|
| Destinos | Cuentas concretas, dentro o fuera de la organización | OUs o toda la organización, con filtro de cuentas |
| Roles | Los creas tú | Los crea AWS |
| Requisito | `AWSCloudFormationStackSetAdministrationRole` en la administradora y `AWSCloudFormationStackSetExecutionRole` en cada destino | Organizations con *all features* y trusted access activado |
| Auto-deployment a cuentas nuevas | No | Sí |
| Quién administra | Cualquier cuenta | Management account o delegated administrator |
| Despliega en la management account | Sí, si se indica como destino | **No** |

**Self-managed**, en detalle: el administration role confía en `cloudformation.amazonaws.com` y puede hacer `sts:AssumeRole` sobre el execution role; el execution role confía en la cuenta administradora y tiene los permisos para crear los recursos. El usuario que opera necesita `iam:PassRole` sobre el administration role. Con roles personalizados se controla qué equipo puede usar cada StackSet. En opt-in Regions, el trust debe incluir el service principal regional.

```yaml
# Execution role en cada target account
Resources:
  ExecutionRole:
    Type: AWS::IAM::Role
    Properties:
      RoleName: AWSCloudFormationStackSetExecutionRole
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal: { AWS: "arn:aws:iam::111122223333:root" }
            Action: sts:AssumeRole
      ManagedPolicyArns:
        - arn:aws:iam::aws:policy/AdministratorAccess   # reducir en la práctica
```

**Service-managed**: trusted access se activa desde la management account. AWS crea el service-linked role y, en los destinos, roles `stacksets-exec-*`. Se pueden registrar hasta 5 delegated administrators, que **no** se pueden restringir a unas OUs.

```bash
aws cloudformation create-stack-set --stack-set-name org-baseline \
  --template-url https://example-bucket.s3.us-east-1.amazonaws.com/baseline.yaml \
  --permission-model SERVICE_MANAGED --call-as DELEGATED_ADMIN \
  --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false \
  --managed-execution Active=true \
  --capabilities CAPABILITY_NAMED_IAM

aws cloudformation create-stack-instances --stack-set-name org-baseline \
  --call-as DELEGATED_ADMIN \
  --deployment-targets OrganizationalUnitIds=ou-abcd-11112222 \
  --regions us-east-1 us-west-2 \
  --operation-preferences RegionConcurrencyType=PARALLEL,MaxConcurrentPercentage=25,FailureTolerancePercentage=10
```

**Estado actual**: la limitación clásica es que service-managed **no** admite nested stacks, macros ni transforms. Hoy sí se admiten si el StackSet usa un *custom execution role*. Parte de la documentación aún describe la limitación, y una pregunta puede asumirla.

### 8.2 Auto-deployment

- Se define en el StackSet completo, no por OU ni por Region.
- Cuando una cuenta **entra** en la OU objetivo, recibe los stacks en las Regions ya desplegadas. Cuando **sale**, se borran, salvo con `RetainStacksOnAccountRemoval=true`.
- Al mover una cuenta entre dos OUs objetivo, se borra y se vuelve a crear.
- Ignora filtros de cuentas y parameter overrides en cuentas nuevas.
- Las cuentas suspendidas se omiten.
- Elegir una OU incluye sus OUs hijas.

Es la respuesta a "toda cuenta nueva de la organización debe recibir automáticamente X con el menor esfuerzo". Los distractores suelen ser una Lambda disparada por `CreateAccountResult` o un pipeline.

### 8.3 Operation preferences

| Preferencia | Qué controla |
|---|---|
| `MaxConcurrentCount` / `Percentage` | Cuántas cuentas a la vez **por Region** |
| `FailureToleranceCount` / `Percentage` | Fallos permitidos **por Region** antes de parar. El porcentaje redondea hacia abajo |
| `RegionOrder` | Orden de Regions |
| `RegionConcurrencyType` | `SEQUENTIAL` (por defecto) o `PARALLEL` |
| `ConcurrencyMode` | `STRICT_FAILURE_TOLERANCE` (por defecto) o `SOFT_FAILURE_TOLERANCE` |

En modo estricto, la concurrencia real nunca supera la tolerancia más uno, y baja a medida que hay fallos. Con `FailureTolerance=0` se despliega **una cuenta a la vez**, aunque `MaxConcurrent` sea 50. Explica el síntoma "el StackSet es lentísimo pese a poner concurrencia alta". Soluciones: subir la tolerancia o usar `SOFT_FAILURE_TOLERANCE`, que mantiene la concurrencia a costa de poder acumular más fallos que la tolerancia.

Si se supera la tolerancia en una Region, la operación falla y no sigue con las Regions restantes.

Patrón seguro: `SEQUENTIAL`, `RegionOrder` con la Region menos crítica primero, tolerancia 0 y concurrencia baja. Patrón rápido: `PARALLEL` con tolerancia alta.

`ManagedExecution` permite ejecutar operaciones compatibles a la vez y encolar las que chocan. Sin ella, una segunda operación falla con `OperationInProgressException`.

### 8.4 Estados de las stack instances

| Estado | Significado | Acción |
|---|---|---|
| `CURRENT` | Al día | Ninguna |
| `OUTDATED` | La última operación falló, se canceló o no llegó a ejecutarse | Corregir la causa y volver a actualizar |
| `INOPERABLE` | Un borrado falló y quedó inestable | `delete-stack-instances --retain-stacks` y borrar el stack a mano |

Causas de `OUTDATED`: permisos insuficientes en el destino, relación de confianza ausente, nombres globales no únicos (un `BucketName` fijo en varias cuentas), quotas, Region no habilitada, un recurso que ya existe.

Un estado `SUCCEEDED` de la operación puede ocultar fallos **dentro de la tolerancia**. Hay que revisar los resultados por instancia (`list-stack-set-operation-results`).

### 8.5 Overrides, updates y borrado

- `ParameterOverrides` por cuenta o Region: cambia valores de parameters, no el template.
- Un update del **template** afecta siempre a todas las instancias. No existe "actualizar el template solo en la OU de dev". Para un canary se usan StackSets separados, o `RegionOrder` con tolerancia 0.
- Para añadir una OU se usa `create-stack-instances` ("Add stacks to StackSet"), no "Edit".
- Para borrar un StackSet, primero hay que borrar sus instancias. `RetainStacks=true` desvincula los stacks sin borrarlos.
- Stacks existentes se pueden **importar** a un StackSet.
- Drift de un StackSet: ejecuta la detección en cada stack. Un cambio hecho sobre el stack por CloudFormation directamente no se considera drift.

### 8.6 StackSets frente a otras opciones multicuenta

| Escenario | Elige | Motivo |
|---|---|---|
| Baseline en todas las cuentas presentes y futuras | StackSets service-managed + auto-deployment | Sin código propio |
| Destinos fuera de la organización | StackSets self-managed | Service-managed no sale de la organización |
| Desplegar la baseline también en la management account | Un stack aparte, o self-managed | Service-managed la omite |
| Aplicación con etapas dev, staging y prod en cuentas distintas y aprobaciones | CodePipeline con acciones cross-account | StackSets no modela promoción |
| Catálogo de autoservicio | Service Catalog | Gobierno por portfolio |
| Customizations con Control Tower | Customizations for Control Tower o Account Factory Customization | Integración con el ciclo de la cuenta |

## 9. Custom resources

Ejecutan lógica propia durante create, update y delete. Casos típicos: vaciar un bucket antes de borrarlo, consultar un valor externo, crear un recurso no soportado, registrar algo en un sistema de terceros.

```yaml
Resources:
  EmptyBucketRole:
    Type: AWS::IAM::Role
    Properties:
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - { Effect: Allow, Principal: { Service: lambda.amazonaws.com }, Action: sts:AssumeRole }
      ManagedPolicyArns:
        - !Sub arn:${AWS::Partition}:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
      Policies:
        - PolicyName: empty
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Effect: Allow
                Action: [s3:ListBucket, s3:ListBucketVersions]
                Resource: !GetAtt Bucket.Arn
              - Effect: Allow
                Action: [s3:DeleteObject, s3:DeleteObjectVersion]
                Resource: !Sub "${Bucket.Arn}/*"
  EmptyBucketFn:
    Type: AWS::Lambda::Function
    Properties:
      Runtime: python3.13
      Handler: index.handler
      Timeout: 300
      Role: !GetAtt EmptyBucketRole.Arn
      Code:
        ZipFile: |
          import boto3, cfnresponse
          def handler(event, context):
              print(event)                       # permite recuperar ResponseURL si se cuelga
              physical_id = event.get("PhysicalResourceId", "empty-bucket")
              try:
                  if event["RequestType"] == "Delete":
                      name = event["ResourceProperties"]["BucketName"]
                      boto3.resource("s3").Bucket(name).object_versions.delete()
                  cfnresponse.send(event, context, cfnresponse.SUCCESS, {}, physical_id)
              except Exception as e:             # nunca salir sin responder
                  print(e)
                  cfnresponse.send(event, context, cfnresponse.FAILED, {}, physical_id)
  Bucket:
    Type: AWS::S3::Bucket
  EmptyBucket:
    Type: Custom::EmptyBucket
    Properties:
      ServiceToken: !GetAtt EmptyBucketFn.Arn
      ServiceTimeout: 330                        # segundos; por defecto 3600
      BucketName: !Ref Bucket                    # dependencia: se borra antes que el bucket
```

### 9.1 Protocolo

CloudFormation envía a `ServiceToken` (ARN de una **Lambda** o un topic **SNS**, en la misma Region) un evento con `RequestType` (`Create`, `Update`, `Delete`), `ResponseURL`, `StackId`, `RequestId`, `LogicalResourceId`, `ResourceProperties`, `PhysicalResourceId` y, en updates, `OldResourceProperties`. El proveedor hace un `PUT` a `ResponseURL`, una presigned URL de S3:

```json
{
  "Status": "SUCCESS",
  "PhysicalResourceId": "recurso-123",
  "StackId": "arn:aws:cloudformation:us-east-1:111122223333:stack/app/guid",
  "RequestId": "id-de-la-peticion",
  "LogicalResourceId": "EmptyBucket",
  "NoEcho": false,
  "Data": { "Endpoint": "https://example.com" }
}
```

- `Data` se lee con `!GetAtt EmptyBucket.Endpoint`. `NoEcho: true` enmascara la salida. Máximo 4,096 bytes en total.
- Si en un `Update` se devuelve un **`PhysicalResourceId` distinto**, CloudFormation lo entiende como reemplazo y envía un `Delete` con el ID antiguo durante el cleanup. Es la causa de "al actualizar, el custom resource borró lo que acababa de crear". No debe derivarse de valores que cambian, como el log stream name, que es el valor por defecto de `cfnresponse`.
- El módulo `cfn-response` solo está disponible cuando el código va en línea en `ZipFile`. Si se empaqueta en S3, hay que incluirlo.
- Solo se invoca en updates si cambian sus **propiedades**. Cambiar el código de la Lambda no lo dispara; se suele añadir una propiedad `Version`.

### 9.2 SNS frente a Lambda

SNS se usa cuando el proveedor es un sistema externo o en otra cuenta que consume el topic. Lambda, en el resto. Lambda debe terminar en 15 minutos; para procesos más largos, la función inicia una Step Functions o un proceso que responde más tarde a `ResponseURL`, dentro de `ServiceTimeout` (máximo 3,600 s).

### 9.3 Stack colgado

El síntoma es un `DELETE_IN_PROGRESS` o `CREATE_IN_PROGRESS` que dura alrededor de una hora y acaba en `Custom Resource failed to stabilize in expected time`.

Causas: excepción sin capturar, timeout de la Lambda, función sin rama `Delete`, función o su role ya borrados, función en una VPC **sin salida a S3** (sin NAT ni endpoint de S3), throttling.

Solución inmediata, si el evento está en los logs:

```bash
curl -X PUT -H 'Content-Type:' "$RESPONSE_URL" -d '{
  "Status":"SUCCESS","PhysicalResourceId":"empty-bucket",
  "StackId":"<StackId del evento>","RequestId":"<RequestId del evento>",
  "LogicalResourceId":"EmptyBucket"}'
```

Si no hay logs: esperar al timeout, volver a borrar reteniendo el custom resource. Solución permanente: `try/except` que siempre responde, `ServiceTimeout` bajo, y responder antes de que venza el timeout de la función.

**Alternativa**: los *resource types* del CloudFormation registry (extensiones privadas o de terceros) sí soportan drift, import y change sets de forma nativa. Se eligen cuando hay que gestionar un recurso de terceros como ciudadano de primera clase en muchas cuentas.

## 10. Import, refactoring e IaC generator

### 10.1 Import

Adoptar recursos existentes sin recrearlos, el `terraform import` de CloudFormation:

1. Escribir el template con **todos** los recursos del stack más los nuevos, cada uno de estos con `DeletionPolicy`.
2. Crear un change set `IMPORT` con los identificadores.

```bash
aws cloudformation create-change-set --stack-name data --change-set-name import-1 \
  --change-set-type IMPORT --template-body file://data.yaml \
  --resources-to-import '[{"ResourceType":"AWS::DynamoDB::Table",
    "LogicalResourceId":"Orders","ResourceIdentifier":{"TableName":"orders"}}]'
```

3. Ejecutarlo y lanzar **drift detection**: el import no verifica que el template coincida con la configuración real.

Reglas: no se crea, borra ni modifica nada más en la misma operación; el recurso no puede pertenecer a otro stack de la Region; solo un nivel de nesting. **Estado actual**: `--import-existing-resources` en un change set normal importa automáticamente los recursos con nombre propio que ya existen.

### 10.2 Mover recursos entre stacks

Método clásico: `DeletionPolicy: Retain` en el origen, quitarlo del template, actualizar, e importarlo en el destino.

Método actual: **stack refactoring**, equivalente a `moved` más `state mv`. Mueve recursos entre stacks o cambia logical IDs sin interrupción:

```bash
aws cloudformation create-stack-refactor --enable-stack-creation \
  --stack-definitions StackName=mono,TemplateBody@=file://mono.yaml \
                      StackName=data,TemplateBody@=file://data.yaml
aws cloudformation execute-stack-refactor --stack-refactor-id <id>
```

No admite crear, borrar ni modificar recursos a la vez, ni stacks con stack policy, ni dejar un stack vacío. Cambiar un logical ID **sin** refactoring equivale a borrar y crear.

### 10.3 IaC generator

Escanea los recursos de la Region que no están en CloudFormation, deja elegirlos y genera un template o una app de CDK (`cdk migrate`). El escaneo caduca a los 30 días y cada template admite hasta 500 recursos. Solo detecta tipos soportados por Cloud Control API. Es la respuesta a "miles de recursos creados a mano, sin código, con el menor esfuerzo".

## 11. Gobierno: hooks, Guard y cfn-lint

| Herramienta | Cuándo actúa | Evitable por el usuario |
|---|---|---|
| `cfn-lint` | En el IDE o CI | Sí. Valida sintaxis y valores contra el schema |
| `cfn-guard` | En CI o como hook | En CI sí. Policy as code sobre el template |
| **CloudFormation Hooks** | En el servidor, antes de aprovisionar | **No**, si está en modo `FAIL` |
| Service Catalog constraints | Al lanzar un producto | Solo aplica dentro del catálogo |
| AWS Config | Después de crear | Detectivo |
| SCP | En cada llamada a la API | No. Pero no ve el contenido del template |

### 11.1 Guard

```text
# s3.guard
let buckets = Resources.*[ Type == 'AWS::S3::Bucket' ]

rule s3_encrypted when %buckets !empty {
  %buckets.Properties.BucketEncryption exists
  <<Todo bucket debe declarar BucketEncryption>>
}

rule rds_private {
  Resources.*[ Type == 'AWS::RDS::DBInstance' ] {
    Properties.PubliclyAccessible == false
    Properties.StorageEncrypted == true
  }
}
```

```bash
cfn-guard validate --data template.yaml --rules s3.guard
cfn-guard test --test-data tests.yaml --rules-file s3.guard
```

Guard evalúa cualquier JSON o YAML, incluidos planes de Terraform convertidos a JSON. Su papel es el de Sentinel, OPA o Checkov. AWS Config también admite custom policy rules escritas en Guard, así que una misma lógica sirve de control preventivo y detectivo.

### 11.2 Hooks

Un hook se evalúa antes de operar sobre un recurso (`RESOURCE`), un stack (`STACK`), un change set (`CHANGE_SET`) o una llamada de Cloud Control API (`CLOUD_CONTROL`). Puede devolver fallo (`FAIL`, detiene la operación) o aviso (`WARN`).

Formas de implementarlo: **Guard hook** (reglas en S3), **Lambda hook** (función propia), *proactive controls* de Control Tower, o un hook propio con la CloudFormation CLI. Se despliega en toda la organización con StackSets.

Límite importante: los hooks ven operaciones de CloudFormation y Cloud Control API. **No** interceptan un `RunInstances` hecho por consola o por el provider `aws` clásico de Terraform. Para eso, SCP, IAM o Config. El provider `awscc` usa Cloud Control API y sí queda cubierto por ese target.

Escenario: "impedir que cualquier stack de la organización cree buckets sin cifrado, aunque el equipo no use el pipeline central" → hook en modo `FAIL` desplegado con StackSets.

## 12. Git sync

Vincula un stack con un repositorio (GitHub, GitHub Enterprise, GitLab, Bitbucket) mediante CodeConnections. CloudFormation vigila la rama y actualiza el stack cuando cambian el template o el *deployment file*:

```yaml
template-file-path: infra/web.yaml
parameters:
  Environment: prod
tags:
  Team: platform
```

Puede comentar en el pull request las diferencias del change set. Es GitOps sin pipeline, un stack por deployment file. Si se necesitan pruebas, varias etapas o aprobaciones, la respuesta es CodePipeline.

## 13. Blue/green de ECS desde CloudFormation

Con `Transform: AWS::CodeDeployBlueGreen` y una sección `Hooks` de tipo `AWS::CodeDeploy::BlueGreen`, un cambio en la task definition lanza un despliegue blue/green de CodeDeploy durante el update. Restricciones: no admite `Outputs`, imports, nested stacks, dynamic references ni `NoEcho` en el template, y no permite mezclar cambios de otros recursos en el mismo update. El capítulo de estrategias de despliegue compara esta opción con el blue/green nativo de ECS.

## 14. Eventos y notificaciones

- **SNS**: `--notification-arns` envía cada evento del stack.
- **EventBridge**: `CloudFormation Stack Status Change`, `Resource Status Change`, `Drift Detection Status Change` y los de StackSets. Es preferible para filtrar:

```json
{
  "source": ["aws.cloudformation"],
  "detail-type": ["CloudFormation Stack Status Change"],
  "detail": { "status-details": { "status": ["UPDATE_ROLLBACK_COMPLETE", "UPDATE_ROLLBACK_FAILED"] } }
}
```

- **CloudTrail**: quién llamó a `UpdateStack`, y qué llamadas hizo CloudFormation en su nombre (`invokedBy: cloudformation.amazonaws.com`).

## 15. Tablas de decisión

| Si el escenario dice | Elige | Y no | Motivo |
|---|---|---|---|
| Revisar el impacto antes de aplicar en producción | Change set + manual approval | Drift detection | Drift mira el pasado, no el cambio propuesto |
| Impedir que un update reemplace la base de datos | Stack policy | Termination protection | Esta solo evita borrar el stack |
| Usuarios sin permisos de EC2 deben desplegar | Service role + `iam:PassRole` | Dar permisos de EC2 | Mínimo privilegio |
| Revertir el update si salta una alarma | Rollback triggers | `cfn-signal` | La señal solo cubre el arranque |
| Stack en `UPDATE_ROLLBACK_FAILED` | Arreglar y `ContinueUpdateRollback` | Nuevo `UpdateStack` | El estado no lo admite |
| Baseline en cuentas futuras | StackSets service-managed + auto-deployment | Nested stacks | Nested no cruza cuentas |
| Red compartida, equipos con ciclos separados | Exports | Nested stacks | Un nested ata los ciclos |
| Detectar cambios manuales de forma continua | Config rule de drift + EventBridge/SNS | Solo change sets | El change set normal no ve la realidad |
| Bloquear en todas las cuentas templates no conformes | Hooks | cfn-guard en CI | CI es evitable |
| Adoptar una tabla de DynamoDB existente sin pérdida | Resource import | Crear y copiar | Sin caída |
| Llamar a una API de terceros en el despliegue | Custom resource o tipo del registry | Macro | La macro solo toca el template |

## 16. Trampas típicas

- "Volver a desplegar el mismo template corrige el drift": no hay cambios, no hace nada.
- "Stack policy para impedir que el usuario X actualice": `Principal` solo es `*`. Eso es IAM.
- "Quitar la stack policy para un cambio puntual": se usa la política temporal del update.
- "StackSets service-managed cubre toda la organización": no la management account.
- "`FailureTolerance` es global": es por Region.
- "`MaxConcurrent=100%` garantiza paralelismo": en modo estricto lo limita la tolerancia.
- "Hooks sustituyen a las SCP": solo ven CloudFormation y Cloud Control API.
- "El custom resource se ejecuta en cada update": solo si cambian sus propiedades.
- "Change set correcto implica update correcto": no.
- "`ROLLBACK_COMPLETE` se arregla con un update": solo admite borrado.
- "Borrar un service role ya no usado por nadie": los stacks asociados dejan de poder operar.

## 17. Troubleshooting

| Síntoma | Causa | Solución |
|---|---|---|
| `No updates are to be performed` | Solo cambió `DeletionPolicy`, un output, una condition o nada | Incluir un cambio en un recurso, por ejemplo `Metadata` |
| `X already exists` | Recurso con nombre fijo creado fuera o en otro stack | Importarlo, cambiar el nombre, o borrarlo |
| `Export X cannot be deleted as it is in use by Y` | Import activo | `list-imports`, migrar consumidores |
| `API: iam:CreateRole User is not authorized` | Faltan permisos del llamante o del service role | Revisar cuál se usa; ampliar el role |
| `Resource handler returned message: Rate exceeded` | Throttling | Reducir paralelismo con `DependsOn`, reintentar |
| ECS service bloqueado en `CREATE_IN_PROGRESS` | Las tasks no llegan a steady state | Eventos del servicio, imagen, health checks; activar deployment circuit breaker |
| `The security token included in the request is expired` | Operación larga con credenciales del usuario | Service role |
| Quota superada en un update aunque el número final cabe | El replacement crea antes de borrar | Pedir aumento o actualizar por partes |
| `UPDATE_COMPLETE`, pero queda un recurso viejo | Falló el cleanup tras tres intentos | Evento `DELETE_FAILED`; borrarlo a mano |
| StackSet: `Account X should have 'AWSCloudFormationStackSetExecutionRole' role with trust relationship` | Falta el execution role o confía en otra cuenta | Crear o corregir el role |
| StackSet: instancias `OUTDATED` | Ver la sección 8.4 | `list-stack-set-operation-results`, eventos en el destino |
| `S3 error: Access Denied` en nested stacks | El llamante o el role no lee `TemplateURL` | `s3:GetObject` sobre el bucket |

Método general: en Events, buscar el **primer** fallo en orden cronológico. Los `Resource creation cancelled` posteriores son consecuencia. Después, buscar la llamada en CloudTrail.

## 18. Laboratorio opcional

Costo mínimo: usa solo SQS, SSM y S3. Hazlo en una cuenta de pruebas.

1. Crea un stack con una cola SQS y actívale termination protection. Intenta borrarlo y lee el error.
2. Cambia `VisibilityTimeout` en la consola de SQS (declarado en el template). Ejecuta drift detection y observa `MODIFIED`. Vuelve a desplegar el mismo template y comprueba que no corrige nada.
3. Aplica una stack policy que niegue `Update:Replace` sobre la cola. Cambia `QueueName` y observa el fallo. Repite con `--stack-policy-during-update-body`.
4. Crea una segunda cola a mano e impórtala al stack con un change set `IMPORT`.
5. Despliega el custom resource de la sección 9, sube un objeto al bucket, y borra el stack: debe terminar sin `DELETE_FAILED`.
6. Limpieza: desactiva termination protection, borra los stacks, y revisa recursos con `Retain`.

## 19. Repaso rápido

- El change set normal no ve drift. Ejecutar uno invalida los demás.
- Stack policy: deniega todo por defecto, solo updates, `Principal: "*"`, override temporal.
- Termination protection se define en el root y no evita updates.
- Service role: permanente en el stack; quien opera el stack lo usa aunque no tenga `PassRole`.
- Rollback triggers: 5 alarmas, 0–180 minutos.
- `ROLLBACK_COMPLETE`: solo delete. `UPDATE_ROLLBACK_FAILED`: `ContinueUpdateRollback`, con `--resources-to-skip` como último recurso.
- Drift: a demanda, solo propiedades explícitas, no baja a nested stacks. Config rule para automatizar.
- StackSets: self-managed usa dos roles con nombres conocidos; service-managed usa Organizations, auto-deployment y omite la management account.
- `FailureTolerance` y `MaxConcurrent` son por Region; en modo estricto, concurrencia ≤ tolerancia + 1.
- `OUTDATED`: reintentar tras corregir. `INOPERABLE`: retener y borrar a mano.
- Custom resource: siempre responder; un `PhysicalResourceId` nuevo implica `Delete` del antiguo; 4,096 bytes; timeout de 1 hora por defecto.
- Import: `DeletionPolicy` obligatorio, sin otros cambios, y drift detection después.
- Hooks: preventivos y no evitables, solo CloudFormation y Cloud Control API.

## 20. Fuentes

- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-changesets.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/drift-aware-change-sets.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/validate-stack-deployments.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-express-mode.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CloudFormation.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/APIReference/API_UpdateTerminationProtection.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-iam-servicerole.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/control-access-with-iam.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stack-failure-options.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-rollback-triggers.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-continueupdaterollback.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-stack-drift.html
- https://docs.aws.amazon.com/config/latest/developerguide/cloudformation-stack-drift-detection-check.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/event-detail-stack-drift-detection-change.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/eventbridge-integration.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-nested-stacks.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/modules.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-concepts.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-prereqs-self-managed.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-activate-trusted-access.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-manage-auto-deployment.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/concurrency-mode.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-troubleshooting.html
- https://aws.amazon.com/blogs/devops/announcing-custom-execution-roles-for-aws-cloudformation-stacksets/
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/crpg-ref.html
- https://repost.aws/knowledge-center/cloudformation-lambda-resource-delete
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/import-resources-manually.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stack-refactoring.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/generate-IaC.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/git-sync.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/blue-green-considerations.html
