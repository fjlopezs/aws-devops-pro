# Multi-cuenta y gobierno: Organizations, Control Tower y seguridad a escala

## 1. Qué cubre del exam guide y por qué importa

Este capítulo corresponde al **task statement 2.2** del dominio 2 (Configuration Management and IaC, 17% del examen): automatizar la creación, el onboarding y la protección de cuentas en un entorno multi-cuenta y multi-Region.

- **Conocimientos**: estructuras de cuentas de AWS, buenas prácticas y servicios relacionados.
- **Skills**: estandarizar y automatizar el aprovisionamiento de cuentas; crear, consolidar y gestionar cuentas con AWS Organizations y AWS Control Tower; aplicar soluciones IAM multi-cuenta (SCPs, asumir roles); desplegar gobierno y controles de seguridad a escala (AWS Config, Control Tower, Security Hub, Detective, GuardDuty, Service Catalog, SCPs).

Lo mismo reaparece en el dominio 6 (seguridad multi-cuenta y multi-Region), en el 1 (pipelines cross-account) y en el 4 (logs centralizados). Una pregunta típica describe "una empresa con 200 cuentas" y pide la opción con **menor esfuerzo operativo que además cubra las cuentas futuras**. La respuesta casi siempre es una integración nativa con Organizations (delegated administrator, auto-enable, organization rule, StackSets con auto-deployment), no un script con Lambda que recorre cuentas.

## 2. Estrategia multi-cuenta

### 2.1 Por qué varias cuentas

La cuenta de AWS es la frontera más fuerte que ofrece la plataforma. Separar cuentas aporta:

- **Aislamiento de permisos**: por defecto, un principal de la cuenta A no accede a recursos de la cuenta B. Dentro de una sola cuenta, todo depende de escribir bien las policies.
- **Aislamiento de cuotas**: los límites de servicio son por cuenta y Region. Un entorno de pruebas que agota la concurrencia de Lambda no debe afectar a producción.
- **Blast radius** acotado ante un incidente o un `terraform destroy` equivocado.
- **Atribución de costes** natural, sin depender solo de tags.
- **Controles distintos** por entorno: sandbox permisivo, producción estricta.

### 2.2 Estructura de OUs recomendada

El principio de diseño que da AWS: **las OUs se organizan por función y por conjunto común de controles, no según el organigrama de la empresa**. Si dos cuentas necesitan las mismas políticas, van en la misma OU. Las reorganizaciones de la empresa no deberían obligarte a mover cuentas.

```mermaid
flowchart LR
  R["<b>Root</b> (r-ab12)"]:::key
  R --> S["<b>Security OU</b><br/>log-archive, security-tooling (audit)"]
  R --> I["<b>Infrastructure OU</b><br/>network (TGW, DNS),<br/>shared-services, identity"]
  R --> W["<b>Workloads OU</b>"]
  W --> P["<b>Prod OU</b><br/>app1-prod, app2-prod"]
  W --> N["<b>NonProd OU</b><br/>app1-dev, app1-staging"]
  R --> D["<b>Deployments OU</b><br/>cuentas de CI/CD"]
  R --> B["<b>Sandbox OU</b><br/>cuentas individuales, sin conexión<br/>a la red corporativa"]
  R --> T["<b>Policy Staging OU</b><br/>cuentas para validar SCPs,<br/>RCPs y tag policies"]
  R --> X["<b>Exceptions OU</b><br/>necesidades que no encajan<br/>en las políticas comunes"]
  R --> Y["<b>Transitional OU</b><br/>cuentas recién adquiridas<br/>o en migración"]
  R --> Z["<b>Suspended OU</b><br/>pendientes de cierre, con SCP<br/>que lo deniega todo"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

La management account cuelga directamente del root y no lleva workloads.

Detalles que se preguntan:

- **Management account**: solo para crear la organización, facturación, policies y registrar delegated administrators. No se ponen workloads, porque **ni las SCPs ni las RCPs le afectan**.
- **Log archive**: buckets con los logs de CloudTrail y Config, acceso muy restringido, normalmente con S3 Object Lock y versioning.
- **Security tooling / audit**: delegated administrator de GuardDuty, Security Hub, Inspector, Macie, Config y similares.
- **Policy Staging OU**: AWS recomienda probar aquí, después aplicar a una sola cuenta de la OU de destino y finalmente a la OU entera.
- **Separar prod de no-prod** es la división más importante dentro de Workloads.

## 3. AWS Organizations a fondo

### 3.1 Conceptos y feature sets

Organizations es un servicio **global alojado en us-east-1**, sin coste. Tiene un único root, OUs anidadas hasta 5 niveles y cuentas que cuelgan del root o de una OU.

| Feature set | Qué incluye |
|---|---|
| Consolidated billing only | Factura única, descuentos por volumen, compartir RIs y Savings Plans |
| **All features** (default al crear) | Lo anterior más todos los tipos de policy, trusted access y delegated administrators |

Si la organización nació solo con consolidated billing y hay que usar SCPs, el paso previo es **enable all features**. Las cuentas que entraron por invitación deben aprobar el cambio; la solicitud caduca a los **90 días**. Después hay que habilitar cada **policy type** en el root (`EnablePolicyType`) antes de crear y asociar policies de ese tipo.

La **management account** es fija: no se puede transferir ese papel a otra cuenta. Para cambiarla habría que crear otra organización y migrar las cuentas.

### 3.2 Crear, invitar, mover, quitar y cerrar cuentas

| Operación | Cómo | Puntos clave |
|---|---|---|
| Crear | `CreateAccount` | Solo desde la management account. **Asíncrona**: devuelve un request ID y se consulta con `DescribeCreateAccountStatus`. Crea `OrganizationAccountAccessRole` por defecto. La cuenta nace en el **root** |
| Invitar | `InviteAccountToOrganization` | Caduca a los **15 días**. La cuenta invitada **no** recibe `OrganizationAccountAccessRole`: hay que crearlo a mano |
| Mover | `MoveAccount` | Cambia las policies heredadas de inmediato |
| Quitar | `RemoveAccountFromOrganization` / `LeaveOrganization` | Una cuenta creada en la organización necesita al menos 4 días de antigüedad y completar los datos de cuenta independiente (método de pago, etc.) |
| Cerrar | `CloseAccount` | Sigue contando para la cuota hasta que el cierre es permanente |

**Migrar una cuenta a otra organización**. Hoy es directo: la nueva organización envía la invitación y la cuenta la acepta, sin pasar por el estado standalone. Requisitos documentados: la cuenta creada en la organización debe tener al menos 4 días y la organización al menos 7. Las cuentas cerradas o suspendidas no se migran. Antes de mover conviene revisar:

1. Si la cuenta es delegated administrator de algún servicio, hay que **darla de baja** antes.
2. Policies con `aws:PrincipalOrgID` de la organización antigua dejarán de permitirle acceso.
3. Los resource shares de RAM limitados a la organización se pierden.
4. Los StackSets service-managed borran los stacks al salir la cuenta, salvo que `RetainStacksOnAccountRemoval` sea `true`.
5. Las SCPs y RCPs de la nueva organización aplican desde el momento de entrar.

> Estado actual: el material antiguo describe la secuencia "quitar de la organización A, convertir en standalone con método de pago, aceptar la invitación de B". La documentación vigente permite el paso directo. Si en el examen una opción describe el flujo antiguo y ninguna otra el directo, los pasos de invitar y aceptar siguen siendo los correctos.

### 3.3 Consolidated billing

- La management account paga toda la factura y puede ver el coste de cada cuenta.
- El uso se **agrega para los descuentos por volumen**.
- RIs y Savings Plans se comparten entre cuentas; la compartición se puede desactivar por cuenta.
- Las cuentas miembro siguen siendo independientes: consolidated billing no da acceso a sus recursos.

### 3.4 Trusted access y delegated administrator

Son dos cosas distintas y van en orden:

1. **Trusted access** (`EnableAWSServiceAccess`): permite que un servicio de AWS opere en las cuentas de la organización en tu nombre, normalmente creando service-linked roles. Se recomienda habilitarlo **desde la consola o API del propio servicio**, porque así se hacen también los pasos adicionales que el servicio necesita.
2. **Delegated administrator** (`RegisterDelegatedAdministrator`): da a una cuenta miembro permisos administrativos **para ese servicio concreto** más lectura de Organizations. Evita usar la management account en el día a día.

```bash
# Desde la management account
aws organizations enable-aws-service-access \
  --service-principal config-multiaccountsetup.amazonaws.com

aws organizations register-delegated-administrator \
  --account-id 111122223333 \
  --service-principal config-multiaccountsetup.amazonaws.com

aws organizations list-delegated-administrators
aws organizations list-delegated-services-for-account --account-id 111122223333
```

Algunos servicios usan su propia API para designar al administrador, por ejemplo `guardduty enable-organization-admin-account`, `securityhub enable-organization-admin-account` o `inspector2 enable-delegated-admin-account`.

Para delegar la **gestión de las propias policies** de Organizations (SCPs, backup policies, etc.) a una cuenta miembro no se usa `RegisterDelegatedAdministrator`, sino una **resource-based delegation policy** de la organización (`PutResourcePolicy`), con un máximo de 40.000 caracteres.

Importante: una cuenta delegated administrator **sigue siendo una cuenta miembro**, así que las SCPs y RCPs sí le afectan.

### 3.5 Tipos de policy

| Tipo | Categoría | Afecta a la management account | Para qué |
|---|---|---|---|
| SCP | Authorization | No | Techo de permisos de los **principals** de las cuentas miembro |
| RCP | Authorization | No | Techo de permisos sobre los **recursos** de las cuentas miembro |
| EC2 policy (declarative) | Declarative | Sí | Fijar configuración de EC2, VPC y EBS |
| Backup policy | Declarative | Sí | Planes de AWS Backup centralizados |
| Tag policy | Declarative | Sí | Estandarizar claves y valores de tags |
| Chat applications policy | Declarative | Sí | Acceso desde Slack o Microsoft Teams |
| AI services opt-out policy | Declarative | Sí | Excluir el contenido del uso para mejorar servicios de IA |
| Security Hub, Security Hub CSPM, GuardDuty, Inspector | Declarative | Sí | Habilitar y configurar esos servicios de forma central |
| Bedrock, S3, upgrade rollout, Network Security Director | Declarative | Sí | Guardrails, configuración de S3, escalonado de actualizaciones automáticas y análisis de red |

> Estado actual: la documentación agrupa ahora todas las policies que no son SCP ni RCP bajo el nombre "declarative policies". Las policies que antes se llamaban "declarative policies for EC2" son ahora "EC2 policies". El examen puede usar la nomenclatura anterior ("management policies": backup, tag, AI opt-out).

### 3.6 Service control policies

#### Qué son y qué no son

Una SCP **nunca concede permisos**. Define el máximo que pueden usar los IAM users y roles de las cuentas miembro, **incluido el root user** de esas cuentas. El permiso efectivo es la intersección de SCPs, RCPs, permissions boundary, identity-based policy y, según el caso, resource-based policy y session policy. Con un `Deny` explícito en cualquiera, se deniega.

**No afectan a**:

- La management account (ni a sus users, ni a sus roles, ni a su root).
- Los **service-linked roles**.
- Principals de fuera de la organización que acceden a tus recursos mediante una resource-based policy. Para eso están las RCPs.
- Algunas tareas puntuales, como registrar Enterprise Support con el root user o los trusted signers de CloudFront.

#### Evaluación

Dos reglas que hay que saber de memoria:

1. **Allow**: la acción debe estar permitida explícitamente **en todos los niveles**: root, cada OU del camino y la propia cuenta. Por eso Organizations adjunta `FullAWSAccess` en cada entidad.
2. **Deny**: basta un `Deny` **en cualquier nivel** del camino.

```mermaid
flowchart TB
  R["<b>Root</b><br/>FullAWSAccess"] --> W["<b>Workloads OU</b><br/>FullAWSAccess + DenyLeaveOrg"] --> P["<b>Prod OU</b><br/>Allow ec2:#42; y s3:#42;<br/>sin FullAWSAccess"]:::key --> A["<b>Cuenta app1-prod</b><br/>FullAWSAccess"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Resultado en `app1-prod`: solo `ec2:*` y `s3:*`, y nunca `organizations:LeaveOrganization`. El `FullAWSAccess` de la cuenta **no** recupera lo que falta en Prod OU.

Error típico: desconectar `FullAWSAccess` de una OU y dejar solo una SCP con `Deny`. Sin ningún `Allow`, **todo queda denegado** en ese nivel.

#### Deny list frente a allow list

| Estrategia | Cómo | Ventaja | Inconveniente |
|---|---|---|---|
| **Deny list** | Dejar `FullAWSAccess` y añadir `Deny` | Poco mantenimiento; los servicios nuevos funcionan solos | Los servicios nuevos quedan permitidos |
| **Allow list** | Sustituir `FullAWSAccess` por un `Allow` limitado | Solo servicios aprobados | Hay que actualizarla con cada servicio nuevo; fácil romper algo |

Deny list con varias protecciones habituales:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyLeavingOrg",
      "Effect": "Deny",
      "Action": "organizations:LeaveOrganization",
      "Resource": "*"
    },
    {
      "Sid": "ProtectSecurityServices",
      "Effect": "Deny",
      "Action": [
        "cloudtrail:StopLogging",
        "cloudtrail:DeleteTrail",
        "config:StopConfigurationRecorder",
        "config:DeleteConfigurationRecorder",
        "config:DeleteDeliveryChannel",
        "guardduty:DeleteDetector",
        "guardduty:DisassociateFromAdministratorAccount"
      ],
      "Resource": "*",
      "Condition": {
        "ArnNotLike": {
          "aws:PrincipalArn": "arn:aws:iam::*:role/SecurityAutomationRole"
        }
      }
    },
    {
      "Sid": "DenyOutsideApprovedRegions",
      "Effect": "Deny",
      "NotAction": [
        "iam:*", "organizations:*", "sts:*", "route53:*", "cloudfront:*",
        "support:*", "budgets:*", "ce:*", "health:*", "wafv2:*", "shield:*"
      ],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": {
          "aws:RequestedRegion": ["eu-west-1", "eu-central-1"]
        }
      }
    }
  ]
}
```

Por qué `NotAction` en el bloqueo de Regions: los servicios globales (IAM, Organizations, CloudFront, Route 53) procesan sus llamadas en us-east-1. Si se deniega todo fuera de Europa sin exceptuarlos, se rompe IAM en toda la organización. La lista de arriba es orientativa; Control Tower mantiene una mucho más larga en su control de Region deny.

Exigir un tag al crear instancias (el patrón de "obligatorio" que una tag policy por sí sola no da):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "RequireCostCenterOnRunInstances",
      "Effect": "Deny",
      "Action": "ec2:RunInstances",
      "Resource": "arn:aws:ec2:*:*:instance/*",
      "Condition": {
        "Null": { "aws:RequestTag/CostCenter": "true" }
      }
    }
  ]
}
```

Allow list para una OU (sustituye a `FullAWSAccess`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ApprovedServicesOnly",
      "Effect": "Allow",
      "Action": [
        "ec2:*", "elasticloadbalancing:*", "autoscaling:*", "s3:*",
        "cloudwatch:*", "logs:*", "iam:*", "sts:*", "ssm:*", "kms:*"
      ],
      "Resource": "*"
    }
  ]
}
```

#### Sintaxis y límites

La documentación actual admite en SCPs `Condition`, `NotAction`, `Resource` y `NotResource` tanto en `Allow` como en `Deny`. Antes, los `Allow` solo aceptaban `Resource: "*"` y no podían llevar `Condition`; es fácil encontrar material de examen con esa restricción. Las SCPs **no admiten** `Principal`: para acotar por identidad se usa `aws:PrincipalArn` en `Condition`.

> Estado actual de los límites: una SCP admite **10.240 caracteres** y se pueden adjuntar **10 SCPs** por root, OU o cuenta. El valor histórico, que todavía aparece en blogs y preguntas, es 5.120 bytes y 5 SCPs. Al guardar desde la consola se eliminan los espacios sobrantes; con CLI o SDK se guarda tal cual y los espacios cuentan.

Si te acercas al límite: consolidar statements, usar wildcards, quitar espacios y repartir las SCPs por la jerarquía, porque las heredadas **no cuentan** para el límite de la entidad hija.

#### Desplegar SCPs sin romper nada

1. Revisar **service last accessed data** a nivel de organización en IAM y los logs de CloudTrail.
2. Probar en Policy Staging OU.
3. Aplicar a una cuenta, luego a la OU, y dejar el root para lo que ya está validado.
4. Gestionarlas como código (`AWS::Organizations::Policy`, Terraform o Customizations for Control Tower) con revisión por pull request.

Al **deshabilitar** el policy type SCP en el root, todas las SCPs se desconectan. Si se vuelve a habilitar, solo se recupera `FullAWSAccess`: las asociaciones previas se pierden.

### 3.7 Resource control policies

Las RCPs son el complemento: limitan lo que **cualquier principal**, incluso de fuera de la organización, puede hacer sobre los **recursos** de las cuentas miembro. Resuelven el data perimeter sin tener que editar cada bucket policy.

- Requieren all features. Al habilitarlas se adjunta `RCPFullAWSAccess` a todo, **no se puede desconectar** y cuenta dentro del máximo de 5.
- Tus RCPs contienen solo `Deny` y llevan `Principal: "*"`.
- Aplican a una **lista de servicios** que ha ido creciendo. El lanzamiento cubría S3, STS, KMS, SQS y Secrets Manager; hoy incluye además DynamoDB, ECR, CloudWatch Logs, SNS, EventBridge y muchos otros. Conviene comprobar la lista vigente.
- Límite: 5.120 caracteres y 5 por entidad.
- No afectan a recursos de la management account, a service-linked roles ni a las AWS managed keys de KMS.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "EnforceOrgIdentities",
      "Effect": "Deny",
      "Principal": "*",
      "Action": ["s3:*", "sqs:*", "secretsmanager:*", "kms:*"],
      "Resource": "*",
      "Condition": {
        "StringNotEqualsIfExists": { "aws:PrincipalOrgID": "o-exampleorgid" },
        "BoolIfExists": { "aws:PrincipalIsAWSService": "false" }
      }
    },
    {
      "Sid": "EnforceTLS",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": "*",
      "Condition": {
        "BoolIfExists": { "aws:SecureTransport": "false" }
      }
    }
  ]
}
```

La excepción `aws:PrincipalIsAWSService` evita bloquear a los servicios de AWS (por ejemplo, CloudTrail escribiendo en el bucket), que no pertenecen a tu organización.

| Necesidad | SCP | RCP |
|---|---|---|
| Que los roles de mis cuentas no desactiven CloudTrail | Sí | No |
| Que nadie de fuera lea mis buckets aunque la bucket policy lo permita | No | **Sí** |
| Limitar Regions en las que operan mis equipos | Sí | No |
| Que mis roles no escriban en buckets de fuera de la organización | **Sí** (`aws:ResourceOrgID`) | No, porque el recurso es de otra cuenta |

### 3.8 EC2 policies (declarative)

Fijan el **estado de configuración** del servicio y lo mantienen aunque aparezcan APIs nuevas. La diferencia con una SCP es importante: una SCP bloquea una lista de acciones que hay que mantener; la policy declarativa impone un resultado. El administrador de la cuenta no puede modificar el atributo y puede recibir un **mensaje de error personalizado**.

Atributos soportados: VPC Block Public Access, serial console access, image block public access, Allowed AMIs, defaults de instance metadata (IMDS), snapshot block public access, VPC encryption controls y networking flexible cost allocation.

```json
{
  "ec2_attributes": {
    "exception_message": {
      "@@assign": "Bloqueado por el equipo de plataforma. Consulta el catálogo interno."
    },
    "image_block_public_access": {
      "state": { "@@assign": "block_new_sharing" }
    },
    "serial_console_access": {
      "status": { "@@assign": "disabled" }
    }
  }
}
```

Ojo con `block_new_sharing`: impide compartir públicamente AMIs **nuevas**; las que ya eran públicas siguen siéndolo.

Los operadores de herencia (`@@assign`, `@@append`, `@@remove` y `@@operators_allowed_for_child_policies`) son comunes a todas las policies declarativas. El resultado combinado es la **effective policy**, que se consulta con `DescribeEffectivePolicy`.

### 3.9 Tag policies

Definen la capitalización de la clave, los valores permitidos y, con `enforced_for`, en qué tipos de recurso se **impide** aplicar un tag no conforme.

```json
{
  "tags": {
    "Environment": {
      "tag_key": { "@@assign": "Environment" },
      "tag_value": { "@@assign": ["prod", "staging", "dev"] },
      "enforced_for": { "@@assign": ["ec2:instance", "s3:bucket"] }
    }
  }
}
```

La trampa más repetida: **una tag policy no obliga a que el tag exista**. Rechaza `Environment=production`, pero permite crear el recurso sin el tag `Environment`. Además, los recursos sin ningún tag no aparecen como no conformes en el informe. Existe un modo de reporte de claves requeridas (`report_required_tag_for`), que informa de la ausencia. Para **impedir** la creación sin tag se usa una SCP con `aws:RequestTag` y `Null`; para detectar en lo ya creado, la Config rule `required-tags`.

### 3.10 Backup policies

Despliegan backup plans en las cuentas de las OUs asociadas. Los planes resultantes aparecen en cada cuenta y no se pueden modificar desde ella.

Requisitos que rompen la mitad de las implantaciones: en cada cuenta y Region deben **existir previamente la backup vault y el IAM role** que la policy referencia. Organizations no los crea. Lo habitual es desplegarlos con StackSets con auto-deployment. Si falta el rol, los jobs empiezan y fallan.

Para copias a otra cuenta hay que habilitar además **cross-account backup** en AWS Backup desde la management account y dar permiso en la access policy de la vault de destino.

### 3.11 AI services opt-out policies

Declaran que el contenido de la organización no se use ni se almacene para mejorar servicios de IA de AWS. Es la respuesta cuando el enunciado pide hacerlo "en todas las cuentas, incluidas las futuras":

```json
{
  "services": {
    "default": {
      "opt_out_policy": { "@@assign": "optOut" }
    }
  }
}
```

### 3.12 Acceso root centralizado

IAM permite gestionar de forma central el root user de las cuentas miembro: eliminar sus credenciales de larga duración, impedir su recuperación y ejecutar tareas privilegiadas con **sesiones root temporales** (`sts:AssumeRoot`), de 15 minutos como máximo y acotadas a una tarea, como desbloquear una bucket policy o una queue policy mal configurada. Se lanza desde la management account o desde un delegated administrator de IAM y exige un endpoint **regional** de STS. Con la función activada, las cuentas nuevas creadas desde Organizations nacen sin contraseña de root.

### 3.13 Cuotas de Organizations

| Recurso | Valor |
|---|---|
| Cuentas por organización | 10 por defecto, ampliable (hasta 50.000 según el caso) |
| OUs | 2.000; anidamiento de 5 niveles |
| `CreateAccount` simultáneos | **5** |
| Cierres simultáneos | 3 |
| Cierres en 30 días | 250 o el 20% de las cuentas, lo que sea mayor, con tope de 1.000 |
| SCP: tamaño / por entidad | 10.240 caracteres / 10 |
| RCP: tamaño / por entidad | 5.120 caracteres / 5 |
| Invitación | caduca a los 15 días |
| Solicitud de all features | caduca a los 90 días |

## 4. AWS Control Tower a fondo

### 4.1 Qué es y qué despliega

Control Tower orquesta Organizations, Service Catalog, IAM Identity Center, Config, CloudTrail y CloudFormation StackSets para mantener una **landing zone**: un entorno multi-cuenta con una base de gobierno. No sustituye a Organizations, trabaja encima.

La configuración clásica, que es la que asume la mayoría de preguntas:

```mermaid
flowchart LR
  M["<b>Management account</b><br/>Control Tower, Account Factory,<br/>IAM Identity Center"]:::key
  M --> S["<b>Security OU</b>"]
  S --> L["<b>Log archive account</b><br/>buckets de CloudTrail y Config"]
  S --> A["<b>Audit account</b><br/>acceso de auditoría, notificaciones<br/>de seguridad, aggregator"]
  M --> W["<b>Sandbox / Workloads OUs</b><br/>cuentas creadas con<br/>Account Factory"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Términos:

- **Home Region**: donde se crea la landing zone. No se cambia después.
- **Governed Regions**: Regions donde Control Tower despliega su baseline. Los controles detectivos solo funcionan en ellas.
- **Baseline**: conjunto de recursos y configuración que se aplica a una OU. `AWSControlTowerBaseline` es la completa.
- **Registered OU / enrolled account**: OU y cuenta bajo gobierno.
- **`AWSControlTowerExecution`**: rol en las cuentas miembro que Control Tower asume para gestionarlas.

### 4.2 Landing zone 4.0: qué ha cambiado

> Estado actual (landing zone 4.0, publicada el 17 de noviembre de 2025). El examen puede seguir describiendo la versión 3.x, con Security OU, Log archive y Audit obligatorias.

- **Integraciones opcionales**: AWS Config, CloudTrail, security roles y AWS Backup se activan o desactivan por separado. Para desactivar Config hay que desactivar antes security roles, IAM Identity Center y Backup, que dependen de él.
- **Controls-only**: se pueden aplicar controles sin desplegar `AWSControlTowerBaseline`, con una landing zone mínima. El manifest de la API pasa a ser opcional.
- **Ya no crea ni exige la Security OU**. El único requisito es que las cuentas de las integraciones estén en la misma OU, situada directamente bajo el root.
- **Recursos dedicados**: buckets S3 separados para Config y CloudTrail y SNS topics por servicio.
- **Config**: nuevo `ConfigBaseline` para controles detectivos y un **service-linked Config aggregator** en lugar de los aggregators anteriores. Activar la integración a nivel de landing zone no despliega el recorder en las cuentas miembro: hay que activar el baseline en cada OU.
- **Drift**: las notificaciones dejan de ir a SNS y pasan a **EventBridge en la management account**.
- **Desactivar centralized logging** borra ahora los recursos asociados de la cuenta de logs; en 3.3 y anteriores se conservaban.
- Al actualizar desde 3.3 o anterior **no** se deben desactivar integraciones en el mismo paso.

### 4.3 Controles

| Comportamiento | Implementación | Cuándo actúa | Estados |
|---|---|---|---|
| **Preventive** | SCPs, RCPs y declarative policies | Bloquea la acción en la API | enforced / not enabled |
| **Detective** | AWS Config rules (y controles de Security Hub CSPM) | Detecta después de crear el recurso | clear / in violation / not enabled |
| **Proactive** | **CloudFormation hooks** | Antes de aprovisionar, durante la operación de CloudFormation | PASS / FAIL / SKIP |

Por guidance se clasifican en **mandatory**, **strongly recommended** y **elective**. La guidance es independiente del comportamiento.

Qué implica cada uno en un escenario:

- Un control **proactive** no ve un recurso creado desde la consola, con la CLI o con el provider clásico de Terraform, porque no pasa por CloudFormation. Si el enunciado dice "los equipos usan distintas herramientas", la opción fuerte es preventive.
- Un control **detective** no impide nada: informa. Si piden "evitar", no vale solo.
- Un control **preventive** no corrige lo que ya existe.
- Los controles se activan **por OU**, no por cuenta suelta, y afectan a las cuentas de la OU.

La combinación completa es la defensa por capas: preventive para lo innegociable, proactive para dar feedback temprano en IaC y detective para lo existente.

```bash
aws controltower enable-control \
  --control-identifier arn:aws:controltower:eu-west-1::control/EXAMPLECONTROL \
  --target-identifier arn:aws:organizations::111122223333:ou/o-exampleorgid/ou-ab12-example
```

### 4.4 Region deny

Hay dos controles:

| Control | Ámbito | Configuración |
|---|---|---|
| `AWS-GR_REGION_DENY` | Toda la landing zone | En landing zone settings. No admite excepciones por OU |
| `CT.MULTISERVICE.PV.1` | OUs concretas | Parámetros `AllowedRegions`, `ExemptedPrincipalARNs`, `ExemptedActions` |

Como son SCPs con `Deny`, **el más restrictivo gana**: si el control de landing zone bloquea una Region, el control de OU no la puede volver a abrir. Antes de activarlo hay que comprobar que no hay recursos en las Regions que se van a denegar, porque se pierde el acceso a ellos. No se puede denegar la home Region y los servicios globales están exentos.

### 4.5 Account Factory

Account Factory es el mecanismo de creación de cuentas. En su forma original es un **producto de Service Catalog** en la management account. Parámetros: email de la cuenta, nombre, OU de destino y el usuario inicial de IAM Identity Center. Permite además definir la configuración de red por defecto de las cuentas nuevas, incluida la opción de no crear VPC.

Automatizarlo por API:

```bash
aws servicecatalog provision-product \
  --product-name "AWS Control Tower Account Factory" \
  --provisioning-artifact-name "AWS Control Tower Account Factory" \
  --provisioned-product-name "payments-dev" \
  --provisioning-parameters \
    Key=AccountEmail,Value=aws+payments-dev@example.com \
    Key=AccountName,Value=payments-dev \
    'Key=ManagedOrganizationalUnit,Value=NonProd (ou-ab12-example)' \
    Key=SSOUserEmail,Value=platform@example.com \
    Key=SSOUserFirstName,Value=Platform \
    Key=SSOUserLastName,Value=Team
```

Observa el formato `OU_NAME (OU_ID)`. El principal que llama necesita acceso al **portfolio** de Account Factory en Service Catalog; si no lo tiene, el error es "No launch paths found". No se puede usar el root user.

Cuotas: 5 operaciones de cuenta concurrentes (ampliable a 10), una operación de OU a la vez, 1.000 cuentas por OU y 10.000 cuentas en total.

### 4.6 Personalización: AFC, CfCT y AFT

| | Account Factory Customization (AFC) | Customizations for Control Tower (CfCT) | Account Factory for Terraform (AFT) |
|---|---|---|---|
| Qué es | Función integrada en la consola | Solución de AWS que se despliega con CloudFormation | Módulo de Terraform mantenido por AWS |
| Lenguaje | Un blueprint como producto de Service Catalog (CloudFormation o Terraform) | CloudFormation, SCPs y RCPs | Terraform |
| Disparo | Al crear, actualizar o enrolar la cuenta | Pipeline con cambios en `manifest.yaml` y **lifecycle events** | `git push` en el repositorio de account requests |
| Dónde vive | Blueprints en una **hub account** | Management account | **AFT management account** separada |
| Cuándo elegirla | Una plantilla por tipo de cuenta, sin operar un pipeline | Aplicar plantillas y policies a muchas OUs con CloudFormation | El equipo trabaja en Terraform y GitOps |

Datos de **AFC**: un único blueprint por cuenta; el producto debe estar en la hub account y en la home Region; hace falta el rol `AWSControlTowerBlueprintAccess`; el blueprint se despliega en la home Region o en todas las gobernadas, sin término medio.

Datos de **CfCT**: el paquete contiene `manifest.yaml`, plantillas y policies. Cada cambio pasa por CodePipeline. Se integra con los lifecycle events, así que una cuenta nueva creada con Account Factory recibe las personalizaciones **sin intervención**. Las OUs de destino necesitan `AWSControlTowerBaseline`.

```yaml
# manifest.yaml de CfCT
region: eu-west-1
version: 2021-03-15
resources:
  - name: security-baseline-roles
    resource_file: templates/baseline-roles.yaml
    deploy_method: stack_set
    deployment_targets:
      organizational_units:
        - Workloads
    regions:
      - eu-west-1
  - name: deny-leave-org
    description: Impide que las cuentas abandonen la organizacion
    resource_file: policies/deny-leave-org.json
    deploy_method: scp
    deployment_targets:
      organizational_units:
        - Workloads
```

Datos de **AFT**: trabaja con cuatro repositorios:

1. `aft-account-request`: una entrada de Terraform por cuenta.
2. `aft-global-customizations`: se aplica a todas las cuentas.
3. `aft-account-customizations`: personalizaciones por tipo de cuenta.
4. `aft-account-provisioning-customizations`: pasos durante el aprovisionamiento, con una state machine de Step Functions.

Las personalizaciones globales se ejecutan antes que las de cuenta. **Un cambio en esos repositorios no se aplica solo a las cuentas ya existentes**: hay que invocar la state machine `aft-invoke-customizations`. La configuración probada es de 5 aprovisionamientos y 5 personalizaciones concurrentes.

> Estado actual: desde noviembre de 2026 (AFT 1.24.0), AFT puede crear cuentas sin Service Catalog con `account_vending_method = "organizations"`: usa `CreateAccount` y las enrola con auto-enrollment.

```hcl
module "payments_dev" {
  source = "./modules/aft-account-request"

  control_tower_parameters = {
    AccountEmail              = "aws+payments-dev@example.com"
    AccountName               = "payments-dev"
    ManagedOrganizationalUnit = "NonProd (ou-ab12-example)"
    SSOUserEmail              = "platform@example.com"
    SSOUserFirstName          = "Platform"
    SSOUserLastName           = "Team"
  }

  account_tags = {
    CostCenter  = "payments"
    Environment = "dev"
  }

  account_customizations_name = "standard-workload"
}
```

### 4.7 Enrolar cuentas y OUs existentes

Tres caminos:

1. **Register OU**: gobierna una OU completa y enrola todas sus cuentas. Crea el rol de ejecución por ti. Es la opción de menor esfuerzo para muchas cuentas.
2. **Enroll account** individual, desde la consola: requiere crear antes `AWSControlTowerExecution` con `AdministratorAccess` y confianza en la management account.
3. **Auto-enrollment** (landing zone 3.1 o posterior): se activa en settings (`RemediationTypes` = `Inheritance Drift` en la API). Al mover una cuenta a una OU registrada, Control Tower la enrola y le aplica los controles. No exige crear el rol a mano.

Trust policy del rol para el camino 2 (111122223333 es la management account):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:root" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Motivos de fallo frecuentes:

- La cuenta ya tiene **configuration recorder o delivery channel** de Config. O se eliminan, o se pide a AWS que añada la cuenta a la allow list y se adaptan los recursos. Una cuenta así no se puede incorporar con auto-enrollment, solo registrando la OU.
- STS desactivado en alguna Region gobernada.
- Una SCP que bloquea la creación de roles.
- La landing zone está en drift.
- El principal no tiene acceso al portfolio de Account Factory.

### 4.8 Drift

El drift aparece cuando alguien cambia fuera de Control Tower algo que este gestiona.

| Tipo | Causa | Solución |
|---|---|---|
| Moved member account | `MoveAccount` directo en Organizations | Actualizar la cuenta o re-registrar la OU; o tener auto-enrollment activado |
| Removed member account | La cuenta salió de la organización | Volver a invitarla y enrolarla, o darla por retirada |
| Unplanned update to managed SCP | Edición manual de una SCP `aws-guardrails-*` | Re-register OU o reset de la landing zone |
| SCP detached from managed OU | Desasociada a mano | Re-register OU |
| Deleted foundational OU, trusted access disabled, rol obligatorio borrado | Cambios en la base | Reparar la landing zone cuanto antes |
| Inheritance drift | La cuenta no tiene los mismos baselines o controles que su OU | `ResetEnabledBaseline`, `ResetEnabledControl` o re-registro |

Regla práctica: **no edites las SCPs que gestiona Control Tower**. Crea las tuyas aparte.

No confundas este drift con el de CloudFormation: el de Control Tower trata de OUs, policies, cuentas y baselines.

### 4.9 Lifecycle events

Control Tower emite eventos cuando **termina** una acción, a través de CloudTrail y EventBridge, en la management account y en la home Region. Los principales son `CreateManagedAccount`, `UpdateManagedAccount`, `EnableGuardrail`, `DisableGuardrail`, `SetupLandingZone`, `UpdateLandingZone`, `RegisterOrganizationalUnit` y `DeregisterOrganizationalUnit`.

```json
{
  "source": ["aws.controltower"],
  "detail-type": ["AWS Service Event via CloudTrail"],
  "detail": {
    "eventName": ["CreateManagedAccount"],
    "serviceEventDetails": {
      "createManagedAccountStatus": {
        "state": ["SUCCEEDED"]
      }
    }
  }
}
```

Es la respuesta cuando piden "ejecutar una configuración adicional en cada cuenta creada con Account Factory". El evento incluye `account.accountId` y `organizationalUnit.organizationalUnitName`. Si se escuchara el evento de `CreateAccount` de Organizations, la automatización podría arrancar antes de que Control Tower termine su baseline.

## 5. Vending automatizado sin Control Tower

Cuando la empresa no usa Control Tower, el patrón nativo combina Organizations, Step Functions y StackSets.

```mermaid
flowchart TB
  P["Petición<br/>ServiceNow, API Gateway, Service Catalog"] --> C
  subgraph SF["Step Functions en la management account"]
    C["organizations:CreateAccount<br/>devuelve el request id"] --> W["Wait 30 s +<br/>DescribeCreateAccountStatus"]
    W -->|"en curso"| W
    W -->|"SUCCEEDED"| V["organizations:MoveAccount<br/>del root a la OU de destino"] --> T["organizations:TagResource"]
    W -->|"FAILED"| X["Error"]:::bad
  end
  V --> E["Entrar en la OU dispara"]:::key
  E --> E1["SCPs, RCPs y policies<br/>declarativas heredadas"]
  E --> E2["StackSets service-managed con<br/>auto-deployment: roles, Config,<br/>red, IAM Access Analyzer"]
  E --> E3["auto-enable de GuardDuty,<br/>Security Hub, Inspector, Macie..."]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Definición simplificada:

```json
{
  "StartAt": "CreateAccount",
  "States": {
    "CreateAccount": {
      "Type": "Task",
      "Resource": "arn:aws:states:::aws-sdk:organizations:createAccount",
      "Parameters": {
        "Email.$": "$.email",
        "AccountName.$": "$.name",
        "RoleName": "OrganizationAccountAccessRole"
      },
      "ResultPath": "$.create",
      "Next": "Wait"
    },
    "Wait": { "Type": "Wait", "Seconds": 30, "Next": "GetStatus" },
    "GetStatus": {
      "Type": "Task",
      "Resource": "arn:aws:states:::aws-sdk:organizations:describeCreateAccountStatus",
      "Parameters": {
        "CreateAccountRequestId.$": "$.create.CreateAccountStatus.Id"
      },
      "ResultPath": "$.status",
      "Next": "Ready?"
    },
    "Ready?": {
      "Type": "Choice",
      "Choices": [
        {
          "Variable": "$.status.CreateAccountStatus.State",
          "StringEquals": "SUCCEEDED",
          "Next": "MoveToOu"
        },
        {
          "Variable": "$.status.CreateAccountStatus.State",
          "StringEquals": "FAILED",
          "Next": "Failed"
        }
      ],
      "Default": "Wait"
    },
    "MoveToOu": {
      "Type": "Task",
      "Resource": "arn:aws:states:::aws-sdk:organizations:moveAccount",
      "Parameters": {
        "AccountId.$": "$.status.CreateAccountStatus.AccountId",
        "SourceParentId": "r-ab12",
        "DestinationParentId.$": "$.targetOu"
      },
      "End": true
    },
    "Failed": { "Type": "Fail", "Error": "AccountCreationFailed" }
  }
}
```

Alternativa dirigida por eventos: una regla de EventBridge **en us-east-1**, en la management account, que reaccione a `CreateAccountResult`.

```json
{
  "source": ["aws.organizations"],
  "detail-type": ["AWS Service Event via CloudTrail"],
  "detail": {
    "eventName": ["CreateAccountResult"],
    "serviceEventDetails": {
      "createAccountStatus": { "state": ["SUCCEEDED"] }
    }
  }
}
```

La Region es la trampa: Organizations está alojado en us-east-1, y una regla en eu-west-1 no recibirá nada.

### StackSets service-managed para el baseline

- Requieren trusted access con Organizations. No hay que crear los roles de administración y ejecución: lo hace el servicio.
- **Automatic deployment** despliega en las cuentas que entran en la OU y, según `RetainStacksOnAccountRemoval`, conserva o elimina el stack cuando salen.
- **No despliegan en la management account**, aunque esté dentro del ámbito. Si el baseline también hace falta ahí, se crea un stack aparte.
- Admiten hasta 5 delegated administrators, que tienen permiso para desplegar en **cualquier** cuenta de la organización, sin poder acotarlo por OU.
- Según su documentación, no admiten nested stacks ni plantillas con macros o transforms.

```bash
aws cloudformation create-stack-set \
  --stack-set-name org-security-baseline \
  --template-body file://baseline.yaml \
  --permission-model SERVICE_MANAGED \
  --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false \
  --capabilities CAPABILITY_NAMED_IAM \
  --call-as DELEGATED_ADMIN

aws cloudformation create-stack-instances \
  --stack-set-name org-security-baseline \
  --deployment-targets OrganizationalUnitIds=ou-ab12-example \
  --regions eu-west-1 eu-central-1 \
  --operation-preferences MaxConcurrentPercentage=25,FailureTolerancePercentage=10 \
  --call-as DELEGATED_ADMIN
```

## 6. Acceso cross-account

### 6.1 Asumir roles

Hacen falta **dos permisos**: la trust policy del rol de destino debe confiar en el origen, y el principal de origen debe tener `sts:AssumeRole` sobre ese rol.

Trust policy en la cuenta de destino para un rol de despliegue, limitada a la organización:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:role/cicd-deployer" },
      "Action": "sts:AssumeRole",
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" }
      }
    }
  ]
}
```

- `Principal: "arn:aws:iam::111122223333:root"` significa "cualquier principal de esa cuenta al que su administrador dé permiso", no el root user.
- **Role chaining** (asumir un rol con credenciales de otro rol) limita la sesión a **1 hora**, aunque el rol permita hasta 12.
- Si el rol de origen se borra y se vuelve a crear, la trust policy deja de funcionar, porque guarda el ID único interno y no el ARN.

### 6.2 OrganizationAccountAccessRole

- Se crea automáticamente en las cuentas **creadas** con Organizations, con `AdministratorAccess` y confianza en la management account. El nombre se puede cambiar al crear la cuenta.
- En las cuentas **invitadas** no existe.
- Al ser administrador completo, conviene reservarlo para bootstrap y emergencias. Para el trabajo diario se usan permission sets de IAM Identity Center o roles acotados.

### 6.3 Claves de condición de organización

| Clave | Qué compara | Uso |
|---|---|---|
| `aws:PrincipalOrgID` | Organización del principal que llama | Resource-based policies abiertas a toda la organización |
| `aws:PrincipalOrgPaths` | Ruta de OUs del principal | Restringir a una OU concreta |
| `aws:ResourceOrgID` | Organización dueña del recurso | SCP para que tus roles solo toquen recursos propios |
| `aws:SourceOrgID` | Organización del recurso que origina la llamada de un servicio | Evitar confused deputy entre servicios |
| `aws:PrincipalIsAWSService` | Si el principal es un servicio de AWS | Excepción para no bloquear a los servicios |

La ventaja de `aws:PrincipalOrgID` frente a listar account IDs es que **incluye automáticamente las cuentas nuevas** y excluye las que se van:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "OrgReadArtifacts",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::example-artifacts/*",
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" }
      }
    }
  ]
}
```

Si los objetos están cifrados con una customer managed key, la **key policy** necesita la misma apertura. Con la AWS managed key `aws/s3` no hay acceso cross-account posible, porque su key policy no se puede editar.

### 6.4 External ID

Resuelve el problema del **confused deputy** con terceros. Un proveedor SaaS asume roles en las cuentas de muchos clientes con la misma cuenta de origen. Sin external ID, un cliente malicioso podría dar al proveedor el ARN del rol de otro cliente. El proveedor asigna un ID único a cada cliente y lo envía en cada `AssumeRole`; el cliente lo exige en su trust policy:

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111122223333:role/vendor-collector" },
  "Action": "sts:AssumeRole",
  "Condition": { "StringEquals": { "sts:ExternalId": "customer-7f3a" } }
}
```

No es un secreto ni sustituye a la autenticación. Entre cuentas de tu propia organización no aporta: ahí se usa `aws:PrincipalOrgID`.

## 7. AWS Resource Access Manager

RAM comparte recursos sin duplicarlos: subnets, transit gateways, Route 53 Resolver rules, prefix lists, license configurations, parámetros advanced de Parameter Store, private CAs y muchos más.

- Para compartir con la organización o una OU **sin invitaciones**, la management account ejecuta una vez `aws ram enable-sharing-with-aws-organization`.
- Sin eso, o con cuentas externas, el destinatario debe **aceptar una invitación**.
- Por defecto, si la cuenta consumidora sale de la organización pierde el acceso.
- En una **shared VPC**, el propietario gestiona subnets, route tables, NACLs y gateways; los participantes crean sus recursos en las subnets y gestionan sus propios security groups. Solo se comparten subnets dentro de la misma organización.

Compartir una red con RAM reduce el número de VPCs, NAT gateways y attachments. Transit Gateway conecta VPCs que siguen separadas. El primer enfoque centraliza la red; el segundo mantiene la autonomía de cada cuenta.

## 8. Servicios de seguridad a escala

### 8.1 Patrón común

1. Habilitar trusted access.
2. Registrar la **misma cuenta de security tooling** como delegated administrator de todos los servicios. AWS lo recomienda porque habilita la navegación entre Detective, GuardDuty y Security Hub.
3. Configurar **auto-enable** para cuentas nuevas y, si aplica, para las existentes.
4. Repetir **por Region**: GuardDuty, Inspector, Macie, Detective y Config son regionales.
5. Agregar findings y enviarlos a EventBridge para responder.

> Estado actual: varios de estos servicios se pueden habilitar ahora con **declarative policies de Organizations** (Security Hub, Security Hub CSPM, GuardDuty, Inspector). Es el método que recomienda la documentación de Security Hub CSPM. El patrón de delegated administrator con auto-enable sigue siendo válido y es el más probable en el examen.

| Servicio | Qué hace | Detalle multi-cuenta que se pregunta |
|---|---|---|
| GuardDuty | Detección de amenazas con CloudTrail, VPC Flow Logs, DNS y otras fuentes | Auto-enable `ALL`, `NEW` o `NONE`; regional; hasta 50.000 miembros |
| Security Hub CSPM | Postura y estándares (FSBP, CIS, PCI DSS, NIST) | **Necesita Config activo** en cada cuenta y Region; aggregation Region |
| Detective | Investigar la causa raíz con un grafo de comportamiento | Hasta 1.200 cuentas por defecto; hasta un año de datos agregados |
| Inspector | Vulnerabilidades en EC2, ECR, Lambda, AMIs y repositorios de código | Auto-enable por tipo de escaneo |
| Macie | Datos sensibles en S3 | No se activa solo en cuentas nuevas hasta configurarlo |
| Firewall Manager | Despliega WAF, Shield Advanced, security groups, NACLs, Network Firewall y DNS Firewall | Exige all features, Config y administrador designado |
| Config | Inventario, historial y compliance | Organization rules, conformance packs, aggregator |
| IAM Access Analyzer | Accesos externos y no usados | Analyzer con la organización como zone of trust |

### 8.2 GuardDuty

`autoEnableOrganizationMembers` tiene tres valores:

- `ALL`: cuentas existentes y nuevas. Es la opción que cubre "todas las cuentas, presentes y futuras".
- `NEW`: solo las que se incorporen.
- `NONE`: gestión manual. Pasar a `NONE` no desactiva lo ya habilitado.

```bash
# Management account, en cada Region
aws guardduty enable-organization-admin-account --admin-account-id 111122223333

# Delegated administrator, en cada Region
aws guardduty update-organization-configuration \
  --detector-id 12abc34d567e8fa901bc2d34e56789f0 \
  --auto-enable-organization-members ALL
```

Las cuentas miembro no pueden desactivar GuardDuty cuando lo gestiona la organización. El delegated administrator es **regional**: designarlo en us-east-1 no cubre eu-west-1.

### 8.3 Security Hub y Security Hub CSPM

> Estado actual: son dos productos. **Security Hub CSPM** es el servicio de siempre: controles, estándares, security scores y findings en formato **ASFF**. El nuevo **AWS Security Hub** correlaciona señales de Security Hub CSPM, GuardDuty, Inspector y Macie, genera **exposure findings** y usa el formato **OCSF**. El examen habla de "Security Hub" en el sentido del antiguo, hoy CSPM.

| | Security Hub CSPM | Security Hub (nuevo) |
|---|---|---|
| Foco | Postura y cumplimiento | Priorización de riesgos correlacionados |
| Formato | ASFF | OCSF |
| `detail-type` en EventBridge | `Security Hub Findings - Imported` | `Findings Imported V2` |

Configuración organizativa de CSPM, de más a menos recomendada:

1. **Declarative policies** de Organizations (`SECURITYHUB_CSPM_POLICY`).
2. **Central configuration** con configuration policies del delegated administrator. La documentación la marca como legacy, y no puede convivir con la anterior en la misma organización.
3. **Local configuration**: auto-enable solo para cuentas nuevas y en la Region actual.

Con una **home Region** y linked Regions, los findings se agregan en un solo sitio. La mayoría de controles se evalúan con Config rules, así que si el recorder no está activo en una cuenta, los controles no dan resultado útil.

Regla para reaccionar a findings críticos:

```json
{
  "source": ["aws.securityhub"],
  "detail-type": ["Security Hub Findings - Imported"],
  "detail": {
    "findings": {
      "Severity": { "Label": ["CRITICAL"] },
      "Workflow": { "Status": ["NEW"] },
      "RecordState": ["ACTIVE"]
    }
  }
}
```

### 8.4 AWS Config en la organización

Cuatro piezas que se confunden entre sí:

| Pieza | Qué hace | Qué **no** hace |
|---|---|---|
| **Aggregator** | Vista de solo lectura de configuración y compliance de varias cuentas y Regions | No activa Config, no despliega reglas ni remedia |
| **Organization Config rule** | Despliega una regla en todas las cuentas; los miembros no la pueden modificar ni borrar | No activa el recorder |
| **Conformance pack** | Paquete YAML de reglas y remediaciones, inmutable, por cuenta o por organización | No activa el recorder |
| **StackSet / Quick Setup / Control Tower** | Activan el **recorder** y el delivery channel | |

- Un **organization aggregator** no necesita autorizaciones. Uno de **cuentas individuales** exige autorización en cada cuenta y Region de origen.
- Reglas y conformance packs organizativos se gestionan desde la management account o un delegated administrator (hasta 3), con el service principal `config-multiaccountsetup.amazonaws.com`. El aggregator usa `config.amazonaws.com`.
- Cuotas: 1.000 reglas por Region y cuenta, 50 conformance packs y 130 reglas por pack. Las reglas de los packs cuentan en el límite de 1.000.

```bash
aws configservice put-organization-config-rule \
  --organization-config-rule-name s3-public-read-prohibited \
  --organization-managed-rule-metadata \
      RuleIdentifier=S3_BUCKET_PUBLIC_READ_PROHIBITED \
  --excluded-accounts 444455556666

aws configservice put-configuration-aggregator \
  --configuration-aggregator-name org-aggregator \
  --organization-aggregation-source \
      RoleArn=arn:aws:iam::111122223333:role/config-aggregator,AllAwsRegions=true
```

Conformance pack con remediación automática:

```yaml
Parameters:
  RemediationRoleName:
    Type: String
    Default: ConfigRemediationRole
Resources:
  S3VersioningEnabled:
    Type: AWS::Config::ConfigRule
    Properties:
      ConfigRuleName: s3-versioning-enabled
      Scope:
        ComplianceResourceTypes: ["AWS::S3::Bucket"]
      Source:
        Owner: AWS
        SourceIdentifier: S3_BUCKET_VERSIONING_ENABLED
  S3VersioningRemediation:
    Type: AWS::Config::RemediationConfiguration
    DependsOn: S3VersioningEnabled
    Properties:
      ConfigRuleName: s3-versioning-enabled
      TargetType: SSM_DOCUMENT
      TargetId: AWS-ConfigureS3BucketVersioning
      Automatic: true
      MaximumAutomaticAttempts: 3
      RetryAttemptSeconds: 60
      Parameters:
        AutomationAssumeRole:
          StaticValue:
            Values:
              - Fn::Sub: "arn:aws:iam::${AWS::AccountId}:role/${RemediationRoleName}"
        BucketName:
          ResourceValue: { Value: RESOURCE_ID }
        VersioningState:
          StaticValue: { Values: ["Enabled"] }
```

El rol de remediación tiene que existir en cada cuenta. Se despliega con StackSets.

### 8.5 Detective

Se usa para **investigar**, no para detectar ni para corregir. Construye un grafo a partir de CloudTrail, VPC Flow Logs, findings de GuardDuty, logs de auditoría de EKS y findings de Security Hub. Palabras clave del enunciado: "root cause", "investigate", "analyze the scope of a finding", "visualize behavior over time".

### 8.6 Inspector y Macie

- **Inspector** escanea de forma continua. El auto-enable se configura por tipo: EC2, ECR, Lambda standard, Lambda code, repositorios de código y AMIs. La versión antigua (Inspector Classic) usaba assessment templates y targets; el exam guide todavía menciona "assessment templates".
- **Macie** se designa por Region. Con el ajuste automático, las cuentas nuevas se añaden como miembros; las existentes hay que agregarlas aparte. El automated sensitive data discovery lo configura el administrador para la organización.

### 8.7 Firewall Manager

Prerrequisitos en orden: Organizations con all features, administrador de Firewall Manager designado, **AWS Config activado en todas las cuentas** y, para políticas de Network Firewall y DNS Firewall, resource sharing de RAM activado.

Una policy de Firewall Manager define qué protección se aplica, a qué tipos de recurso y en qué cuentas u OUs, con **remediación automática** opcional. Protege también los recursos y cuentas que aparezcan después. Es la respuesta cuando piden "aplicar el mismo web ACL a todos los ALB de todas las cuentas, incluidos los futuros".

Distínguelo de Config: Config detecta que un ALB no tiene WAF; Firewall Manager se lo asocia.

## 9. Logs centralizados

| Origen | Mecanismo recomendado | Notas |
|---|---|---|
| CloudTrail | **Organization trail** hacia el bucket de log archive | Incluye las cuentas nuevas; los miembros lo ven pero no lo modifican ni borran. Se crea en la management account o desde un delegated administrator |
| Config | Delivery channel de cada cuenta al bucket central | Bucket policy para `config.amazonaws.com` |
| VPC Flow Logs, ALB, WAF | Entrega directa a S3 central | La bucket policy debe permitir el servicio de entrega |
| CloudWatch Logs | Subscription filter hacia una **destination** cross-account, o **centralization rules** | Ver abajo |
| Métricas y trazas | CloudWatch cross-account observability (OAM) | No copia: comparte desde la cuenta de origen |

Para CloudWatch Logs, el patrón clásico es subscription filter, destination en la cuenta central y Kinesis Data Streams o Firehose hacia S3.

> Estado actual: CloudWatch Logs ofrece **centralization rules** integradas con Organizations, que copian log groups de varias cuentas y Regions a una cuenta central, con backup Region opcional y añadiendo `@aws.account` y `@aws.region`. Si aparece como opción junto a un pipeline casero de Lambda, es la de menor esfuerzo.

Protección del bucket de log archive: Block Public Access, versioning, Object Lock en modo compliance si la norma lo exige, SSE-KMS con key policy para los servicios, log file validation de CloudTrail, lifecycle a clases Glacier y una SCP que impida borrar el bucket o parar el trail.

Bucket policy para un organization trail. El servicio necesita dos rutas: la de la cuenta que posee el trail y la de la organización.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AWSCloudTrailAclCheck",
      "Effect": "Allow",
      "Principal": { "Service": "cloudtrail.amazonaws.com" },
      "Action": "s3:GetBucketAcl",
      "Resource": "arn:aws:s3:::example-org-trail",
      "Condition": {
        "StringEquals": {
          "aws:SourceArn": "arn:aws:cloudtrail:us-east-1:111122223333:trail/org-trail"
        }
      }
    },
    {
      "Sid": "AWSCloudTrailWrite",
      "Effect": "Allow",
      "Principal": { "Service": "cloudtrail.amazonaws.com" },
      "Action": "s3:PutObject",
      "Resource": [
        "arn:aws:s3:::example-org-trail/AWSLogs/111122223333/*",
        "arn:aws:s3:::example-org-trail/AWSLogs/o-exampleorgid/*"
      ],
      "Condition": {
        "StringEquals": {
          "s3:x-amz-acl": "bucket-owner-full-control",
          "aws:SourceArn": "arn:aws:cloudtrail:us-east-1:111122223333:trail/org-trail"
        }
      }
    }
  ]
}
```

## 10. Service Catalog, Service Quotas y License Manager

### 10.1 Service Catalog en la organización

Portfolios con productos aprobados (plantillas de CloudFormation o Terraform). Se comparten con la organización, OUs o cuentas. La **launch constraint** asigna el rol con el que se despliega, de modo que el usuario final no necesita permisos sobre los recursos subyacentes. Es la respuesta a "los desarrolladores deben poder crear X estandarizado sin permisos amplios". El detalle de constraints y versiones está en el capítulo de patrones de IaC.

### 10.2 Service Quotas a escala

- **Quota request template**: la management account define una plantilla de aumentos que se solicita **automáticamente en cada cuenta nueva** creada en la organización. No es retroactiva para cuentas existentes.
- Las cuotas con métrica de uso admiten **alarmas de CloudWatch** sobre `AWS/Usage` con la función `SERVICE_QUOTA()`.
- Las de Organizations se consultan y amplían en us-east-1.

### 10.3 License Manager

- Controla licencias BYOL (Windows Server, SQL Server, Oracle) por vCPU, core, socket o instancia, y alquiler de suscripciones de usuario.
- Una **license configuration** (self-managed license) se asocia a **AMIs, launch templates**, plantillas de CloudFormation o productos de Service Catalog.
- Con **hard limit**, el lanzamiento que supera el límite **se bloquea**. Con soft limit, solo avisa por SNS.
- Se integra con Organizations para inventario y uso entre cuentas, y las configuraciones se comparten con RAM. Usa Systems Manager Inventory para descubrir software, también on-premises.

## 11. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la alternativa |
|---|---|---|
| Impedir una acción en todas las cuentas, incluido el root user de cada una | SCP en el root o la OU | Una IAM policy la puede cambiar el administrador de la cuenta |
| Impedir acceso externo a S3, SQS o KMS sin tocar cada resource policy | RCP | La SCP no afecta a principals externos |
| Que ninguna AMI nueva se comparta en público, también con APIs futuras | EC2 policy (declarative) | Con SCP hay que mantener la lista de acciones |
| Cuentas nuevas con guardrails, SSO y logging, con mínimo esfuerzo | Control Tower + Account Factory | Lambda con `CreateAccount` obliga a construir el resto |
| Aprovisionar cuentas con Terraform y Git | AFT | CfCT usa CloudFormation |
| Aplicar CloudFormation y SCPs a cuentas de Control Tower, también a las nuevas | CfCT | Un StackSet solo también cubre plantillas, pero no el pipeline de policies |
| Ejecutar un paso propio cuando termina Account Factory | EventBridge con `CreateManagedAccount` | `CreateAccountResult` llega antes de acabar el baseline |
| Desplegar un rol de IAM en todas las cuentas, presentes y futuras | StackSets service-managed con auto-deployment | Self-managed exige roles previos y lista de cuentas |
| Ver el compliance de Config de toda la organización | Organization aggregator en un delegated admin | Security Hub CSPM no muestra todas tus reglas ni la configuración |
| Desplegar un conjunto de reglas de Config y remediaciones | Organization conformance pack | Crear reglas cuenta a cuenta no escala |
| Bloquear en el momento del deploy plantillas no conformes | Control proactive o CloudFormation hooks | Config detecta después |
| Detectar credenciales comprometidas en todas las cuentas | GuardDuty con delegated admin y auto-enable `ALL` | Detective investiga, no detecta |
| Analizar el alcance de un finding | Detective | GuardDuty no ofrece la investigación histórica |
| Mismo WAF en todos los ALB de la organización | Firewall Manager | Config solo detecta |
| Dar acceso a un bucket a toda la organización | `aws:PrincipalOrgID` | Una lista de cuentas hay que mantenerla |
| Un proveedor SaaS accede a tu cuenta | Rol con external ID | Las access keys son de larga duración |
| Compartir subnets o un TGW | RAM con sharing de la organización | Peering no comparte recursos |

## 12. Trampas típicas

1. **"Aplica una SCP a la management account"**: no tiene efecto.
2. **"La SCP concede el permiso"**: nunca. Hace falta también una policy de IAM.
3. **Quitar `FullAWSAccess` y dejar solo `Deny`**: bloquea todo.
4. **Permitir en la cuenta lo que la OU no permite**: no se puede ampliar hacia abajo.
5. **Tag policy para obligar a etiquetar**: valida valores, no presencia. Para obligar, SCP.
6. **Activar un aggregator para "habilitar Config en todas las cuentas"**: el aggregator no activa nada.
7. **Backup policy sin rol ni vault en la cuenta**: los backups fallan.
8. **Cuenta invitada y `OrganizationAccountAccessRole`**: no existe hasta que lo creas.
9. **EventBridge fuera de us-east-1** para eventos de Organizations.
10. **StackSet service-managed y la management account**: no se despliega en ella.
11. **GuardDuty configurado en una sola Region**: no protege las demás.
12. **Mover cuentas con Organizations** en un entorno Control Tower sin auto-enrollment: provoca drift.
13. **Controles proactivos para recursos creados por consola**: no los ven.
14. **SCP para frenar a un service-linked role**: no le afecta.
15. **Bloqueo de Regions sin excepciones** para servicios globales: rompe IAM y STS global.
16. **Delegated administrator tratado como la management account**: sigue sujeto a SCPs.

## 13. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| `AccessDenied` con `AdministratorAccess` en una cuenta miembro | `Deny` en una SCP o falta de `Allow` en algún nivel | Revisar las SCPs de root, OUs y cuenta; el mensaje suele indicar "explicit deny in a service control policy" |
| `ConstraintViolationException` al crear cuentas | Cuota de cuentas alcanzada o más de 5 creaciones simultáneas | Pedir aumento en us-east-1; limitar concurrencia y reintentar |
| `CreateAccount` devuelve éxito pero no se puede asumir el rol | La operación es asíncrona | Esperar a `SUCCEEDED` y reintentar el `AssumeRole` con backoff |
| El stack del baseline no aparece en la cuenta nueva | La cuenta sigue en el root o auto-deployment está desactivado | Mover la cuenta a la OU de destino; activar auto-deployment |
| StackSet falla con error de trusted access | No está habilitado con Organizations | Activarlo desde la consola de CloudFormation |
| Falla el enrolment en Control Tower | Config recorder previo, falta `AWSControlTowerExecution` o STS regional desactivado | Corregir la causa y repetir; valorar registrar la OU |
| "No launch paths found" en Account Factory | El principal no está en el portfolio | Conceder acceso en Service Catalog |
| Security Hub CSPM no genera resultados en algunas cuentas | Config sin activar o sin grabar los tipos necesarios | Activar el recorder con StackSets, Quick Setup o Control Tower |
| Faltan notificaciones de drift tras actualizar la landing zone | En 4.0 van a EventBridge, no a SNS | Crear una regla en la management account |
| Acceso denegado al bucket central con SSE-KMS | La key policy no incluye a la organización | Añadir `kms:Decrypt` con `aws:PrincipalOrgID` |
| RAM: el recurso compartido no aparece | Invitación pendiente o sharing con Organizations sin activar | Aceptar la invitación o activar el sharing |

## 14. Laboratorio opcional

Requiere una **organización de pruebas**, nunca la de producción. Organizations no tiene coste; Config y los recursos que crees sí pueden generar cargos pequeños. La cuenta que crees tardará en cerrarse del todo.

1. Crear una organización con all features y las OUs `PolicyStaging` y `Workloads`.
2. Habilitar el policy type: `aws organizations enable-policy-type --root-id r-ab12 --policy-type SERVICE_CONTROL_POLICY`.
3. Crear una cuenta con `create-account`, consultar el estado hasta `SUCCEEDED` y moverla a `PolicyStaging`.
4. Asociar la SCP de Regions a la OU. Asumir `OrganizationAccountAccessRole` en la cuenta nueva e intentar `aws ec2 describe-instances --region ap-southeast-1`: debe fallar. Repetir con una Region permitida.
5. Comprobar que la misma llamada desde la management account funciona: la SCP no le afecta.
6. Quitar `FullAWSAccess` de la OU, dejando solo un `Deny`, y observar que toda llamada falla. Volver a asociarla.
7. Activar trusted access para StackSets y desplegar un rol de solo lectura en la OU con auto-deployment. Mover la cuenta fuera de la OU y observar qué ocurre con el stack.
8. Crear una tag policy con `enforced_for` y comprobar que un valor inválido se rechaza pero la ausencia del tag no.

Limpieza: borrar stack instances y el StackSet, desasociar y borrar las policies, y cerrar la cuenta de pruebas.

## 15. Repaso rápido

- SCP: techo para principals de cuentas miembro, incluido su root user. No afecta a la management account ni a service-linked roles. No concede.
- `Allow` en **todos** los niveles; `Deny` en **cualquiera**.
- RCP: techo sobre recursos, también frente a externos. Solo `Deny` en las tuyas.
- SCP: 10.240 caracteres y 10 por entidad (antes 5.120 y 5). RCP: 5.120 y 5.
- 5 niveles de OUs. 5 `CreateAccount` simultáneos. Invitación: 15 días. All features: 90 días.
- Trusted access primero, delegated administrator después.
- Organizations emite sus eventos en **us-east-1**.
- `OrganizationAccountAccessRole`: solo en cuentas creadas, no en invitadas.
- Control Tower: preventive = SCP/RCP/declarative; detective = Config rules; proactive = CloudFormation hooks.
- `CreateManagedAccount` = fin de Account Factory.
- AFT = Terraform; CfCT = CloudFormation + SCP/RCP + lifecycle events; AFC = un blueprint de Service Catalog.
- Landing zone 4.0: integraciones opcionales, sin Security OU obligatoria, drift por EventBridge.
- StackSets service-managed: auto-deployment sí, management account no.
- Aggregator = solo lectura. Organization rules y conformance packs = despliegue. Ninguno activa el recorder.
- GuardDuty y compañía son regionales. `ALL` cubre existentes y nuevas.
- Security Hub CSPM y Firewall Manager dependen de Config.
- Security Hub CSPM = ASFF; Security Hub nuevo = OCSF y exposure findings.
- External ID para terceros; `aws:PrincipalOrgID` para la propia organización.
- Tag policy no exige presencia; SCP con `aws:RequestTag` sí.
- Backup policy: el rol y la vault deben existir antes.
- License Manager con hard limit bloquea el lanzamiento.

## 16. Fuentes

- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_reference_limits.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_syntax.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps_syntax.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ec2_syntax.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_tag-policies-report-tagging-compliance.html
- https://docs.aws.amazon.com/organizations/latest/userguide/services-that-can-integrate-backup.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_integrate_delegated_admin.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_account_migration.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_cloudwatch-integration.html
- https://docs.aws.amazon.com/organizations/latest/APIReference/API_CreateAccount.html
- https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/procedural-ous.html
- https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture/phases.html
- https://docs.aws.amazon.com/controltower/latest/userguide/2025-all.html
- https://docs.aws.amazon.com/controltower/latest/userguide/key-changes-lz-v4.html
- https://docs.aws.amazon.com/controltower/latest/userguide/doc-history.html
- https://docs.aws.amazon.com/controltower/latest/controlreference/control-behavior.html
- https://docs.aws.amazon.com/controltower/latest/userguide/region-deny.html
- https://docs.aws.amazon.com/controltower/latest/controlreference/ou-region-deny.html
- https://docs.aws.amazon.com/controltower/latest/userguide/limits.html
- https://docs.aws.amazon.com/controltower/latest/userguide/enrollment-prerequisites.html
- https://docs.aws.amazon.com/controltower/latest/userguide/existing-config-resources.html
- https://docs.aws.amazon.com/controltower/latest/userguide/account-auto-enrollment.html
- https://docs.aws.amazon.com/controltower/latest/userguide/governance-drift.html
- https://docs.aws.amazon.com/controltower/latest/userguide/lifecycle-events.html
- https://docs.aws.amazon.com/controltower/latest/userguide/cfct-overview.html
- https://docs.aws.amazon.com/controltower/latest/userguide/af-customization-page.html
- https://docs.aws.amazon.com/controltower/latest/userguide/aft-overview.html
- https://docs.aws.amazon.com/controltower/latest/userguide/automated-provisioning-walkthrough.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-associate-stackset-with-org.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html
- https://aws.amazon.com/blogs/security/secure-root-user-access-for-member-accounts-in-aws-organizations/
- https://docs.aws.amazon.com/ram/latest/userguide/getting-started-sharing.html
- https://docs.aws.amazon.com/config/latest/developerguide/configlimits.html
- https://docs.aws.amazon.com/config/latest/developerguide/aggregated-add-authorization.html
- https://docs.aws.amazon.com/config/latest/APIReference/API_PutOrganizationConformancePack.html
- https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_organizations.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-accounts.html
- https://aws.amazon.com/security-hub/faqs/
- https://docs.aws.amazon.com/inspector/latest/user/adding-member-accounts.html
- https://docs.aws.amazon.com/macie/latest/user/accounts-mgmt-ao-integrate.html
- https://docs.aws.amazon.com/waf/latest/developerguide/fms-prereq.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-trail-organization.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogs_Centralization.html
- https://docs.aws.amazon.com/license-manager/latest/userguide/using-license-manager.html
