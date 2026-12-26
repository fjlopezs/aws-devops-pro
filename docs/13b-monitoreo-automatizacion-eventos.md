# Monitoreo III: automatización a partir de eventos y métricas

## 1. Qué cubre de la guía del examen y por qué importa

Este capítulo desarrolla la **task 4.3** ("Automate monitoring and event management of complex environments") del dominio 4 (15 % del examen).

La guía pide conocer:

- Patrones asíncronos basados en eventos: S3 Event Notifications, EventBridge hacia SNS o Lambda.
- Auto scaling de EC2, almacenamiento de RDS, DynamoDB, ECS capacity providers y EKS.
- Acciones de alarma: SNS, Lambda, recuperación automática de EC2.
- Health checks de ALB y Route 53.

Y poder:

- Configurar esos escalados, métricas, filtros, alarmas y notificaciones.
- Procesar logs que llegan a S3 y entregarlos a OpenSearch o CloudWatch Logs.
- Configurar EventBridge según un patrón de evento.
- Instalar y configurar agentes (SSM Agent, CloudWatch agent).
- Remediar con reglas de AWS Config.

La estructura mental que resuelve casi todas estas preguntas:

```mermaid
flowchart LR
  M["<b>Métrica</b>"] --> M1["Alarma"] --> M2["SNS, Lambda,<br/>ASG, EC2, SSM"]
  L["<b>Log</b>"] --> L1["Metric filter"] --> M1
  L --> L2["Subscription filter"] --> L3["Lambda, Firehose"]
  E["<b>Evento</b>"] --> E1["EventBridge rule"] --> E2["Lambda, SSM Automation,<br/>Step Functions, SNS, SQS"]
  C["<b>Config</b>"] --> C1["Regla"] --> C2["Remediación con<br/>SSM Automation"]
  S["<b>Salud</b>"] --> S1["Health check"] --> S2["ALB retira target,<br/>ASG reemplaza,<br/>Route 53 cambia DNS"]
```

El examen suele premiar la opción con **menos código y menos piezas**: remediación nativa de Config antes que una Lambda programada, target tracking antes que alarmas manuales, integración directa antes que polling.

## 2. EventBridge

### 2.1 Componentes

- **Event bus**: `default` (eventos de servicios de AWS), personalizados y de partners.
- **Rule**: patrón de evento o programación. Hasta 5 targets por regla. Una regla pertenece a un solo bus.
- **Target**: Lambda, SNS, SQS, Kinesis, Firehose, Step Functions, Systems Manager (Run Command, Automation, OpsItem), CodePipeline, CodeBuild, ECS task, otro bus o una API destination, entre otros.
- **Archive y replay**: guarda eventos y los reproduce, por ejemplo después de corregir un error del consumidor.
- **Scheduler**: servicio para tareas programadas, con zona horaria y ventanas flexibles. Reemplaza en la práctica a las reglas programadas.
- **Pipes**: conexión punto a punto entre una fuente (SQS, Kinesis, DynamoDB Streams) y un destino, con filtro y enriquecimiento.

### 2.2 Patrones de evento

Reglas básicas:

- Todos los **campos** del patrón deben coincidir (AND).
- Los valores de un **array** son alternativas (OR).
- Los campos no mencionados se ignoran.
- Los valores van siempre dentro de un array.
- La comparación es exacta y distingue mayúsculas, salvo que uses un operador.

```json
{
  "source": ["aws.ec2"],
  "detail-type": ["EC2 Instance State-change Notification"],
  "detail": {
    "state": ["stopped", "terminated"]
  }
}
```

Operadores disponibles:

| Operador | Ejemplo |
|---|---|
| `prefix` | `{"prefix": "prod-"}` |
| `suffix` | `{"suffix": ".png"}` |
| `anything-but` | `{"anything-but": ["dev", "test"]}` |
| `numeric` | `{"numeric": [">", 0, "<=", 100]}` |
| `cidr` | `{"cidr": "10.0.0.0/24"}` |
| `exists` | `{"exists": false}`; solo en campos hoja |
| `equals-ignore-case` | `{"equals-ignore-case": "alice"}` |
| `wildcard` | `{"wildcard": "logs/*/errors/*.json"}` |
| `$or` | OR entre campos distintos |

Ejemplos frecuentes en el examen:

```json
{
  "source": ["aws.ec2"],
  "detail-type": ["AWS API Call via CloudTrail"],
  "detail": {
    "eventSource": ["ec2.amazonaws.com"],
    "eventName": ["AuthorizeSecurityGroupIngress", "ModifySecurityGroupRules"]
  }
}
```

```json
{
  "source": ["aws.s3"],
  "detail-type": ["Object Created"],
  "detail": {
    "bucket": { "name": ["example-app-logs"] },
    "object": {
      "key": [{ "wildcard": "raw/*/*.json.gz" }],
      "size": [{ "numeric": [">", 0] }]
    }
  }
}
```

```json
{
  "source": ["aws.cloudwatch"],
  "detail-type": ["CloudWatch Alarm State Change"],
  "detail": {
    "alarmName": [{ "prefix": "prod-" }],
    "state": { "value": ["ALARM"] }
  }
}
```

```json
{
  "source": ["aws.inspector2"],
  "detail-type": ["Inspector2 Finding"],
  "detail": {
    "severity": ["CRITICAL", "HIGH"],
    "status": ["ACTIVE"]
  }
}
```

```json
{
  "source": ["aws.config"],
  "detail-type": ["Config Rules Compliance Change"],
  "detail": {
    "configRuleName": ["restricted-ssh"],
    "newEvaluationResult": { "complianceType": ["NON_COMPLIANT"] }
  }
}
```

```json
{
  "source": ["aws.health"],
  "detail-type": ["AWS Health Event"],
  "detail": {
    "service": ["EC2"],
    "eventTypeCategory": ["scheduledChange"]
  }
}
```

Probar sin desplegar:

```bash
aws events test-event-pattern \
  --event-pattern file://pattern.json \
  --event file://event.json
```

### 2.3 Input transformer

Convierte el evento en un mensaje legible sin una Lambda intermedia. Es la respuesta cuando piden "notificación personalizada con menos esfuerzo".

```yaml
Resources:
  StateChangeRule:
    Type: AWS::Events::Rule
    Properties:
      EventPattern:
        source: [aws.ec2]
        detail-type: [EC2 Instance State-change Notification]
        detail:
          state: [terminated]
      Targets:
        - Id: notify
          Arn: !Ref OpsTopic
          InputTransformer:
            InputPathsMap:
              instance: "$.detail.instance-id"
              state: "$.detail.state"
              region: "$.region"
            InputTemplate: '"La instancia <instance> en <region> paso a <state>."'
          DeadLetterConfig:
            Arn: !GetAtt EventsDlq.Arn
          RetryPolicy:
            MaximumRetryAttempts: 10
            MaximumEventAgeInSeconds: 3600

  OpsTopicPolicy:
    Type: AWS::SNS::TopicPolicy
    Properties:
      Topics: [!Ref OpsTopic]
      PolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal: { Service: events.amazonaws.com }
            Action: sns:Publish
            Resource: !Ref OpsTopic
            Condition:
              ArnEquals:
                aws:SourceArn: !GetAtt StateChangeRule.Arn
```

### 2.4 Permisos y fallos

- **Lambda, SNS, SQS y CloudWatch Logs** se autorizan con **resource-based policies**.
- **Kinesis, Firehose, Step Functions, ECS, Systems Manager y buses de otra cuenta** se autorizan con un **rol de IAM** que asume EventBridge.
- Por defecto, reintenta hasta **24 horas y 185 veces** con backoff. Después descarta el evento, salvo que exista una **DLQ** de SQS en el target.
- Un error no recuperable, como falta de permisos o un target inexistente, va directo a la DLQ, sin reintentos.
- Métricas: `TriggeredRules`, `Invocations`, `FailedInvocations`.

Crear la regla desde la consola agrega el permiso de Lambda. Con CloudFormation hay que declararlo:

```yaml
  AllowEventBridge:
    Type: AWS::Lambda::Permission
    Properties:
      FunctionName: !Ref Remediator
      Action: lambda:InvokeFunction
      Principal: events.amazonaws.com
      SourceArn: !GetAtt StateChangeRule.Arn
```

### 2.5 Entre cuentas y Regions

```mermaid
flowchart LR
  A["Cuenta A<br/>default bus"] -->|"rule"| C
  B["Cuenta B<br/>default bus"] -->|"rule"| C
  C["Bus central<br/>cuenta de seguridad"]:::key -->|"rule"| D["SNS, Lambda,<br/>OpsCenter"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

1. El bus central tiene una **resource policy** que permite `events:PutEvents` a la organización (`aws:PrincipalOrgID`).
2. Cada cuenta tiene una regla cuyo target es el ARN del bus central, con un rol. Se despliega con **StackSets**.
3. Las reglas de procesamiento están en la cuenta central.

El evento conserva el campo `account` de origen, así que puedes filtrar o enriquecer por cuenta.

## 3. Eventos de S3

### 3.1 Notificaciones directas o EventBridge

| | S3 Event Notifications | S3 con EventBridge |
|---|---|---|
| Destinos | SNS, SQS **estándar**, Lambda | Todos los de EventBridge |
| Filtros | Prefijo y sufijo | Metadatos, tamaño, clave con comodines, y más |
| Varios destinos | Las configuraciones con el mismo evento no pueden solapar prefijo y sufijo | Varias reglas y targets |
| Archive, replay, DLQ | No | Sí |
| SQS FIFO | **No** | Sí |
| Configuración | Por tipo de evento | Un interruptor por bucket; después, reglas |

Ambas entregan *at-least-once*, normalmente en segundos, sin garantía de orden. El consumidor debe ser **idempotente**.

Elección:

- Un destino, filtro simple y mínima latencia: notificación directa.
- Varios consumidores o filtros por tamaño: EventBridge.
- Fan-out clásico: S3 a SNS a varias colas SQS.

**Bucle infinito**: si la Lambda escribe en el mismo bucket y prefijo que la dispara, se invoca a sí misma. Usa otro bucket o un prefijo excluido.

**Permiso del destino**: el topic, la cola o la función necesitan una política que permita a `s3.amazonaws.com`, con `aws:SourceArn` y `aws:SourceAccount`. Si falta, S3 rechaza la configuración con `Unable to validate the following destination configurations`. En CloudFormation, la política debe crearse **antes** que el bucket (`DependsOn`).

### 3.2 Procesar logs de S3 hacia OpenSearch o CloudWatch Logs

```mermaid
flowchart TB
  A["ALB / CloudFront"] --> B[("S3")] -->|"S3 Event Notification"| Q[["SQS"]]:::key --> L["Lambda"]
  Q -->|"tras varios fallos"| X[["DLQ"]]:::bad
  L --> O["OpenSearch Service"]
  L --> W["CloudWatch Logs"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

La cola SQS absorbe picos, permite reintentos y evita saturar OpenSearch.

```python
import gzip
import json
import os
import time
import urllib.parse

import boto3

s3 = boto3.client("s3")
logs = boto3.client("logs")
LOG_GROUP = os.environ["LOG_GROUP"]


def handler(event, context):
    """Lee access logs desde S3 y los publica en CloudWatch Logs."""
    failures = []
    for message in event["Records"]:
        try:
            process(json.loads(message["body"]), context)
        except Exception as exc:
            print(json.dumps({"level": "ERROR", "error": str(exc)}))
            failures.append({"itemIdentifier": message["messageId"]})
    # Requiere ReportBatchItemFailures en el event source mapping
    return {"batchItemFailures": failures}


def process(body, context):
    # S3 envía un s3:TestEvent sin Records al configurar la notificación
    for record in body.get("Records", []):
        bucket = record["s3"]["bucket"]["name"]
        # La clave llega codificada como URL
        key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])
        raw = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
        lines = gzip.decompress(raw).decode("utf-8").splitlines()

        stream = f"{context.aws_request_id}-{abs(hash(key))}"
        logs.create_log_stream(logGroupName=LOG_GROUP, logStreamName=stream)
        now = int(time.time() * 1000)
        for start in range(0, len(lines), 1000):
            batch = [{"timestamp": now, "message": m} for m in lines[start:start + 1000] if m]
            if batch:
                logs.put_log_events(
                    logGroupName=LOG_GROUP, logStreamName=stream, logEvents=batch
                )
```

El *visibility timeout* de la cola debe superar al timeout de la función; AWS recomienda al menos seis veces.

## 4. Auto scaling

### 4.1 EC2 Auto Scaling

| Política | Cómo funciona | Cuándo |
|---|---|---|
| **Target tracking** | Mantiene una métrica cerca de un objetivo; crea y administra sus alarmas | Primera opción |
| **Step scaling** | Ajustes según cuánto se supera el umbral | Respuesta más agresiva ante desvíos grandes |
| **Simple scaling** | Un ajuste y luego cooldown | Heredada |
| **Scheduled** | Fecha u horario | Picos conocidos |
| **Predictive** | Pronóstico a partir del historial | Patrones cíclicos y arranque lento |

Target tracking, métricas predefinidas: `ASGAverageCPUUtilization`, `ASGAverageNetworkIn`, `ASGAverageNetworkOut` y `ALBRequestCountPerTarget`. Hay además una variante de CPU de alta resolución.

La métrica debe ser **proporcional a la capacidad**: al duplicar instancias, el valor por instancia baja a la mitad. No sirven `RequestCount` total, la latencia ni el número bruto de mensajes de SQS.

**Escalar por SQS**: usa **backlog per instance**.

```text
backlog per instance = ApproximateNumberOfMessagesVisible / instancias InService
objetivo             = latencia aceptable / tiempo de proceso por mensaje

Ejemplo: 10 s aceptables / 0.1 s por mensaje = 100 mensajes por instancia
1500 mensajes / 10 instancias = 150 > 100, escala a 15 instancias
```

Con metric math no hace falta publicar una métrica propia:

```yaml
  BacklogPolicy:
    Type: AWS::AutoScaling::ScalingPolicy
    Properties:
      AutoScalingGroupName: !Ref WorkersAsg
      PolicyType: TargetTrackingScaling
      TargetTrackingConfiguration:
        TargetValue: 100
        CustomizedMetricSpecification:
          Metrics:
            - Id: messages
              ReturnData: false
              MetricStat:
                Stat: Sum
                Metric:
                  Namespace: AWS/SQS
                  MetricName: ApproximateNumberOfMessagesVisible
                  Dimensions:
                    - Name: QueueName
                      Value: !GetAtt WorkQueue.QueueName
            - Id: instances
              ReturnData: false
              MetricStat:
                Stat: Average
                Metric:
                  Namespace: AWS/AutoScaling
                  MetricName: GroupInServiceInstances   # Requiere group metrics
                  Dimensions:
                    - Name: AutoScalingGroupName
                      Value: !Ref WorkersAsg
            - Id: backlog
              Expression: messages / instances
              ReturnData: true
```

Con cero instancias, la división no produce datos. Mantén un mínimo de 1, o agrega una step policy para salir de cero.

Comportamiento:

- Con varias políticas, escala hacia afuera si **cualquiera** lo pide y hacia adentro solo si **todas** lo permiten.
- No edites las alarmas `TargetTracking-*`: Auto Scaling las administra.
- **Instance warmup** evita contar instancias que aún arrancan.
- Activa detailed monitoring para reaccionar cada minuto.
- **Lifecycle hooks**: pausan el arranque (`Pending:Wait`) para configurar, o la terminación (`Terminating:Wait`) para subir logs a S3 antes de perder la instancia. La espera es de una hora por defecto; al agotarse, la terminación continúa.
- **Warm pools**: instancias preinicializadas (`Stopped`, `Hibernated` o `Running`) para aplicaciones con arranque lento.

Escalar por memoria exige el CloudWatch agent con la métrica agregada por `AutoScalingGroupName`.

### 4.2 Application Auto Scaling

Servicio común para ECS services, DynamoDB, réplicas de Aurora, provisioned concurrency de Lambda, Spot Fleet, SageMaker y otros. Admite target tracking, step y scheduled. Requiere dos objetos: **scalable target** (mínimo y máximo) y **scaling policy**.

```bash
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --scalable-dimension ecs:service:DesiredCount \
  --resource-id service/prod/orders \
  --min-capacity 2 --max-capacity 20

aws application-autoscaling put-scaling-policy \
  --service-namespace ecs \
  --scalable-dimension ecs:service:DesiredCount \
  --resource-id service/prod/orders \
  --policy-name cpu60 --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration '{
    "TargetValue": 60,
    "PredefinedMetricSpecification": {
      "PredefinedMetricType": "ECSServiceAverageCPUUtilization"
    },
    "ScaleOutCooldown": 60,
    "ScaleInCooldown": 300
  }'
```

### 4.3 DynamoDB

- Capacidad **provisioned** con auto scaling: utilización objetivo de 20 a 90 %.
- Sube tras 2 minutos consecutivos por encima del objetivo y baja tras 15 datos por debajo. Por eso **no** absorbe picos repentinos; la burst capacity cubre los breves.
- Los **global secondary indexes** se configuran **aparte**. Un GSI con poca capacidad limita las escrituras de la tabla base.
- Tráfico impredecible o en ráfagas: modo **on-demand**. Pico conocido: scheduled scaling.
- Ni auto scaling ni on-demand arreglan una **partición caliente**: hay que rediseñar la clave o usar caché (DAX).

### 4.4 Almacenamiento de RDS

`MaxAllocatedStorage` activa storage autoscaling. RDS amplía cuando se cumplen las tres condiciones:

1. El espacio libre es menor o igual al **10 %**.
2. Se mantiene así al menos **5 minutos**.
3. Terminó la optimización de almacenamiento anterior y no se superó el límite de modificaciones en 24 horas (hasta 4, según la documentación).

Crece por el mayor de: 10 GiB, 10 % del asignado o el crecimiento previsto para 7 horas. **Nunca reduce**. No aplica a almacenamiento magnético, y Aurora no lo necesita porque su volumen crece solo. No queda registrado en CloudTrail; usa los eventos de RDS para notificar.

Esto escala **almacenamiento**, no cómputo ni IOPS por carga. Para cómputo variable, Aurora Serverless v2; para lecturas, réplicas de Aurora con Application Auto Scaling.

### 4.5 ECS: servicio e infraestructura

Son dos niveles independientes:

```text
Service Auto Scaling: cuántas tareas        (Application Auto Scaling)
Cluster Auto Scaling: cuántas instancias    (capacity provider + ASG)
```

Un **capacity provider** con managed scaling usa la métrica:

```text
CapacityProviderReservation = (instancias necesarias / instancias en ejecución) x 100
```

- `targetCapacity: 100` ajusta sin reserva. Un valor de 80 deja un 20 % libre para arrancar tareas más rápido.
- ECS crea y administra la política: **no agregues otras** al Auto Scaling group.
- **Managed termination protection** evita terminar instancias con tareas. Requiere *instance scale-in protection* en el ASG.
- Sin capacity provider, las tareas quedan sin colocar por falta de recursos y nadie agrega instancias.
- En **Fargate** no hay instancias: solo se escala el servicio. `FARGATE_SPOT` se combina con `FARGATE` mediante pesos.

```yaml
  Ec2CapacityProvider:
    Type: AWS::ECS::CapacityProvider
    Properties:
      AutoScalingGroupProvider:
        AutoScalingGroupArn: !Ref EcsAsg
        ManagedScaling:
          Status: ENABLED
          TargetCapacity: 80
        ManagedTerminationProtection: ENABLED   # El ASG necesita scale-in protection
```

### 4.6 EKS

| Componente | Qué escala | Cómo |
|---|---|---|
| **Horizontal Pod Autoscaler** | Réplicas de pods | Métricas de metrics-server o personalizadas |
| **Vertical Pod Autoscaler** | Requests de CPU y memoria | Ajusta las reservas; requiere metrics-server |
| **KEDA** | Pods según eventos, incluso desde cero | Fuentes como SQS o CloudWatch |
| **Cluster Autoscaler** | Nodos, vía Auto Scaling groups | Reacciona a pods pendientes |
| **Karpenter** | Nodos, lanzando EC2 directamente | Elige tipo y tamaño según los pods; más rápido, consolida |
| **EKS Auto Mode** | Nodos y componentes básicos | Administrado, basado en Karpenter |

HPA no funciona sin **metrics-server** ni sin `resources.requests` en los pods. Si los pods quedan en `Pending`, falta capacidad de nodos: es trabajo de Cluster Autoscaler o Karpenter, no de HPA.

## 5. Health checks

### 5.1 ALB target groups

| Parámetro | Rango | Por defecto |
|---|---|---|
| Interval | 5 a 300 s | 30 s |
| Timeout | 2 a 120 s | 5 s |
| Healthy threshold | 2 a 10 | 5 |
| Unhealthy threshold | 2 a 10 | 2 |
| Matcher | 200 a 499 | 200 |

- Detección con los valores por defecto: 2 fallos cada 30 s, alrededor de un minuto.
- Un target recién registrado necesita **un solo** éxito para empezar a recibir tráfico.
- **Fail-open**: si todos los targets están unhealthy, el ALB envía tráfico a todos.
- Códigos útiles: `Target.ResponseCodeMismatch`, `Target.Timeout`, `Target.FailedHealthChecks`, `Elb.RegistrationInProgress`, `Target.NotInUse`.

Diseño del endpoint: un *shallow check* verifica el proceso; un *deep check* verifica también dependencias. Si `/health` consulta la base de datos y esta falla, **todos** los targets quedan unhealthy y el Auto Scaling group reemplaza instancias sanas. Para el balanceador, prefiere checks superficiales.

### 5.2 Health checks en Auto Scaling

- Por defecto, el grupo solo usa los **EC2 status checks**. Una instancia con la aplicación caída sigue siendo `Healthy`.
- Activa el tipo **ELB** para reemplazar también según el target group.
- También admite checks de EBS, VPC Lattice y personalizados con `set-instance-health`.
- **Health check grace period**: tiempo de gracia tras el arranque. Si es menor que el tiempo de inicio, el grupo entra en un ciclo de lanzar y terminar.

```bash
aws autoscaling update-auto-scaling-group \
  --auto-scaling-group-name web-asg \
  --health-check-type ELB \
  --health-check-grace-period 300
```

El ALB **deja de enviar tráfico** a un target unhealthy; no lo reemplaza. Quien reemplaza es Auto Scaling, y solo con el tipo ELB.

### 5.3 ECS

Tres fuentes: el health check del contenedor (`healthCheck` en la task definition), el del target group y el de Cloud Map. Si falla cualquiera, el servicio reemplaza la tarea. `healthCheckGracePeriodSeconds` da margen a aplicaciones lentas.

### 5.4 Route 53

| Tipo | Qué evalúa |
|---|---|
| **Endpoint** | HTTP, HTTPS o TCP, con búsqueda de texto opcional |
| **Calculated** | Combina hasta 255 health checks hijos con AND, OR o quórum |
| **CloudWatch alarm** | El flujo de datos de la alarma |
| **ARC routing control** | Interruptor manual para failover |

- Intervalo de **30 s** (estándar) o **10 s** (rápido, con costo adicional).
- Sano si **más del 18 %** de los checkers lo consideran sano.
- HTTP(S): conexión TCP en 4 s y respuesta 2xx o 3xx en los 2 s siguientes. La búsqueda de texto cubre los primeros 5,120 bytes.
- No valida el certificado en HTTPS.
- El firewall o security group debe permitir los rangos de IP de los health checkers.

**Recursos privados**: el patrón clásico es una métrica, una alarma y un health check basado en esa alarma, porque los checkers públicos no llegan a IP privadas.

> **Estado actual.** Route 53 ofrece ahora health checks de **endpoints privados** que se originan desde tu VPC. El examen puede seguir esperando el patrón con alarma de CloudWatch.

Límites del tipo CloudWatch: solo métricas de resolución estándar, sin M out of N, sin metric math, sin percentiles y en la misma cuenta. Evalúa los **datos**, no el estado de la alarma: `set-alarm-state` no cambia el health check. `InsufficientDataHealthStatus` define qué hacer sin datos.

Para registros **alias** hacia un ALB, `EvaluateTargetHealth: true` usa la salud del balanceador sin crear un health check.

Las métricas de health checks (`HealthCheckStatus` en `AWS/Route53`) están en **us-east-1**: la alarma debe crearse allí.

## 6. Remediación con AWS Config

```mermaid
flowchart TB
  A["Cambio en un recurso"] --> B["Config evalúa"] --> C["NON_COMPLIANT"]:::bad
  C --> D["SSM Automation document"] --> E["Recurso corregido"]:::ok
  C --> F["EventBridge"] --> G["SNS (notificar)"]
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

- La acción es un **documento de SSM Automation**, administrado (`AWS-DisablePublicAccessForSecurityGroup`, `AWSConfigRemediation-*`) o propio. Lee su alcance: `AWS-DisablePublicAccessForSecurityGroup` solo cierra los puertos SSH y RDP abiertos a todas las IP.
- **Manual o automática**. Si es automática, se puede fijar el número de intentos (5 por defecto) y el intervalo. Al agotarlos, Config crea una *remediation exception* para ese recurso.
- Requiere un rol (`AutomationAssumeRole`) que confíe en `ssm.amazonaws.com` y tenga permisos sobre el recurso.
- `RESOURCE_ID` pasa el recurso incumplidor al documento.
- No está disponible para service-linked rules.
- Puede ejecutarse sobre recursos ya corregidos si la evaluación era antigua: el documento debe ser idempotente.

```yaml
Resources:
  RestrictedSsh:
    Type: AWS::Config::ConfigRule
    Properties:
      ConfigRuleName: restricted-ssh
      Source:
        Owner: AWS
        SourceIdentifier: INCOMING_SSH_DISABLED
      Scope:
        ComplianceResourceTypes: ["AWS::EC2::SecurityGroup"]

  RestrictedSshRemediation:
    Type: AWS::Config::RemediationConfiguration
    Properties:
      ConfigRuleName: !Ref RestrictedSsh
      TargetType: SSM_DOCUMENT
      TargetId: AWS-DisablePublicAccessForSecurityGroup
      Automatic: true
      MaximumAutomaticAttempts: 3
      RetryAttemptSeconds: 60
      Parameters:
        GroupId:
          ResourceValue:
            Value: RESOURCE_ID
        AutomationAssumeRole:
          StaticValue:
            Values: [!GetAtt RemediationRole.Arn]
```

¿Config o EventBridge?

| Requisito | Elige |
|---|---|
| Mantener un estado y cubrir recursos **ya existentes** | Config con remediación |
| Reaccionar a una **llamada concreta** en segundos | EventBridge sobre CloudTrail |
| **Impedir** la acción | SCP o política de IAM |
| Aplicar a toda la organización | Conformance pack con remediación |

## 7. Agentes en EC2

### 7.1 SSM Agent

Ejecuta Run Command, Session Manager, Patch Manager, Inventory y State Manager. **No** publica métricas del sistema. Requisitos para que una instancia sea nodo administrado:

1. Agente instalado y en ejecución. Viene en muchas AMI de Amazon Linux, Ubuntu y Windows.
2. Permisos: `AmazonSSMManagedInstanceCore` en el instance profile, o **Default Host Management Configuration** a nivel de cuenta y Region.
3. Conectividad saliente por 443 a `ssm` y `ssmmessages` (y `ec2messages` en versiones antiguas), por NAT o interface endpoints.

No necesita puertos de entrada ni SSH.

### 7.2 Desplegar el CloudWatch agent en una flota

```yaml
Resources:
  InstallCwAgent:
    Type: AWS::SSM::Association
    Properties:
      AssociationName: install-cloudwatch-agent
      Name: AWS-ConfigureAWSPackage
      Targets: [{ Key: "tag:Monitoring", Values: ["enabled"] }]
      Parameters:
        action: [Install]
        name: [AmazonCloudWatchAgent]
      ScheduleExpression: rate(1 day)

  ConfigureCwAgent:
    Type: AWS::SSM::Association
    DependsOn: InstallCwAgent
    Properties:
      AssociationName: configure-cloudwatch-agent
      Name: AmazonCloudWatch-ManageAgent
      Targets: [{ Key: "tag:Monitoring", Values: ["enabled"] }]
      Parameters:
        action: [configure]
        mode: [ec2]
        optionalConfigurationSource: [ssm]
        optionalConfigurationLocation: [AmazonCloudWatch-linux]
        optionalRestart: ["yes"]
      ScheduleExpression: rate(1 day)
```

`DependsOn` ordena la creación de las asociaciones, no su ejecución en cada instancia. En una instancia nueva la configuración puede fallar la primera vez y corregirse en la siguiente ejecución. Si el orden es crítico, usa un documento compuesto con ambos pasos o instala el agente en la AMI.

## 8. Arquitecturas de referencia

**Autorreparación de un servicio web**

```mermaid
flowchart TB
  A["ALB health check"] --> B["Target unhealthy"]:::bad
  B --> C["El ALB deja de<br/>enviar tráfico"]
  B --> D["El ASG (tipo ELB)<br/>reemplaza la instancia"] --> E["Un lifecycle hook sube los<br/>logs a S3 antes de terminar"]
  B --> F["Alarma<br/>UnHealthyHostCount > 0"] --> G["SNS"]
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

**Respuesta a un cambio de seguridad**

```mermaid
flowchart TB
  A["AuthorizeSecurityGroupIngress"] --> B["CloudTrail"] --> C["EventBridge"]:::key
  C --> D["SSM Automation<br/>revoca la regla"]
  C --> E["SNS con<br/>input transformer"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

**Alertas desde logs**

```mermaid
flowchart TB
  A["Aplicación"] --> B["CloudWatch Logs"]:::key
  B --> C["metric filter"] --> D["Alarma"] --> E["SNS"] --> F["Equipo"]
  B --> G["subscription filter"] --> H["Firehose"]
  H --> I["OpenSearch"]
  H --> J[("S3")]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

**Failover entre Regions**

```mermaid
flowchart LR
  R["Route 53<br/>failover"]:::key
  R -->|"primario<br/>(health check)"| A["ALB us-east-1"]
  R -.->|"secundario"| B["ALB us-west-2"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

## 9. Decisiones de examen

| Si el escenario dice | Elige | Por qué no otra |
|---|---|---|
| Escalar workers según una cola | Target tracking sobre backlog per instance | CPU puede ser baja con la cola llena |
| Pico diario a la misma hora y arranque lento | Predictive o scheduled scaling | Target tracking reacciona tarde |
| Tareas de ECS en EC2 sin espacio | Capacity provider con managed scaling | Service Auto Scaling solo pide más tareas |
| Pods en `Pending` y tipos de instancia variados | Karpenter | HPA crea más pods pendientes |
| RDS se queda sin disco | Storage autoscaling | Una alarma con Lambda agrega código |
| Tráfico de DynamoDB impredecible | On-demand | Auto scaling reacciona en minutos |
| Instancia con la app caída no se reemplaza | Health check type ELB en el ASG | El status check de EC2 solo ve la máquina |
| Failover DNS de un recurso privado | Health check basado en alarma | El checker público no llega |
| Corregir buckets públicos existentes y futuros | Config con remediación automática | EventBridge solo ve cambios nuevos |
| Mensaje legible a SNS desde un evento | Input transformer | Lambda añade código |
| Varios consumidores de un objeto creado | S3 a EventBridge, o SNS fan-out | Dos notificaciones solapadas se rechazan |
| No perder eventos si el target falla | DLQ en el target | Los reintentos terminan a las 24 horas |
| Reprocesar eventos de ayer | Archive y replay | La DLQ guarda solo los fallidos |
| Fallo del host de EC2 conservando la IP | Recover | Auto Scaling crea otra instancia con otra IP |

## 10. Trampas típicas

1. El ALB retira targets; el **ASG** los reemplaza, y solo con health check type ELB.
2. `RequestCount` no sirve para target tracking; `ALBRequestCountPerTarget`, sí.
3. RDS storage autoscaling nunca reduce y no escala cómputo.
4. Los GSI de DynamoDB necesitan su propio auto scaling.
5. S3 Event Notifications no entrega a SQS FIFO.
6. Las llamadas de API llegan a EventBridge solo si hay un trail que las registre.
7. Un target de EventBridge sin permisos falla en silencio si no hay DLQ ni alarma sobre `FailedInvocations`.
8. Las alarmas con anomaly detection y las composite no accionan Auto Scaling.
9. Un health check que revisa la base de datos puede tumbar toda la flota.
10. El health check de Route 53 basado en alarma no sigue `set-alarm-state`.
11. SSM Agent no recolecta memoria.
12. En ECS, dos políticas sobre el ASG de un capacity provider chocan entre sí.

## 11. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| La regla coincide y Lambda no corre | Falta `AWS::Lambda::Permission` | Agregar permiso para `events.amazonaws.com` |
| La regla nunca coincide | Mayúsculas, valor fuera de un array, o falta un trail | `test-event-pattern`; revisar `TriggeredRules` |
| S3 no permite guardar la notificación | Política del destino o solapamiento de prefijos | Corregir política o filtros |
| La cola cifrada no recibe eventos de S3 | La CMK no autoriza a `s3.amazonaws.com` | Ampliar la key policy |
| El ASG lanza y termina en bucle | Grace period corto o health check mal configurado | Ampliar el período; revisar ruta, puerto y security group |
| El ASG no reduce | Otra política lo impide, scale-in protection o mínimo alcanzado | Revisar políticas y protecciones |
| Target tracking tarda en reaccionar | Basic monitoring | Activar detailed monitoring |
| Targets unhealthy con `Target.Timeout` | Security group o puerto | Permitir el security group del ALB |
| Tareas de ECS sin colocar | Sin capacidad ni capacity provider | Asociarlo y revisar CPU y memoria |
| HPA muestra `<unknown>` | Sin metrics-server o sin requests | Instalarlo y definir requests |
| La remediación de Config falla | Rol sin permisos o parámetro incorrecto | `describe-remediation-execution-status` y el historial de Automation |
| La instancia no aparece en Systems Manager | Rol, red o agente | Revisar los tres requisitos |
| Health check de Route 53 fallando con la app sana | Firewall bloquea los checkers | Permitir sus rangos |

## 12. Laboratorio opcional

Notificación de cambios de estado de EC2 con mensaje personalizado. Costo mínimo (una instancia pequeña y SNS); elimínalo todo al final.

1. Crea un topic SNS y confirma tu correo.
2. Despliega la plantilla de la sección 2.3, agregando `OpsTopic` y `EventsDlq`.
3. Lanza y termina una instancia `t3.micro`. Debe llegar un mensaje legible.
4. Quita `sns:Publish` de la política del topic y repite. Comprueba `FailedInvocations` y el mensaje en la DLQ.
5. Limpieza:

   ```bash
   aws cloudformation delete-stack --stack-name lab-events
   aws ec2 describe-instances --filters Name=instance-state-name,Values=running \
     --query 'Reservations[].Instances[].InstanceId'
   ```

## 13. Lista de repaso rápido

- EventBridge: campos AND, arrays OR; 24 h y 185 reintentos; DLQ por target; input transformer.
- Resource policy para Lambda, SNS, SQS y Logs; rol para el resto.
- S3: notificación directa a SNS, SQS estándar y Lambda; EventBridge para lo demás.
- Target tracking necesita una métrica proporcional a la capacidad.
- Backlog per instance = mensajes / instancias en servicio.
- DynamoDB: 2 minutos para subir; GSI aparte.
- RDS storage: 10 % libre, 5 minutos, solo crece.
- ECS: `CapacityProviderReservation`; Fargate no usa instancias.
- EKS: HPA para pods, Karpenter o Cluster Autoscaler para nodos.
- ALB: 30 s, 5 s, 5 y 2; fail-open.
- Route 53: 30 o 10 s, 18 %, hasta 255 hijos en calculated.
- Config detecta y remedia con SSM Automation; SCP previene.
- SSM Agent administra; CloudWatch agent mide.

## 14. Fuentes

- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-create-pattern-operators.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html
- https://aws.amazon.com/blogs/compute/improved-failure-recovery-for-amazon-eventbridge/
- https://repost.aws/knowledge-center/eventbridge-resolve-failedinvocation-errors
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-target-tracking.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-health-checks.html
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/AutoScaling.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIOPS.Autoscaling.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/cluster-auto-scaling.html
- https://docs.aws.amazon.com/eks/latest/userguide/autoscaling.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-types.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html
- https://docs.aws.amazon.com/Route53/latest/APIReference/API_AlarmIdentifier.html
- https://docs.aws.amazon.com/config/latest/developerguide/remediation.html
- https://docs.aws.amazon.com/config/latest/developerguide/setup-autoremediation.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-recover.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-actions.html
- https://docs.aws.amazon.com/inspector/latest/user/scanning-ec2.html
- https://repost.aws/knowledge-center/unified-cloudwatch-agent
- https://repost.aws/knowledge-center/lambda-retrying-valid-sqs-messages
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/monitoring-health-checks.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-lifecycle.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-warm-pools.html
- https://docs.aws.amazon.com/eks/latest/userguide/horizontal-pod-autoscaler.html
- https://docs.aws.amazon.com/eks/latest/userguide/vertical-pod-autoscaler.html
- https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/event-driven-auto-scaling-with-eks-pod-identity-and-keda.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-disablepublicaccessforsecuritygroup.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-block-public-s3.html
- https://docs.aws.amazon.com/config/latest/developerguide/restricted-ssh.html
- https://aws.amazon.com/blogs/mt/getting-started-with-cloudwatch-agent-and-collectd/
