# SAM, CDK, Service Catalog, AppConfig, OpsWorks y Terraform en AWS

## 1. Qué cubre este capítulo y por qué importa

CloudFormation es el motor; este capítulo cubre lo que se construye encima y alrededor. La guía del examen lo distribuye entre la **task 2.1** (componentes de infraestructura reutilizables), la **2.2** (estandarizar cuentas y catálogos) y la **2.3** (automatizar la configuración a escala), y reaparece en el dominio 1 cuando se despliega serverless con canary.

La mayoría de las preguntas son de **elección**: varias herramientas resuelven el problema y una encaja mejor con la restricción ("mínimo esfuerzo operativo", "sin redeploy", "autoservicio sin permisos directos", "el equipo conoce TypeScript"). Por eso el capítulo dedica tanto espacio a los límites entre herramientas como a su funcionamiento.

```mermaid
flowchart TB
  C["Código<br/>TypeScript, Python"] -->|"CDK synth"| F["<b>CloudFormation</b>"]:::key
  S["Template SAM"] -->|"transform"| F
  P["Producto de<br/>Service Catalog"] -->|"autoservicio<br/>con gobierno"| F
  F --> R["Recursos"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

La configuración va aparte:

- **En ejecución:** AppConfig, Parameter Store y Secrets Manager.
- **Del sistema operativo:** Systems Manager State Manager (antes, OpsWorks).

## 2. AWS SAM

SAM es una extensión de CloudFormation: la transform `AWS::Serverless-2016-10-31` convierte recursos abreviados en recursos normales. Todo lo aprendido de stacks (change sets, rollback, drift, stack policies) se aplica igual. El **SAM CLI** añade build, pruebas locales, empaquetado y despliegue.

### 2.1 Recursos

| Recurso SAM | Genera |
|---|---|
| `AWS::Serverless::Function` | Lambda function, execution role, event source mappings, permisos, y opcionalmente version, alias y recursos de CodeDeploy |
| `AWS::Serverless::Api` | API Gateway REST API, deployment y stage |
| `AWS::Serverless::HttpApi` | API Gateway HTTP API |
| `AWS::Serverless::SimpleTable` | Tabla DynamoDB con clave simple |
| `AWS::Serverless::StateMachine` | Step Functions con su role y eventos |
| `AWS::Serverless::LayerVersion` | Lambda layer |
| `AWS::Serverless::Application` | Nested stack, desde S3 o Serverless Application Repository |
| `AWS::Serverless::GraphQLApi` | AppSync |
| `AWS::Serverless::Connector` | Permisos IAM entre dos recursos |

Template de referencia:

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Transform: AWS::Serverless-2016-10-31

Parameters:
  Stage: { Type: String, Default: dev }

Conditions:
  IsProd: !Equals [!Ref Stage, prod]

Globals:
  Function:
    Runtime: python3.13
    Timeout: 10
    MemorySize: 256
    Tracing: Active
    Environment:
      Variables:
        TABLE: !Ref Orders

Resources:
  Orders:
    Type: AWS::Serverless::SimpleTable

  CreateOrder:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: src/create_order/
      Handler: app.handler
      AutoPublishAlias: live                  # publica version y mueve el alias
      DeploymentPreference:
        Type: !If [IsProd, Canary10Percent5Minutes, AllAtOnce]
        Alarms:
          - !Ref CreateOrderErrors
        Hooks:
          PreTraffic: !Ref PreTrafficCheck
      Policies:
        - DynamoDBCrudPolicy:                 # policy template
            TableName: !Ref Orders
      Events:
        Post:
          Type: HttpApi
          Properties: { Path: /orders, Method: post }

  PreTrafficCheck:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: src/hooks/
      Handler: pre.handler
      FunctionName: !Sub "CodeDeployHook_${AWS::StackName}-pre"   # prefijo requerido por la policy por defecto
      DeploymentPreference: { Enabled: false }
      Policies:
        - Version: "2012-10-17"
          Statement:
            - Effect: Allow
              Action: codedeploy:PutLifecycleEventHookExecutionStatus
              Resource: "*"
            - Effect: Allow
              Action: lambda:InvokeFunction
              Resource: !Sub "arn:${AWS::Partition}:lambda:${AWS::Region}:${AWS::AccountId}:function:*"
      Environment:
        Variables:
          NEW_VERSION: !Ref CreateOrder.Version

  CreateOrderErrors:
    Type: AWS::CloudWatch::Alarm
    Properties:
      Namespace: AWS/Lambda
      MetricName: Errors
      Dimensions:
        - { Name: FunctionName, Value: !Ref CreateOrder }
        - { Name: Resource, Value: !Sub "${CreateOrder}:live" }
      Statistic: Sum
      Period: 60
      EvaluationPeriods: 1
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      TreatMissingData: notBreaching
```

### 2.2 Deployment preferences

Al combinar `AutoPublishAlias` con `DeploymentPreference`, SAM crea una aplicación y un deployment group de CodeDeploy y añade `CodeDeployLambdaAliasUpdate` al alias.

| Tipo | Comportamiento |
|---|---|
| `Canary10Percent5Minutes`, `10`, `15`, `30Minutes` | 10 % y, pasado el tiempo, el 90 % restante |
| `Linear10PercentEvery1Minute`, `2`, `3`, `10Minutes` | 10 % adicional en cada intervalo |
| `AllAtOnce` | Todo de golpe |

- `Alarms`: si alguna pasa a `ALARM` durante el despliegue, CodeDeploy devuelve el alias a la versión anterior y el stack hace rollback.
- `Hooks`: `PreTraffic` corre antes de mover tráfico (smoke tests contra la versión nueva) y `PostTraffic` al final. La Lambda **debe llamar** a `codedeploy:PutLifecycleEventHookExecutionStatus` con `Succeeded` o `Failed`. Si no lo hace, el despliegue espera hasta el timeout y falla.
- `AutoPublishAlias` publica una versión cuando cambia `CodeUri`. Si solo cambia la configuración o el código vive en la misma URI, puede no detectarlo; `AutoPublishAliasAllProperties: true` amplía la detección.
- La primera vez no hay versión anterior con la que comparar. Se activa en dos pasos: primero `AutoPublishAlias`, después `DeploymentPreference`.
- Los clientes deben invocar el **alias**. Si API Gateway apunta a `$LATEST`, no hay canary. SAM conecta los eventos al alias automáticamente.

### 2.3 Policy templates, connectors y Globals

Las **policy templates** generan políticas de mínimo privilegio a partir de un nombre: `DynamoDBCrudPolicy`, `DynamoDBReadPolicy`, `S3ReadPolicy`, `S3CrudPolicy`, `SQSPollerPolicy`, `SQSSendMessagePolicy`, `SSMParameterReadPolicy`, `AWSSecretsManagerGetSecretValuePolicy`, `LambdaInvokePolicy`, `StepFunctionsExecutionPolicy`, `KMSDecryptPolicy`. Si la template no necesita parámetros, se pasa un objeto vacío (`CloudWatchPutMetricPolicy: {}`).

Los **connectors** expresan la intención (`Read`, `Write`) entre un origen y un destino, y SAM genera los permisos.

**Globals** define valores comunes. Los valores simples se sustituyen, los mapas se combinan y las listas se **concatenan**. Un recurso no puede "quitar" un valor global. No afecta a recursos `AWS::Lambda::Function` normales.

### 2.4 SAM CLI

| Comando | Uso |
|---|---|
| `sam init` | Crear proyecto |
| `sam validate --lint` | Validar con cfn-lint |
| `sam build` (`--use-container`) | Compilar dependencias, en un contenedor parecido al runtime si hay binarios nativos |
| `sam local invoke` / `start-api` / `start-lambda` | Ejecutar en local con Docker |
| `sam local generate-event s3 put` | Generar eventos de prueba |
| `sam package` | Subir artefactos a S3 o ECR y reescribir el template |
| `sam deploy --guided` | Desplegar; guarda opciones en `samconfig.toml` |
| `sam sync --watch` | SAM Accelerate |
| `sam logs --tail`, `sam traces` | Observabilidad |
| `sam remote invoke` | Invocar la función desplegada |
| `sam pipeline bootstrap` / `init` | Generar infraestructura y pipeline de CI/CD |
| `sam delete` | Borrar el stack y sus artefactos |

`samconfig.toml` guarda parámetros por entorno (`sam deploy --config-env prod`):

```toml
version = 0.1
[prod.deploy.parameters]
stack_name = "orders-prod"
s3_bucket = "example-artifacts"
region = "us-east-1"
capabilities = "CAPABILITY_IAM"
parameter_overrides = "Stage=prod"
confirm_changeset = true
fail_on_empty_changeset = false
```

**SAM Accelerate** (`sam sync`): sincroniza cambios de código llamando directamente a las APIs de los servicios, sin pasar por CloudFormation, y despliega cambios de infraestructura por CloudFormation. Provoca drift a propósito. Es para **desarrollo**, no para producción.

**`sam pipeline`**: `bootstrap` crea por etapa los roles, el bucket y, si procede, el repositorio ECR; `init` genera la definición para CodePipeline, GitHub Actions, GitLab, Jenkins o Bitbucket. Para CI externos puede usar OIDC en lugar de claves permanentes.

En CodePipeline, el patrón manual es: CodeBuild ejecuta `sam build` y `sam package` (o `aws cloudformation package`), y una acción de CloudFormation despliega `packaged.yaml` con `CAPABILITY_IAM` y `CAPABILITY_AUTO_EXPAND`.

### 2.5 Serverless Application Repository

Repositorio de aplicaciones SAM reutilizables, con versionado semántico.

- Visibilidad: privada (por defecto), compartida con cuentas concretas o con una organización, o pública.
- Se consumen por consola o anidadas con `AWS::Serverless::Application`, que exige `CAPABILITY_AUTO_EXPAND`.

```yaml
  SlackNotifier:
    Type: AWS::Serverless::Application
    Properties:
      Location:
        ApplicationId: arn:aws:serverlessrepo:us-east-1:111122223333:applications/slack-notifier
        SemanticVersion: 1.4.0
      Parameters:
        Channel: ops
```

Diferencia con Service Catalog: SAR distribuye aplicaciones serverless como código reutilizable; Service Catalog controla quién puede lanzar qué, con qué restricciones y con qué role.

## 3. AWS CDK

CDK define infraestructura en TypeScript, Python, Java, C# o Go. `cdk synth` genera templates de CloudFormation y `cdk deploy` los despliega. Se parece a CDK for Terraform y a Pulumi, pero aquí el estado sigue siendo el del stack de CloudFormation.

### 3.1 Conceptos

```mermaid
flowchart TB
  A["App"] --> S["Stage (opcional)<br/>agrupa stacks de un entorno"] --> K["Stack: un stack de CloudFormation<br/>con env (account, region)"]:::key --> L3["Construct (L3)"] --> L2["Construct (L2)"] --> L1["CfnResource (L1)"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

| Nivel | Qué es | Ejemplo |
|---|---|---|
| L1 | Generado uno a uno desde el schema. Prefijo `Cfn` | `CfnBucket` |
| L2 | API con valores por defecto sensatos y métodos `grant*`, `metric*`, `on*` | `s3.Bucket`, `bucket.grantRead(fn)` |
| L3 (*patterns*) | Combina varios recursos | `ApplicationLoadBalancedFargateService` |

*Escape hatch*: cuando un L2 no expone una propiedad, se accede a su L1.

```typescript
import * as cdk from 'aws-cdk-lib';
import { aws_s3 as s3, aws_lambda as lambda, aws_dynamodb as ddb } from 'aws-cdk-lib';
import { Construct } from 'constructs';

export class OrdersStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const table = new ddb.TableV2(this, 'Orders', {
      partitionKey: { name: 'pk', type: ddb.AttributeType.STRING },
      removalPolicy: cdk.RemovalPolicy.RETAIN,        // DeletionPolicy y UpdateReplacePolicy
    });

    const fn = new lambda.Function(this, 'Create', {
      runtime: lambda.Runtime.PYTHON_3_13,
      handler: 'app.handler',
      code: lambda.Code.fromAsset('src/create_order'), // asset: se sube al bucket de bootstrap
      environment: { TABLE: table.tableName },
    });
    table.grantReadWriteData(fn);                      // policy de minimo privilegio

    const bucket = new s3.Bucket(this, 'Uploads', { enforceSSL: true });
    const cfn = bucket.node.defaultChild as s3.CfnBucket;   // escape hatch
    cfn.addPropertyOverride('AccelerateConfiguration.AccelerationStatus', 'Enabled');
  }
}
```

El **logical ID** se deriva de la ruta del construct. Renombrar un construct o moverlo a otro scope cambia el logical ID y **reemplaza el recurso**. En recursos con estado, eso significa pérdida de datos si no hay `RETAIN`. Contramedidas: pruebas que fijen logical IDs, `overrideLogicalId`, o `cdk refactor` (en preview, sobre stack refactoring).

### 3.2 Environments, context y tokens

- Un stack **sin** `env` es *environment-agnostic*: se despliega donde apunten las credenciales, pero no puede hacer lookups. Para producción se fijan cuenta y Region.
- Los *lookups* (`Vpc.fromLookup`, `HostedZone.fromLookup`, `MachineImage.lookup`) consultan la cuenta al sintetizar y guardan el resultado en `cdk.context.json`. **Ese archivo se versiona en Git**: hace que la síntesis sea determinista. Sin él, un CI sin credenciales falla o una AMI nueva provoca reemplazos inesperados. Se refresca con `cdk context --reset` o `--clear`.
- Los *tokens* son valores que solo se conocen al desplegar (`bucket.bucketName` parece un string, pero es un `Ref`). Por eso no sirven en un `if`.

### 3.3 Bootstrap

Antes de desplegar en una combinación de cuenta y Region hay que ejecutar `cdk bootstrap`. Crea el stack `CDKToolkit` con:

- Bucket S3 y repositorio ECR para **assets**.
- Roles: deployment action, file publishing, image publishing, lookup y **CloudFormation execution**.
- El parámetro SSM `/cdk-bootstrap/<qualifier>/version`.

El qualifier por defecto es `hnb659fds`.

Cross-account: la cuenta destino tiene que **confiar** en la del pipeline.

```bash
# En la cuenta destino 222233334444, confiando en la cuenta de herramientas 111122223333
cdk bootstrap aws://222233334444/us-east-1 \
  --trust 111122223333 \
  --cloudformation-execution-policies arn:aws:iam::222233334444:policy/CdkExecBoundary \
  --termination-protection
```

- `--trust` exige indicar `--cloudformation-execution-policies`. La lista reemplaza a la anterior: hay que repetir todas las cuentas de confianza.
- El execution role tiene `AdministratorAccess` por defecto. Reducirlo es la respuesta a "cumplir mínimo privilegio con CDK".
- Para bootstrap en toda una organización: `cdk bootstrap --show-template > bootstrap.yaml` y desplegar con StackSets.
- Quien ejecuta `cdk deploy` solo necesita `sts:AssumeRole` sobre los roles de bootstrap.

```mermaid
flowchart TB
  P["Pipeline<br/>111122223333"] -->|"AssumeRole"| D
  subgraph B["Cuenta 222233334444"]
    D["deploy-role"]:::key -->|"PassRole"| C["cfn-exec-role"] -->|"crea"| R["Recursos"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

### 3.4 CLI

| Comando | Qué hace |
|---|---|
| `cdk synth` | Genera `cdk.out` (cloud assembly) |
| `cdk diff` | Compara con lo desplegado. Es el `plan`, sin ver drift |
| `cdk deploy --require-approval never/any-change/broadening` | `broadening` por defecto: pide confirmación si se amplían permisos. En CI se usa `never` |
| `cdk deploy --hotswap` | Actualiza Lambda, Step Functions o imágenes de ECS sin CloudFormation. Provoca drift: solo desarrollo |
| `cdk watch` | Despliegue continuo en desarrollo |
| `cdk drift` | Detecta drift |
| `cdk import` | Adopta recursos existentes en un stack |
| `cdk migrate` | Genera una app desde un stack, template o recursos escaneados |
| `cdk rollback` | Recupera un stack fallido desplegado con `--no-rollback` |
| `cdk gc` | Limpia assets sin uso |
| `cdk destroy` | Borra |

### 3.5 Aspects, cdk-nag y validación

Un **Aspect** recorre el árbol de constructs durante la síntesis y puede validar o modificar. Se usa para tags, cifrado obligatorio o normas de seguridad:

```typescript
import { Aspects, Annotations, IAspect, Tags } from 'aws-cdk-lib';
import { IConstruct } from 'constructs';
import { AwsSolutionsChecks } from 'cdk-nag';

class RequireVersioning implements IAspect {
  visit(node: IConstruct) {
    if (node instanceof s3.CfnBucket && !node.versioningConfiguration) {
      Annotations.of(node).addError('El bucket debe tener versioning');  // synth falla
    }
  }
}
Tags.of(app).add('Team', 'orders');
Aspects.of(app).add(new RequireVersioning());
Aspects.of(app).add(new AwsSolutionsChecks());
```

`cdk-nag` empaqueta reglas (AWS Solutions, HIPAA, NIST 800-53, PCI DSS). CDK admite además plugins de validación, como `CfnGuardValidator` con reglas de Guard. Los controles en la síntesis **son evitables**: un desarrollador puede quitarlos. Para imponerlos, CloudFormation Hooks.

### 3.6 Pruebas

```typescript
import { Template, Match } from 'aws-cdk-lib/assertions';

test('la tabla se conserva', () => {
  const app = new cdk.App();
  const t = Template.fromStack(new OrdersStack(app, 'T'));
  t.resourceCountIs('AWS::DynamoDB::GlobalTable', 1);
  t.hasResource('AWS::DynamoDB::GlobalTable', { DeletionPolicy: 'Retain' });
  t.hasResourceProperties('AWS::Lambda::Function', { Runtime: Match.stringLikeRegexp('python') });
});
```

- **Fine-grained assertions**: comprueban propiedades concretas. Son la base.
- **Snapshot tests**: comparan el template completo. Útiles al refactorizar; ruidosos al actualizar CDK.
- **Integration tests** (`integ-tests`): despliegan de verdad.

### 3.7 CDK Pipelines

Un construct que crea un CodePipeline **self-mutating**: tras el `synth`, el pipeline se actualiza a sí mismo si el código cambió su definición. Solo el primer `cdk deploy` es manual.

```typescript
import { pipelines } from 'aws-cdk-lib';

const pipeline = new pipelines.CodePipeline(this, 'Pipeline', {
  crossAccountKeys: true,                    // KMS key, necesaria para otras cuentas
  synth: new pipelines.ShellStep('Synth', {
    input: pipelines.CodePipelineSource.connection('example-org/orders', 'main', {
      connectionArn: 'arn:aws:codeconnections:us-east-1:111122223333:connection/EXAMPLE',
    }),
    commands: ['npm ci', 'npm test', 'npx cdk synth'],
  }),
});

pipeline.addStage(new OrdersStage(this, 'Staging', {
  env: { account: '222233334444', region: 'us-east-1' },
}), {
  post: [new pipelines.ShellStep('Smoke', { commands: ['curl -Ssf https://staging.example.com/health'] })],
});

pipeline.addStage(new OrdersStage(this, 'Prod', {
  env: { account: '333344445555', region: 'us-east-1' },
}), { pre: [new pipelines.ManualApprovalStep('Aprobar')] });
```

`addWave` despliega varios stages en paralelo, por ejemplo varias Regions.

### 3.8 Problemas frecuentes de CDK

| Síntoma | Causa | Solución |
|---|---|---|
| `SSM parameter /cdk-bootstrap/hnb659fds/version not found` | Cuenta o Region sin bootstrap | `cdk bootstrap` en ese environment |
| `Policy contains a statement with one or more invalid principals` | La cuenta destino del pipeline no tiene bootstrap | Bootstrap con `--trust` |
| `Need to perform AWS calls for account X, but no credentials` | Lookup sin entrada en `cdk.context.json` | Sintetizar en local y hacer commit del archivo |
| `Export X cannot be deleted as it is in use` | CDK creó un export automático por una referencia entre stacks | Desplegar en dos pasos con `this.exportValue(...)` |
| Un refactor reemplaza la base de datos | Cambió la ruta del construct | `overrideLogicalId`, `cdk refactor`, revisar `cdk diff` |

## 4. AWS Service Catalog

Permite publicar **productos** aprobados que los usuarios lanzan sin tener permisos sobre los servicios subyacentes.

```mermaid
flowchart TB
  PF["Portfolio"] -->|"contiene"| PR["Product<br/>versiones = provisioning artifacts"]
  PF --> IAM["Acceso IAM"]
  PF --> SH["Shares<br/>cuentas / OU"]
  PR --> CO["Constraints<br/>launch, template, stack set..."]
  U["Usuario final"] -->|"lanza"| PP["Provisioned product<br/>un stack de CloudFormation"]:::key
  CO -->|"limitan"| PP
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

### 4.1 Permisos

- **Administrador**: `AWSServiceCatalogAdminFullAccess`. Crea portfolios y productos.
- **Usuario final**: `AWSServiceCatalogEndUserFullAccess`, y además debe estar asociado al portfolio (usuario, grupo o role).

### 4.2 Constraints

Se aplican a la combinación de portfolio y producto.

| Constraint | Para qué | Detalle |
|---|---|---|
| **Launch** | Role que Service Catalog asume para lanzar, actualizar y terminar | Sin ella, el usuario necesita permisos sobre EC2, RDS, etc. |
| **Template** | Restringe parámetros con `Rules` | Por ejemplo, solo `t3.micro` en este portfolio |
| **Stack set** | Lanza el producto en varias cuentas y Regions con StackSets | Define cuentas, Regions y roles |
| **Tag update** | Permite o no cambiar tags del provisioned product | |
| **Notification** | Eventos del stack a un topic SNS | |

La **launch constraint** es la pieza más preguntada: "usuarios sin permisos de EC2 ni RDS deben desplegar entornos aprobados". El role confía en `servicecatalog.amazonaws.com` y necesita permisos de CloudFormation, de los servicios del producto y lectura del template:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow",
      "Action": ["cloudformation:CreateStack", "cloudformation:UpdateStack",
                 "cloudformation:DeleteStack", "cloudformation:DescribeStacks",
                 "cloudformation:DescribeStackEvents", "cloudformation:GetTemplateSummary",
                 "cloudformation:SetStackPolicy", "cloudformation:ValidateTemplate"],
      "Resource": "*" },
    { "Effect": "Allow", "Action": "s3:GetObject", "Resource": "*",
      "Condition": { "StringEquals": { "s3:ExistingObjectTag/servicecatalog:provisioning": "true" } } },
    { "Effect": "Allow", "Action": ["rds:*", "ec2:*SecurityGroup*"], "Resource": "*" }
  ]
}
```

En portfolios compartidos se define por **nombre** de role (*local role name*), no por ARN: el role se resuelve en la cuenta donde se lanza, y debe existir allí. Suele crearse con StackSets.

Ejemplo de template constraint:

```json
{
  "Rules": {
    "SoloInstanciasPequenas": {
      "Assertions": [{
        "Assert": { "Fn::Contains": [["t3.micro", "t3.small"], { "Ref": "InstanceType" }] },
        "AssertDescription": "InstanceType debe ser t3.micro o t3.small"
      }]
    }
  }
}
```

### 4.3 Compartir entre cuentas

| Método | Cómo funciona |
|---|---|
| Account-to-account | Se comparte con un account ID; el administrador destino **importa** el portfolio |
| Organizations | Se comparte con la organización, OUs o cuentas, desde la management account o un delegated administrator. No hace falta importarlo |

- Lo compartido es una **referencia**: los cambios del origen se propagan.
- El destinatario no puede modificar productos ni constraints. Puede dar acceso a sus roles, o agregar productos importados a un **portfolio local** para poner sus propias constraints.
- *Principal name sharing* permite asociar un nombre de role que existe en todas las cuentas, solo con Organizations.

### 4.4 Versiones, TagOptions y service actions

- Publicar una **versión nueva** no actualiza lo ya lanzado: cada usuario (o un proceso) actualiza su provisioned product. Una versión antigua se puede marcar como *deprecated* o inactiva.
- **TagOptions**: biblioteca de pares clave-valor asociados a portfolios o productos. Obligan a elegir tags válidos al lanzar.
- **Service actions**: permiten al usuario final ejecutar un documento de Systems Manager Automation (por ejemplo, reiniciar la instancia) sobre su producto, sin darle permisos de SSM ni EC2.

### 4.5 Terraform

Service Catalog admite configuraciones de Terraform como productos de tipo `EXTERNAL` (antes *Terraform Open Source*) y `TERRAFORM_CLOUD`. Requiere un **provisioning engine** instalado en una cuenta hub y una launch constraint. No admite stack set constraints, service actions ni TagOptions.

### 4.6 Escenarios

| Si el escenario dice | Elige | Y no | Motivo |
|---|---|---|---|
| Autoservicio de entornos aprobados sin permisos directos | Service Catalog + launch constraint | Dar acceso a CloudFormation | El usuario podría lanzar cualquier template |
| Limitar tipos de instancia según el equipo | Template constraint por portfolio | Dos templates distintos | Un solo producto, dos portfolios |
| Mismo catálogo en 60 cuentas | Portfolio compartido por Organizations | Copiar productos | Referencia sincronizada |
| Baseline obligatoria, sin que nadie la pida | StackSets | Service Catalog | El catálogo es a demanda |
| Crear cuentas nuevas con autoservicio | Control Tower Account Factory | Producto propio | Account Factory ya es un producto de Service Catalog |

## 5. AWS AppConfig

Despliega **configuración** (feature flags, límites, listas) separada del código, con validación, despliegue gradual y rollback automático. Es una capacidad de Systems Manager.

### 5.1 Componentes

| Componente | Función |
|---|---|
| **Application** | Agrupa todo lo de una aplicación |
| **Environment** | Destino lógico (`prod`, `beta`). Aquí se asocian **alarmas** de CloudWatch y el role para leerlas |
| **Configuration profile** | Origen de los datos, tipo (feature flags o freeform) y **validators** |
| **Deployment strategy** | Velocidad del despliegue y bake time |
| **Deployment** | Una versión de la configuración hacia un environment |

Orígenes de la configuración: AppConfig hosted configuration store (el más simple; imprescindible para feature flags), S3, Parameter Store, Secrets Manager, documentos de SSM y CodePipeline.

| Origen | Tamaño |
|---|---|
| Hosted | 2 MB por defecto, 4 MB máximo |
| S3 | 2 MB |
| Parameter Store | 4 KB (standard), 8 KB (advanced) |
| Secrets Manager y documentos SSM | 64 KB |

### 5.2 Validators

Hasta dos por profile. Se ejecutan **antes** de empezar el despliegue; si fallan, no llega a ningún cliente.

- **JSON Schema**: valida estructura, tipos y rangos.
- **Lambda**: valida lógica de negocio ("el límite no puede superar la capacidad de la tabla"). Tiene 15 segundos, y falla si lanza una excepción. Necesita permiso de invocación para `appconfig.amazonaws.com`.

### 5.3 Deployment strategies

Una estrategia define tipo (linear o exponential), *growth factor*, duración y **bake time**, el periodo de vigilancia tras llegar al 100 %.

| Predefinida | Comportamiento | Uso |
|---|---|---|
| `AppConfig.Linear20PercentEvery6Minutes` | 20 % cada 6 min, 30 min, bake 30 min | Recomendada en producción |
| `AppConfig.Canary10Percent20Minutes` | Crecimiento exponencial desde 10 % en 20 min, bake 10 min | Producción |
| `AppConfig.AllAtOnce` | Inmediato, bake 10 min | Cambios urgentes |
| `AppConfig.Linear50PercentEvery30Seconds` | 50 % cada 30 s, bake 1 min | Pruebas |

Si una alarma del environment entra en `ALARM` durante el despliegue **o el bake time**, AppConfig revierte a la versión anterior. Sin alarmas asociadas no hay rollback automático: es el distractor clásico. El environment necesita un role con `cloudwatch:DescribeAlarms`.

### 5.4 Leer la configuración

El cliente abre una sesión y consulta periódicamente:

```python
import boto3, json, time
client = boto3.client("appconfigdata")
token = client.start_configuration_session(
    ApplicationIdentifier="orders", EnvironmentIdentifier="prod",
    ConfigurationProfileIdentifier="flags",
)["InitialConfigurationToken"]
config = {}
while True:
    r = client.get_latest_configuration(ConfigurationToken=token)
    token = r["NextPollConfigurationToken"]     # cada token sirve una sola vez
    body = r["Configuration"].read()
    if body:                                    # vacio = sin cambios
        config = json.loads(body)
    time.sleep(r["NextPollIntervalInSeconds"])
```

Lo recomendado es **AWS AppConfig Agent**, que lo hace por ti y guarda caché. En Lambda va como **extension** (un layer):

```python
import json, urllib.request
URL = "http://localhost:2772/applications/orders/environments/prod/configurations/flags"

def handler(event, context):
    flags = json.loads(urllib.request.urlopen(URL).read())
    if flags["new_checkout"]["enabled"]:
        ...
```

- Variables: `AWS_APPCONFIG_EXTENSION_POLL_INTERVAL_SECONDS` (45 por defecto) y `AWS_APPCONFIG_EXTENSION_PREFETCH_LIST` (reduce el cold start).
- El execution role necesita `appconfig:StartConfigurationSession` y `appconfig:GetLatestConfiguration`.
- En EC2, ECS y EKS el agente corre como proceso o sidecar con el mismo endpoint.
- Un cambio llega **sin redeploy**. Cambiar una environment variable de Lambda exige actualizar la función.

Ejemplo en CloudFormation:

```yaml
Resources:
  App:
    Type: AWS::AppConfig::Application
    Properties: { Name: orders }
  Prod:
    Type: AWS::AppConfig::Environment
    Properties:
      ApplicationId: !Ref App
      Name: prod
      Monitors:
        - AlarmArn: !GetAtt ErrorAlarm.Arn
          AlarmRoleArn: !GetAtt AlarmRole.Arn
  Limits:
    Type: AWS::AppConfig::ConfigurationProfile
    Properties:
      ApplicationId: !Ref App
      Name: limits
      LocationUri: hosted
      Validators:
        - Type: JSON_SCHEMA
          Content: '{"type":"object","properties":{"maxItems":{"type":"integer","maximum":500}},"required":["maxItems"]}'
```

### 5.5 AppConfig, Parameter Store y Secrets Manager

| | AppConfig | Parameter Store | Secrets Manager |
|---|---|---|---|
| Para | Configuración dinámica y feature flags | Valores simples, jerarquías, AMI IDs | Credenciales |
| Validación previa | JSON Schema o Lambda | Solo `AllowedPattern` y tipo de dato | No |
| Despliegue gradual | Sí | No | No |
| Rollback por alarma | Sí | No | No |
| Rotación | No | No integrada | Sí, administrada o con Lambda |
| Cifrado | Sí | `SecureString` con KMS | Siempre |
| Réplica multi-Region | No integrada | No integrada | Sí |
| Cross-account | Con roles | Advanced tier, con AWS RAM | Resource policy + KMS key propia |
| Tamaño | Hasta 4 MB hosted | 4 KB / 8 KB | 64 KB |
| Costo | Por solicitudes y configuraciones recibidas | Standard gratis | Por secreto y llamadas |

Parameter Store: el tier standard admite 10,000 parámetros por cuenta y Region; el advanced, 100,000, y añade **parameter policies** (`Expiration`, `ExpirationNotification`, `NoChangeNotification`). De advanced no se puede volver a standard sin borrar y recrear.

| Si el escenario dice | Elige |
|---|---|
| Activar una función al 10 % de los clientes y revertir si suben los errores | AppConfig |
| Un cambio de configuración mal escrito tumbó producción; evitar que se repita | AppConfig con validator |
| Rotar contraseñas de RDS cada 30 días | Secrets Manager |
| Guardar cientos de valores no secretos sin costo | Parameter Store standard |
| Avisar si un parámetro no cambia en 60 días | Parameter Store advanced, `NoChangeNotification` |

## 6. AWS OpsWorks

**Estado actual**: los tres servicios están **retirados**. OpsWorks Stacks llegó a su fin de vida el 26 de mayo de 2024 y OpsWorks for Puppet Enterprise dejó de estar disponible el 31 de marzo de 2024. OpsWorks for Chef Automate terminó el 5 de mayo de 2024 (sin verificar). Ninguna respuesta correcta actual debería proponer OpsWorks para algo nuevo, pero puede aparecer como distractor o en un escenario de migración.

### 6.1 Conceptos

- **OpsWorks Stacks**: aplicaciones por *layers* (load balancer, app, base de datos) configuradas con recetas de **Chef** en modo local, sin servidor Chef.
- **OpsWorks for Chef Automate** y **for Puppet Enterprise**: servidores administrados de Chef y Puppet, con copias de seguridad y parches.

Lifecycle events de Stacks, que aún se reconocen en preguntas antiguas:

| Evento | Cuándo corre |
|---|---|
| **Setup** | Al terminar de arrancar una instancia |
| **Configure** | En **todas** las instancias del stack cuando una entra o sale de `online`, o cambia una Elastic IP o un load balancer |
| **Deploy** | Al desplegar una app |
| **Undeploy** | Al borrar una app |
| **Shutdown** | Antes de terminar la instancia |

La pista típica era "todas las instancias deben actualizar su lista de pares cuando el grupo escala" → `Configure`.

### 6.2 A qué se migra

| Necesidad | Reemplazo |
|---|---|
| Ejecutar recetas de Chef | SSM `AWS-ApplyChefRecipes` con State Manager |
| Ejecutar playbooks de Ansible | SSM `AWS-ApplyAnsiblePlaybooks` |
| Configuración deseada continua | State Manager associations |
| Layers y escalado | CloudFormation + Auto Scaling + ALB |
| Evento `Configure` | EventBridge + Run Command, o service discovery |
| Evento `Shutdown` | Auto Scaling lifecycle hook de terminación |
| Despliegue de apps | CodeDeploy |
| Servidor Chef o Puppet propio | Instalación en EC2 o un SaaS del proveedor |

AWS ofrecía un script que separa las instancias del stack de OpsWorks sin recrearlas, para seguir administrándolas con Systems Manager.

## 7. Otras herramientas y su estado

| Herramienta | Qué era | Estado actual |
|---|---|---|
| AWS Copilot CLI | CLI para desplegar en ECS y App Runner | Fin de soporte el 12 de junio de 2026. AWS sugiere ECS Express Mode o constructs L3 de CDK |
| AWS Proton | Templates de entornos y servicios administrados por un equipo de plataforma | Descontinuado el 7 de octubre de 2026. La infraestructura desplegada permanece |
| AWS Infrastructure Composer | Diseñador visual de templates (antes Application Composer) | Terminó el 21 de diciembre de 2026 |
| Systems Manager Application Manager | Vista de recursos por aplicación | Cerrado a clientes nuevos |
| CDK v1 | Primera versión de CDK | Fin de soporte el 1 de junio de 2023 |

Si una pregunta usa **Proton**, el patrón es "un equipo de plataforma define templates versionados de entornos y servicios, y los desarrolladores despliegan contra ellos con CI/CD incluido". Service Catalog cubre el autoservicio, pero no el pipeline del servicio.

**AWS Elastic Beanstalk** (sección de otro capítulo) sigue siendo la respuesta a "subir código y que AWS administre la plataforma". Sus `.ebextensions` son configuración con sintaxis de CloudFormation.

## 8. Terraform en AWS

El examen no evalúa HCL. Aparece como contexto ("la empresa usa Terraform...") o al hablar de estado y pipelines.

### 8.1 Backend en S3

```hcl
terraform {
  backend "s3" {
    bucket       = "example-tfstate-111122223333"
    key          = "network/prod/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    kms_key_id   = "alias/tfstate"
    use_lockfile = true          # bloqueo nativo con un objeto .tflock
    assume_role  = { role_arn = "arn:aws:iam::111122223333:role/tfstate-access" }
  }
}
```

- **Bloqueo**: el nativo de S3 (`use_lockfile`) está disponible de forma general desde Terraform 1.11. El bloqueo con **DynamoDB** (`dynamodb_table`, clave `LockID`) está **deprecado**, pero es el patrón que una pregunta puede mostrar como correcto. Durante la migración se pueden configurar los dos.
- Permisos: `s3:ListBucket` en el bucket, `s3:GetObject` y `s3:PutObject` en el estado, y además `s3:DeleteObject` en el lock file. Más `kms:Encrypt`, `kms:Decrypt` y `kms:GenerateDataKey` si hay KMS.
- El bucket: **versioning** (recuperar un estado corrupto), cifrado, Block Public Access, y acceso restringido. El estado contiene secretos en claro.
- Separar estados por entorno, idealmente en cuentas distintas, limita el impacto de un error.

### 8.2 Terraform en pipelines

- CodeBuild ejecuta `terraform plan -out=tfplan`, guarda el plan como artifact, una manual approval lo revisa, y otro CodeBuild aplica **ese** archivo. Aplicar sin el plan guardado puede ejecutar algo distinto de lo aprobado.
- Acceso cross-account con `assume_role` en el provider. CI externo con OIDC, sin claves permanentes.
- Policy as code: cfn-guard sobre el plan en JSON, OPA o Sentinel. Los Hooks de CloudFormation solo ven recursos del provider `awscc`, que usa Cloud Control API.
- Drift: un `terraform plan -detailed-exitcode` programado (código 2 = hay cambios).

### 8.3 Diferencias que ayudan a elegir

| Criterio | CloudFormation / CDK | Terraform |
|---|---|---|
| Estado | Administrado por AWS | Lo administras tú |
| Fallo | Rollback automático | Se detiene; se corrige hacia adelante |
| Multi-cloud | Mediante extensiones | Nativo |
| Cuentas nuevas de la organización | StackSets con auto-deployment | Automatización propia o Account Factory for Terraform (AFT) |
| Integración con Service Catalog, SAR, Hooks | Nativa | Parcial |
| Permisos de despliegue | Service role | Credenciales del runner |

En una pregunta, "sin administrar estado", "rollback automático" y "nativo de AWS" apuntan a CloudFormation. "Terraform y Control Tower" apunta a **AFT**.

## 9. Change management para IaC

La guía habla de aplicar controles al cambio de infraestructura. Un flujo completo:

```mermaid
flowchart LR
  subgraph PR["Pull request"]
    direction TB
    A["lint<br/>cfn-lint, sam validate"] --> B["policy<br/>cfn-guard, cdk-nag"] --> C["tests"] --> D["change set / cdk diff<br/>comentado en el PR"] --> E["revisión"]:::key
  end
  subgraph M["Merge"]
    direction TB
    F["despliegue en staging"] --> G["pruebas"] --> H["manual approval"]:::key --> I["prod con rollback triggers"] --> J["drift detection programada"]
  end
  PR -->|"merge"| M
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

| Control | Implementación |
|---|---|
| Nadie cambia producción a mano | SCP o IAM que solo permite cambios al role del pipeline (`aws:PrincipalArn`), con un role *break-glass* auditado |
| Separación de funciones | Service role; el autor no aprueba; `codepipeline:PutApprovalResult` solo para aprobadores |
| Ventanas de cambio | CodePipeline stage conditions con la regla `DeploymentWindow`, o Systems Manager **Change Calendar** consultado antes de desplegar |
| Aprobación formal de operaciones | Integración con el ITSM de la empresa. Systems Manager Change Manager ofrece plantillas y aprobadores, pero está cerrado a clientes nuevos desde el 7 de noviembre de 2025 |
| Trazabilidad | CloudTrail, AWS Config timeline, tags con el commit |
| Reversión | `git revert` y redeploy; rollback triggers |
| Artefactos inmutables | Templates y assets versionados en S3 o ECR; el mismo artefacto en todas las etapas |

El tema de fondo que se evalúa: **promover el mismo artefacto con distintos parámetros**, en vez de mantener un template por entorno.

## 10. Tabla general de elección

| Si el escenario dice | Elige | Y no | Motivo |
|---|---|---|---|
| Lambda + API con canary y rollback, poco código | SAM con `DeploymentPreference` | CloudFormation puro | Habría que declarar CodeDeploy a mano |
| Probar funciones en local | SAM CLI | CDK solo | CDK no emula; se puede usar SAM CLI sobre `cdk.out` |
| El equipo prefiere TypeScript y quiere componentes reutilizables con pruebas unitarias | CDK | SAM | Lenguaje real, constructs |
| Pipeline multicuenta que se actualiza solo | CDK Pipelines | Pipeline escrito a mano | Self-mutating |
| Aplicar una norma a todos los recursos de una app CDK | Aspect / cdk-nag | Revisar cada stack | Recorre el árbol |
| Norma que ningún equipo pueda saltarse | CloudFormation Hooks | Aspect | El Aspect está en su código |
| Usuarios no técnicos lanzan entornos aprobados | Service Catalog | CDK | Interfaz de autoservicio |
| Cambiar un límite sin desplegar código | AppConfig | Environment variable | Esta requiere actualizar la función |
| Publicar una app serverless para otros equipos | SAR | Copiar el repositorio | Versionado y permisos |
| Migrar recetas de Chef | Systems Manager `AWS-ApplyChefRecipes` | OpsWorks | Retirado |
| Miles de recursos sin código | IaC generator, `cdk migrate` | Reescribir | Escaneo automático |

## 11. Trampas típicas

- **`sam sync` o `--hotswap` en producción**: crean drift y no tienen rollback.
- **`DeploymentPreference` sin `AutoPublishAlias`**: no hay alias que desplazar.
- **Hook de Lambda que termina bien pero no llama a `PutLifecycleEventHookExecutionStatus`**: el despliegue queda esperando y falla.
- **"AppConfig revierte solo"**: únicamente si hay alarmas en el environment.
- **"Publicar una versión nueva del producto actualiza los entornos"**: no.
- **Launch constraint con ARN en un portfolio compartido**: apunta al role de otra cuenta. Se usa el nombre.
- **Portfolio compartido, pero el usuario no lo ve**: falta asociar sus roles en la cuenta destino, o importarlo si no se compartió por Organizations.
- **"Bootstrap una vez por cuenta"**: es por cuenta **y Region**.
- **`cdk.context.json` en `.gitignore`**: síntesis no determinista.
- **Parameter Store para feature flags con rollout gradual**: no tiene despliegue gradual ni rollback.
- **Secretos en AppConfig freeform o en variables de entorno**: use Secrets Manager.

## 12. Troubleshooting

| Síntoma | Causa | Solución |
|---|---|---|
| SAM: `Error: Requires capabilities: [CAPABILITY_AUTO_EXPAND]` | Template con `AWS::Serverless::Application` o macros | Añadir la capability |
| SAM: el canary no ocurre, 100 % inmediato | Los clientes invocan `$LATEST`, o es la primera versión | Invocar el alias; desplegar dos veces |
| SAM: `Runtime.ImportModuleError` con binarios nativos | Dependencias compiladas para otro sistema | `sam build --use-container` |
| CodeDeploy: hook con timeout | No notificó el resultado, o faltan permisos | Llamar a `PutLifecycleEventHookExecutionStatus`; revisar el role |
| Service Catalog: `AccessDenied` al lanzar | Sin launch constraint, o el role no tiene permisos | Revisar constraint, trust y permisos |
| Service Catalog: `Access denied when assuming the role` en cuenta destino | El role no existe allí con ese nombre | Crearlo con StackSets |
| AppConfig: `BadRequestException` al desplegar | Falló un validator | Revisar el schema o los logs de la Lambda |
| AppConfig: despliegue en estado de rollback | Alarma activa | Resolver la alarma y volver a desplegar |
| AppConfig en Lambda: conexión rechazada en `localhost:2772` | Falta el layer, o la arquitectura es otra | Añadir el layer correcto |
| Terraform: `Error acquiring the state lock` | Otro proceso, o un lock huérfano | Esperar; `force-unlock` solo si no hay ejecución activa |

## 13. Laboratorio opcional

Costo: prácticamente nulo con poco tráfico (Lambda, HTTP API, DynamoDB on-demand, CloudWatch alarms). AppConfig cobra por solicitudes.

1. `sam init` con la plantilla *Hello World*. Añade `AutoPublishAlias: live` y despliega con `sam deploy --guided`.
2. Añade `DeploymentPreference: { Type: Linear10PercentEvery1Minute }` y una alarma de `Errors`. Despliega un cambio y observa el despliegue en CodeDeploy.
3. Despliega una versión que lance una excepción, genera tráfico y comprueba el rollback del alias y del stack.
4. Crea una aplicación de AppConfig con un profile hosted y un JSON Schema. Intenta desplegar un valor inválido y observa el rechazo. Después añade el layer del agente a la función y cambia un valor sin redeploy.
5. Limpieza: `sam delete`, y borra el profile, el environment y la aplicación de AppConfig.

## 14. Repaso rápido

- SAM = transform `AWS::Serverless-2016-10-31`. `AutoPublishAlias` + `DeploymentPreference` = CodeDeploy.
- Hooks de tráfico: la Lambda notifica con `PutLifecycleEventHookExecutionStatus`.
- `sam sync`, `cdk deploy --hotswap`, `cdk watch`: solo desarrollo.
- `AWS::Serverless::Application` y SAR requieren `CAPABILITY_AUTO_EXPAND`.
- CDK: bootstrap por cuenta y Region; `--trust` para cross-account; execution role con `AdministratorAccess` por defecto.
- Cambiar la ruta de un construct cambia el logical ID y reemplaza el recurso.
- `cdk.context.json` va a Git. `crossAccountKeys: true` para CDK Pipelines cross-account.
- Aspects y cdk-nag: en la síntesis, evitables. Hooks: en el servidor.
- Service Catalog: launch constraint = lanzar sin permisos; template constraint = limitar parámetros; stack set constraint = varias cuentas.
- Compartir por Organizations no requiere importar. Constraints por nombre de role.
- AppConfig: application, environment (alarmas), configuration profile (validators), deployment strategy (bake time).
- Validators: JSON Schema o Lambda, máximo dos, antes del despliegue. Agente en `localhost:2772`, 45 s.
- Secrets Manager rota y replica. Parameter Store advanced: 8 KB, policies, compartible.
- OpsWorks retirado en 2024; su sustituto es Systems Manager.
- Terraform: S3 con versioning y bloqueo. `use_lockfile` es lo actual; DynamoDB, lo que puede mostrar el examen.

## 15. Fuentes

- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/what-is-sam.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/automating-updates-to-serverless-apps.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-policy-templates.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-policy-template-list.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-specification-template-anatomy-globals.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/using-sam-cli-sync.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-generating-example-ci-cd.html
- https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-template-publishing-applications.html
- https://docs.aws.amazon.com/serverlessrepo/latest/devguide/serverlessrepo-how-to-publish.html
- https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping-env.html
- https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping-customizing.html
- https://docs.aws.amazon.com/cdk/v2/guide/cdk-pipeline.html
- https://docs.aws.amazon.com/cdk/v2/guide/cli.html
- https://docs.aws.amazon.com/cdk/v2/guide/aspects.html
- https://docs.aws.amazon.com/cdk/v2/guide/context.html
- https://docs.aws.amazon.com/cdk/v2/guide/ref-cli-cmd-refactor.html
- https://docs.aws.amazon.com/cdk/v2/guide/policy-validation-synthesis.md
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/constraints.html
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/constraints-launch.html
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/constraints-stackset.html
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/catalogs_portfolios_sharing_how-to-share.html
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/getstarted-Terraform.html
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/tagoptions.html
- https://docs.aws.amazon.com/servicecatalog/latest/adminguide/using-service-actions.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-deployment-strategy.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-deployment-strategy-predefined.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-environment.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-configuration-and-profile-validators.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-configuration-and-profile-quotas.html
- https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-integration-lambda-extensions-how-it-works.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html
- https://aws.amazon.com/blogs/mt/migrate-your-aws-opsworks-stacks-to-aws-systems-manager/
- https://aws.amazon.com/blogs/mt/seamlessly-off-board-from-aws-opsworks-stacks-by-detaching-resources/
- https://aws.amazon.com/blogs/desktop-and-application-streaming/managing-amazon-linux-2-amazon-workspaces-with-aws-opsworks-for-puppet-enterprise/
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/copilot-install.html
- https://aws.amazon.com/proton/
- https://docs.aws.amazon.com/infrastructure-composer/latest/dg/infrastructure-composer-end-of-support.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/application-manager-availability-change.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/change-manager-availability-change.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/rule-reference-DeploymentWindow.html
- https://docs.aws.amazon.com/prescriptive-guidance/latest/terraform-aws-provider-best-practices/backend.html
- https://developer.hashicorp.com/terraform/language/backend/s3
