# CloudFormation I: templates, funciones, atributos de recurso y helper scripts

## 1. Qué cubre este capítulo y por qué importa

Este capítulo y el siguiente ("CloudFormation II") cubren la **task 2.1** del dominio 2 (*Configuration Management and IaC*, 17 % del examen): definir infraestructura cloud y componentes reutilizables para aprovisionar y administrar sistemas durante su ciclo de vida. CloudFormation es, con diferencia, la herramienta de IaC más preguntada: aparece también en el dominio 1 (pipelines que ejecutan change sets), en el 3 (recuperación en otra Region) y en el 5 (stacks atascados).

Lo que el examen evalúa de esta primera parte:

- Escribir templates reutilizables entre cuentas y Regions sin valores fijos: parameters, mappings, conditions, SSM parameter types, pseudo parameters.
- Saber **qué atributo de recurso** resuelve cada problema: `DependsOn`, `CreationPolicy`, `UpdatePolicy`, `DeletionPolicy`, `UpdateReplacePolicy`, `Metadata`.
- Coordinar el estado de una instancia con el estado del stack: `cfn-init`, `cfn-signal`, `cfn-hup`, wait conditions.
- Actualizar Auto Scaling groups y alias de Lambda sin caída desde el propio template.

### Modelo mental para quien viene de Terraform

| Concepto en Terraform | Equivalente en CloudFormation | Diferencia que importa |
|---|---|---|
| Root module + state | Stack | El estado lo guarda AWS. No hay backend, ni lock que administrar: un stack admite una sola operación a la vez |
| `terraform plan` | Change set | El change set clásico compara template contra template, **no** contra la realidad. No refresca |
| `terraform apply` que falla a medias | Rollback automático | Terraform deja lo creado y se detiene. CloudFormation vuelve al estado anterior por defecto |
| `terraform refresh` / drift en plan | Drift detection, operación aparte | Por defecto, un update no corrige drift de propiedades que no cambiaron en el template |
| `variable`, `locals`, `output` | Parameters, (no hay locals; se usan mappings y conditions), Outputs | Las conditions solo dependen de parameters, mappings y pseudo parameters |
| `for_each` / `count` | `Fn::ForEach` (language extensions) y `Condition` | Sin la extensión no hay bucles |
| `data` source | SSM parameter types, dynamic references, custom resource | No hay data sources genéricos |
| `module` | Nested stack, module del registry, macro, construct de CDK | Un nested stack es un stack real, con su propio estado |
| `terraform_remote_state` | `Fn::ImportValue` o `Fn::GetStackOutput` | `ImportValue` crea un acoplamiento **fuerte**: bloquea borrar el export |
| `lifecycle.prevent_destroy` | Termination protection, stack policy, `DeletionPolicy: Retain` | Tres mecanismos distintos con alcances distintos |
| `create_before_destroy` | Comportamiento por defecto en *replacement* | CloudFormation crea el nuevo, reapunta dependencias y borra el viejo en la fase de cleanup |
| `ignore_changes` | No existe un equivalente general | `IgnoreUnmodifiedGroupSizeProperties` cubre el caso del ASG |
| `terraform import`, `moved` | Resource import, stack refactoring | Ver "CloudFormation II" |
| `null_resource` + `local-exec` | Custom resource (Lambda/SNS) | Debe responder a CloudFormation o el stack se cuelga |

## 2. Cómo funciona el motor

Cuando se llama a `CreateStack`, `UpdateStack` o `ExecuteChangeSet`, CloudFormation:

1. Valida la sintaxis del template y los parameters (tipos, `AllowedValues`, `AllowedPattern`, existencia de los valores de tipos específicos de AWS).
2. Procesa transforms y macros. El resultado es el **processed template**, que es el que cuenta para las quotas.
3. Resuelve parameters, mappings, conditions y construye el grafo de dependencias.
4. Llama a las APIs de cada servicio **en paralelo** donde el grafo lo permite, con las credenciales del llamante o con las del *service role*.
5. Espera a que cada recurso se **estabilice** (por ejemplo, un `AWS::RDS::DBInstance` pasa a `available`, un `AWS::ECS::Service` alcanza steady state). Este paso explica muchos stacks "colgados": el recurso existe, pero no llega al estado esperado.
6. En updates, si todo salió bien, entra en `UPDATE_COMPLETE_CLEANUP_IN_PROGRESS` y borra los recursos reemplazados o eliminados.

CloudFormation es regional. Un stack vive en una Region y una cuenta. Para desplegar en varias se usan StackSets o un pipeline.

### Límites que conviene saber

| Elemento | Límite |
|---|---|
| Recursos por template | 500 |
| Parameters / Outputs / Mappings por template | 200 / 200 / 200 |
| Tamaño del valor de un parameter | 4,096 bytes |
| Template enviado en la petición (`--template-body`) | 51,200 bytes |
| Template desde S3 (`--template-url`) | 1 MB |
| Description | 1,024 bytes |
| Dynamic references por template | 60 |
| Recursos en una operación con nested stacks | 2,500 |
| Respuesta de un custom resource | 4,096 bytes |
| Longitud del nombre del stack | 128 caracteres |

Si el escenario dice "el template supera los 500 recursos" o "supera 51,200 bytes", las respuestas son distintas: para el primero, dividir en nested stacks o en stacks separados; para el segundo, subir el template a S3 (`aws cloudformation deploy --s3-bucket`, `package` o `--template-url`).

## 3. Anatomía de un template

`Resources` es la única sección obligatoria. El orden recomendado:

```yaml
AWSTemplateFormatVersion: "2010-09-09"   # único valor válido
Description: Capa web de ejemplo

Metadata:            # datos para herramientas y para la consola
  AWS::CloudFormation::Interface:
    ParameterGroups:
      - Label: { default: Red }
        Parameters: [VpcId, SubnetIds]
    ParameterLabels:
      VpcId: { default: "VPC donde se despliega" }

Parameters: {}       # entradas
Rules: {}            # validación cruzada de parameters
Mappings: {}         # tablas estáticas
Conditions: {}       # booleanos evaluados antes de crear nada
Transform: []        # macros (AWS::Serverless-2016-10-31, AWS::Include, propias)
Hooks: {}            # solo blue/green de ECS con CodeDeploy
Resources: {}        # obligatorio
Outputs: {}          # valores de salida, exportables
```

`Metadata` a nivel de template **no** protege secretos: cualquiera con `cloudformation:GetTemplate` lo lee. Lo mismo sucede con `Outputs`, `Description` y los valores de parameters sin `NoEcho`.

### 3.1 Parameters

```yaml
Parameters:
  Environment:
    Type: String
    AllowedValues: [dev, staging, prod]
    Default: dev
  VpcCidr:
    Type: String
    AllowedPattern: '^(\d{1,3}\.){3}\d{1,3}/\d{1,2}$'
    ConstraintDescription: Debe ser un CIDR IPv4, por ejemplo 10.20.0.0/16
  DesiredCapacity:
    Type: Number
    MinValue: 1
    MaxValue: 20
    Default: 2
  SubnetIds:
    Type: List<AWS::EC2::Subnet::Id>
  DbPassword:
    Type: String
    NoEcho: true
    MinLength: 12
```

Tipos disponibles:

- **Básicos**: `String`, `Number`, `List<Number>`, `CommaDelimitedList`.
- **Específicos de AWS**: `AWS::EC2::AvailabilityZone::Name`, `AWS::EC2::Image::Id`, `AWS::EC2::Instance::Id`, `AWS::EC2::KeyPair::KeyName`, `AWS::EC2::SecurityGroup::Id`, `AWS::EC2::SecurityGroup::GroupName`, `AWS::EC2::Subnet::Id`, `AWS::EC2::Volume::Id`, `AWS::EC2::VPC::Id`, `AWS::Route53::HostedZone::Id`, y sus versiones `List<...>`. CloudFormation comprueba que el valor **existe en la cuenta y Region** del despliegue. Falla antes de crear nada, que es mucho mejor que fallar a mitad del stack.
- **SSM parameter types**: ver la sección siguiente.

`NoEcho: true` enmascara el valor con asteriscos en la consola, la CLI y la API. **No** lo cifra ni lo oculta si se copia a `Metadata`, `Outputs` o a una propiedad que luego se lee con el servicio. Para secretos, la respuesta correcta es una dynamic reference a Secrets Manager, no `NoEcho`.

En un update se puede usar `UsePreviousValue=true` para no volver a pasar el valor:

```bash
aws cloudformation update-stack --stack-name web \
  --use-previous-template \
  --parameters ParameterKey=Environment,UsePreviousValue=true \
               ParameterKey=DesiredCapacity,ParameterValue=4
```

### 3.2 SSM parameter types

Permiten que el parameter sea el **nombre** de un parámetro de Systems Manager Parameter Store:

```yaml
Parameters:
  # CloudFormation lee el valor en cada create/update
  LatestAmi:
    Type: AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>
    Default: /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64
  # Solo comprueba que el nombre existe; el valor lo lee la aplicación
  AppConfigName:
    Type: AWS::SSM::Parameter::Name
    Default: /app/prod/config

Resources:
  Server:
    Type: AWS::EC2::Instance
    Properties:
      ImageId: !Ref LatestAmi        # se resuelve al AMI ID, no al nombre
      InstanceType: t3.micro
```

Comportamiento que se pregunta:

- El tipo `AWS::SSM::Parameter::Value<...>` guarda la **clave** y vuelve a leer el valor en **cada operación** del stack, incluso con `UsePreviousValue`. Por eso una actualización sin cambios en el template puede reemplazar instancias si el AMI "latest" cambió. Si el equipo se queja de reemplazos inesperados, hay que fijar una versión o usar un parámetro propio que se promueve de forma controlada.
- Que cambie el parámetro en SSM **no** dispara un update. Alguien tiene que ejecutarlo: un pipeline, o una regla de EventBridge sobre `Parameter Store Change` que invoque un proceso.
- `AllowedValues` y `AllowedPattern` validan el nombre del parámetro, no su valor.
- **No** hay soporte para `SecureString`. Para eso existe la dynamic reference `ssm-secure`.
- Con change sets, el valor se fija al crear el change set, y ese es el que se ejecuta.
- Un parámetro compartido desde otra cuenta requiere el ARN completo.

Comparación con Terraform: equivale a `data "aws_ssm_parameter"`, con la misma consecuencia de cambios por "latest".

### 3.3 Mappings

Tabla estática de dos niveles, consultada con `Fn::FindInMap`. Los valores son literales: no se puede usar `Ref` dentro de un mapping.

```yaml
Mappings:
  EnvConfig:
    dev:  { InstanceType: t3.micro, MinSize: 1 }
    prod: { InstanceType: m7g.large, MinSize: 3 }

Resources:
  Lt:
    Type: AWS::EC2::LaunchTemplate
    Properties:
      LaunchTemplateData:
        InstanceType: !FindInMap [EnvConfig, !Ref Environment, InstanceType]
```

Con la transform `AWS::LanguageExtensions`, `FindInMap` acepta `DefaultValue` y más funciones intrínsecas como claves.

El mapping clásico Region → AMI ID es correcto, pero obliga a mantenerlo. Si el enunciado pide "la menor carga operativa" para usar siempre la AMI más reciente, la respuesta es el SSM parameter público.

### 3.4 Conditions

Se evalúan antes de crear recursos. Solo ven parameters, mappings, pseudo parameters y otras conditions. **No** pueden usar `Fn::GetAtt` ni leer atributos de recursos.

```yaml
Conditions:
  IsProd: !Equals [!Ref Environment, prod]
  IsPrimary: !Equals [!Ref "AWS::Region", us-east-1]
  CreateReplica: !And [!Condition IsProd, !Not [!Condition IsPrimary]]

Resources:
  ReplicaBucket:
    Type: AWS::S3::Bucket
    Condition: CreateReplica            # el recurso solo existe si es true
  Db:
    Type: AWS::RDS::DBInstance
    Properties:
      Engine: postgres
      DBInstanceClass: !If [IsProd, db.r6g.large, db.t4g.micro]
      AllocatedStorage: "100"
      MultiAZ: !If [IsProd, true, false]
      # AWS::NoValue elimina la propiedad, como null en Terraform
      BackupRetentionPeriod: !If [IsProd, 14, !Ref "AWS::NoValue"]
      MasterUsername: appadmin
      ManageMasterUserPassword: true

Outputs:
  ReplicaBucketName:
    Condition: CreateReplica
    Value: !Ref ReplicaBucket
```

Un cambio **solo** en una condition no se reconoce como un update por sí mismo: tiene que afectar a algún recurso.

### 3.5 Rules

`Rules` valida combinaciones de parameters antes de tocar recursos. Lo usan los template constraints de Service Catalog y también funciona en stacks normales.

```yaml
Rules:
  ProdNeedsBigInstance:
    RuleCondition: !Equals [!Ref Environment, prod]
    Assertions:
      - Assert:
          "Fn::Contains":
            - [m7g.large, m7g.xlarge]
            - !Ref InstanceType
        AssertDescription: En prod solo se permiten m7g.large o m7g.xlarge
  SubnetsInVpc:
    Assertions:
      - Assert:
          "Fn::EachMemberEquals":
            - "Fn::ValueOfAll": ["AWS::EC2::Subnet::Id", VpcId]
            - !Ref VpcId
        AssertDescription: Todas las subnets deben pertenecer a la VPC
```

Funciones exclusivas de `Rules`: `Fn::Contains`, `Fn::EachMemberEquals`, `Fn::EachMemberIn`, `Fn::RefAll`, `Fn::ValueOf`, `Fn::ValueOfAll`. El equivalente en Terraform sería un bloque `validation` o `precondition`.

### 3.6 Outputs

```yaml
Outputs:
  VpcId:
    Description: VPC compartida
    Value: !Ref Vpc
    Export:
      Name: !Sub "${AWS::StackName}-VpcId"
```

Sin `Export`, el output solo se lee con `DescribeStacks`, desde el stack padre con `!GetAtt Child.Outputs.VpcId`, o con `Fn::GetStackOutput`. Con `Export`, otros stacks de la **misma cuenta y Region** lo leen con `Fn::ImportValue`. El nombre del export es único por cuenta y Region, y no puede contener `Ref` ni `GetAtt` que dependan de un recurso.

### 3.7 Pseudo parameters

| Pseudo parameter | Valor |
|---|---|
| `AWS::AccountId` | ID de la cuenta del stack |
| `AWS::Region` | Region del stack |
| `AWS::StackName` / `AWS::StackId` | Nombre y ARN del stack |
| `AWS::Partition` | `aws`, `aws-cn`, `aws-us-gov` |
| `AWS::URLSuffix` | Normalmente `amazonaws.com` |
| `AWS::NotificationARNs` | Lista de topics SNS de notificación del stack |
| `AWS::NoValue` | Elimina la propiedad cuando se usa en `Fn::If` |

Un template portable construye ARNs con `!Sub "arn:${AWS::Partition}:s3:::${Bucket}"` y nunca fija el account ID.

## 4. Funciones intrínsecas

Se usan en propiedades de recursos, outputs, atributos `Metadata` y `UpdatePolicy`, y (algunas) en conditions. No sirven en cualquier lugar: por ejemplo, no se pueden usar en el nombre lógico de un recurso ni en `Parameters`.

| Función | Para qué | Detalle que se pregunta |
|---|---|---|
| `Ref` | Valor de un parameter o ID físico de un recurso | Lo que devuelve depende del tipo: en `AWS::EC2::Instance` el ID, en `AWS::S3::Bucket` el nombre, en `AWS::ElasticLoadBalancingV2::LoadBalancer` el ARN, en `AWS::IAM::Role` el nombre |
| `Fn::GetAtt` | Atributo de un recurso | `!GetAtt Role.Arn`, `!GetAtt Alb.DNSName` |
| `Fn::Sub` | Interpolar cadenas | `${!Literal}` escapa. Admite un mapa de variables como segundo argumento |
| `Fn::Join` | Unir lista con delimitador | Útil cuando la entrada es una lista |
| `Fn::Split` / `Fn::Select` | Partir cadena / elegir por índice | `!Select [0, !Split ["/", !Ref Arn]]` |
| `Fn::GetAZs` | AZs de una Region | Devuelve las AZs con default subnet cuando existe una default VPC; si no hay default VPC, todas |
| `Fn::Cidr` | Generar bloques CIDR | `!Cidr [!GetAtt Vpc.CidrBlock, 6, 8]` crea 6 bloques /24 (8 bits de host) |
| `Fn::FindInMap` | Leer mapping | Dos claves |
| `Fn::Base64` | Codificar | Casi siempre para `UserData` |
| `Fn::ImportValue` | Leer un export | Misma cuenta y Region. Referencia fuerte |
| `Fn::GetStackOutput` | Leer un output de otro stack | Función reciente. Referencia débil, admite cross-account y cross-Region, no necesita `Export` |
| `Fn::If`, `Equals`, `And`, `Or`, `Not` | Lógica | `If` se usa en Resources y Outputs; las demás, en Conditions |
| `Fn::Transform` | Invocar una macro en un punto del template | `AWS::Include` para insertar snippets desde S3 |
| `Fn::ForEach` | Bucles | Requiere `AWS::LanguageExtensions` |
| `Fn::Length`, `Fn::ToJsonString` | Longitud de lista, objeto a JSON | Requieren `AWS::LanguageExtensions` |

En YAML no se pueden anidar dos formas cortas en la misma línea sin separación (`!Base64 !Sub` es inválido en una línea). Se escribe:

```yaml
UserData:
  Fn::Base64: !Sub |
    #!/bin/bash
    echo "stack ${AWS::StackName}"
    echo "variable de shell ${!HOME}"   # ${!X} evita que Sub la interprete
```

### 4.1 `Fn::ImportValue` frente a `Fn::GetStackOutput`

`ImportValue` es la que asume el examen. Sus consecuencias:

- El stack productor **no puede** borrar el output exportado ni cambiar su valor mientras otro lo importe. El update falla con un mensaje del tipo `Export X cannot be updated as it is in use by Y`.
- Para saber quién lo usa: `aws cloudformation list-imports --export-name NetworkVpcId`.
- Para cambiarlo: crear un segundo export con otro nombre, migrar los consumidores y retirar el primero. O sustituir temporalmente `ImportValue` por el valor literal en los consumidores.
- No cruza cuentas ni Regions. Para eso, históricamente: Parameter Store, custom resource, o parámetros de StackSet con overrides.

`Fn::GetStackOutput` resuelve el valor al crear o actualizar el stack, sin acoplamiento: el productor puede cambiar o desaparecer. Es la diferencia entre `terraform_remote_state` (débil) y un vínculo con integridad referencial.

**Estado actual**: `Fn::GetStackOutput` es nueva. Si una pregunta del examen descarta compartir valores entre Regions con exports, la premisa sigue siendo correcta: los exports no cruzan Regions.

### 4.2 Language extensions

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Transform: AWS::LanguageExtensions
Parameters:
  QueueNames:
    Type: CommaDelimitedList
    Default: Orders,Invoices,Refunds
Resources:
  Fn::ForEach::Queues:
    - QueueName                 # variable del bucle
    - !Ref QueueNames           # colección
    - ${QueueName}Queue:        # logical ID generado
        Type: AWS::SQS::Queue
        Properties:
          QueueName: !Sub "${AWS::StackName}-${QueueName}"
          RedrivePolicy:
            Fn::ToJsonString:
              maxReceiveCount: 5
              deadLetterTargetArn: !GetAtt Dlq.Arn
  Dlq:
    Type: AWS::SQS::Queue
```

El `ToJsonString` del ejemplo ilustra la sintaxis; `RedrivePolicy` ya admite un objeto JSON sin conversión. Los usos reales son propiedades que exigen una cadena JSON, como `DashboardBody` de `AWS::CloudWatch::Dashboard`.

Reglas prácticas:

- Los logical IDs generados deben ser alfanuméricos. Quitar un elemento de la colección **borra** ese recurso, igual que con `for_each` en Terraform.
- Si se combina con SAM, `AWS::LanguageExtensions` va **antes** de `AWS::Serverless-2016-10-31`.
- `Fn::ForEach` se puede usar en Resources, Conditions, Outputs y propiedades de recursos.
- Es una transform, por lo que crear o actualizar el stack de forma directa exige `CAPABILITY_AUTO_EXPAND` o pasar por un change set.

## 5. Transforms y macros

Una **macro** procesa el template antes del despliegue. Hay dos hospedadas por AWS que se preguntan mucho:

- `AWS::Serverless-2016-10-31`: convierte recursos SAM en CloudFormation.
- `AWS::Include`: inserta un fragmento guardado en S3, a nivel de template o dentro de una sección con `Fn::Transform`. Cambiar el fragmento en S3 **no** actualiza los stacks: hay que actualizar el stack para que lo relea.

Una macro propia es una Lambda registrada con `AWS::CloudFormation::Macro`:

```yaml
Resources:
  TagMacro:
    Type: AWS::CloudFormation::Macro
    Properties:
      Name: AddMandatoryTags
      FunctionName: !GetAtt TagMacroFunction.Arn
```

La función recibe el fragmento y devuelve el fragmento transformado:

```python
def handler(event, context):
    fragment = event["fragment"]                 # template completo o sección
    for res in fragment.get("Resources", {}).values():
        if res["Type"] == "AWS::S3::Bucket":
            tags = res.setdefault("Properties", {}).setdefault("Tags", [])
            tags.append({"Key": "CostCenter",
                         "Value": event["templateParameterValues"]["CostCenter"]})
    return {
        "requestId": event["requestId"],         # debe coincidir
        "status": "success",                      # cualquier otro valor es error
        "fragment": fragment,
    }
```

Puntos de examen:

- La macro debe existir en la **misma Region** que el stack que la usa. En otras cuentas, se necesita permiso para invocar la función o desplegar la macro en cada cuenta.
- Un template no puede definir y usar la misma macro.
- Se requiere `CAPABILITY_AUTO_EXPAND` si se crea o actualiza sin revisar un change set. La recomendación es usar change set para **ver** el resultado expandido.
- Las macros se ejecutan con sus propios permisos (los de la Lambda). Un usuario que puede usarlas no necesita esos permisos.
- Las dynamic references no se resuelven antes de la transform: la macro ve la cadena `{{resolve:...}}`.

Diferencia con un custom resource: la macro **transforma el template** antes de desplegar; el custom resource **ejecuta lógica durante** el despliegue como si fuera un recurso.

## 6. Atributos de recurso

### 6.1 DependsOn

CloudFormation infiere dependencias de `Ref`, `Fn::GetAtt` y `Fn::Sub`. `DependsOn` se usa cuando la relación no aparece en propiedades. El borrado sigue el orden inverso.

Casos en los que **hace falta**:

- Recursos con IP pública o rutas al Internet Gateway deben esperar al `AWS::EC2::VPCGatewayAttachment` (Auto Scaling group, instancias, ELB, Elastic IP, RDS en VPC con endpoint público, ruta al IGW).
- Un `AWS::ECS::Service` que depende de que exista el listener del load balancer o la capacidad del ASG.
- Un recurso que asume un role cuya policy está en un `AWS::IAM::Policy` aparte: sin `DependsOn` sobre la policy, el servicio arranca antes de que los permisos existan.

```yaml
Resources:
  PublicRoute:
    Type: AWS::EC2::Route
    DependsOn: GatewayAttachment
    Properties:
      RouteTableId: !Ref PublicRt
      DestinationCidrBlock: 0.0.0.0/0
      GatewayId: !Ref Igw
```

`DependsOn` espera a que el recurso esté en `CREATE_COMPLETE`. Eso **no** significa que la aplicación dentro de una instancia esté lista. Para eso existe `CreationPolicy`.

### 6.2 CreationPolicy

Retiene el recurso en `CREATE_IN_PROGRESS` hasta recibir un número de señales de éxito o agotar el tiempo.

```yaml
Resources:
  WebAsg:
    Type: AWS::AutoScaling::AutoScalingGroup
    CreationPolicy:
      ResourceSignal:
        Count: 3              # por defecto 1
        Timeout: PT15M        # por defecto PT5M, máximo 12 horas
      AutoScalingCreationPolicy:
        MinSuccessfulInstancesPercent: 100
```

- Soportada en `AWS::AutoScaling::AutoScalingGroup`, `AWS::EC2::Instance`, `AWS::CloudFormation::WaitCondition` y `AWS::AppStream::Fleet`.
- Solo actúa en la **creación**. Para updates del ASG se usa `UpdatePolicy` con `WaitOnResourceSignals`.
- Si no llegan las señales, el recurso pasa a `CREATE_FAILED` y el stack hace rollback.

### 6.3 WaitCondition y WaitConditionHandle

```yaml
Resources:
  Handle:
    Type: AWS::CloudFormation::WaitConditionHandle
  Wait:
    Type: AWS::CloudFormation::WaitCondition
    DependsOn: Instance
    Properties:
      Handle: !Ref Handle     # !Ref devuelve una presigned URL de S3
      Count: 1
      Timeout: "1800"         # segundos, máximo 43200
Outputs:
  Data:
    Value: !GetAtt Wait.Data  # JSON con los datos de cada señal
```

Diferencias que deciden la respuesta:

| Necesidad | Usar |
|---|---|
| Esperar a que instancias EC2 o un ASG estén configurados | `CreationPolicy` (recomendación de AWS) |
| Esperar a un proceso **externo** al stack, por ejemplo un servidor on-premises o un pipeline | `WaitCondition` con handle |
| Recibir datos en la señal y usarlos en outputs | `WaitCondition` (`Data`) |
| Ejecutar lógica y usar su resultado como atributo | Custom resource |

El handle es una presigned URL, por lo que quien envía la señal no necesita credenciales de AWS. Una wait condition no se vuelve a usar en updates: para una nueva espera hace falta un handle nuevo (cambiar el logical ID).

### 6.4 UpdatePolicy

Controla cómo se actualizan ciertos recursos. Soporta Auto Scaling groups, alias de Lambda, ElastiCache replication groups, dominios de OpenSearch y AppStream fleets.

**Sin `UpdatePolicy`, cambiar el launch template de un ASG no reemplaza las instancias existentes**: solo las nuevas usan la configuración nueva. Es una de las preguntas más repetidas: "se actualizó el stack con la nueva AMI, terminó en UPDATE_COMPLETE, pero las instancias siguen con la AMI antigua".

#### AutoScalingRollingUpdate

Reemplaza instancias por lotes dentro del **mismo** ASG.

```yaml
  WebAsg:
    Type: AWS::AutoScaling::AutoScalingGroup
    CreationPolicy:
      ResourceSignal: { Count: 4, Timeout: PT15M }
    UpdatePolicy:
      AutoScalingRollingUpdate:
        MinInstancesInService: 4          # por defecto 0
        MaxBatchSize: 2                   # por defecto 1
        PauseTime: PT15M                  # máximo PT1H
        WaitOnResourceSignals: true       # por defecto false
        MinSuccessfulInstancesPercent: 100
        SuspendProcesses:
          - HealthCheck
          - ReplaceUnhealthy
          - AZRebalance
          - AlarmNotification
          - ScheduledActions
    Properties:
      MinSize: "4"
      MaxSize: "8"                        # debe dejar sitio para el lote
      DesiredCapacity: "4"
      VPCZoneIdentifier: !Ref SubnetIds
      TargetGroupARNs: [!Ref WebTg]
      HealthCheckType: ELB
      LaunchTemplate:
        LaunchTemplateId: !Ref WebLt
        Version: !GetAtt WebLt.LatestVersionNumber
```

Detalles:

- Se dispara cuando cambian el launch template o launch configuration, `VPCZoneIdentifier` o el placement group, o cuando hay instancias que no coinciden con la configuración vigente.
- `WaitOnResourceSignals: true` hace que CloudFormation espere una señal de éxito por instancia nueva durante `PauseTime`. Sin él, `PauseTime` es solo una pausa ciega.
- `MinInstancesInService: 0` (el valor por defecto) permite que el lote deje el servicio sin instancias. Debe ser menor que `MaxSize`.
- No lanza antes de terminar: termina, lanza, espera la señal.
- `SuspendProcesses` evita que Auto Scaling interfiera (por ejemplo, un scheduled action que cambia la capacidad en medio del update). No conviene suspender `Launch` ni `Terminate`, porque el update los necesita.
- Se usa `Version: !GetAtt Lt.LatestVersionNumber` y no `$Latest`: con `$Latest` el valor en el template no cambia, y CloudFormation no detecta cambio alguno.

#### AutoScalingReplacingUpdate

Crea un **ASG nuevo** completo, espera sus señales y luego borra el viejo. Es un patrón inmutable.

```yaml
    CreationPolicy:                 # aquí sí actúa, porque se crea un ASG
      ResourceSignal: { Count: 4, Timeout: PT15M }
      AutoScalingCreationPolicy: { MinSuccessfulInstancesPercent: 100 }
    UpdatePolicy:
      AutoScalingReplacingUpdate:
        WillReplace: true
```

Si las señales fallan, CloudFormation borra el ASG nuevo y **conserva el viejo intacto**: rollback muy rápido. A cambio, necesita el doble de capacidad durante el cambio. Si se especifican las dos políticas, manda `WillReplace: true`.

#### AutoScalingScheduledAction

```yaml
    UpdatePolicy:
      AutoScalingScheduledAction:
        IgnoreUnmodifiedGroupSizeProperties: true
```

Evita que un update del stack devuelva `MinSize`, `MaxSize` y `DesiredCapacity` a los valores del template cuando una scheduled action los cambió. Síntoma típico: "cada despliegue durante la hora pico reduce la flota".

#### AutoScalingInstanceRefresh

**Estado actual**: política nueva que delega en EC2 Auto Scaling *instance refresh*. Ofrece `Strategy` (`Rolling` o `ReplaceRootVolume`), `MinHealthyPercentage`, `MaxHealthyPercentage`, `BakeTime`, checkpoints y `AlarmSpecification`. A diferencia del rolling update clásico, puede lanzar antes de terminar. No se combina con `AutoScalingRollingUpdate` ni admite `cfn-signal`. El examen puede seguir asumiendo solo las políticas anteriores.

#### CodeDeployLambdaAliasUpdate

Hace que un cambio de versión en un alias de Lambda se despliegue con CodeDeploy en modo canary o linear.

```yaml
Resources:
  Alias:
    Type: AWS::Lambda::Alias
    Properties:
      FunctionName: !Ref Fn
      FunctionVersion: !GetAtt FnVersion.Version
      Name: live
    UpdatePolicy:
      CodeDeployLambdaAliasUpdate:
        ApplicationName: !Ref CdApp
        DeploymentGroupName: !Ref CdGroup
        BeforeAllowTrafficHook: !Ref PreHook
        AfterAllowTrafficHook: !Ref PostHook
```

Los nombres de los hooks aquí (`BeforeAllowTrafficHook`, `AfterAllowTrafficHook`) difieren de los de SAM (`PreTraffic`, `PostTraffic`), aunque el resultado es el mismo. Con SAM, `AutoPublishAlias` y `DeploymentPreference` generan todo esto.

#### Tabla de elección para ASG

| El escenario dice | Elige | Por qué no la otra |
|---|---|---|
| "Actualizar por lotes manteniendo N instancias, sin duplicar costo" | `AutoScalingRollingUpdate` | Replacing duplica capacidad |
| "Si falla, volver de inmediato a la flota anterior intacta" | `AutoScalingReplacingUpdate` + `CreationPolicy` | Rolling ya terminó instancias viejas |
| "El despliegue marca éxito aunque la app no arranca" | `WaitOnResourceSignals: true` + `cfn-signal` | Sin señales, CloudFormation solo ve que la instancia se lanzó |
| "Los updates deshacen la capacidad de scheduled actions" | `IgnoreUnmodifiedGroupSizeProperties` | Quitar `DesiredCapacity` del template no protege `MinSize`/`MaxSize` |
| "Cambio de tráfico por porcentaje con rollback por alarma" | CodeDeploy (blue/green) | Ninguna `UpdatePolicy` de ASG cambia pesos de tráfico |

### 6.5 DeletionPolicy

Qué hacer con el recurso cuando se borra el stack o se **quita del template**.

| Valor | Efecto |
|---|---|
| `Delete` | Borra. Es el valor por defecto en general |
| `Retain` | Lo deja en la cuenta, fuera de CloudFormation |
| `RetainExceptOnCreate` | Como `Retain`, salvo que falle la operación que lo **creó**: en ese rollback lo borra. Evita huérfanos |
| `Snapshot` | Toma un snapshot final y borra |

- `Snapshot` está soportado en `AWS::EC2::Volume`, `AWS::RDS::DBInstance`, `AWS::RDS::DBCluster`, `AWS::ElastiCache::CacheCluster`, `AWS::ElastiCache::ReplicationGroup`, `AWS::Redshift::Cluster`, `AWS::Neptune::DBCluster` y `AWS::DocDB::DBCluster`. **No** en DynamoDB, EFS ni S3.
- El valor por defecto es `Snapshot` para `AWS::RDS::DBCluster` y para `AWS::RDS::DBInstance` sin `DBClusterIdentifier`.
- Un bucket S3 con objetos no se puede borrar: el stack termina en `DELETE_FAILED`. Opciones: vaciarlo antes con un custom resource, o `Retain`.
- **No** se aplica cuando el recurso se reemplaza durante un update. Para eso está la siguiente.

### 6.6 UpdateReplacePolicy

Qué hacer con el recurso **viejo** cuando un update lo reemplaza. Valores: `Delete` (por defecto), `Retain`, `Snapshot`.

```yaml
  Db:
    Type: AWS::RDS::DBInstance
    DeletionPolicy: Snapshot          # borrado del stack o del recurso
    UpdateReplacePolicy: Snapshot     # reemplazo durante un update
    Properties: { }
```

Escenario típico: "un cambio en `DBName` reemplazó la base de datos y se perdieron los datos, aunque tenía `DeletionPolicy: Retain`". La causa es que faltaba `UpdateReplacePolicy`. cfn-lint avisa cuando se define una sin la otra.

Recuperar datos tras el reemplazo no es automático: el recurso nuevo nace vacío. Hay que restaurar desde el snapshot (`DBSnapshotIdentifier`).

### 6.7 Metadata

Asocia datos JSON a un recurso. Lo usan `cfn-init` (`AWS::CloudFormation::Init`), cfn-lint, cdk-nag y Guard. Un truco útil: cuando un cambio no se reconoce ("No updates are to be performed"), modificar un valor de `Metadata` hace que el update proceda.

## 7. Helper scripts

Son utilidades de Python instaladas en `/opt/aws/bin` en Amazon Linux. En otras distribuciones se instala el paquete `aws-cfn-bootstrap`; en Windows, un MSI o la AMI oficial.

| Script | Función |
|---|---|
| `cfn-init` | Lee `AWS::CloudFormation::Init` y configura la instancia: paquetes, grupos, usuarios, archivos, comandos, servicios |
| `cfn-signal` | Envía éxito o fallo a un `CreationPolicy`, `UpdatePolicy` o `WaitCondition` |
| `cfn-hup` | Daemon que detecta cambios en el metadata y ejecuta acciones |
| `cfn-get-metadata` | Imprime el metadata del recurso, para depurar o usar en scripts |

La razón de existir: el `UserData` corre **una sola vez**, en el primer arranque, y es un script imperativo. `cfn-init` es declarativo e idempotente, y `cfn-hup` permite actualizar una instancia **sin reemplazarla** cuando cambia el metadata.

Los scripts no necesitan credenciales de IAM para leer el metadata de su propio stack: CloudFormation valida que la instancia pertenece al stack. Sí necesitan **salida de red** al endpoint de CloudFormation (NAT, o interface endpoint `com.amazonaws.<region>.cloudformation`). Con wait conditions, además, alcance a S3.

### 7.1 Secciones de AWS::CloudFormation::Init

`cfn-init` procesa las secciones en este orden fijo dentro de cada config:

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
    F["commands"] --> G["services"]
  end
  P1 --> P2 --> P3
```

Consecuencia: si un comando tiene que ejecutarse antes de instalar un paquete, no basta con cambiar el orden en el YAML. Hacen falta **configSets** con varias configs.

- `packages`: `yum`, `apt`, `rpm`, `python`, `rubygems`, `msi`.
- `sources`: descarga y descomprime un archivo (tar, zip) en un directorio.
- `files`: contenido en línea o desde URL, con modo, dueño y `context` para plantillas Mustache.
- `commands`: se ejecutan en orden **alfabético** por nombre. Admiten `test` (solo corre si devuelve 0), `cwd`, `env`, `ignoreErrors`.
- `services`: `enabled`, `ensureRunning` y `files`/`packages`/`sources`/`commands` que, si cambian, reinician el servicio.

### 7.2 Ejemplo completo

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Parameters:
  LatestAmi:
    Type: AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>
    Default: /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64
  SubnetId: { Type: AWS::EC2::Subnet::Id }
  Greeting: { Type: String, Default: hola }

Resources:
  Web:
    Type: AWS::EC2::Instance
    CreationPolicy:
      ResourceSignal: { Count: 1, Timeout: PT10M }
    Metadata:
      AWS::CloudFormation::Init:
        configSets:
          full: [cfn_hup, app]
        cfn_hup:
          files:
            /etc/cfn/cfn-hup.conf:
              mode: "000400"
              owner: root
              group: root
              content: !Sub |
                [main]
                stack=${AWS::StackId}
                region=${AWS::Region}
                interval=5
            /etc/cfn/hooks.d/cfn-auto-reloader.conf:
              mode: "000400"
              owner: root
              group: root
              content: !Sub |
                [cfn-auto-reloader-hook]
                triggers=post.update
                path=Resources.Web.Metadata.AWS::CloudFormation::Init
                action=/opt/aws/bin/cfn-init -v --stack ${AWS::StackName} --resource Web --configsets full --region ${AWS::Region}
                runas=root
          services:
            systemd:
              cfn-hup:
                enabled: "true"
                ensureRunning: "true"
                files:
                  - /etc/cfn/cfn-hup.conf
                  - /etc/cfn/hooks.d/cfn-auto-reloader.conf
        app:
          packages:
            yum: { httpd: [] }
          files:
            /var/www/html/index.html:
              content: !Sub "<h1>${Greeting}</h1>"
              mode: "000644"
              owner: root
              group: root
          commands:
            01_check:
              command: httpd -t
          services:
            systemd:
              httpd:
                enabled: "true"
                ensureRunning: "true"
                files: [/var/www/html/index.html]
    Properties:
      ImageId: !Ref LatestAmi
      InstanceType: t3.micro
      SubnetId: !Ref SubnetId
      UserData:
        Fn::Base64: !Sub |
          #!/bin/bash -x
          dnf install -y aws-cfn-bootstrap
          /opt/aws/bin/cfn-init -v --stack ${AWS::StackName} --resource Web \
            --configsets full --region ${AWS::Region}
          # $? es el código de salida de cfn-init: 0 = SUCCESS, otro = FAILURE
          /opt/aws/bin/cfn-signal -e $? --stack ${AWS::StackName} \
            --resource Web --region ${AWS::Region}
```

Flujo:

```mermaid
flowchart TB
  subgraph S1["CreateStack"]
    A["EC2 RunInstances"] --> B["UserData"] --> C["cfn-init<br/>lee Metadata"] --> D["cfn-signal -e $?"]
    A --> W["CreationPolicy<br/>espera 1 señal (10 min)"]:::key
    D -->|"señal"| W
    W -->|"éxito"| OK["CREATE_COMPLETE"]:::ok
    W -->|"fallo o timeout"| KO["ROLLBACK"]:::bad
  end
  subgraph S2["UpdateStack con Greeting=adios"]
    M["Cambia Metadata del recurso<br/>(sin interrupción)"] --> H["cfn-hup sondea cada 5 min<br/>y detecta post.update"]:::key --> I["Ejecuta cfn-init"] --> R["Reinicia httpd"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Lo que hay que notar:

- `-e $?` debe ir inmediatamente después de `cfn-init`. Si se intercala otro comando (`echo`), se envía el código de ese otro comando, y el stack marca éxito con una instancia rota.
- `cfn-init` y `cfn-signal` usan `us-east-1` si no se pasa `--region`. En cualquier otra Region, omitirlo provoca fallos o timeouts.
- El intervalo por defecto de `cfn-hup` es de 15 minutos. El update del stack termina **antes** de que las instancias apliquen el cambio: CloudFormation no espera a `cfn-hup`.
- En un ASG, `--resource` es el logical ID del ASG para `cfn-signal`, y para `cfn-init` el del recurso que contiene el metadata (a menudo el launch template).
- Cambiar `UserData` en una instancia EBS-backed implica *some interruption* (stop/start) y el script no se vuelve a ejecutar por defecto; en instance store, replacement. Cambiar `Metadata` no interrumpe.

### 7.3 Dónde mirar los logs

| Archivo | Contiene |
|---|---|
| `/var/log/cloud-init.log` | Ejecución de cloud-init |
| `/var/log/cloud-init-output.log` | Salida estándar del `UserData` |
| `/var/log/cfn-init.log` | Pasos de `cfn-init` |
| `/var/log/cfn-init-cmd.log` | Salida de cada comando de la sección `commands` |
| `/var/log/cfn-hup.log` | Detección de cambios y hooks |
| `C:\cfn\log\` | Los equivalentes en Windows |

El rollback termina la instancia y con ella los logs. Para depurar: crear el stack con `--disable-rollback` (o "Preserve successfully provisioned resources"), o enviar esos archivos a CloudWatch Logs con el agente. En producción, lo segundo.

### 7.4 cfn-init, SSM o AMI horneada

| Escenario | Elige | Por qué |
|---|---|---|
| Configurar en el arranque, atado al stack, con señal de éxito | `cfn-init` + `cfn-signal` | Integración directa |
| Aplicar cambios de forma continua a flotas existentes, incluidas on-premises | Systems Manager State Manager | No depende del stack |
| Arranque rápido e inmutable en ASG | AMI con EC2 Image Builder, publicada en un SSM parameter | Menos trabajo en el arranque, menos puntos de fallo |
| Ejecutar algo puntual en muchas instancias | SSM Run Command | `cfn-hup` es para cambios de metadata |

## 8. Dynamic references

Permiten que CloudFormation resuelva valores durante la operación, sin que queden en el template.

```yaml
Resources:
  Db:
    Type: AWS::RDS::DBInstance
    Properties:
      Engine: postgres
      DBInstanceClass: db.t4g.micro
      AllocatedStorage: "20"
      MasterUsername: "{{resolve:secretsmanager:prod/db:SecretString:username}}"
      MasterUserPassword: "{{resolve:secretsmanager:prod/db:SecretString:password}}"
      # Versión fija de un String de Parameter Store
      DBName: "{{resolve:ssm:/prod/db/name:3}}"
```

| Forma | Fuente | Dónde se puede usar | Notas |
|---|---|---|---|
| `{{resolve:ssm:nombre:version}}` | `String` / `StringList` | Todas las propiedades | Versión opcional: si se omite, usa la última. No cross-account |
| `{{resolve:ssm-secure:nombre:version}}` | `SecureString` | **Solo** una lista cerrada de propiedades: contraseñas de RDS, Redshift, ElastiCache `AuthToken`, IAM User `LoginProfile`, Directory Service, Firehose | No cross-account |
| `{{resolve:secretsmanager:id:SecretString:clave:stage:version-id}}` | Secrets Manager | Todas las propiedades | Cross-account con el ARN completo y permisos. Por defecto `AWSCURRENT` |

Reglas que producen preguntas:

- **Rotar el secreto no actualiza el recurso.** CloudFormation solo vuelve a resolver cuando el recurso se actualiza. Para rotar una contraseña de base de datos se usa la rotación de Secrets Manager (`AWS::SecretsManager::RotationSchedule`) o `ManageMasterUserPassword: true` en RDS, y la aplicación lee el secreto en tiempo de ejecución.
- Las referencias seguras (`ssm-secure`, `secretsmanager`) **no** se deben usar en `UserData`, `AWS::CloudFormation::Init` ni custom resources: quedarían en claro. La instancia debe leer el secreto con su instance role.
- Drift detection no compara valores que vienen de dynamic references.
- Quien ejecuta el stack (o el service role) necesita `secretsmanager:GetSecretValue`, `ssm:GetParameters` y, si aplica, `kms:Decrypt`.
- `NoEcho`, `ssm-secure` y `secretsmanager` no son equivalentes: `NoEcho` solo enmascara y obliga a alguien a conocer el valor.

Generar el secreto dentro del mismo stack:

```yaml
Resources:
  DbSecret:
    Type: AWS::SecretsManager::Secret
    Properties:
      GenerateSecretString:
        SecretStringTemplate: '{"username":"appadmin"}'
        GenerateStringKey: password
        PasswordLength: 32
        ExcludeCharacters: '"@/\'
  Db:
    Type: AWS::RDS::DBInstance
    DeletionPolicy: Snapshot
    UpdateReplacePolicy: Snapshot
    Properties:
      Engine: postgres
      DBInstanceClass: db.t4g.micro
      AllocatedStorage: "20"
      MasterUsername: !Sub "{{resolve:secretsmanager:${DbSecret}:SecretString:username}}"
      MasterUserPassword: !Sub "{{resolve:secretsmanager:${DbSecret}:SecretString:password}}"
  Attach:                       # añade host, puerto y engine al secreto
    Type: AWS::SecretsManager::SecretTargetAttachment
    Properties:
      SecretId: !Ref DbSecret
      TargetId: !Ref Db
      TargetType: AWS::RDS::DBInstance
```

## 9. Comportamientos de update de un recurso

Cada propiedad documenta su *Update requires*:

| Comportamiento | Qué pasa | Physical ID | Ejemplo |
|---|---|---|---|
| *No interruption* | Se modifica en caliente | Igual | Cambiar tags, `Description` de una Lambda |
| *Some interruption* | Reinicio o pausa breve | Igual | Tipo de instancia EBS-backed |
| *Replacement* | Crea uno nuevo, reapunta dependencias, borra el viejo al final | **Cambia** | `DBName` de RDS, `CidrBlock` de una VPC, el nombre de casi cualquier recurso |

Consecuencia importante de los **nombres fijos** (`BucketName`, `RoleName`, `TableName`): como el reemplazo crea antes de borrar, un recurso con nombre fijo choca consigo mismo y el update falla con `CloudFormation cannot update a stack when a custom-named resource requires replacing. Rename <nombre> and update the stack again`. Por eso se recomienda dejar que CloudFormation genere los nombres. En Terraform, el orden por defecto es el contrario (destruir y crear), y el choque aparece solo con `create_before_destroy`.

Los nombres fijos también impiden desplegar el mismo template dos veces en la cuenta y Region, y los de IAM (globales) impiden desplegarlo en dos Regions de la misma cuenta. Exigen `CAPABILITY_NAMED_IAM`.

## 10. Tablas de decisión

| Si el escenario dice | Elige | Y no | Motivo |
|---|---|---|---|
| Usar siempre la AMI más reciente sin mantener IDs | `AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>` | Mapping por Region | El mapping hay que editarlo |
| Fallar antes de crear nada si la VPC no existe | Parameter con tipo `AWS::EC2::VPC::Id` | `AllowedPattern` | El patrón solo valida el formato |
| Contraseña de RDS que nadie debe ver ni pasar por parámetro | Dynamic reference a Secrets Manager | `NoEcho` | `NoEcho` exige introducir el valor |
| Esperar a que la app en EC2 esté lista | `CreationPolicy` + `cfn-signal` | `DependsOn` | `DependsOn` solo ve el estado del recurso |
| Esperar a un sistema externo sin credenciales AWS | `WaitCondition` + handle | `CreationPolicy` | El handle es una URL firmada |
| Conservar datos si alguien borra el stack | `DeletionPolicy: Retain` o `Snapshot` | Stack policy | La stack policy no actúa en el borrado |
| Conservar datos si un cambio reemplaza la base de datos | `UpdateReplacePolicy` | `DeletionPolicy` | `DeletionPolicy` no se aplica en reemplazos |
| Cambiar configuración en instancias existentes sin reemplazarlas | `cfn-hup` + `AWS::CloudFormation::Init` | Cambiar `UserData` | `UserData` no se reejecuta |
| Fragmento de template común desde S3 | `AWS::Include` | Nested stack | Include inserta texto; nested crea un stack |
| Aplicar tags o valores por defecto a todo el template | Macro | Custom resource | La macro transforma el template |
| Compartir valores entre stacks con integridad | Export / `ImportValue` | Copiar a mano | Bloquea el borrado del productor |
| Compartir valores entre Regions o cuentas | Parameter Store, StackSets con parámetros, `Fn::GetStackOutput` | `ImportValue` | Misma cuenta y Region |

## 11. Trampas típicas y distractores

- **"Añadir `DependsOn` para que la app espere a que la base de datos acepte conexiones"**: RDS ya se estabiliza en `available` antes de `CREATE_COMPLETE`, así que ahí basta. Pero `DependsOn` sobre una **instancia EC2** no espera a su software.
- **"`CreationPolicy` en el ASG hará que los updates esperen señales"**: falso. Eso lo hace `WaitOnResourceSignals` en `UpdatePolicy`.
- **"`Fn::GetAtt` dentro de una condition"**: inválido.
- **"Usar `$Latest` en el launch template para que el stack actualice las instancias"**: el template no cambia, no hay update.
- **"`DeletionPolicy: Snapshot` en una tabla de DynamoDB"**: no está soportado. Use `Retain`, PITR o AWS Backup.
- **"`ssm-secure` en una variable de entorno de Lambda"**: propiedad no soportada. Además, la variable quedaría visible. La función debe leer el parámetro en ejecución.
- **"`NoEcho` cifra el parameter"**: solo lo enmascara.
- **"Actualizar el parámetro en SSM actualiza el stack"**: no hay disparo automático.
- **"`AWS::Include` se refresca solo cuando cambia el objeto en S3"**: hace falta un update.
- **Rolling update con `MinInstancesInService` igual a `MaxSize`**: el valor debe ser menor que `MaxSize`.
- **Señal ausente por red**: instancias en subnets privadas sin NAT ni interface endpoint de CloudFormation. El script funciona, la señal nunca llega.

## 12. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| `Failed to receive 1 resource signal(s) within the specified duration` | `cfn-signal` no corrió, Region equivocada, sin salida de red, `Timeout` corto, AMI sin `aws-cfn-bootstrap` | Desactivar rollback, revisar `cloud-init-output.log` y `cfn-init.log`, comprobar endpoint o NAT, ampliar `Timeout` |
| `Received 1 FAILURE signal(s) out of 1` | `cfn-init` terminó con error | `cfn-init.log`, `cfn-init-cmd.log` |
| El stack queda en `CREATE_COMPLETE`, pero la app no responde | No hay `CreationPolicy`, o `cfn-signal -e 0` fijo, o un comando intercalado antes de `$?` | Pasar el código real, agregar una comprobación de salud antes de la señal |
| `UPDATE_COMPLETE` con instancias antiguas | ASG sin `UpdatePolicy` | Añadir rolling, replacing o instance refresh |
| `Group did not stabilize` o rolling update que falla con señales | Scheduled actions o AZRebalance interfieren, o health checks fallan | `SuspendProcesses`, revisar el target group |
| `cfn-hup` no aplica cambios | Servicio parado, `path` mal escrito, intervalo de 15 min, cache antigua | `cfn-hup.log`, reiniciar el servicio (los hooks se cargan al arrancar) |
| `Template format error: Unresolved resource dependencies [X] in the Resources block` | `Ref` a un logical ID inexistente o a un recurso con condition falsa | Corregir el nombre, usar `Fn::If` |
| `Circular dependency between resources` | Dos security groups que se referencian, o Lambda + bucket + permiso | Separar en `AWS::EC2::SecurityGroupIngress`, o construir el ARN con `!Sub` a partir de un nombre conocido |
| `Parameter validation failed: parameter value X for parameter name Y does not exist` | El recurso no existe en esa cuenta o Region | Corregir el valor |
| `Template may not exceed 51200 bytes` | Template en línea demasiado grande | Subirlo a S3 |
| `cannot update a stack when a custom-named resource requires replacing` | Nombre fijo con replacement | Cambiar el nombre o quitarlo |

La dependencia circular de security groups merece un ejemplo, porque aparece como pregunta directa:

```yaml
Resources:
  AppSg:
    Type: AWS::EC2::SecurityGroup
    Properties: { GroupDescription: app, VpcId: !Ref VpcId }
  DbSg:
    Type: AWS::EC2::SecurityGroup
    Properties: { GroupDescription: db, VpcId: !Ref VpcId }
  DbFromApp:                                  # regla fuera del grupo: rompe el ciclo
    Type: AWS::EC2::SecurityGroupIngress
    Properties:
      GroupId: !Ref DbSg
      IpProtocol: tcp
      FromPort: 5432
      ToPort: 5432
      SourceSecurityGroupId: !Ref AppSg
```

Es el mismo patrón que `aws_vpc_security_group_ingress_rule` en Terraform.

## 13. Laboratorio opcional

Costo: una instancia `t3.micro` durante el ejercicio, más la IP pública si la subnet la asigna. Usa una cuenta de pruebas.

1. Guarda el template de la sección 7.2 como `web.yaml` y valida: `aws cloudformation validate-template --template-body file://web.yaml` y `cfn-lint web.yaml`.
2. Créalo en una subnet con salida a Internet:

   ```bash
   aws cloudformation create-stack --stack-name lab-web \
     --template-body file://web.yaml \
     --parameters ParameterKey=SubnetId,ParameterValue=subnet-0123456789abcdef0
   aws cloudformation wait stack-create-complete --stack-name lab-web
   ```

3. Cambia solo el saludo y observa que la instancia no se reemplaza y que la página cambia pasados unos minutos:

   ```bash
   aws cloudformation update-stack --stack-name lab-web --use-previous-template \
     --parameters ParameterKey=SubnetId,UsePreviousValue=true \
                  ParameterKey=Greeting,ParameterValue=adios
   ```

4. Provoca un fallo: añade un comando `02_fail` con `command: "false"` y crea otro stack con `--disable-rollback`. Entra con Session Manager (requiere un instance profile con `AmazonSSMManagedInstanceCore`) y lee `/var/log/cfn-init.log`.
5. Limpieza: `aws cloudformation delete-stack --stack-name lab-web` y lo mismo con el segundo stack.

## 14. Repaso rápido

- `Resources` es la única sección obligatoria. 500 recursos por template; 51,200 bytes en línea, 1 MB por S3.
- Conditions: solo parameters, mappings y pseudo parameters. `AWS::NoValue` elimina la propiedad.
- `AWS::SSM::Parameter::Value<...>` relee el valor en cada operación. No soporta `SecureString`.
- `ssm-secure`: lista cerrada de propiedades. `secretsmanager`: todas. Rotar no actualiza el recurso.
- Exports: misma cuenta y Region, nombre único, no se pueden cambiar mientras se importan.
- `CreationPolicy`: creación, timeout por defecto 5 min, máximo 12 h. `WaitCondition`: máximo 43,200 s, para señales externas o con datos.
- ASG sin `UpdatePolicy`: las instancias existentes no cambian.
- Rolling: `MinInstancesInService` 0 y `MaxBatchSize` 1 por defecto, `PauseTime` máximo 1 h, `WaitOnResourceSignals` para esperar señales.
- Replacing: ASG nuevo, necesita `CreationPolicy`, rollback inmediato, doble capacidad.
- `DeletionPolicy`: borrado o retirada del template. `UpdateReplacePolicy`: reemplazo. Hacen falta las dos.
- Snapshot por defecto en `AWS::RDS::DBCluster` y en `AWS::RDS::DBInstance` sin cluster.
- Orden de `cfn-init`: packages, groups, users, sources, files, commands, services.
- `cfn-signal -e $?` justo después de `cfn-init`; siempre `--region`. `cfn-hup`: 15 min por defecto.
- Macro transforma el template; custom resource ejecuta lógica durante el despliegue. Macros requieren `CAPABILITY_AUTO_EXPAND`.
- Replacement crea antes de borrar; los nombres fijos lo rompen.

## 15. Fuentes

- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-limits.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-supplied-parameter-types.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/rules-section-structure.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/dynamic-references.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/template-macros.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/intrinsic-function-reference.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/intrinsic-function-reference-importvalue.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/intrinsic-function-reference-getstackoutput.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/transform-aws-languageextensions.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatepolicy.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-creationpolicy.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-dependson.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cloudformation-waitcondition.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-init.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-init.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-signal.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-hup.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html
