# 17. IAM e identidad a escala

## 1. Qué cubre del exam guide y por qué importa

Este capítulo desarrolla el task statement **6.1: Implement techniques for identity and access management at scale**, dentro del dominio 6 (17 % del examen).

Conocimientos: entidades IAM para acceso humano y de máquina (users, groups, roles, identity providers, políticas identity-based, resource-based y session policies), federación (IAM identity providers, IAM Identity Center), permissions boundaries y SCPs.

Skills: diseñar políticas de mínimo privilegio, RBAC y ABAC, automatizar la rotación de credenciales con Secrets Manager, y controlar acceso con MFA, STS e IAM profiles.

El examen no pregunta "qué es un role". Pregunta cosas como: "un role con `AdministratorAccess` recibe `AccessDenied` en una cuenta miembro, ¿por qué?", "¿cómo dejas que los equipos creen roles sin que puedan escalar privilegios?", o "¿cómo elimina el equipo las access keys de GitHub Actions?". Para responder rápido necesitas dos cosas: la lógica de evaluación de memoria y el criterio de "la opción con credenciales temporales y menos piezas que operar gana".

## 2. Principals y tipos de política

### 2.1 Quién hace la llamada

Un **principal** es quien firma la petición. Lo importante es saber cuál es el principal *efectivo*, porque de eso depende qué políticas aplican.

| Principal | ARN de ejemplo | Credenciales |
|---|---|---|
| Root user | `arn:aws:iam::111122223333:root` | Password, MFA; access keys desaconsejadas |
| IAM user | `arn:aws:iam::111122223333:user/ana` | Largas (`AKIA...`) |
| IAM role | `arn:aws:iam::111122223333:role/deploy` | No firma por sí mismo; se asume |
| Role session | `arn:aws:sts::111122223333:assumed-role/deploy/sesion1` | Temporales (`ASIA...`) |
| Federated user session (`GetFederationToken`) | `arn:aws:sts::111122223333:federated-user/ana` | Temporales |
| Service principal | `cloudtrail.amazonaws.com` | Gestionadas por AWS |
| Federated principal | `arn:aws:iam::111122223333:oidc-provider/...` o `saml-provider/...` | Token externo que se cambia por una sesión |

Dos matices que se preguntan:

- `"Principal": {"AWS": "arn:aws:iam::111122223333:root"}` en una política **no** significa "el root user". Significa "la cuenta 111122223333", y delega en los administradores de esa cuenta la decisión de qué identidades tienen permiso mediante identity-based policies.
- Un **group** no es un principal. No puede aparecer en `Principal` ni asumir roles. Solo sirve para repartir políticas a users.

### 2.2 Los tipos de política

| Tipo | Dónde se adjunta | ¿Concede? | ¿Limita? | Notas |
|---|---|---|---|---|
| Identity-based | User, group, role | Sí | Con `Deny` | Managed (AWS o customer) o inline |
| Resource-based | Bucket, queue, key, secret, function, role (trust policy)... | Sí | Con `Deny` | Tiene `Principal`; permite cross-account sin asumir un role |
| Permissions boundary | User o role | **No** | Sí, máximo de la identidad | Una managed policy usada como techo |
| SCP | Root de la organización, OU, cuenta | **No** | Sí, máximo para los principals de las cuentas miembro | No afecta a la management account ni a service-linked roles |
| RCP | Root de la organización, OU, cuenta | **No** | Sí, máximo para los recursos de las cuentas miembro | Aplica aunque el caller sea de fuera de la organización |
| Session policy | Se pasa al crear la sesión STS | **No** | Sí, intersección con el role | Parámetros `Policy` y `PolicyArns` |
| VPC endpoint policy | Endpoint | **No** | Sí, filtra lo que pasa por ese endpoint | Por defecto permite todo |
| ACL | Buckets y objetos S3 | Sí | No | No es JSON; legado. Con Object Ownership `BucketOwnerEnforced` están deshabilitadas |

La frase que resuelve muchas preguntas: **boundaries, SCPs, RCPs, session policies y endpoint policies nunca conceden permisos**. Si una opción dice "adjunta un SCP que permita `s3:GetObject` para dar acceso al equipo", es falsa.

### 2.3 SCP y RCP: el par preventivo de la organización

Un **SCP** limita lo que pueden hacer *tus identidades*. Un **RCP** limita lo que cualquiera, incluidos externos, puede hacer sobre *tus recursos*. Juntos forman el data perimeter.

```text
                         SCP                                  RCP
 Pregunta que responde   ¿Qué pueden hacer mis principals?    ¿Quién puede tocar mis recursos?
 Afecta a                users/roles/root de cuentas miembro  recursos de cuentas miembro
 Caller externo          No le aplica                         Sí le aplica
 Management account      Exenta                               Exenta
 Service-linked roles    Exentos                              Exentos
 Default al habilitar    FullAWSAccess (se puede quitar)      RCPFullAWSAccess (no se puede quitar)
```

Detalles verificados:

- Ambos requieren una organización con **all features** habilitadas.
- Los SCPs afectan también al **root user** de las cuentas miembro y a las cuentas que son delegated administrator.
- Una acción debe estar permitida en **cada nivel**: root, cada OU del camino y la cuenta. Si quitas `FullAWSAccess` de una OU y no pones otro `Allow`, todas las cuentas de esa OU se quedan sin acceso.
- Límites actuales: hasta **10 SCPs** directamente adjuntos por root, OU o cuenta, y 10.240 caracteres por SCP. RCP: hasta 5 por entidad (contando `RCPFullAWSAccess`) y 5.120 caracteres. Máximo cinco niveles de OUs bajo el root. Mucho material antiguo cita 5 SCPs y 5.120 caracteres.
- Los SCPs soportan ya el lenguaje IAM completo, incluidas condiciones y ARNs concretos en `Allow`. AWS sigue recomendando un `Allow` amplio más varios `Deny` específicos, porque los `Allow` que se solapan son fáciles de abrir por accidente.
- Los RCPs nacieron con cinco servicios (S3, STS, SQS, KMS, Secrets Manager) y la lista actual es mucho mayor: incluye, entre otros, DynamoDB, ECR, CloudWatch Logs, SNS, EFS, EventBridge y CodeBuild. Consulta la lista antes de descartar un servicio.

**Estrategias de SCP**

- *Deny list*: mantienes `FullAWSAccess` y añades `Deny`. Es la más común y la que menos mantenimiento exige.
- *Allow list*: reemplazas `FullAWSAccess` por una lista de servicios. Más estricta y más trabajo: cada servicio nuevo está bloqueado hasta que lo añadas.

SCP que limita Regiones y protege los controles de auditoría:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyOutsideApprovedRegions",
      "Effect": "Deny",
      "NotAction": [
        "iam:*", "sts:*", "organizations:*", "route53:*", "cloudfront:*",
        "support:*", "health:*", "globalaccelerator:*", "wafv2:*", "shield:*", "budgets:*"
      ],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": { "aws:RequestedRegion": ["us-east-1", "us-west-2"] },
        "ArnNotLike": { "aws:PrincipalArn": "arn:aws:iam::*:role/PlatformAdmin" }
      }
    },
    {
      "Sid": "ProtectAuditControls",
      "Effect": "Deny",
      "Action": [
        "cloudtrail:StopLogging", "cloudtrail:DeleteTrail", "cloudtrail:UpdateTrail",
        "config:StopConfigurationRecorder", "config:DeleteConfigurationRecorder",
        "guardduty:DeleteDetector", "guardduty:DisassociateFromAdministratorAccount",
        "organizations:LeaveOrganization"
      ],
      "Resource": "*",
      "Condition": {
        "ArnNotLike": { "aws:PrincipalArn": "arn:aws:iam::*:role/PlatformAdmin" }
      }
    }
  ]
}
```

Por qué `NotAction` con servicios globales: IAM, Route 53, CloudFront y similares resuelven contra `us-east-1`. Si no los excluyes y `us-east-1` no está en la lista de Regiones, rompes la cuenta entera.

RCP que impide que identidades externas a la organización usen tus buckets y secretos, aunque alguien escriba una bucket policy abierta:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "EnforceOrgIdentities",
      "Effect": "Deny",
      "Principal": "*",
      "Action": ["s3:*", "sqs:*", "kms:*", "secretsmanager:*"],
      "Resource": "*",
      "Condition": {
        "StringNotEqualsIfExists": { "aws:PrincipalOrgID": "o-exampleorgid" },
        "BoolIfExists": { "aws:PrincipalIsAWSService": "false" }
      }
    }
  ]
}
```

La segunda condición deja pasar a los servicios de AWS (por ejemplo CloudTrail escribiendo en un bucket), que no pertenecen a tu organización.

## 3. Lógica de evaluación

### 3.1 Reglas base

1. Todo empieza en **implicit deny** (salvo el root user de la cuenta, que parte de acceso total aunque un SCP puede limitarlo en cuentas miembro).
2. Un **explicit deny** en cualquier política aplicable gana siempre.
3. Tiene que existir un `Allow` que sobreviva a todos los techos aplicables.

### 3.2 Misma cuenta

```mermaid
flowchart TB
  Q["Petición"] --> P1["<b>Paso 1</b><br/>¿Algún Deny explícito en<br/>CUALQUIER política aplicable?"]
  P1 -->|"sí"| D1["DENY explícito"]:::bad
  P1 -->|"no"| P2["<b>Paso 2: RCP</b><br/>¿Hay Allow en todos los niveles?"]
  P2 -->|"no"| DA["DENY implícito"]:::bad
  P2 -->|"sí / no hay RCP"| P3["<b>Paso 3: SCP</b><br/>¿Hay Allow en todos los niveles?"]
  P3 -->|"no"| DA["DENY implícito"]:::bad
  P3 -->|"sí / no hay SCP"| P4["<b>Paso 4: resource-based policy</b><br/>¿Hay Allow?"]
  P4 -->|"sí, al ARN del user,<br/>role SESSION o federated user"| A1["ALLOW"]:::ok
  P4 -->|"no"| P5["<b>Paso 5: identity-based policy</b><br/>¿Hay Allow?"]
  P4 -->|"sí, al ARN<br/>del ROLE"| P6
  P5 -->|"no"| DB["DENY implícito"]:::bad
  P5 -->|"sí"| P6["<b>Paso 6: permissions boundary</b><br/>¿Hay Allow?"]
  P6 -->|"no"| DB["DENY implícito"]:::bad
  P6 -->|"sí / no hay"| P7["<b>Paso 7: session policy</b><br/>¿Hay Allow?"]
  P7 -->|"no"| DB["DENY implícito"]:::bad
  P7 -->|"sí / no hay"| A2["ALLOW"]:::ok
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

En el paso 4, un Allow al ARN del **role** cuenta como Allow, pero el boundary y la session policy (pasos 6 y 7) siguen limitando.

Puntos finos, tal como los documenta AWS:

- Dentro de la misma cuenta, normalmente basta un `Allow` en la identity-based **o** en la resource-based policy: es una **unión**. Boundaries, SCPs, RCPs y session policies son **intersección**.
- Excepciones: las **KMS key policies** y las **role trust policies** deben permitir explícitamente. Un role con `kms:*` no puede usar una key cuya key policy no lo mencione ni delegue en la cuenta.
- Si la resource-based policy concede al **ARN del role**, un implicit deny del permissions boundary o de la session policy sí bloquea.
- Si concede al **ARN de la role session** o al **ARN de un IAM user**, un implicit deny del boundary (y de la identity-based policy) no bloquea. Un explicit deny bloquea en todos los casos.

### 3.3 Cross-account

Cuando el principal está en la cuenta A (trusted) y el recurso en la cuenta B (trusting), se evalúan las dos cuentas y **ambas deben dar Allow**.

```mermaid
flowchart TB
  subgraph A["Cuenta A (principal)"]
    A1["SCPs de A: Allow<br/>Identity policy: Allow<br/>Boundary: Allow<br/>Session policy: Allow<br/>Endpoint policy (si aplica)"]
  end
  subgraph B["Cuenta B (recurso)"]
    B1["RCPs de B: Allow<br/>Resource policy: Allow<br/>(Principal = ARN o cuenta A)<br/>KMS key policy de B, si está<br/>cifrado con una CMK"]
  end
  A1 --> Y{"AND"}:::key
  B1 --> Y
  Y -->|"las dos cuentas permiten"| OK["ALLOW"]:::ok
  Y -->|"un Deny explícito en cualquier<br/>lado, o falta un Allow"| KO["DENY"]:::bad
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

- El SCP de B **no** aplica a un principal de A: los SCPs siguen a los principals, no a los recursos.
- El RCP de B **sí** aplica, porque sigue al recurso.
- Si el servicio no soporta resource-based policies, la única vía es asumir un role en B. En ese caso, una vez asumido, el principal es de B y la evaluación es de "misma cuenta": aplican los SCPs de B.
- Diferencia de fondo: con resource-based policy el principal **conserva** sus permisos de A mientras usa el recurso de B (útil para copiar de un bucket de A a uno de B). Al asumir un role **pierde** temporalmente los de A.

### 3.4 Casos resueltos

| # | Situación | Resultado | Por qué |
|---|---|---|---|
| 1 | Role con `AdministratorAccess`; el SCP de la OU no permite `dynamodb:*` | Deny | Falta `Allow` en el SCP; el administrador local no puede saltárselo |
| 2 | Role sin políticas; la bucket policy (misma cuenta) da `s3:GetObject` al ARN del role | Allow | Unión de identity y resource-based |
| 3 | Igual que 2, pero el role tiene un boundary que solo permite `ec2:*` | Deny | Concesión al ARN del role: el implicit deny del boundary limita |
| 4 | IAM user con boundary `ec2:*`; la bucket policy concede al ARN del user (misma cuenta) | Allow | Concesión directa al user: no la limita un implicit deny del boundary |
| 5 | Role en A con `s3:*`; la bucket policy de B no menciona a A | Deny | Cross-account requiere ambos lados |
| 6 | Bucket policy de B permite a la cuenta A (`:root`); el role de A no tiene `s3:GetObject` | Deny | `:root` delega en A, pero A no ha concedido |
| 7 | Como 5 y con bucket policy correcta, pero los objetos usan SSE-KMS con la AWS managed key `aws/s3` | Deny | No se puede editar la key policy de una AWS managed key; hace falta una customer managed key |
| 8 | Role con `kms:Decrypt` sobre `*`; la key policy solo nombra a otro role | Deny | KMS exige que la key policy autorice o delegue en la cuenta |
| 9 | Session policy con `s3:*`; el role solo permite `ec2:*` | Deny para S3 | La session policy no añade permisos |
| 10 | SCP con `Deny ec2:*` adjunto al root; un admin de la management account lanza una instancia | Allow | Los SCPs no afectan a la management account |
| 11 | Mismo SCP; un service-linked role de Auto Scaling lanza instancias en una cuenta miembro | Allow | Los service-linked roles están exentos |
| 12 | RCP de B niega principals externos a la organización; la bucket policy de B concede a un partner | Deny | Explicit deny en el RCP |

### 3.5 Diagnosticar un AccessDenied

El mensaje suele decir qué tipo de política bloqueó: `with an explicit deny in a service control policy`, `because no identity-based policy allows the ... action`, `because no permissions boundary allows...`. Léelo antes de tocar nada.

```bash
# Decodificar el mensaje codificado que devuelven EC2 y otros servicios.
# Requiere sts:DecodeAuthorizationMessage
aws sts decode-authorization-message \
  --encoded-message "$MSG" --query DecodedMessage --output text | jq .

# Simular (el simulador no sustituye una prueba real: no cubre todos los tipos de política)
aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::111122223333:role/app \
  --action-names s3:GetObject \
  --resource-arns arn:aws:s3:::amzn-s3-demo-bucket/key
```

## 4. Condiciones frecuentes

| Condition key | Qué representa | Uso típico | Cuidado |
|---|---|---|---|
| `aws:PrincipalOrgID` | Organización del caller | Bucket policy para toda la organización sin listar cuentas | No está presente para service principals |
| `aws:PrincipalOrgPaths` | Camino de OUs del caller | Limitar a una OU | Es multivalor: `ForAnyValue:StringLike` |
| `aws:SourceArn` / `aws:SourceAccount` | Recurso/cuenta en cuyo nombre actúa un **servicio** | Evitar el confused deputy cross-service | No confundir con el ARN del caller (`aws:PrincipalArn`) |
| `aws:SourceOrgID` / `aws:SourceOrgPaths` | Organización del recurso que origina la llamada del servicio | Igual, para muchas cuentas | Solo en llamadas de service principals |
| `aws:SourceVpce` / `aws:SourceVpc` | Endpoint o VPC de origen | Bucket accesible solo desde un endpoint | Un `Deny` amplio bloquea también la consola y a los servicios |
| `aws:SourceIp` | IP pública de origen | Restringir a la oficina | No sirve para tráfico por VPC endpoint: usa `aws:VpcSourceIp` |
| `aws:MultiFactorAuthPresent` | La sesión se creó con MFA | Exigir MFA | No existe con access keys largas |
| `aws:MultiFactorAuthAge` | Segundos desde el MFA | Reautenticar para acciones sensibles | |
| `aws:RequestedRegion` | Región a la que va la llamada | Restringir Regiones | Excluir servicios globales |
| `aws:PrincipalTag/k` | Tag del principal o de la sesión | ABAC | |
| `aws:ResourceTag/k` | Tag del recurso existente | ABAC | No todos los servicios o acciones la soportan |
| `aws:RequestTag/k` | Tag que se envía en la petición | Obligar a etiquetar al crear | |
| `aws:TagKeys` | Conjunto de claves de tag enviadas | Limitar qué tags se pueden poner | Multivalor: `ForAllValues` o `ForAnyValue` |
| `aws:ViaAWSService` | Un servicio llama usando las credenciales del principal | Permitir que Athena lea S3 aunque la IP no sea la tuya | No aplica a service roles ni service principals |
| `aws:CalledVia` | Cadena de servicios | Permitir una key solo vía DynamoDB o CloudFormation | Multivalor |
| `aws:SecureTransport` | La petición usa TLS | Denegar HTTP | |
| `aws:PrincipalIsAWSService` | El caller es un servicio | Excepción en `Deny` amplios | |

### 4.1 `BoolIfExists` y MFA: el detalle que cae

La clave `aws:MultiFactorAuthPresent` **no existe** en peticiones firmadas con access keys largas. Compara:

```json
{
  "Sid": "DenyWithoutMFA",
  "Effect": "Deny",
  "NotAction": [
    "iam:CreateVirtualMFADevice", "iam:EnableMFADevice", "iam:ListMFADevices",
    "iam:ListVirtualMFADevices", "iam:ResyncMFADevice", "iam:GetUser", "sts:GetSessionToken"
  ],
  "Resource": "*",
  "Condition": { "BoolIfExists": { "aws:MultiFactorAuthPresent": "false" } }
}
```

| Petición | `Bool` = false en Deny | `BoolIfExists` = false en Deny |
|---|---|---|
| Consola sin MFA (clave = false) | Deniega | Deniega |
| Consola con MFA (clave = true) | No deniega | No deniega |
| CLI con access key larga (clave ausente) | **No deniega** (agujero) | Deniega |
| CLI tras `GetSessionToken` con MFA | No deniega | No deniega |

Con `Allow` se invierte el razonamiento: usa `"Bool": {"aws:MultiFactorAuthPresent": "true"}`, porque `BoolIfExists` true en un `Allow` dejaría pasar a quien no trae la clave. `NotAction` deja que el usuario registre su MFA.

Ojo: ese `Deny` aplicado a un role de máquina (EC2, Lambda) lo rompe, porque esas sesiones nunca llevan MFA. Es para humanos.

### 4.2 Operadores y multivalor

- Varias claves dentro de un bloque `Condition` se combinan con **AND**; varios valores de una misma clave, con **OR** (con operadores negados se comporta como NOR).
- `ForAllValues` devuelve `true` si la clave **no existe**. En un `Allow`, acompáñalo de `"Null": {"aws:TagKeys": "false"}` o de un `aws:RequestTag` obligatorio.
- `StringEquals` no interpreta `*`; `StringLike` sí. Un ARN con comodines necesita `ArnLike`.

## 5. RBAC y ABAC

**RBAC**: un role por función (`Developer`, `DBA`, `Billing`), con políticas que listan recursos. Sencillo de auditar, pero cada proyecto nuevo implica editar políticas o crear roles.

**ABAC**: una política que compara atributos del principal con los del recurso. Al crear un recurso con el tag correcto, el acceso funciona sin cambiar políticas. Escala con equipos y proyectos, pero depende de que **los tags sean confiables**: si alguien puede cambiar los tags, puede darse acceso.

Política ABAC completa: actuar solo sobre instancias del propio proyecto, obligar a etiquetarlas al crearlas e impedir manipular el tag.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ManageOwnProjectInstances",
      "Effect": "Allow",
      "Action": ["ec2:StartInstances", "ec2:StopInstances", "ec2:RebootInstances"],
      "Resource": "arn:aws:ec2:*:*:instance/*",
      "Condition": {
        "StringEquals": { "aws:ResourceTag/project": "${aws:PrincipalTag/project}" }
      }
    },
    {
      "Sid": "LaunchOnlyTagged",
      "Effect": "Allow",
      "Action": "ec2:RunInstances",
      "Resource": ["arn:aws:ec2:*:*:instance/*", "arn:aws:ec2:*:*:volume/*"],
      "Condition": {
        "StringEquals": { "aws:RequestTag/project": "${aws:PrincipalTag/project}" },
        "ForAllValues:StringEquals": { "aws:TagKeys": ["project", "Name", "env"] }
      }
    },
    {
      "Sid": "LaunchSupportingResources",
      "Effect": "Allow",
      "Action": "ec2:RunInstances",
      "Resource": [
        "arn:aws:ec2:*::image/*", "arn:aws:ec2:*:*:subnet/*",
        "arn:aws:ec2:*:*:security-group/*", "arn:aws:ec2:*:*:network-interface/*",
        "arn:aws:ec2:*:*:key-pair/*", "arn:aws:ec2:*:*:launch-template/*"
      ]
    },
    {
      "Sid": "TagOnlyAtCreation",
      "Effect": "Allow",
      "Action": "ec2:CreateTags",
      "Resource": "arn:aws:ec2:*:*:*/*",
      "Condition": { "StringEquals": { "ec2:CreateAction": "RunInstances" } }
    }
  ]
}
```

Por qué cuatro statements: `RunInstances` autoriza varios tipos de recurso a la vez, y la imagen o la subnet no llevan `aws:RequestTag`. Si pones la condición sobre `Resource: "*"` la llamada siempre falla. Es un error clásico.

De dónde sale `aws:PrincipalTag`:

- Tags del IAM user o role.
- **Session tags** pasados en `AssumeRole`, o en la aserción SAML o el token OIDC.
- Atributos para access control de **IAM Identity Center**.
- Tags que pone **EKS Pod Identity** (`kubernetes-namespace`, `eks-cluster-arn`, etc.).

| Escenario | RBAC | ABAC |
|---|---|---|
| Pocas funciones estables, auditoría sencilla | Preferible | Excesivo |
| Decenas de proyectos que cambian cada mes, "sin actualizar políticas" | Explosión de roles | Preferible |
| Servicio sin soporte de `aws:ResourceTag` para la acción | Necesario | No posible |

## 6. Permissions boundaries para delegar

Problema: los equipos quieren crear sus roles de Lambda y EC2. Si les das `iam:CreateRole` y `iam:AttachRolePolicy`, pueden crear un role administrador y usarlo. Solución: dejarles crear roles **solo si adjuntan un boundary** que tú defines.

### 6.1 La política boundary (el techo)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ServiceCeiling",
      "Effect": "Allow",
      "Action": ["s3:*", "dynamodb:*", "sqs:*", "sns:*", "logs:*", "cloudwatch:*",
                 "xray:*", "lambda:*", "secretsmanager:GetSecretValue", "kms:Decrypt"],
      "Resource": "*"
    }
  ]
}
```

IAM y Organizations no aparecen, así que ningún role con este boundary puede tocar IAM, tenga la identity-based policy que tenga.

### 6.2 La política del desarrollador delegado

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CreateAndModifyRolesOnlyWithBoundary",
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole", "iam:PutRolePolicy", "iam:DeleteRolePolicy",
        "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:PutRolePermissionsBoundary"
      ],
      "Resource": "arn:aws:iam::111122223333:role/app/*",
      "Condition": {
        "StringEquals": {
          "iam:PermissionsBoundary": "arn:aws:iam::111122223333:policy/AppBoundary"
        }
      }
    },
    {
      "Sid": "ManageOwnRolesAndPolicies",
      "Effect": "Allow",
      "Action": [
        "iam:GetRole", "iam:ListRoles", "iam:DeleteRole", "iam:TagRole",
        "iam:UpdateAssumeRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies",
        "iam:CreatePolicy", "iam:CreatePolicyVersion", "iam:DeletePolicyVersion",
        "iam:GetPolicy", "iam:GetPolicyVersion", "iam:ListPolicies"
      ],
      "Resource": [
        "arn:aws:iam::111122223333:role/app/*",
        "arn:aws:iam::111122223333:policy/app/*"
      ]
    },
    {
      "Sid": "PassOnlyAppRolesToKnownServices",
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::111122223333:role/app/*",
      "Condition": {
        "StringEquals": { "iam:PassedToService": ["lambda.amazonaws.com", "ec2.amazonaws.com"] }
      }
    },
    {
      "Sid": "NoBoundaryRemoval",
      "Effect": "Deny",
      "Action": ["iam:DeleteRolePermissionsBoundary", "iam:DeleteUserPermissionsBoundary"],
      "Resource": "*"
    },
    {
      "Sid": "NoBoundaryPolicyEdit",
      "Effect": "Deny",
      "Action": ["iam:CreatePolicyVersion", "iam:DeletePolicy",
                 "iam:DeletePolicyVersion", "iam:SetDefaultPolicyVersion"],
      "Resource": "arn:aws:iam::111122223333:policy/AppBoundary"
    }
  ]
}
```

Las piezas y qué ataque cierra cada una:

| Pieza | Sin ella |
|---|---|
| `iam:PermissionsBoundary` en `CreateRole` | Crea un role sin techo |
| La misma condición en `AttachRolePolicy` y `PutRolePolicy` | Añade permisos a un role existente sin boundary |
| Path `/app/*` | Modifica el role del administrador o del pipeline |
| Deny de `Delete*PermissionsBoundary` | Quita el techo después de crear el role |
| Deny sobre la política boundary | Edita el techo |
| `PassRole` acotado | Pasa un role más potente a una Lambda propia |

**Boundary vs SCP**: el SCP aplica a toda la cuenta y lo gestiona la organización. El boundary aplica a identidades concretas. "Permitir que los developers creen roles sin escalar privilegios" es boundary; "que nadie en la OU pueda usar otra Región" es SCP.

## 7. Roles, trust policies y STS

### 7.1 Las dos políticas de un role

Un role tiene una **trust policy** (quién puede asumirlo, resource-based) y **permissions policies** (qué puede hacer la sesión). Para asumirlo:

- **Misma cuenta, trust policy que nombra el ARN del principal**: la trust policy es suficiente.
- **Misma cuenta, trust policy con `:root`**: además el principal necesita `sts:AssumeRole` en su identity-based policy.
- **Cross-account**: siempre las dos partes.
- Un role **ya no se confía a sí mismo implícitamente** (cambio de septiembre de 2022). Si una sesión necesita volver a asumir su propio role, hay que ponerlo en la trust policy.

Si pones en `Principal` el ARN de un role y borras ese role, IAM guarda su ID único (`AROA...`). Aunque lo recrees con el mismo nombre, la confianza queda rota y hay que volver a guardar la trust policy.

### 7.2 APIs de STS

| API | Quién llama | Duración (min, máx, default) | MFA | Session policy | Uso |
|---|---|---|---|---|---|
| `AssumeRole` | IAM user o role | 15 min, máximo del role (hasta 12 h), 1 h | Sí | Sí | Cross-account, elevación |
| `AssumeRoleWithSAML` | Cualquiera con aserción SAML | 15 min, máximo del role, 1 h | No | Sí | Federación empresarial |
| `AssumeRoleWithWebIdentity` | Cualquiera con JWT OIDC | 15 min, máximo del role, 1 h | No | Sí | GitHub Actions, IRSA, apps |
| `GetSessionToken` | IAM user o root | 15 min, 36 h, 12 h (root: máx. 1 h) | Sí | No | Meter MFA en la CLI con un IAM user |
| `GetFederationToken` | IAM user o root | 15 min, 36 h, 12 h (root: máx. 1 h) | No | Sí | Broker propio de identidad (legado) |
| `AssumeRoot` | Management account o delegated admin | Hasta 15 min | - | Task policy | Tareas root en cuentas miembro |
| `GetScopedCredentials` | Una sesión de role | Lo que quede de la sesión | No | Scope down policy | Recortar permisos de una sesión existente |
| `GetCallerIdentity` | Cualquiera | - | - | - | "¿Quién soy?"; no requiere permisos ni se puede denegar |

Restricciones que se preguntan: con credenciales de `GetSessionToken` no puedes llamar a IAM salvo que hubiera MFA, y de STS solo unas pocas operaciones, entre ellas `AssumeRole`. Con las de `GetFederationToken` no puedes llamar a IAM desde CLI o API.

**Role chaining**: usar las credenciales de un role para asumir otro. La sesión resultante está limitada a **1 hora**, aunque el segundo role tenga `MaxSessionDuration` de 12 h. Si pides más con `DurationSeconds`, la llamada **falla**. Escenario típico: "un job de 3 horas falla a la hora": o renuevas la sesión desde el código o evitas el encadenamiento.

**Endpoints regionales**: usa el endpoint STS regional por latencia y para no depender de una sola Región.

### 7.3 Session tags y source identity

`AssumeRole` acepta `Tags` y `TransitiveTagKeys`. Los transitivos se conservan en role chaining. La trust policy debe permitir `sts:TagSession`; si falta, `AssumeRole` con tags falla con AccessDenied, y es la causa número uno de fallos de ABAC con federación.

`SourceIdentity` queda grabado en CloudTrail y **no se puede cambiar** durante el encadenamiento. Sirve para saber qué persona real estaba detrás de un role compartido. Requiere `sts:SetSourceIdentity` en la trust policy.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "AWS": "arn:aws:iam::111122223333:role/cicd" },
    "Action": ["sts:AssumeRole", "sts:TagSession", "sts:SetSourceIdentity"],
    "Condition": {
      "StringEquals": { "aws:RequestTag/project": ["alpha", "beta"] },
      "StringLike": { "sts:RoleSessionName": "deploy-*" }
    }
  }]
}
```

### 7.4 External ID y confused deputy

**Cross-account (terceros)**: un proveedor SaaS asume roles en las cuentas de muchos clientes. Si otro cliente le da el ARN de *tu* role, el proveedor podría operar en tu cuenta en su nombre. El **external ID**, único por cliente y generado por el proveedor, lo evita:

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::444455556666:root" },
  "Action": "sts:AssumeRole",
  "Condition": { "StringEquals": { "sts:ExternalId": "b7d1c0c2-example" } }
}
```

No es un secreto ni un password: es un identificador que el proveedor siempre manda. No sustituye a MFA ni se usa entre cuentas propias.

**Cross-service**: un servicio de AWS con permiso en tu recurso podría actuar por cuenta de otro cliente. Se evita con `aws:SourceArn`, `aws:SourceAccount` o `aws:SourceOrgID` en la resource-based policy:

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "sns.amazonaws.com" },
  "Action": "sqs:SendMessage",
  "Resource": "arn:aws:sqs:us-east-1:111122223333:pedidos",
  "Condition": { "ArnEquals": { "aws:SourceArn": "arn:aws:sns:us-east-1:111122223333:eventos" } }
}
```

| Enunciado | Respuesta |
|---|---|
| "Third-party vendor needs access to our account" | Role + external ID |
| "Ensure only our CloudTrail trail/SNS topic can write" | `aws:SourceArn` / `aws:SourceAccount` |
| "Any account in our organization" | `aws:PrincipalOrgID` |

### 7.5 Revocar sesiones

Las credenciales temporales no se pueden borrar. Lo que se hace es denegar todo a las sesiones emitidas antes de un instante. El botón **Revoke active sessions** añade la inline policy `AWSRevokeOlderSessions`:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Deny",
    "Action": "*",
    "Resource": "*",
    "Condition": { "DateLessThan": { "aws:TokenIssueTime": "2026-12-26T10:00:00Z" } }
  }]
}
```

- Afecta a **todos** los que usan el role, no solo al atacante. Los legítimos vuelven a autenticarse; una instancia EC2 recibirá credenciales nuevas (AWS documenta que la política cubre también unos 30 segundos hacia el futuro).
- Cambiar la trust policy impide **nuevas** sesiones, pero **no** corta las existentes. Trampa habitual.
- No se puede revocar un service-linked role. Los roles creados por IAM Identity Center se revocan desde Identity Center.
- Desactivar la access key de un IAM user no invalida las sesiones de `AssumeRole` que ya creó.

### 7.6 PassRole, service roles y service-linked roles

`iam:PassRole` no es una API: es un permiso que se comprueba cuando entregas un role a un servicio (Lambda, EC2, ECS, CodePipeline, CloudFormation). Por eso **no hay un evento `PassRole` en CloudTrail**; lo ves en el parámetro del `CreateFunction` o `RunInstances`.

Error típico: `User is not authorized to perform: iam:PassRole on resource ...`. Arreglo: conceder `iam:PassRole` sobre **ese** ARN y con `iam:PassedToService`. Nunca `Resource: "*"`, que equivale a escalar privilegios a cualquier role pasable.

| | Service role | Service-linked role |
|---|---|---|
| Quién lo define | Tú | El servicio |
| Permisos | Editables | Fijos, no editables |
| Trust policy | Editable | Solo el servicio |
| Path | Cualquiera | `/aws-service-role/servicio.amazonaws.com/` |
| SCP / RCP | El SCP aplica | Exento |
| Borrado | Libre | Solo cuando el servicio ya no lo usa |
| Permiso para crearlo | `iam:CreateRole` + `iam:PassRole` | `iam:CreateServiceLinkedRole` |

### 7.7 Instance profiles e IMDSv2

EC2 no usa un role directamente, sino un **instance profile**, un contenedor con **un único role**. La consola lo crea por ti con el mismo nombre; con CLI, CloudFormation o Terraform hay que crearlo explícitamente. Se puede asociar o cambiar en una instancia en marcha sin reiniciar.

**IMDSv2** exige una petición `PUT` para obtener un token de sesión y ese token en cada `GET`. Frena SSRF y proxies abiertos, que normalmente no permiten hacer `PUT` con cabeceras propias.

```bash
TOKEN=$(curl -sX PUT "http://169.254.169.254/latest/api/token" \
  -H "X-aws-ec2-metadata-token-ttl-seconds: 21600")
curl -s -H "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/iam/security-credentials/

# Forzar IMDSv2 en una instancia existente
aws ec2 modify-instance-metadata-options --instance-id i-0123456789abcdef0 \
  --http-tokens required --http-put-response-hop-limit 1

# Default para lanzamientos nuevos de la cuenta en esta Región
aws ec2 modify-instance-metadata-defaults --http-tokens required
```

- `HttpPutResponseHopLimit`: con 1, un contenedor en red bridge no llega a IMDS. Súbelo a 2 si un contenedor lo necesita de verdad; déjalo en 1 para impedir que los pods hereden el role del nodo.
- Imponerlo: SCP con `Deny ec2:RunInstances` si `ec2:MetadataHttpTokens` no es `required`, declarative policies de EC2 en la organización, y regla de Config `ec2-imdsv2-check` para detectar.
- Migración: la métrica de CloudWatch `MetadataNoToken` indica cuántas llamadas IMDSv1 quedan. Si es 0, puedes exigir v2 sin romper nada.

## 8. Federación e identidad de personas

### 8.1 Mapa de decisión

| Necesitas | Usa |
|---|---|
| Empleados, muchas cuentas, SSO y permisos centralizados | **IAM Identity Center** |
| Empleados, una sola cuenta o un IdP SAML con necesidades especiales | IAM SAML provider + `AssumeRoleWithSAML` |
| CI/CD externo (GitHub Actions, GitLab) | IAM OIDC provider + `AssumeRoleWithWebIdentity` |
| Usuarios finales de una app web o móvil | **Amazon Cognito** |
| Servidores on-premises con certificados X.509 | **IAM Roles Anywhere** |
| Pods en EKS | EKS Pod Identity o IRSA |
| Cargas que necesitan Active Directory real | AWS Managed Microsoft AD |

### 8.2 SAML 2.0

Flujo: el usuario se autentica en el IdP, este devuelve una aserción firmada, el navegador la envía a `https://signin.aws.amazon.com/saml`, AWS llama a `AssumeRoleWithSAML` y crea la sesión. La aserción incluye los atributos `Role` (par role ARN y provider ARN), `RoleSessionName` y, opcionalmente, `SessionDuration` y tags de sesión.

```json
{
  "Effect": "Allow",
  "Principal": { "Federated": "arn:aws:iam::111122223333:saml-provider/CorpIdP" },
  "Action": ["sts:AssumeRoleWithSAML", "sts:TagSession"],
  "Condition": { "StringEquals": { "SAML:aud": "https://signin.aws.amazon.com/saml" } }
}
```

Fallo habitual: caduca el certificado de firma del IdP y todo el mundo recibe `Invalid SAML response`; hay que actualizar el metadata del provider.

### 8.3 OIDC: GitHub Actions sin access keys

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "Federated": "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com"
    },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:example-org/app:ref:refs/heads/main"
      }
    }
  }]
}
```

```yaml
permissions:
  id-token: write   # imprescindible para pedir el JWT
  contents: read
steps:
  - uses: aws-actions/configure-aws-credentials@v4
    with:
      role-to-assume: arn:aws:iam::111122223333:role/github-deploy
      aws-region: us-east-1
```

Si no restringes `sub`, un repositorio ajeno podría asumir el role. IAM lo comprueba al crear o actualizar la trust policy: rechaza políticas para el IdP de GitHub sin `sub` o con un valor que sea solo comodines.

### 8.4 IAM Identity Center

Es la respuesta por defecto para "acceso de empleados a múltiples cuentas". Componentes:

- **Identity source**: directorio propio, Active Directory (Managed Microsoft AD o AD Connector) o IdP externo por SAML 2.0.
- **SCIM**: aprovisiona y desaprovisiona users y groups automáticamente desde el IdP. SAML autentica; **SCIM sincroniza**. Sin SCIM tendrías que crear a mano cada usuario.
- **Permission set**: plantilla de permisos (AWS managed, customer managed, inline y boundary). Al asignarlo a (grupo, cuenta), Identity Center crea en la cuenta un role `AWSReservedSSO_...`.
- **Duración**: por permission set, 1 h por defecto, máximo 12 h. La sesión del portal es otra configuración: 8 h por defecto.
- **ABAC**: *attributes for access control* envía atributos del usuario como session tags, utilizables con `aws:PrincipalTag`.
- **Trusted identity propagation**: propaga la identidad de la persona, no solo la del role, a servicios de datos como Redshift, Athena, Lake Formation o S3 Access Grants, para autorizar y auditar por usuario.
- **Delegated administrator**: puede administrar Identity Center desde una cuenta miembro, sin usar la management account.
- **Multi-Region**: una organization instance conectada a un IdP externo puede replicarse a otras Regiones; exige una customer managed KMS key multi-Region. Mejora la resiliencia del acceso.

Detalle: una customer managed policy referenciada en un permission set tiene que **existir en cada cuenta destino** con el mismo nombre y path. Si falta, el aprovisionamiento falla; se resuelve desplegándola antes con StackSets.

```bash
aws configure sso          # crea el perfil con sso-session
aws sso login --profile dev
aws sts get-caller-identity --profile dev
```

### 8.5 Amazon Cognito

- **User pool**: directorio y servidor OIDC/OAuth 2.0 de usuarios finales. Emite **JWT** (ID, access y refresh token). Se integra con ALB (`authenticate-cognito`) y API Gateway.
- **Identity pool**: cambia un token (de un user pool, SAML, OIDC, o incluso un invitado) por **credenciales temporales de AWS**.

"La app móvil debe subir directamente a S3 con acceso solo a su prefijo": identity pool y una política con `${cognito-identity.amazonaws.com:sub}`. "La API necesita login de usuarios": user pool. Cognito no es para acceso de empleados a la consola.

### 8.6 AWS Directory Service

| Opción | Qué es | Elígela si | No la elijas si |
|---|---|---|---|
| **AWS Managed Microsoft AD** | Windows Server AD real, Multi-AZ | Necesitas trusts, Group Policy, RDS SQL Server, FSx for Windows, compartir con varias cuentas, multi-Region (Enterprise Edition) | Solo quieres reutilizar tu AD on-premises sin nada en AWS |
| **AD Connector** | Proxy a tu AD existente; no guarda ni replica datos | Quieres que Identity Center, WorkSpaces o el domain join usen tu AD on-premises | Necesitas resistir la caída del enlace, RDS o FSx con AD, o trusts |
| **Simple AD** | Compatible basado en Samba 4 | Casos pequeños y baratos | Necesitas trusts, MFA o integración con Identity Center |

**Estado actual**: Simple AD está en modo maintenance (anunciado el 30 de junio de 2026): ya no admite clientes nuevos. AWS recomienda Managed Microsoft AD o AD Connector. Existe también una **Hybrid Edition** de Managed Microsoft AD que extiende tu dominio autogestionado a AWS.

### 8.7 IAM Roles Anywhere

Da credenciales temporales a cargas **fuera de AWS** con certificados X.509. Piezas:

1. **Trust anchor**: tu CA (AWS Private CA o una CA externa).
2. **Profile**: qué roles se pueden asumir, con session policy opcional.
3. **Role** que confía en `rolesanywhere.amazonaws.com` con `sts:AssumeRole`, `sts:TagSession` y `sts:SetSourceIdentity`.

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "rolesanywhere.amazonaws.com" },
  "Action": ["sts:AssumeRole", "sts:TagSession", "sts:SetSourceIdentity"],
  "Condition": {
    "StringEquals": { "aws:PrincipalTag/x509Subject/CN": "backup-server-01" },
    "ArnEquals": {
      "aws:SourceArn": "arn:aws:rolesanywhere:us-east-1:111122223333:trust-anchor/TA_ID"
    }
  }
}
```

```ini
[profile onprem]
credential_process = aws_signing_helper credential-process --certificate /etc/pki/host.pem --private-key /etc/pki/host.key --trust-anchor-arn arn:aws:rolesanywhere:us-east-1:111122223333:trust-anchor/TA_ID --profile-arn arn:aws:rolesanywhere:us-east-1:111122223333:profile/P_ID --role-arn arn:aws:iam::111122223333:role/backup
```

La sesión dura de 15 minutos a 12 horas. Si no restringes por atributos del certificado, **cualquier** certificado de esa CA puede asumir el role. Alternativa cuando solo necesitas Systems Manager: hybrid activations.

### 8.8 IRSA y EKS Pod Identity

**IRSA**: el cluster tiene un issuer OIDC; creas un IAM OIDC provider por cluster y anotas el service account con el ARN del role. El SDK llama a `AssumeRoleWithWebIdentity` con el token proyectado.

```json
{
  "Effect": "Allow",
  "Principal": {
    "Federated": "arn:aws:iam::111122223333:oidc-provider/oidc.eks.us-east-1.amazonaws.com/id/EXAMPLE"
  },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": {
    "StringEquals": {
      "oidc.eks.us-east-1.amazonaws.com/id/EXAMPLE:sub": "system:serviceaccount:pagos:api",
      "oidc.eks.us-east-1.amazonaws.com/id/EXAMPLE:aud": "sts.amazonaws.com"
    }
  }
}
```

**EKS Pod Identity**: un agente (DaemonSet, ya incluido en EKS Auto Mode) entrega credenciales, y una *association* une cluster, namespace y service account con un role. La trust policy es la misma para todos los clusters:

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "pods.eks.amazonaws.com" },
  "Action": ["sts:AssumeRole", "sts:TagSession"]
}
```

| Criterio | IRSA | EKS Pod Identity |
|---|---|---|
| OIDC provider por cluster | Sí | No |
| Reutilizar el role en muchos clusters | Hay que editar la trust policy por cluster | Sin cambios |
| Session tags para ABAC | No automáticos | Sí: namespace, service account, cluster; son transitivos |
| Cross-account | Asumiendo un role remoto o con el OIDC provider en la otra cuenta | Target role en la association (encadenado) |
| Fargate | Sí | **No** |
| Windows, EKS Anywhere, Kubernetes propio en EC2 | IRSA o equivalente autogestionado | **No**: solo nodos Linux EC2 en EKS |

En ambos casos bloquea el acceso de los pods a IMDS (hop limit 1), o podrán usar el role del nodo.

## 9. Rotación de credenciales

### 9.1 Secrets Manager: cómo rota por dentro

Cada secreto tiene versiones marcadas con **staging labels**: `AWSCURRENT` (la válida), `AWSPENDING` (en curso) y `AWSPREVIOUS` (la anterior). `GetSecretValue` devuelve `AWSCURRENT` si no pides otra cosa.

La rotación con Lambda llama a tu función cuatro veces, con `Step`, `SecretId` y `ClientRequestToken`:

| Paso | Qué hace | Si falla |
|---|---|---|
| `createSecret` | Genera la credencial nueva y la guarda como `AWSPENDING` | Falta `secretsmanager:PutSecretValue` o KMS |
| `setSecret` | Cambia la credencial en la base de datos o servicio | Sin red a la DB o credencial actual incorrecta |
| `testSecret` | Prueba a conectarse con `AWSPENDING` | Permisos de la DB |
| `finishSecret` | Mueve `AWSCURRENT` a la versión nueva | La versión antigua pasa a `AWSPREVIOUS` |

```python
import boto3

sm = boto3.client("secretsmanager")

def handler(event, _ctx):
    arn, token, step = event["SecretId"], event["ClientRequestToken"], event["Step"]
    meta = sm.describe_secret(SecretId=arn)
    if not meta.get("RotationEnabled"):
        raise ValueError("Rotation is not enabled")
    stages = meta["VersionIdsToStages"].get(token, [])
    if "AWSCURRENT" in stages:          # idempotencia: ya terminó
        return
    if "AWSPENDING" not in stages:
        raise ValueError("Version not staged as AWSPENDING")

    if step == "createSecret":
        try:
            sm.get_secret_value(SecretId=arn, VersionId=token, VersionStage="AWSPENDING")
        except sm.exceptions.ResourceNotFoundException:
            pwd = sm.get_random_password(PasswordLength=32, ExcludePunctuation=True)["RandomPassword"]
            sm.put_secret_value(SecretId=arn, ClientRequestToken=token,
                                SecretString=pwd, VersionStages=["AWSPENDING"])
    elif step == "setSecret":
        apply_to_service(arn, token)     # específico del sistema
    elif step == "testSecret":
        verify_login(arn, token)         # específico del sistema
    elif step == "finishSecret":
        current = next(v for v, s in meta["VersionIdsToStages"].items() if "AWSCURRENT" in s)
        sm.update_secret_version_stage(SecretId=arn, VersionStage="AWSCURRENT",
                                       MoveToVersionId=token, RemoveFromVersionId=current)
```

Permisos necesarios:

- La función necesita `DescribeSecret`, `GetSecretValue`, `PutSecretValue`, `UpdateSecretVersionStage`, `GetRandomPassword`, y KMS si usas una customer managed key.
- La función necesita una resource-based policy que permita `lambda:InvokeFunction` a `secretsmanager.amazonaws.com`, idealmente con `aws:SourceAccount`.
- **Red**: si la DB está en subnets privadas, la función va en la VPC, y entonces necesita llegar **también** al endpoint de Secrets Manager (interface endpoint o NAT). Causa típica de "rotation timed out".

Programación: `rate()` o `cron()` en UTC, con una ventana. Puedes rotar tan a menudo como cada **4 horas**.

### 9.2 Single user vs alternating users

| | Single user | Alternating users |
|---|---|---|
| Usuarios en la DB | Uno | Dos (`app` y `app_clone`) |
| Riesgo durante la rotación | Hueco breve: password cambiada, secreto aún no actualizado | Casi nulo: ambos juegos de credenciales siguen válidos |
| Requisito extra | Ninguno (en general) | Otro secreto con un **superuser** |
| Elígelo si | Simplicidad, la app reintenta | Alta disponibilidad, sin errores de autenticación |

Las conexiones abiertas no se cortan al rotar: la autenticación solo ocurre al conectar. La app debe **volver a leer el secreto** cuando falle la autenticación. Usa los clientes de caché de Secrets Manager o la Lambda extension para no llamar en cada petición.

### 9.3 Managed rotation

Para el **master user** de RDS, Aurora, DocumentDB y el admin de Redshift, el servicio gestiona secreto y rotación **sin Lambda** (`ManageMasterUserPassword`). Hay managed rotation también para app client secrets de Cognito, certificados TLS de ECS Service Connect y *managed external secrets* de partners. "Rotar la contraseña master con el menor esfuerzo operativo" apunta aquí. Para el usuario de la aplicación, usa Lambda con alternating users, o IAM database authentication si cabe.

### 9.4 Réplica multi-Region y cross-account

- **Réplica**: el secreto primario se replica con el mismo nombre y sufijo de ARN; solo cambia la Región. La rotación se configura **solo en el primario** y se propaga. Las réplicas son de solo lectura; en un DR se **promueve** la réplica a secreto independiente. La réplica copia el host de la DB de origen: añade el endpoint regional si lo necesitas.
- **Cross-account**: tres permisos, y los tres se preguntan: (1) resource policy en el secreto, (2) key policy de una **customer managed key** con `kms:Decrypt` para la otra cuenta, y (3) identity-based policy en el principal de destino. La clave `aws/secretsmanager` no sirve para cross-account.

### 9.5 Secrets Manager vs Parameter Store

| | Secrets Manager | Parameter Store standard | Parameter Store advanced |
|---|---|---|---|
| Rotación integrada | Sí | No | No |
| Tamaño | 64 KB | 4 KB | 8 KB |
| Cantidad por cuenta y Región | Muy alta | 10.000 | 100.000 |
| Réplica multi-Region | Sí | No | No |
| Cross-account | Resource policy + CMK | No | Sí, compartiendo con AWS RAM |
| Políticas de expiración y notificación | No aplica | No | Sí |
| Coste | Por secreto y llamadas | Sin cargo adicional | Con cargo |

"Configuración no sensible o secreto que no rota, al menor coste": Parameter Store (`SecureString` si es sensible). "Rotación automática": Secrets Manager. Parameter Store puede referenciar secretos con `/aws/reference/secretsmanager/nombre`. No se puede bajar de advanced a standard.

### 9.6 Access keys de IAM users

La mejor rotación es no tenerlas. Cuando no hay alternativa: crea la segunda key, despliega, comprueba con `GetAccessKeyLastUsed`, **desactiva** la vieja, espera y bórrala. Detección: regla de Config `access-keys-rotated` con `maxAccessKeyAge`, más remediación con Systems Manager Automation (por ejemplo `AWSConfigRemediation-RevokeUnusedIAMUserCredentials`).

## 10. MFA y root

### 10.1 MFA

Tipos: passkeys y security keys FIDO2 (resistentes a phishing, la opción preferida), TOTP virtual y tokens hardware TOTP. Un usuario puede registrar varios dispositivos.

Desde CLI con un IAM user:

```bash
aws sts get-session-token \
  --serial-number arn:aws:iam::111122223333:mfa/ana --token-code 123456 --duration-seconds 3600
```

O con un role que exige MFA en la trust policy, añadiendo `mfa_serial` y `role_arn` al perfil.

**S3 MFA Delete** es distinto: lo habilita solo el **root user** del dueño del bucket, por CLI o API, y exige versioning.

### 10.2 Root centralizado en cuentas miembro

IAM permite **centralized root access** desde la management account o un delegated administrator:

- **Root credentials management**: eliminar passwords, access keys, certificados y MFA del root de las cuentas miembro, e impedir su recuperación. Las cuentas nuevas creadas desde Organizations nacen sin credenciales de root.
- **Privileged root actions**: sesiones root de hasta **15 minutos** acotadas a una tarea con `sts:AssumeRoot` y una task policy:

| Task policy | Para |
|---|---|
| `IAMDeleteRootUserCredentials` | Borrar credenciales root |
| `IAMCreateRootUserPassword` | Permitir recuperar el password |
| `IAMAuditRootUserCredentials` | Auditar |
| `S3UnlockBucketPolicy` | Borrar una bucket policy que bloquea a todos |
| `SQSUnlockQueuePolicy` | Lo mismo para una queue policy |

```bash
aws iam enable-organizations-root-credentials-management
aws iam enable-organizations-root-sessions
aws sts assume-root --target-principal 444455556666 \
  --task-policy-arn arn=arn:aws:iam::aws:policy/root-task/S3UnlockBucketPolicy \
  --duration-seconds 900
```

Escenario: "alguien puso una bucket policy que niega a todos, y ni el admin puede entrar". Antes: entrar como root de esa cuenta. Ahora, con menos riesgo: `AssumeRoot` con `S3UnlockBucketPolicy`. En la **management account** el root sigue existiendo: MFA y sin access keys.

## 11. IAM Access Analyzer y mínimo privilegio

### 11.1 Los tres analizadores

| Analizador | Responde | Alcance | Coste |
|---|---|---|---|
| **External access** | ¿Qué recursos son accesibles desde fuera de mi zona de confianza? | Por Región; zona = cuenta u organización | Sin cargo |
| **Internal access** | ¿Quién *dentro* de la organización puede llegar a estos recursos críticos? | Recursos que eliges: S3 (y directory buckets), snapshots de RDS, tablas y streams de DynamoDB | De pago |
| **Unused access** | ¿Qué roles, keys, passwords y permisos no se usan? | Users y roles; basta uno, no hace falta por Región | De pago por role o user |

El de external access usa razonamiento lógico sobre las políticas, **no** logs: dice qué *podría* ocurrir aunque nadie haya accedido. Para saber si alguien accedió, CloudTrail data events.

La zona de confianza "organization" evita findings por compartir entre cuentas propias. Los casos intencionados se archivan con **archive rules**. Los findings van a EventBridge (`source: aws.access-analyzer`) y a Security Hub.

### 11.2 Validación, checks y generación

- **Policy validation** (`ValidatePolicy`): más de cien comprobaciones de gramática y buenas prácticas (errors, security warnings, suggestions).
- **Custom policy checks**: con razonamiento automático, ideales en CI/CD:
  - `CheckNoNewAccess`: ¿la versión nueva concede más que la de referencia?
  - `CheckAccessNotGranted`: ¿concede alguna de estas acciones prohibidas?
  - `CheckNoPublicAccess`: ¿esta resource-based policy abre el recurso al público?
- **Policy generation**: analiza hasta **90 días** de CloudTrail y genera una política con lo usado. Necesita un trail y un service role. No identifica todas las acciones a nivel de datos: revísala.

En un pipeline:

```bash
R=$(aws accessanalyzer check-no-new-access \
  --existing-policy-document file://main/policy.json \
  --new-policy-document file://pr/policy.json \
  --policy-type IDENTITY_POLICY --query result --output text)
[ "$R" = "PASS" ] || { echo "La política amplía permisos"; exit 1; }

aws accessanalyzer check-access-not-granted \
  --policy-document file://pr/policy.json --policy-type IDENTITY_POLICY \
  --access actions=iam:PassRole,cloudtrail:StopLogging,kms:ScheduleKeyDeletion
```

### 11.3 Last accessed y credential report

- **Last accessed information** (Access Advisor): por user, role, group o policy, qué servicios se han usado y cuándo; para algunos servicios, a nivel de acción. Desde la management account también por OU o cuenta, útil para afinar SCPs. APIs: `GenerateServiceLastAccessedDetails` y `GetServiceLastAccessedDetails`.
- **Credential report**: CSV de **todos los IAM users** con estado de password, MFA y las dos primeras access keys. Se genera como mucho cada **4 horas**. No incluye roles ni service-specific credentials.

| Pregunta | Herramienta |
|---|---|
| ¿Qué users no tienen MFA? | Credential report o Config `iam-user-mfa-enabled` |
| ¿Qué servicios no usa este role? | Last accessed |
| Genera una política a partir del uso real | Access Analyzer policy generation |
| Vigila continuamente permisos sin usar en la organización | Unused access analyzer |
| ¿Qué buckets están compartidos con terceros? | External access analyzer |
| ¿Qué role puede leer este bucket crítico? | Internal access analyzer |

## 12. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la alternativa |
|---|---|---|
| Empleados con IdP corporativo, 40 cuentas | Identity Center + SAML + SCIM | IAM users por cuenta: credenciales largas y altas a mano |
| Pipeline en la cuenta de herramientas despliega en prod | Role en prod que confía en el role del pipeline | IAM user con keys en Secrets Manager |
| GitHub Actions sin secretos | OIDC provider + role con condición `sub` | Rotar access keys sigue siendo una credencial larga |
| Developers crean roles sin escalar | Permissions boundary con condición | Un SCP no distingue por identidad de forma tan directa; una revisión manual no escala |
| Nadie puede desactivar CloudTrail, ni admins ni root de cuentas miembro | SCP | Un boundary no cubre al root; Config solo detecta |
| Ningún externo puede leer buckets aunque la policy lo permita | RCP | El SCP no aplica a externos |
| Acceso por proyecto sin tocar políticas | ABAC con tags | RBAC exige una política por proyecto |
| Vendor SaaS | Role + external ID | IAM user compartido |
| Servidor on-premises con PKI | IAM Roles Anywhere | Access keys en disco |
| Rotar password master de RDS con mínimo esfuerzo | Managed rotation | Lambda propia: más piezas |
| Rotar credenciales sin un solo fallo de autenticación | Alternating users | Single user tiene una ventana breve |
| Sesión de role comprometida | Revoke sessions (`aws:TokenIssueTime`) | Cambiar la trust policy no corta sesiones activas |

## 13. Trampas típicas del examen

- **SCP que "da permisos"**: nunca. Tampoco los boundaries.
- **SCP en la management account**: no tiene efecto. Por eso no se ejecutan cargas ahí.
- **Quitar `FullAWSAccess` y dejar solo `Deny`**: bloquea todo.
- **`Bool` en vez de `BoolIfExists`** para negar sin MFA.
- **`Principal: "*"` + `aws:PrincipalOrgID`** es válido y no es "público" en la práctica; `aws:SourceArn` para restringir a un role es incorrecto (sería `aws:PrincipalArn`).
- **Groups como principal**: imposible.
- **External ID como secreto** o entre cuentas propias: distractor.
- **Role chaining de más de 1 hora**: falla.
- **KMS olvidado** en accesos cross-account a S3, Secrets Manager o snapshots.
- **SCIM vs SAML**: autenticación frente a aprovisionamiento.
- **AD Connector para RDS SQL Server Windows Authentication**: no, hace falta Managed Microsoft AD.
- **Borrar el IAM user de inmediato** ante una fuga: primero desactivar la key y preservar evidencia.

## 14. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| AccessDenied con `AdministratorAccess` | SCP, RCP, boundary, session policy o endpoint policy | Leer el mensaje; revisar el camino de OUs |
| `not authorized to perform: sts:AssumeRole` | Falta en la trust policy o en la identity-based policy | Revisar ambas; condiciones MFA, external ID y tags |
| AssumeRole funciona sin tags y falla con tags | Falta `sts:TagSession` en la trust policy | Añadirlo |
| Falla al recrear un role de confianza | El `Principal` apunta al ID antiguo `AROA...` | Volver a guardar la trust policy con el ARN |
| `iam:PassRole` denegado al desplegar | Falta permiso sobre el ARN del role | `PassRole` acotado con `iam:PassedToService` |
| Bucket cross-account: lista pero no lee | SSE-KMS sin permiso en la key | Key policy + `kms:Decrypt` en el principal |
| Rotación de secreto con timeout | Lambda en VPC sin salida a Secrets Manager o a la DB | Interface endpoint o NAT; security groups |
| `RotateSecret` dice que hay otra rotación en curso | `AWSPENDING` quedó en una versión que no es `AWSCURRENT` | Corregir la causa y quitar la etiqueta con `update-secret-version-stage` |
| Pod usa el role del nodo | Falta association o anotación, SDK antiguo, IMDS abierto | Corregir; hop limit 1 |
| GitHub Actions: `Not authorized to perform sts:AssumeRoleWithWebIdentity` | `sub` no coincide (environment, PR, tag) o falta `id-token: write` | Comparar el `sub` real con la condición |
| Permission set no se aprovisiona | La customer managed policy no existe en la cuenta | Desplegarla con StackSets |
| Job cae a la hora exacta | Role chaining o `DurationSeconds` por defecto | Renovar credenciales o ampliar la sesión |

## 15. Laboratorio opcional

Coste: prácticamente nulo (IAM y el analizador externo no tienen cargo; Secrets Manager cobra por secreto, y el lab lo borra). Hazlo en una cuenta de pruebas.

**A. Boundary que impide escalar**

```bash
ACC=$(aws sts get-caller-identity --query Account --output text)
cat > boundary.json <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:*","logs:*"],"Resource":"*"}]}
JSON
aws iam create-policy --policy-name LabBoundary --policy-document file://boundary.json
cat > trust.json <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"AWS":"arn:aws:iam::${ACC}:root"},"Action":"sts:AssumeRole"}]}
JSON
aws iam create-role --role-name lab-role --assume-role-policy-document file://trust.json \
  --permissions-boundary arn:aws:iam::${ACC}:policy/LabBoundary
aws iam attach-role-policy --role-name lab-role \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

Asume el role y prueba: `aws s3 ls` funciona y `aws iam list-users` falla mencionando el permissions boundary, a pesar de tener `AdministratorAccess`.

**B. Session policy**: asume `lab-role` con `--policy '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"s3:ListAllMyBuckets","Resource":"*"}]}'` y comprueba que ya no puedes crear buckets.

**C. Revocar**: con la sesión abierta, pulsa *Revoke active sessions* en la consola y repite `aws s3 ls`.

**D. Custom check**: compara dos políticas con `check-no-new-access` y observa `PASS` y `FAIL` (estos checks tienen un coste pequeño por llamada).

Limpieza:

```bash
aws iam detach-role-policy --role-name lab-role --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
aws iam delete-role-policy --role-name lab-role --policy-name AWSRevokeOlderSessions || true
aws iam delete-role --role-name lab-role
aws iam delete-policy --policy-arn arn:aws:iam::${ACC}:policy/LabBoundary
```

## 16. Repaso rápido

- Explicit deny > todo. Misma cuenta: unión de identity y resource. Cross-account: ambos lados.
- No conceden: SCP, RCP, boundary, session policy, endpoint policy.
- SCP: principals de cuentas miembro, incluido root. RCP: recursos, aunque el caller sea externo. Management account y service-linked roles, exentos.
- KMS key policy y role trust policy deben permitir siempre.
- `AssumeRole`: 15 min a 12 h, default 1 h; role chaining, máximo 1 h.
- `GetSessionToken`: MFA para IAM users, hasta 36 h.
- External ID: terceros. `aws:SourceArn`: servicios. `aws:PrincipalOrgID`: tu organización.
- `BoolIfExists` con `aws:MultiFactorAuthPresent=false` en `Deny`.
- Revocar sesiones: `aws:TokenIssueTime`. Cambiar la trust policy no corta sesiones.
- `iam:PassRole` no aparece como evento en CloudTrail.
- Instance profile: un solo role. IMDSv2: `HttpTokens=required`, hop limit 1.
- Identity Center: SAML autentica, SCIM sincroniza; permission set de 1 a 12 h.
- User pool = login y JWT. Identity pool = credenciales AWS.
- AD Connector = proxy. Managed Microsoft AD = AD real. Simple AD = cerrado a clientes nuevos.
- Pod Identity: sin OIDC provider, con session tags, no en Fargate. IRSA: sí en Fargate.
- Rotación: create, set, test, finish. Mínimo cada 4 horas. Alternating users necesita superuser.
- Cross-account de secretos: resource policy + CMK + identity policy.
- Root centralizado: `AssumeRoot`, 15 minutos, por tarea.
- Access Analyzer external no usa logs; policy generation usa hasta 90 días de CloudTrail.
- Credential report: users, cada 4 horas.

## 17. Fuentes

- https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies-cross-account-resource-access.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_reference_limits.html
- https://aws.amazon.com/blogs/security/unlock-new-possibilities-aws-organizations-service-control-policy-now-supports-full-iam-language/
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_sts-comparison.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_iam-quotas.html
- https://repost.aws/knowledge-center/iam-role-chaining-limit
- https://aws.amazon.com/blogs/security/announcing-an-update-to-iam-role-trust-policy-behavior/
- https://repost.aws/knowledge-center/mfa-iam-user-aws-cli
- https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_examples_ec2_require-mfa.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-idp_oidc.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_root-user.html
- https://aws.amazon.com/blogs/security/secure-root-user-access-for-member-accounts-in-aws-organizations/
- https://docs.aws.amazon.com/singlesignon/latest/userguide/howtosessionduration.html
- https://docs.aws.amazon.com/singlesignon/latest/userguide/trustedidentitypropagation-overview.html
- https://aws.amazon.com/blogs/aws/aws-iam-identity-center-now-supports-multi-region-replication-for-aws-account-access-and-application-use/
- https://docs.aws.amazon.com/directoryservice/latest/admin-guide/simple-ad-availability-change.html
- https://docs.aws.amazon.com/directoryservice/latest/admin-guide/directory_microsoft_ad.html
- https://docs.aws.amazon.com/rolesanywhere/latest/userguide/trust-model.html
- https://docs.aws.amazon.com/rolesanywhere/latest/userguide/authentication-create-session.html
- https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html
- https://docs.aws.amazon.com/eks/latest/userguide/pod-id-abac.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_lambda-functions.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_managed.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_schedule.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/replicate-secrets.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-resources.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-custom-policy-checks.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-generation.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_getting-report.html
- https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html
