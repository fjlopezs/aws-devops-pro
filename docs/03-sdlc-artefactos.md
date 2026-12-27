# Dominio 1.3: construir y gestionar artefactos

## 1. Qué cubre este capítulo y por qué importa

La tarea 1.3 de la guía del examen DOP-C02 ("Build and manage artifacts") pertenece al Dominio 1, SDLC Automation. Pide saber:

- Casos de uso de los artefactos y cómo gestionarlos de forma segura.
- Métodos para crear y generar artefactos.
- Consideraciones del ciclo de vida de los artefactos.
- Crear y configurar repositorios de artefactos (CodeArtifact, Amazon S3, Amazon ECR).
- Configurar herramientas de build para generar artefactos (CodeBuild, Lambda).
- Automatizar la construcción de imágenes de instancias EC2 y de contenedores (EC2 Image Builder).

Un artefacto es el resultado inmutable y versionado de un build: un paquete npm, un `.jar`, una imagen de contenedor, un `.zip` de Lambda, una AMI. La idea que recorre todo el dominio es **construir una vez y desplegar muchas**: el mismo artefacto, identificado por un digest o una versión, se promueve de desarrollo a producción. Si el pipeline reconstruye en cada entorno, lo que se probó no es lo que se despliega.

| Tipo de artefacto | Repositorio natural | Identificador inmutable |
|---|---|---|
| Paquetes de lenguaje (npm, PyPI, Maven, NuGet...) | CodeArtifact | Versión de paquete (los assets no se pueden sobrescribir) |
| Imágenes de contenedor y otros artefactos OCI | Amazon ECR | Digest `sha256:...` |
| Zips, bundles de CodeDeploy, plantillas, binarios | Amazon S3 | Clave + version ID |
| Imágenes de máquina | AMI, producida con EC2 Image Builder | AMI ID (por Región) |
| Dependencias compartidas de Lambda | Lambda layers | ARN de la versión del layer |

Las preguntas de esta tarea suelen girar en torno a cuatro ejes: acceso cross-account, cifrado con KMS, automatización del ciclo de vida (retención y limpieza) y seguridad de la cadena de suministro (escaneo, firma, control de origen).

## 2. AWS CodeArtifact

### 2.1 Modelo de datos

```mermaid
flowchart TB
  subgraph D["Domain my-domain"]
    TA["Repository team-a"]:::key
    SH["Repository shared"]
    NS["Repository npm-store"]
    PK["Package<br/>format, namespace, name"]
    PV["Package version<br/>1.4.2, status Published"]
    AS["Assets<br/>tgz, jar, pom, whl..."]
    TA -->|"upstream"| SH -->|"upstream"| NS
    TA -->|"contiene"| PK --> PV --> AS
  end
  CL["npm / pip / mvn"] -->|"endpoint por formato"| TA
  NS -->|"external connection"| NPM["public:npmjs"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

El domain tiene una clave KMS y una domain policy, y deduplica los assets entre sus repositorios.

- **Domain**: agrupa repositorios. Es la unidad de deduplicación (un asset se almacena una sola vez por domain aunque esté en muchos repositorios), de cifrado (una sola clave KMS para todos los assets y metadatos) y de política organizacional. El nombre es único por cuenta y Región.
- **Repository**: contiene versiones de paquetes. Es **políglota**: un mismo repositorio admite varios formatos y expone un endpoint por formato. Un repositorio no se puede mover a otro domain.
- **Package**: se identifica por formato, namespace opcional (scope en npm, groupId en Maven) y nombre.
- **Package version** y **asset**: los assets son inmutables.

Formatos admitidos: Cargo, generic, Maven, npm, NuGet, PyPI, Ruby y Swift.

AWS recomienda **un único domain de producción** para la organización, normalmente en una cuenta de servicios compartidos, y repositorios por equipo o por etapa dentro de él. Así, copiar una versión entre repositorios del mismo domain es una operación de metadatos y la política se aplica en un solo sitio.

### 2.2 Cifrado

El domain se cifra siempre. Se elige la clave administrada por AWS o una customer managed key al crearlo. Solo se admiten **claves simétricas**. Si el escenario exige controlar o auditar la clave, hay que crear el domain con una CMK. Si la clave se deshabilita, los paquetes dejan de ser accesibles.

### 2.3 Upstream repositories

Un repositorio puede declarar otros como upstream. Cuando un cliente pide una versión que no está en el repositorio, CodeArtifact la busca en los upstreams **en orden de prioridad**.

Datos importantes:

- Máximo de 10 upstreams directos por repositorio, y máximo de 25 repositorios buscados al resolver una petición.
- **Retención**: cuando la versión se encuentra en un upstream, se conserva en el repositorio más cercano al cliente (el "most downstream") y en el que tiene la external connection. **No** se conserva en los intermedios.
- La copia retenida sigue disponible aunque después se borre del upstream o del registro público. Esto protege frente a paquetes retirados de internet.
- Los upstreams deben estar en el mismo domain.

### 2.4 External connections

Conectan un repositorio con un registro público. Reglas:

- Cada repositorio admite **una** external connection.
- Patrón recomendado: un repositorio `-store` por registro público (`npm-store`, `pypi-store`) y los demás repositorios lo usan como upstream. Así los paquetes públicos se ingieren y cachean una sola vez.

| Nombre de la conexión | Registro |
|---|---|
| `public:npmjs` | npm |
| `public:pypi` | PyPI |
| `public:maven-central` | Maven Central |
| `public:maven-googleandroid` | Google Android |
| `public:maven-gradleplugins` | Gradle plugins |
| `public:maven-commonsware` | CommonsWare |
| `public:maven-clojars` | Clojars |
| `public:nuget-org` | NuGet Gallery |
| `public:ruby-gems-org` | RubyGems |
| `public:crates-io` | crates.io |

```bash
# Domain con CMK
aws codeartifact create-domain \
  --domain my-domain \
  --encryption-key arn:aws:kms:us-east-1:111122223333:key/EXAMPLE-KEY-ID

# Repositorio que habla con npmjs
aws codeartifact create-repository --domain my-domain --repository npm-store
aws codeartifact associate-external-connection \
  --domain my-domain --repository npm-store \
  --external-connection public:npmjs

# Repositorio del equipo, que usa el store como upstream
aws codeartifact create-repository \
  --domain my-domain --repository team-a \
  --upstreams repositoryName=npm-store
```

### 2.5 Autenticación y tokens

Los gestores de paquetes no entienden SigV4, así que CodeArtifact emite un token de autorización.

- Duración por defecto: **12 horas**. Rango configurable: de 15 minutos (900 s) a 12 horas (43.200 s).
- `--duration-seconds 0` hace que el token caduque junto con las credenciales temporales del rol que lo pidió. Con cualquier otro valor, el token es independiente de la sesión del rol: puede sobrevivirla.
- Permisos necesarios en la identidad: `codeartifact:GetAuthorizationToken` **y** `sts:GetServiceBearerToken`. Este segundo se concede en la política de identidad; ponerlo en la domain policy no tiene efecto.
- El usuario root no puede llamar a `GetAuthorizationToken`.

Hay dos formas de configurarlo:

```bash
# 1) login: escribe la configuración de la herramienta
#    Herramientas: dotnet, npm, nuget, pip, swift, twine
aws codeartifact login --tool npm \
  --domain my-domain --domain-owner 111122223333 --repository team-a

# 2) token en variable de entorno (Maven, Gradle y casos avanzados)
export CODEARTIFACT_AUTH_TOKEN=$(aws codeartifact get-authorization-token \
  --domain my-domain --domain-owner 111122223333 \
  --query authorizationToken --output text)
```

Maven y Gradle **no** tienen `login`: el token se referencia desde `settings.xml` o `build.gradle`:

```xml
<settings>
  <servers>
    <server>
      <id>codeartifact</id>
      <username>aws</username>
      <password>${env.CODEARTIFACT_AUTH_TOKEN}</password>
    </server>
  </servers>
</settings>
```

Ejemplo en CodeBuild. El token se obtiene en cada build a partir del service role, sin secretos almacenados:

```yaml
version: 0.2
phases:
  install:
    runtime-versions:
      nodejs: 20
  pre_build:
    commands:
      # El rol de CodeBuild necesita GetAuthorizationToken, ReadFromRepository,
      # GetRepositoryEndpoint y sts:GetServiceBearerToken
      - aws codeartifact login --tool npm --domain my-domain --domain-owner 111122223333 --repository team-a
      - npm ci
  build:
    commands:
      - npm test
      - npm run build
  post_build:
    commands:
      # Publicar solo si el build terminó bien; requiere PublishPackageVersion
      - test "$CODEBUILD_BUILD_SUCCEEDING" = "1" && npm publish
```

### 2.6 Permisos y acceso cross-account

Hay tres capas:

| Política | Recurso | Acciones típicas |
|---|---|---|
| Identity policy (en la cuenta consumidora) | Domain, repository, package | `GetAuthorizationToken`, `ReadFromRepository`, `sts:GetServiceBearerToken` |
| Domain policy (cuenta propietaria) | Domain | `GetAuthorizationToken`, `CreateRepository`, `DescribeDomain`, `ListRepositoriesInDomain` |
| Repository policy (cuenta propietaria) | Repository | `ReadFromRepository`, `PublishPackageVersion`, `GetRepositoryEndpoint` |

Detalles que se preguntan:

- Para leer paquetes desde otra cuenta hacen falta `GetAuthorizationToken` sobre el **domain** y `ReadFromRepository` sobre el **repository**.
- La domain policy se evalúa en todas las operaciones sobre recursos del domain, de modo que también puede conceder permisos sobre repositorios y paquetes. Si existen domain policy y repository policy, basta con que una de las dos permita la acción (salvo un `Deny` explícito).
- `ReadFromRepository` se aplica al repositorio, no a paquetes individuales.
- `PublishPackageVersion` se aplica al ARN de paquete. Maven necesita además `PutPackageMetadata`, y NuGet `ReadFromRepository`.
- En cada comando cross-account hay que indicar `--domain-owner`. Olvidarlo hace que se busque el domain en la cuenta que llama.

Domain policy para toda la organización:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DomainPolicyForOrganization",
      "Effect": "Allow",
      "Principal": "*",
      "Action": [
        "codeartifact:GetDomainPermissionsPolicy",
        "codeartifact:ListRepositoriesInDomain",
        "codeartifact:GetAuthorizationToken",
        "codeartifact:DescribeDomain",
        "codeartifact:CreateRepository"
      ],
      "Resource": "*",
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": ["o-exampleorgid"] }
      }
    }
  ]
}
```

Repository policy de solo lectura para la organización:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "OrgReadOnly",
      "Effect": "Allow",
      "Principal": "*",
      "Action": [
        "codeartifact:DescribePackageVersion",
        "codeartifact:DescribeRepository",
        "codeartifact:GetPackageVersionReadme",
        "codeartifact:GetRepositoryEndpoint",
        "codeartifact:ListPackages",
        "codeartifact:ListPackageVersions",
        "codeartifact:ListPackageVersionAssets",
        "codeartifact:ListPackageVersionDependencies",
        "codeartifact:ReadFromRepository"
      ],
      "Resource": "*",
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": ["o-exampleorgid"] }
      }
    }
  ]
}
```

Identity policy del consumidor:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["codeartifact:GetAuthorizationToken"],
      "Resource": "arn:aws:codeartifact:us-east-1:111122223333:domain/my-domain"
    },
    {
      "Effect": "Allow",
      "Action": ["codeartifact:GetRepositoryEndpoint", "codeartifact:ReadFromRepository"],
      "Resource": "arn:aws:codeartifact:us-east-1:111122223333:repository/my-domain/team-a"
    },
    {
      "Effect": "Allow",
      "Action": "sts:GetServiceBearerToken",
      "Resource": "*",
      "Condition": {
        "StringEquals": { "sts:AWSServiceName": "codeartifact.amazonaws.com" }
      }
    }
  ]
}
```

### 2.7 Package origin controls y dependency substitution

Un ataque de **dependency substitution** (o dependency confusion) consiste en publicar en un registro público un paquete con el mismo nombre que uno interno y una versión más alta. Si el repositorio interno tiene un upstream público, el gestor de paquetes puede elegir la versión maliciosa.

CodeArtifact lo previene con dos restricciones por paquete:

- **Publish**: si se permiten publicaciones directas de versiones.
- **Upstream**: si se permiten versiones que vienen de upstreams o de external connections.

Los valores iniciales dependen de cómo entró la primera versión:

| Primera versión del paquete | Publish | Upstream |
|---|---|---|
| Publicada directamente (paquete interno) | ALLOW | BLOCK |
| Ingerida de un registro público | BLOCK | ALLOW |

```bash
# Paquete interno: jamás aceptar versiones que vengan de fuera
aws codeartifact put-package-origin-configuration \
  --domain my-domain --repository team-a \
  --format npm --namespace mycompany --package billing-client \
  --restrictions publish=ALLOW,upstream=BLOCK
```

Los **package groups** aplican la misma idea por patrón (por ejemplo, todo un namespace) con los modos `ALLOW`, `BLOCK` y `ALLOW_SPECIFIC_REPOSITORIES`. Si un nivel bloquea, `BLOCK` prevalece. Es la respuesta cuando se pide proteger "todos los paquetes de la empresa" y no uno por uno.

### 2.8 Estados y ciclo de vida de una versión

| Estado | Visible en listados | Descargable | Uso |
|---|---|---|---|
| Published | Sí | Sí | Normal |
| Unfinished | No | Parcial | Publicación incompleta (varios assets) |
| Unlisted | No | Sí | Ocultar una versión sin romper `npm ci` con lockfile |
| Archived | No | No | Retirar, conservando los assets y con posibilidad de restaurar |
| Disposed | No | No | Assets borrados, permanece el metadato |

- Volver a publicar la misma versión con contenido diferente devuelve **409 Conflict**. La solución es incrementar la versión, no intentar sobrescribir.
- Para promocionar entre etapas se usa `copy-package-versions` entre repositorios del mismo domain (por ejemplo, de `staging` a `production`), sin reconstruir.
- CodeArtifact no tiene una lifecycle policy como la de ECR: la limpieza de versiones antiguas se automatiza con EventBridge o una programación más Lambda, usando `delete-package-versions` o `update-package-versions-status`.

### 2.9 Eventos

CodeArtifact emite eventos a EventBridge cuando una versión se publica, modifica o borra. El evento llega tanto a la cuenta propietaria del domain como a la cuenta administradora del repositorio. No hace falta configurar nada para emitirlos.

Caso típico: "cuando el equipo de plataforma publique una nueva versión de la librería compartida, hay que reconstruir las aplicaciones que la usan". Regla de EventBridge con destino CodePipeline:

```json
{
  "source": ["aws.codeartifact"],
  "detail-type": ["CodeArtifact Package Version State Change"],
  "detail": {
    "domainName": ["my-domain"],
    "domainOwner": ["111122223333"],
    "repositoryName": ["shared"]
  }
}
```

El target necesita un rol que EventBridge pueda asumir y que permita `codepipeline:StartPipelineExecution`.

### 2.10 Red privada

Para builds en subredes sin salida a internet hacen falta dos interface endpoints:

- `com.amazonaws.region.codeartifact.api`: operaciones de control, como `GetAuthorizationToken`.
- `com.amazonaws.region.codeartifact.repositories`: tráfico de los gestores de paquetes, con private DNS.

Los assets se descargan desde Amazon S3, por lo que hace falta también el **gateway endpoint de S3** (la documentación exceptúa los formatos Python y Swift, que no lo necesitan). Con esto un entorno aislado puede consumir paquetes públicos a través de la external connection, porque quien sale a internet es CodeArtifact, no la VPC.

### 2.11 Cuotas

| Recurso | Límite por defecto |
|---|---|
| Domains por cuenta | 10 |
| Repositorios por domain | 1.000 |
| Upstreams directos por repositorio | 10 |
| Repositorios buscados por petición | 25 |
| External connections por repositorio | 1 |
| Tamaño de un asset | 5 GB |

## 3. Amazon ECR

### 3.1 Estructura y autenticación

- Cada cuenta tiene un **registro privado por Región**: `111122223333.dkr.ecr.us-east-1.amazonaws.com`.
- El registro contiene **repositorios** y estos contienen imágenes, manifest lists (multiarquitectura), firmas, SBOM y otros artefactos OCI (por ejemplo, Helm charts).
- Una imagen se referencia por **tag** (mutable por defecto) o por **digest** (inmutable).
- Existe además ECR Public (`public.ecr.aws`), pensado para distribuir imágenes públicamente.

Autenticación clásica, con token regional de 12 horas:

```bash
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin 111122223333.dkr.ecr.us-east-1.amazonaws.com
```

`ecr:GetAuthorizationToken` **siempre debe concederse en una identity policy** y sobre `Resource: "*"`; no se puede conceder desde la repository policy. El token no añade permisos: solo refleja los de la identidad que lo pidió.

Estado actual: también existe un token global (`aws signin create-bearer-token`) válido en todas las Regiones de la partición, con duración configurable desde 5 minutos y 12 horas por defecto. Es reciente; el examen se centra en el token regional.

### 3.2 Permisos y acceso cross-account

Dentro de una misma cuenta basta con que la identity policy **o** la repository policy permitan la acción (y que ninguna la deniegue). Entre cuentas hacen falta **las dos**: la identidad en la cuenta consumidora y la repository policy en la propietaria.

Permisos para pull: `ecr:BatchGetImage`, `ecr:GetDownloadUrlForLayer` y, habitualmente, `ecr:BatchCheckLayerAvailability`.

Permisos para push: `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload`, `ecr:PutImage`, `ecr:BatchCheckLayerAvailability`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowOrgPull",
      "Effect": "Allow",
      "Principal": "*",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer"
      ],
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" }
      }
    },
    {
      "Sid": "LambdaECRImageCrossAccountRetrievalPolicy",
      "Effect": "Allow",
      "Principal": { "Service": "lambda.amazonaws.com" },
      "Action": ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"],
      "Condition": {
        "ArnLike": { "aws:SourceArn": "arn:aws:lambda:us-east-1:444455556666:function:*" }
      }
    }
  ]
}
```

Quién descarga la imagen en cada servicio:

| Servicio | Identidad que hace el pull |
|---|---|
| ECS en Fargate | **Task execution role** (no el task role) |
| ECS en EC2 | Task execution role si está definido; si no, el container instance role |
| EKS | IAM role del nodo (o Fargate pod execution role) |
| Lambda | El servicio Lambda, con permisos en la repository policy; la función y el repositorio deben estar en la misma Región |
| CodeBuild (imagen de entorno propia) | Service role del proyecto o CodeBuild, según `imagePullCredentialsType` |

Para crear un repositorio cifrado con una CMK, la identidad que lo crea necesita `kms:CreateGrant`, `kms:RetireGrant` y `kms:DescribeKey`: ECR usa la clave mediante grants. El cifrado de un repositorio **no se puede cambiar después de crearlo**: hay que crear otro y copiar las imágenes.

### 3.3 Tag immutability

| Modo | Comportamiento |
|---|---|
| `MUTABLE` | Un push con un tag existente lo mueve a la nueva imagen |
| `IMMUTABLE` | Un push con un tag existente falla con `ImageTagAlreadyExistsException` |
| `IMMUTABLE_WITH_EXCLUSION` | Inmutable excepto los tags que encajan en un filtro (por ejemplo, `latest` o `dev-*`) |
| Mutable con exclusiones | Mutable excepto los tags que encajan (por ejemplo, `v*`) |

Buena práctica: etiquetar con el commit SHA o el número de build, activar inmutabilidad y desplegar por digest. Con inmutabilidad activa, un pipeline que empuja siempre `latest` empieza a fallar: la solución es cambiar la estrategia de tags o excluir `latest`, no desactivar el control si el requisito es trazabilidad.

### 3.4 Lifecycle policies

Expiran o archivan imágenes automáticamente. Reglas de evaluación:

- `rulePriority` más bajo = más prioridad. Cada imagen la afecta como máximo una regla.
- `tagStatus`: `tagged`, `untagged` o `any`. La regla con `any` debe tener el número de prioridad **más alto** (se evalúa la última).
- Con `tagged` se usa `tagPrefixList` o `tagPatternList` (hasta 4 comodines `*` por patrón). Si se listan varios, la imagen debe tener **todos** esos tags para coincidir.
- `countType`: `imageCountMoreThan`, `sinceImagePushed`, `sinceImagePulled`, `sinceImageTransitioned`.
- `action.type`: `expire` o `transition` (a la clase `archive`).
- Las imágenes se procesan **en un plazo de 24 horas** desde que cumplen el criterio, no al instante.
- Una imagen referenciada por un manifest list no expira mientras exista el manifest list.
- Usa `start-lifecycle-policy-preview` antes de aplicar en producción.

```json
{
  "rules": [
    {
      "rulePriority": 1,
      "description": "Borrar imagenes sin tag tras 7 dias",
      "selection": {
        "tagStatus": "untagged",
        "countType": "sinceImagePushed",
        "countUnit": "days",
        "countNumber": 7
      },
      "action": { "type": "expire" }
    },
    {
      "rulePriority": 2,
      "description": "Conservar las 30 ultimas releases",
      "selection": {
        "tagStatus": "tagged",
        "tagPatternList": ["release-*"],
        "countType": "imageCountMoreThan",
        "countNumber": 30
      },
      "action": { "type": "expire" }
    },
    {
      "rulePriority": 10,
      "description": "Cualquier otra imagen, 90 dias",
      "selection": {
        "tagStatus": "any",
        "countType": "sinceImagePushed",
        "countUnit": "days",
        "countNumber": 90
      },
      "action": { "type": "expire" }
    }
  ]
}
```

Detalle sutil: una imagen `release-*` que la regla 2 evalúa y decide conservar no la vuelve a considerar la regla 10 para expirarla, porque las reglas de mayor prioridad reclaman primero las imágenes que identifican. Aun así, valida siempre el resultado con el preview.

Trampa: una política por número de imágenes puede borrar una imagen que todavía usa un servicio de ECS o un entorno de rollback. Las lifecycle policies no comprueban si la imagen está en uso. El criterio `sinceImagePulled` mitiga el problema.

### 3.5 Escaneo de vulnerabilidades

| Aspecto | Basic scanning | Enhanced scanning |
|---|---|---|
| Motor | Tecnología nativa de AWS | Amazon Inspector |
| Qué analiza | Paquetes del **sistema operativo** | Sistema operativo **y paquetes de lenguajes** |
| Frecuencia | On push (con filtros) o manual | On push o **continuous** (con filtros) |
| Reescaneo ante nuevos CVE | No: hay que relanzarlo | Sí, con continuous |
| Escaneo manual | Sí, una vez cada 24 h por imagen | No |
| Evento en EventBridge | `ECR Image Scan` | `Inspector2 Scan` e `Inspector2 Finding` |
| Coste | Sin cargo adicional | Precio de Amazon Inspector |
| Ámbito de configuración | Registro | Registro |

`Inspector2 Scan` (origen `aws.inspector2`) resume el escaneo inicial con el número de hallazgos por severidad, lo que lo hace adecuado para una puerta en el pipeline. `Inspector2 Finding` se emite por cada hallazgo.

Al activar enhanced scanning, Inspector descubre las imágenes subidas en los últimos 7 días (14 en las activaciones anteriores al 15 de octubre de 2026); las más antiguas no se analizan hasta que se vuelven a subir o se ajusta la configuración.

Palabras clave: "vulnerabilidades en dependencias de Python/Node/Java" o "reescanear cuando aparezca un CVE nuevo" significan **enhanced**. "Sin coste, solo SO" significa **basic**.

Escanear no bloquea. Ni basic ni enhanced impiden el push ni el despliegue. Para bloquear hay que construir una puerta:

```mermaid
flowchart TB
  A["CodeBuild:<br/>docker push"] --> B["ECR:<br/>scan on push"] -->|"EventBridge"| C["Lambda evalúa<br/>la severidad"]:::key
  C --> D["Aprobación del pipeline"]:::ok
  C --> E["Fallo del pipeline"]:::bad
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Alternativa sencilla dentro del buildspec con basic scanning:

```bash
aws ecr wait image-scan-complete --repository-name app --image-id imageTag="$TAG"
CRITICAL=$(aws ecr describe-image-scan-findings \
  --repository-name app --image-id imageTag="$TAG" \
  --query 'imageScanFindings.findingSeverityCounts.CRITICAL' --output text)
if [ "$CRITICAL" != "None" ] && [ "$CRITICAL" -gt 0 ]; then
  echo "Vulnerabilidades criticas: $CRITICAL"; exit 1
fi
```

### 3.6 Replicación cross-Region y cross-account

Se configura **a nivel de registro**, con reglas que incluyen destinos (Región y registry ID) y filtros opcionales por prefijo de repositorio.

- Replica lo que se sube **después** de configurarla. Las imágenes anteriores no se copian automáticamente. Estado actual: existe una función de backfill para contenido previo.
- El repositorio de destino se llama igual y se crea si no existe.
- **Los ajustes del repositorio no se replican**: ni repository policy, ni lifecycle policy, ni inmutabilidad. Para que los repositorios creados por replicación nazcan con la configuración adecuada se usan **repository creation templates**.
- Los borrados no se replican salvo que se active la opción correspondiente.
- En cross-account, la cuenta **destino** debe tener una **registry permissions policy** que autorice al origen. No basta con una repository policy.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowReplicationFromTooling",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:root" },
      "Action": ["ecr:CreateRepository", "ecr:ReplicateImage"],
      "Resource": "arn:aws:ecr:eu-west-1:444455556666:repository/*"
    }
  ]
}
```

```bash
# En la cuenta origen
aws ecr put-replication-configuration --replication-configuration '{
  "rules": [{
    "destinations": [{"region": "eu-west-1", "registryId": "444455556666"}],
    "repositoryFilters": [{"filter": "prod/", "filterType": "PREFIX_MATCH"}]
  }]
}'
```

Cuándo replicar y cuándo dar permiso de pull: si los consumidores están en la misma Región, una repository policy es más simple y barata. Replica cuando necesites resiliencia regional, menor latencia o evitar tráfico entre Regiones en cada pull, o cuando el consumidor exija la misma Región (Lambda).

### 3.7 Pull-through cache

Cachea en tu registro privado imágenes de registros externos. La primera petición de `111122223333.dkr.ecr.us-east-1.amazonaws.com/ecr-public/nginx/nginx:1.27` crea el repositorio y guarda la imagen; las siguientes se sirven desde ECR.

| Upstream | Autenticación |
|---|---|
| ECR Public, registry.k8s.io, Quay | No requerida |
| Docker Hub, GitHub Container Registry, Azure Container Registry, GitLab, Chainguard | Secreto en Secrets Manager con prefijo `ecr-pullthroughcache/`, en la misma cuenta y Región |
| ECR privado de otra cuenta o Región | IAM role |

- ECR comprueba el upstream como máximo cada 24 horas para un tag ya cacheado.
- La **primera** descarga necesita una ruta a internet aunque uses endpoints de VPC para ECR.
- La identidad que descarga necesita `ecr:BatchImportUpstreamImage` y, si el repositorio debe crearse, `ecr:CreateRepository`.
- Lambda no puede usar una imagen a través de una regla de pull-through cache.
- Si el repositorio cacheado tiene tags inmutables, ECR no podrá actualizar un tag que cambió en el upstream.

Palabras clave: "Docker Hub rate limit", `toomanyrequests`, "reducir dependencia de registros públicos". La respuesta suele ser pull-through cache con credenciales en Secrets Manager.

### 3.8 VPC endpoints

Para tareas en subredes privadas sin NAT:

| Endpoint | Tipo | Para qué |
|---|---|---|
| `ecr.api` | Interface | Llamadas a la API, incluido `GetAuthorizationToken` |
| `ecr.dkr` | Interface, con private DNS | Protocolo Docker (`docker pull/push`) |
| `s3` | **Gateway** | Las **capas** de las imágenes se guardan en S3 |
| `logs` | Interface | Driver `awslogs` |
| `secretsmanager` / `ssm` | Interface | Si la task definition inyecta secretos |

Fallo clásico: hay endpoints `ecr.api` y `ecr.dkr`, pero falta el gateway de S3; el login funciona y el pull se queda colgado al descargar capas. Otros sospechosos: el security group del endpoint no admite 443 desde las tareas, o la endpoint policy de S3 no permite el bucket de capas de ECR de la Región.

### 3.9 Firma de imágenes

- **Managed signing**: ECR firma automáticamente en cada push con un signing profile de AWS Signer. Se configura en el registro con hasta 10 reglas. Quien hace push necesita `signer:SignPayload`.
- **Firma manual**: Notation CLI (Notary Project) con el plugin de AWS Signer, normalmente dentro de CodeBuild. La firma se almacena junto a la imagen como artefacto OCI.

Firmar no equivale a verificar. En EKS, la verificación se aplica con un admission controller (por ejemplo, Kyverno o Gatekeeper con Ratify) que rechaza imágenes sin firma válida. La firma de código nativa de Lambda es solo para zip.

## 4. Amazon S3 como repositorio de artefactos

S3 es el almacén por defecto de CodePipeline, de los bundles de CodeDeploy, de los zips de Lambda y de las plantillas empaquetadas por `aws cloudformation package` y SAM.

### 4.1 Configuración recomendada

- **Versioning**: obligatorio para una source action de S3 en CodePipeline y muy recomendable para rollback. Cada objeto queda identificado por su version ID.
- **Cifrado**: SSE-S3 por defecto; SSE-KMS con CMK si hay cross-account o requisitos de auditoría.
- **Block Public Access** activado y bucket policy que exija TLS (`aws:SecureTransport`).
- **Object Lock** si se exige inmutabilidad regulatoria (WORM).
- **Lifecycle** para controlar el coste, incluidas las versiones no actuales y las cargas multipart incompletas.

```yaml
Resources:
  ArtifactBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      VersioningConfiguration:
        Status: Enabled
      BucketEncryption:
        ServerSideEncryptionConfiguration:
          - BucketKeyEnabled: true          # reduce llamadas a KMS
            ServerSideEncryptionByDefault:
              SSEAlgorithm: aws:kms
              KMSMasterKeyID: !GetAtt ArtifactKey.Arn
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      OwnershipControls:
        Rules:
          - ObjectOwnership: BucketOwnerEnforced   # sin ACL
      LifecycleConfiguration:
        Rules:
          - Id: expire-old-artifacts
            Status: Enabled
            NoncurrentVersionExpiration:
              NoncurrentDays: 90
              NewerNoncurrentVersions: 5
            AbortIncompleteMultipartUpload:
              DaysAfterInitiation: 7
```

### 4.2 Acceso cross-account

Para que un rol de la cuenta B lea un artefacto cifrado en la cuenta A hacen falta **tres** permisos simultáneos:

```mermaid
flowchart LR
  subgraph B["Cuenta B (producción)"]
    R["IAM role: permite<br/>s3:Get* y kms:Decrypt<br/>sobre los ARN de A"]:::key
  end
  subgraph A["Cuenta A (herramientas)"]
    direction TB
    S[("Bucket policy:<br/>permite al rol de B")]
    K["CMK key policy:<br/>permite kms:Decrypt<br/>al rol de B"]
  end
  R -->|"s3:Get*"| S
  R -->|"kms:Decrypt"| K
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- **La clave administrada `aws/s3` no sirve entre cuentas**: su key policy no se puede modificar. Hace falta una CMK. Es una de las trampas más repetidas del examen.
- Si la cuenta B **escribe** en el bucket de A, con `BucketOwnerEnforced` los objetos pertenecen a A. En buckets antiguos con ACL habilitadas, el objeto pertenecía a quien lo subía y la solución era `bucket-owner-full-control`.
- Un `AccessDenied` de S3 al leer un objeto cifrado puede deberse en realidad a KMS. Hay que revisar las dos políticas.

Regla para CodeDeploy en EC2/On-Premises: el bucket con la revisión debe estar en **la misma Región que las instancias**. En pipelines multi-Región, CodePipeline necesita un artifact bucket en cada Región donde ejecuta acciones, y copia los artefactos entre ellos.

## 5. EC2 Image Builder

Servicio administrado para construir, probar y distribuir AMIs e imágenes de contenedor. No tiene coste propio: se pagan las instancias de build y test, los snapshots, los logs y lo que se genere.

### 5.1 Componentes del servicio

```mermaid
flowchart LR
  P["<b>Image pipeline</b><br/>programación o manual"]:::key
  P --> R["<b>Recipe</b> (image o container)<br/>imagen base, components<br/>ordenados, volúmenes"]
  P --> I["<b>Infrastructure configuration</b><br/>instance types, instance profile,<br/>subnet/SG, logs, SNS"]
  P --> D["<b>Distribution configuration</b><br/>Regiones, cuentas, launch<br/>templates, parámetros SSM"]
  P --> T["<b>Image tests / scanning</b>"]
  L["<b>Lifecycle policy</b><br/>recurso independiente:<br/>deprecate, disable, delete"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

| Recurso | Contenido | Observaciones |
|---|---|---|
| **Recipe** | Imagen base, components, block devices, user data | Versionada `major.minor.patch`, inmutable por versión. `1.0.x` incrementa automáticamente |
| **Component** | Documento YAML de AWSTOE con pasos de build, validación o test | Propio, administrado por Amazon o de AWS Marketplace; versionado |
| **Infrastructure configuration** | Dónde y con qué se construye | Conviene indicar varios instance types por si falta capacidad |
| **Distribution configuration** | A dónde se entrega el resultado | Solo actúa si las pruebas pasan |
| **Pipeline** | Une lo anterior y añade programación | Puede ejecutarse solo si hay actualizaciones de dependencias |

La **imagen base** puede ser una imagen administrada (con `x.x.x` para usar siempre la última), una AMI propia, una de Marketplace o un **parámetro de SSM Parameter Store** que contenga un AMI ID. El SSM Agent debe estar en la AMI base, porque Image Builder controla la instancia a través de Systems Manager.

### 5.2 Flujo de ejecución

```mermaid
flowchart TB
  subgraph B["Build instance"]
    direction LR
    B1["Lanzar desde<br/>la imagen base"] --> B2["<b>build</b><br/>instala y configura"] --> B3["<b>validate</b><br/>comprueba en la misma<br/>instancia, antes del snapshot"]
  end
  A["Limpieza, snapshot<br/>y creación de la AMI"]:::key
  subgraph T["Test instance NUEVA"]
    direction LR
    T1["Lanzar desde la AMI"] --> T2["<b>test</b>"]
  end
  D["Distribución:<br/>copias, permisos, launch<br/>templates, SSM"]:::ok
  B --> A --> T -->|"todo pasa"| D
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
```

- Un fallo en build, validate o test **detiene el flujo y no hay distribución**. Es la garantía de que solo salen imágenes probadas.
- En recetas de contenedor, las pruebas corren en la misma instancia; existe además la fase `container-host-test`.
- Para depurar: configurar logs en S3, y `terminateInstanceOnFailure: false` para conservar la instancia fallida.

### 5.3 Components de AWSTOE

```yaml
name: install-nginx
description: Instala, valida y prueba nginx
schemaVersion: 1.0
phases:
  - name: build
    steps:
      - name: InstallNginx
        action: ExecuteBash
        inputs:
          commands:
            - dnf install -y nginx
            - systemctl enable nginx
  - name: validate
    steps:
      - name: ConfigTest
        action: ExecuteBash
        inputs:
          commands:
            - nginx -t
  - name: test
    steps:
      # Se ejecuta en una instancia nueva arrancada desde la AMI
      - name: ServiceResponds
        action: ExecuteBash
        inputs:
          commands:
            - curl --fail --retry 5 --retry-delay 3 http://localhost/
```

### 5.4 IAM

- **Instance profile** de la infrastructure configuration: necesita `EC2InstanceProfileForImageBuilder` y `AmazonSSMManagedInstanceCore`; para contenedores, `EC2InstanceProfileForImageBuilderECRContainerBuilds`. Si los componentes leen de S3 o CodeArtifact, hay que añadir esos permisos; para logs en S3, `s3:PutObject`.
- **Service-linked role** `AWSServiceRoleForImageBuilder`: lo usa el servicio para orquestar.
- **Distribución cross-account**: en cada cuenta destino debe existir el rol `EC2ImageBuilderDistributionCrossAccountRole` con la política administrada `Ec2ImageBuilderCrossAccountDistributionAccess`. Si la AMI está cifrada, la key policy debe autorizar a la cuenta destino.

### 5.5 Distribución

Hay dos formas de entregar una AMI a otra cuenta, y el examen las contrapone:

| Opción | Efecto | Propietario | Cuándo |
|---|---|---|---|
| `launchPermission` (`userIds`, `organizationArns`, `organizationalUnitArns`) | **Comparte** la AMI | Cuenta origen | Una sola copia, control central, menos coste |
| `targetAccountIds` | **Copia** la AMI en cada cuenta | Cuenta destino | Independencia de la cuenta origen; cada copia paga sus snapshots |

Otras opciones por Región:

- `launchTemplateConfigurations`: crea una **nueva versión** del launch template con la AMI y, por defecto, la marca como default (`setDefaultVersion`). Máximo 5 por Región.
- `ssmParameterConfigurations`: escribe el AMI ID en un parámetro de SSM. El execution role necesita `ssm:PutParameter` y `ec2:DescribeImages`.

```yaml
Resources:
  Distribution:
    Type: AWS::ImageBuilder::DistributionConfiguration
    Properties:
      Name: golden-ami-dist
      Distributions:
        - Region: us-east-1
          AmiDistributionConfiguration:
            Name: "golden-{{ imagebuilder:buildDate }}"
            LaunchPermissionConfiguration:
              OrganizationalUnitArns:
                - arn:aws:organizations::111122223333:ou/o-exampleorgid/ou-exam-ple12345
          LaunchTemplateConfigurations:
            - LaunchTemplateId: lt-0123456789abcdef0
              SetDefaultVersion: true
        - Region: eu-west-1
          AmiDistributionConfiguration:
            Name: "golden-{{ imagebuilder:buildDate }}"
```

### 5.6 Integración con Auto Scaling

Actualizar un launch template **no sustituye las instancias en ejecución**: solo afecta a las que se lancen después. Para renovar la flota hace falta un **instance refresh**:

```mermaid
flowchart TB
  A["Image Builder<br/>pipeline semanal"] -->|"distribución: nueva versión<br/>del launch template"| B["EventBridge<br/>EC2 Image Builder Image State Change,<br/>estado AVAILABLE"]:::key --> C["Lambda, Step Functions o<br/>Systems Manager Automation"] -->|"autoscaling:StartInstanceRefresh"| D["ASG: sustitución gradual,<br/>con alarmas y rollback"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Dos patrones para que el ASG conozca la AMI:

1. **Nueva versión del launch template** creada por Image Builder. El ASG apunta a `$Default` o `$Latest`. Limitación: el rollback automático del instance refresh exige una versión **numerada**, no `$Latest` ni `$Default`.
2. **Parámetro de SSM** en el launch template (`resolve:ssm:/golden/ami`). La AMI se resuelve en cada lanzamiento, sin crear versiones. También impide el rollback automático del instance refresh, porque no queda fijada una AMI concreta.

### 5.7 Lifecycle policies de Image Builder

Se ejecutan a diario y aplican tres acciones, por antigüedad o por número de imágenes:

1. **Deprecate**: marca la AMI como obsoleta.
2. **Disable**: impide nuevos lanzamientos (solo AMI).
3. **Delete**: elimina la imagen y, si se configura, los snapshots.

No comprueban si un ASG o un launch template usa la AMI. Se pueden excluir imágenes por tags, por cuentas con las que se comparte o por último lanzamiento.

## 6. AMIs

### 6.1 Copia entre Regiones

Una AMI es **regional**. Usar en `eu-west-1` un AMI ID de `us-east-1` produce `InvalidAMIID.NotFound`. `copy-image` se ejecuta en la Región **de destino**, genera un AMI ID nuevo y no copia los launch permissions.

```bash
aws ec2 copy-image \
  --region eu-west-1 \
  --source-region us-east-1 \
  --source-image-id ami-0123456789abcdef0 \
  --name golden-2026-12 \
  --encrypted --kms-key-id alias/golden-ami-eu
```

Al copiar se puede cifrar una AMI sin cifrar o cambiar de clave, pero no se puede obtener una copia sin cifrar a partir de una cifrada. Las claves KMS son regionales: en la Región de destino se usa una clave de esa Región.

En plantillas multi-Región hay tres maneras de resolver el AMI ID: `Mappings` por Región, parámetros públicos o propios de SSM (`AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>`), o referencias dinámicas. SSM es la más mantenible.

### 6.2 Compartir AMIs cifradas

Requisitos para que la cuenta B lance una AMI cifrada de la cuenta A:

1. Que esté cifrada con una **customer managed key**. Una AMI cifrada con `aws/ebs` no se puede compartir.
2. `modify-image-attribute` con launch permission para la cuenta B, la organización o la OU. No hace falta compartir los snapshots.
3. **Key policy** que permita a la cuenta B usar la clave: `kms:DescribeKey`, `kms:ReEncrypt*`, `kms:CreateGrant`, `kms:Decrypt`.
4. Permisos IAM equivalentes en la cuenta B.
5. Si quien lanza es un **Auto Scaling group** de la cuenta B: un **grant** de KMS para el rol `AWSServiceRoleForAutoScaling` de B sobre la clave de A. Un usuario humano puede lanzar la AMI y el ASG fallar: esa es la pista.

```bash
# Ejecutado en la cuenta B, con permiso kms:CreateGrant sobre la clave de A
aws kms create-grant \
  --region us-east-1 \
  --key-id arn:aws:kms:us-east-1:111122223333:key/EXAMPLE-KEY-ID \
  --grantee-principal arn:aws:iam::444455556666:role/aws-service-role/autoscaling.amazonaws.com/AWSServiceRoleForAutoScaling \
  --operations Encrypt Decrypt ReEncryptFrom ReEncryptTo GenerateDataKey GenerateDataKeyWithoutPlaintext DescribeKey CreateGrant
```

Alternativa: que la cuenta B copie la AMI y la vuelva a cifrar con su propia CMK. Elimina la dependencia de la clave de A.

### 6.3 Deprecar, deshabilitar y borrar

| Acción | ¿Aparece en listados de otros? | ¿Se puede lanzar? | ¿Se paga? |
|---|---|---|---|
| Deprecate | No (el propietario sí la ve) | Sí, con el ID, launch template o ASG | Sí |
| Disable | No | **No** | Sí (snapshots) |
| Deregister | No existe | No | Los snapshots siguen facturando si no se borran |

- Las instancias ya lanzadas no se ven afectadas en ningún caso.
- La fecha de deprecación de una AMI privada admite un máximo de 10 años; las públicas se deprecan por defecto a los 2 años.
- **Amazon Data Lifecycle Manager** es la alternativa para crear, copiar y retirar AMIs a partir de instancias etiquetadas, y borra los snapshots al dar de baja la AMI. DLM hace copias periódicas de instancias; Image Builder construye imágenes probadas a partir de una receta.

### 6.4 Golden AMI frente a bootstrap

| Enfoque | Arranque | Flexibilidad | Cuándo |
|---|---|---|---|
| Golden AMI (todo dentro) | Rápido | Cada cambio exige una AMI nueva | Escalado rápido, inmutabilidad |
| Bootstrap con user data o cfn-init | Lento, depende de repositorios externos | Alta | Cambios frecuentes, pocas instancias |
| Híbrido | Medio | Media | SO, agentes y runtime en la AMI; la aplicación con CodeDeploy |

"Las instancias tardan 12 minutos en estar listas y el escalado llega tarde" apunta a hornear dependencias en la AMI (y, si no basta, warm pools).

## 7. Artefactos de Lambda

### 7.1 Zip, layers e imágenes de contenedor

| Aspecto | Zip | Imagen de contenedor |
|---|---|---|
| Tamaño máximo | 50 MB comprimido (subida directa), 250 MB descomprimido con layers | 10 GB |
| Origen | Subida directa o S3 de la misma Región | ECR de la misma Región |
| Layers | Hasta 5 | No admite: se incluyen en la imagen |
| Code signing nativo | Sí | No |
| Escaneo | Amazon Inspector para Lambda | ECR scanning |

El límite de 250 MB incluye el paquete, los layers y los custom runtimes. Un zip de más de 50 MB se sube a través de S3.

**Layers**:

- Se extraen en `/opt`. Cada publicación crea una versión **inmutable** con su propio ARN.
- La función referencia una versión concreta: publicar una nueva no actualiza las funciones. Hay que cambiar la configuración de cada una.
- Se comparten con `add-layer-version-permission` a una cuenta, a la organización o públicamente.
- Borrar una versión del layer no rompe las funciones que ya la usan, pero impide usarla en configuraciones nuevas.
- AWS desaconseja layers para Go y Rust: es mejor compilar las dependencias en el binario.

```bash
aws lambda publish-layer-version --layer-name common-libs \
  --content S3Bucket=my-artifacts,S3Key=layers/common-1.4.0.zip \
  --compatible-runtimes python3.12 python3.13

aws lambda add-layer-version-permission --layer-name common-libs \
  --version-number 3 --statement-id org --action lambda:GetLayerVersion \
  --principal '*' --organization-id o-exampleorgid
```

**Imágenes**: al desplegar, Lambda resuelve el tag a un digest. Si después se sube otra imagen con el mismo tag, la función **no** cambia: hay que ejecutar `update-function-code`.

### 7.2 Code signing con AWS Signer

Garantiza que solo se despliega código de publicadores aprobados y sin modificar.

```mermaid
flowchart TB
  A["Build"] --> B[("S3: zip")] --> C["AWS Signer<br/>signing profile"]:::key --> D[("S3: zip firmado")] --> E["Lambda"]
  F["Code signing configuration:<br/>perfiles permitidos y política"] -->|"valida la firma"| E
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Pasos:

1. Crear un **signing profile** en AWS Signer (plataforma `AWSLambda-SHA384-ECDSA`).
2. Firmar el zip con un signing job. SAM lo integra con `sam package --signing-profiles`.
3. Crear una **code signing configuration** con los perfiles permitidos y la política `UntrustedArtifactOnDeployment`: `Warn` (por defecto) o `Enforce`.
4. Asociarla a la función.

Lambda comprueba integridad, caducidad, coincidencia de perfil y revocación. Con `Warn`, permite el despliegue y registra la métrica `SignatureValidationErrors`; con `Enforce`, lo bloquea. Un fallo de integridad bloquea siempre.

Puntos de examen:

- La validación se hace **al desplegar**, no al invocar. El código ya desplegado sigue funcionando.
- Los layers también deben estar firmados por un perfil permitido.
- No se admite en funciones con imagen de contenedor.
- Para obligar a todos los equipos: SCP o política IAM con la condición `lambda:CodeSigningConfigArn`, más una regla de AWS Config para detectar funciones sin configurar.

## 8. Builds de contenedor en CodeBuild

### 8.1 Requisitos

- `privilegedMode: true` para ejecutar el daemon de Docker. Sin él: `Cannot connect to the Docker daemon`.
- Permisos de push a ECR en el service role.
- Caché: `LOCAL_DOCKER_LAYER_CACHE` (solo Linux, exige privileged mode, best effort) o `--cache-from` con una imagen de ECR, que sí es compartida entre hosts.

### 8.2 Multi-stage

Un Dockerfile multi-stage separa las herramientas de compilación de la imagen final. Reduce tamaño, superficie de ataque y tiempo de pull.

```dockerfile
# Etapa 1: build y tests, con todo el toolchain
FROM public.ecr.aws/docker/library/node:20 AS build
WORKDIR /src
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build && npm prune --omit=dev

# Etapa 2: runtime mínimo
FROM public.ecr.aws/docker/library/node:20-slim
WORKDIR /app
COPY --from=build /src/dist ./dist
COPY --from=build /src/node_modules ./node_modules
USER node
CMD ["node", "dist/server.js"]
```

No pases tokens (por ejemplo, el de CodeArtifact) con `ARG` o `ENV`: quedan en el historial de la imagen. Usa secretos de BuildKit (`RUN --mount=type=secret,...`).

### 8.3 Buildspec completo

```yaml
version: 0.2
env:
  variables:
    REPO: 111122223333.dkr.ecr.us-east-1.amazonaws.com/app
phases:
  pre_build:
    commands:
      - aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
      - TAG=$(echo "$CODEBUILD_RESOLVED_SOURCE_VERSION" | cut -c1-8)
  build:
    commands:
      # "|| true" porque en el primer build aún no hay imagen de caché
      - docker pull "$REPO:cache" || true
      - docker build --cache-from "$REPO:cache" -t "$REPO:$TAG" .
  post_build:
    commands:
      # post_build se ejecuta aunque build falle: cortar aquí
      - if [ "$CODEBUILD_BUILD_SUCCEEDING" != "1" ]; then exit 1; fi
      - docker push "$REPO:$TAG"
      # Para la acción ECS estándar de CodePipeline (rolling)
      - printf '[{"name":"web","imageUri":"%s"}]' "$REPO:$TAG" > imagedefinitions.json
artifacts:
  files:
    - imagedefinitions.json
```

| Acción de despliegue en CodePipeline | Fichero que espera |
|---|---|
| Amazon ECS (rolling) | `imagedefinitions.json` |
| Amazon ECS (Blue/Green) con CodeDeploy | `imageDetail.json`, `taskdef.json` y `appspec.yaml` |

La acción de origen ECR de CodePipeline genera `imageDetail.json` automáticamente. Se tratan en detalle en el capítulo de pipelines.

### 8.4 Imágenes multiarquitectura

Para servir x86_64 y arm64 (Graviton): un build por arquitectura en paralelo (batch build con `build-matrix` o acciones paralelas en CodePipeline), push de cada imagen y un paso final que crea y sube el **manifest list** con `docker manifest create` y `docker manifest push`. El síntoma de equivocarse de arquitectura es `exec format error` al arrancar el contenedor.

## 9. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la alternativa |
|---|---|---|
| Compartir librerías internas npm/Maven y cachear las públicas | CodeArtifact con external connection en un repositorio `-store` | S3 no habla los protocolos de los gestores de paquetes |
| Evitar dependency confusion | Package origin controls (`upstream=BLOCK`) o package groups | Una IAM policy no distingue el origen de la versión |
| Reconstruir al publicar una librería | EventBridge con origen CodeArtifact hacia CodePipeline | El sondeo con Lambda programada añade retraso y código |
| Vulnerabilidades en librerías y reescaneo continuo | ECR enhanced scanning (Inspector) | Basic solo mira el SO y no reescanea |
| Que no se pueda sobrescribir un tag | Tag immutability | Una lifecycle policy borra, no protege |
| Reducir coste de imágenes viejas | ECR lifecycle policy | Lambda propia: más mantenimiento |
| Imágenes en otra Región para DR | ECR replication | Un script de `docker push` doble en cada pipeline |
| Rate limit de Docker Hub | Pull-through cache con secreto | Replicación: solo funciona entre registros ECR |
| Golden AMI mensual, probada y multi-cuenta | EC2 Image Builder con distribución | DLM solo hace copias; no aplica recetas ni pruebas |
| Backup periódico de instancias como AMI | Data Lifecycle Manager | Image Builder reconstruye, no captura una instancia existente |
| Que la AMI pertenezca a cada cuenta | `targetAccountIds` | `launchPermission` solo comparte |
| Solo código firmado en Lambda | AWS Signer + code signing config en `Enforce` | Con `Warn` se despliega igualmente |
| Dependencias de Lambda de más de 250 MB | Imagen de contenedor | Los layers cuentan para el mismo límite |
| Artefacto cross-account en S3 | CMK + key policy + bucket policy + IAM | `aws/s3` no es compartible |

## 10. Trampas y distractores típicos

1. "Añadir `sts:GetServiceBearerToken` a la domain policy": no funciona, va en la identity policy.
2. "Conceder `ecr:GetAuthorizationToken` en la repository policy": tampoco; es una acción sin recurso concreto.
3. Confundir **task role** con **task execution role** al diagnosticar un pull fallido.
4. "La replicación de ECR copiará las imágenes existentes y la lifecycle policy": por defecto ninguna de las dos cosas.
5. "El launch template actualizado reemplaza las instancias": hace falta un instance refresh.
6. "Compartir una AMI cifrada con la clave por defecto": imposible.
7. "Deprecar una AMI impide su uso": solo la oculta. Para impedirlo, disable.
8. "El escaneo bloquea imágenes vulnerables": solo informa.
9. "Volver a publicar la misma versión en CodeArtifact": 409.
10. "Subir una imagen nueva con el mismo tag actualiza Lambda o ECS": no sin un `update-function-code` o un nuevo despliegue.
11. Endpoints de ECR sin el gateway de S3.
12. External connection en cada repositorio de equipo, en vez de un `-store` común.

## 11. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| `401 Unauthorized` en npm o pip a mitad de un build largo | Token de CodeArtifact caducado o con duración corta | Renovar el token; ajustar `--duration-seconds` |
| `AccessDenied` en `GetAuthorizationToken` con la domain policy correcta | Falta `sts:GetServiceBearerToken` en el rol | Añadirlo a la identity policy |
| Domain no encontrado desde otra cuenta | Falta `--domain-owner` | Indicar la cuenta propietaria |
| `409 Conflict` al publicar | Versión ya existente con otro contenido | Incrementar la versión |
| Paquete interno no acepta una versión pública (o al revés) | Package origin controls | Revisar `publish`/`upstream` y package groups |
| ECS `CannotPullContainerError` con timeout | Sin NAT ni endpoints, falta S3 gateway, SG sin 443 | Completar endpoints y reglas |
| `CannotPullContainerError` con 403 | Task execution role o repository policy | Conceder pull en ambos lados |
| `CannotPullContainerError: manifest unknown` | El tag no existe o lo borró la lifecycle policy | Corregir el tag; revisar la política |
| `toomanyrequests` | Límite de Docker Hub | Pull-through cache o ECR Public |
| `ImageTagAlreadyExistsException` | Inmutabilidad y tag repetido | Tag único por build |
| La replicación cross-account no crea nada | Falta la registry policy en destino | Crearla en la cuenta destino |
| `exec format error` | Arquitectura de CPU errónea | Manifest list multiarquitectura |
| Image Builder se queda esperando a la instancia | Sin SSM Agent, sin salida a SSM o instance profile incompleto | Añadir agente, endpoints y política `AmazonSSMManagedInstanceCore` |
| ASG no lanza con AMI compartida cifrada: `Client.InternalError` | El rol de servicio de Auto Scaling no puede usar la CMK | Key policy y grant para el service-linked role |
| Lambda rechaza el zip | Firma ausente o de otro perfil con `Enforce` | Firmar con un perfil permitido, también los layers |
| `AccessDenied` de S3 en cross-account con bucket policy correcta | Falta `kms:Decrypt` en key policy o en el rol | Corregir KMS; dejar de usar `aws/s3` |

## 12. Laboratorio opcional

Coste: bajo, pero no nulo (CodeBuild, almacenamiento de ECR, instancias de Image Builder y snapshots). Hazlo en una cuenta de pruebas y borra todo al acabar.

1. Crea un domain y los repositorios `npm-store` (con `public:npmjs`) y `team-a` (con `npm-store` como upstream).
2. Ejecuta `aws codeartifact login --tool npm` contra `team-a` y haz `npm install lodash`. Con `list-package-versions`, comprueba que la versión quedó en ambos repositorios.
3. Publica un paquete propio y consulta sus origin controls con `describe-package`. Intenta publicar otra vez la misma versión con contenido distinto y observa el 409.
4. Crea un repositorio de ECR con `--image-tag-mutability IMMUTABLE` y scan on push. Sube dos veces el mismo tag con contenido diferente y observa el error.
5. Aplica la lifecycle policy del apartado 3.4 y lanza `start-lifecycle-policy-preview`.
6. Crea en Image Builder el componente del apartado 5.3 con una receta sobre Amazon Linux 2023 y ejecuta el pipeline. Después rompe la fase `test` a propósito y comprueba que no se distribuye nada.

Limpieza: `delete-repository` y `delete-domain` en CodeArtifact; `aws ecr delete-repository --force`; pipeline, receta, componente y configuraciones de Image Builder; `deregister-image` y borrado de los snapshots.

## 13. Repaso rápido

- Token de CodeArtifact: 12 h por defecto, 15 min a 12 h; `0` lo liga a la sesión del rol.
- CodeArtifact necesita `codeartifact:GetAuthorizationToken` y `sts:GetServiceBearerToken`.
- 1 external connection por repositorio, 10 upstreams directos, 25 repositorios buscados.
- La versión se retiene en el repositorio más cercano al cliente y en el de la external connection.
- Paquete publicado: publish ALLOW, upstream BLOCK. Paquete ingerido: al revés.
- Maven y Gradle no tienen `login`.
- ECR lifecycle: prioridad menor primero, `any` la última, hasta 24 h para actuar.
- Basic = SO. Enhanced = Inspector, SO y lenguajes, continuo.
- Replicación de ECR: a nivel de registro, solo lo nuevo, registry policy en destino, sin ajustes de repositorio.
- Pull-through cache: secreto `ecr-pullthroughcache/`, comprobación cada 24 h.
- Endpoints de ECR: `ecr.api`, `ecr.dkr`, gateway de S3.
- Image Builder: build y validate antes del snapshot; test en una instancia nueva; distribución solo si pasa.
- `launchPermission` comparte; `targetAccountIds` copia.
- AMI cifrada compartida: CMK + key policy + launch permission + grant para el ASG.
- Lambda: 5 layers, imagen de hasta 10 GB, firma solo para zip.
- Docker en CodeBuild: `privilegedMode: true`.

## 14. Fuentes

CodeArtifact:

- https://docs.aws.amazon.com/codeartifact/latest/ug/tokens-authentication.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/domain-overview.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/domain-policies.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/repo-policies.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/package-origin-controls.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/repo-upstream-behavior.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/external-connection.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/packages-overview.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/create-vpc-endpoints.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/create-s3-gateway-endpoint.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/monitoring-events.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/configure-service-events-codepipeline.html
- https://docs.aws.amazon.com/codeartifact/latest/ug/service-limits.html

Amazon ECR:

- https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry_auth.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/repository-policies.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/LifecyclePolicies.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/lifecycle_policy_parameters.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning-basic.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning-enhanced.html
- https://docs.aws.amazon.com/inspector/latest/user/eventbridge-integration.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/encryption-at-rest.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/replication.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/repository-creation-templates.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/pull-through-cache.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-signing.html
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/managed-signing.html
- https://repost.aws/knowledge-center/ecs-pull-container-error
- https://repost.aws/knowledge-center/lambda-ecr-image

EC2 Image Builder y AMIs:

- https://docs.aws.amazon.com/imagebuilder/latest/userguide/how-image-builder-works.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/create-image-recipes.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/manage-infra-config.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/manage-components.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/toe-use-documents.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/cross-account-dist.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/cr-upd-ami-distribution-settings.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/dist-using-launch-template.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/tutorial-ssm-parameters-recipe.html
- https://docs.aws.amazon.com/imagebuilder/latest/userguide/manage-image-lifecycles.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/CopyingAMIs.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/sharingamis-explicit.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ami-deprecate.html
- https://docs.aws.amazon.com/ebs/latest/userguide/ami-policy.html
- https://repost.aws/knowledge-center/ec2-encrypted-ami-autoscaling-group

Amazon S3 y KMS:

- https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-encryption.html
- https://repost.aws/knowledge-center/s3-bucket-access-default-encryption

Lambda, Signer y CodeBuild:

- https://docs.aws.amazon.com/lambda/latest/dg/chapter-layers.html
- https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
- https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html
- https://docs.aws.amazon.com/lambda/latest/dg/configuration-codesigning.html
- https://docs.aws.amazon.com/lambda/latest/dg/config-codesigning-policies.html
- https://docs.aws.amazon.com/signer/latest/developerguide/Welcome.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/file-reference.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/build-caching.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/specify-caching-local.html
