# Fuentes de eventos y arquitecturas event-driven (task 5.1)

## 1. Qué cubre del exam guide y por qué importa

**Domain 5: Incident and Event Response (14%)**. Task statement 5.1: gestionar fuentes de eventos para procesar, notificar y actuar en respuesta a ellos.

- Conocimientos: servicios que generan, capturan y procesan eventos (AWS Health, EventBridge, CloudTrail) y arquitecturas event-driven (fan-out, streaming, queuing).
- Skills: integrar fuentes de eventos y construir workflows de procesamiento con SQS, Kinesis, SNS, Lambda y Step Functions.

El examen rara vez pregunta "qué es EventBridge". Pregunta cosas como: "un evento se perdió durante una caída del destino, ¿cómo se evita con el menor esfuerzo?", "la regla no dispara con `ListBuckets`, ¿por qué?", "hay que recibir los avisos de retiro de EC2 de 200 cuentas en una sola". Para responder bien necesitas tres modelos mentales:

1. **Quién empuja y quién tira.** SNS, EventBridge y S3 empujan (push). SQS, Kinesis, DynamoDB Streams y Kafka se leen (pull). Esto decide permisos, reintentos y dónde se pone el DLQ.
2. **Dónde se guarda el evento si el consumidor falla.** SQS lo retiene, Kinesis lo retiene y permite releer, SNS y EventBridge reintentan y luego lo descartan si no hay DLQ.
3. **Qué garantías hay.** Casi todo es at-least-once, así que el consumidor debe ser idempotente.

```mermaid
flowchart LR
  S["Servicios AWS<br/>CloudTrail (API)<br/>AWS Health<br/>SaaS (partner)<br/>Tu app (PutEvents)"] --> EB["<b>EventBridge</b><br/>default bus<br/>reglas, archive"]:::key
  EB --> L["Lambda"] --> L1["Remediación"]
  EB --> SF["Step Functions"] --> SF1["Workflow"]
  EB --> SA["SSM Automation"] --> SA1["Runbook"]
  EB --> Q[["SQS"]] --> Q1["Lambda: proceso<br/>con buffer"]
  EB --> N["SNS"] --> N1["Email, chat, colas"]
  S3["S3 notifications"] --> D["SNS, SQS<br/>o Lambda"]
  T["Telemetría de<br/>alto volumen"] --> K["Kinesis / MSK"] --> K1["Varios consumidores<br/>con replay"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

## 2. Amazon EventBridge a fondo

### 2.1 Tipos de bus

| Bus | Qué recibe | Detalle que preguntan |
|---|---|---|
| **default** | Eventos de servicios de AWS de esa cuenta y Region, incluidos los de CloudTrail y Health | Existe en cada cuenta y Region. No se borra. Los eventos de AWS llegan **solo** aquí |
| **custom** | Eventos de tus aplicaciones (`PutEvents`) o reenviados desde otros buses | Sirve para aislar dominios y permisos |
| **partner** | Eventos de SaaS asociado a una *partner event source* | No recibe eventos de AWS. Lo creas al aceptar la fuente del partner |

Un evento de AWS no llega a un bus propio por arte de magia: necesitas una regla en el default bus cuyo target sea el otro bus.

> **Estado actual (diciembre de 2026).** AWS lanzó en septiembre de 2026 un bus nuevo llamado **Custom Event Bus**, y al bus propio de siempre, el de reglas y targets, lo llama ahora **Custom Event Bus - Classic**. Los dos están disponibles. El nuevo funciona con *subscribers* que crea cada consumidor, retiene eventos (1 a 365 días), ofrece orden FIFO por event group, deduplicación y replay desde una posición, y se comparte con AWS RAM. AWS lo recomienda para aplicaciones nuevas. El examen DOP-C02 se escribió con el modelo de reglas y targets, así que **todo lo que sigue describe el default bus y el Classic**, salvo que se indique otra cosa.

| Aspecto | Custom Event Bus (2026) | Classic y default |
|---|---|---|
| Unidad de enrutado | Subscriber, con un target | Regla, con hasta 5 targets |
| Retención | Integrada | Ninguna; se añade un archive |
| Orden | FIFO por event group | No garantizado |
| Deduplicación | Sí | No |
| Cross-account | AWS RAM | Resource policy o reenvío bus a bus |
| Reintentos por defecto | 5 intentos o 300 s | 185 intentos o 24 h |

### 2.2 Anatomía de un evento

```json
{
  "version": "0",
  "id": "7bf73129-1428-4cd3-a780-95db273d1602",
  "detail-type": "EC2 Instance State-change Notification",
  "source": "aws.ec2",
  "account": "111122223333",
  "time": "2026-11-11T21:29:54Z",
  "region": "us-east-1",
  "resources": ["arn:aws:ec2:us-east-1:111122223333:instance/i-abcd1111"],
  "detail": { "instance-id": "i-abcd1111", "state": "pending" }
}
```

- `source` empieza por `aws.` solo en eventos de AWS. Tus aplicaciones no pueden usar ese prefijo.
- `detail` es libre y depende del `detail-type`.
- `id` sirve de base para la idempotencia, aunque si el productor reintenta `PutEvents` se genera otro `id`. Para deduplicar de verdad usa una clave de negocio dentro de `detail`.

Publicar desde una aplicación:

```bash
aws events put-events --entries '[{
  "Source": "com.example.orders",
  "DetailType": "OrderPlaced",
  "Detail": "{\"orderId\":\"o-123\",\"total\":120.5,\"country\":\"ES\"}",
  "EventBusName": "orders-bus"
}]'
```

`PutEvents` puede devolver HTTP 200 con fallos parciales: hay que revisar `FailedEntryCount` y reenviar solo las entradas fallidas. El tamaño máximo es de **1 MB** (antes 256 KB; muchos materiales y posiblemente el examen citan todavía 256 KB). Lo mismo ocurrió con los mensajes de SQS y la invocación asíncrona de Lambda.

### 2.3 Reglas

Una regla pertenece a un bus y se dispara por **event pattern** o por **schedule** (`rate()` o `cron()`, solo en el default bus). Datos clave:

- Hasta **5 targets por regla** (no ampliable).
- 300 reglas por bus en la mayoría de Regions (ampliable).
- Todos los targets se invocan en paralelo, sin orden.
- Las reglas programadas se evalúan en UTC. Para zonas horarias, usa EventBridge Scheduler.

Estados de una regla:

| State | Qué recibe |
|---|---|
| `DISABLED` | Nada |
| `ENABLED` | Todo, **salvo** los management events de solo lectura que llegan por CloudTrail |
| `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS` | Todo, incluidos `Describe*`, `Get*` y `List*` |

El tercer estado solo se configura por CLI, API o CloudFormation.

### 2.4 Event patterns: todos los operadores

Reglas de lectura:

- Los campos del patrón se combinan con **AND**; los valores dentro de un array, con **OR**.
- Un campo que no aparece en el patrón se ignora.
- Los valores van siempre en array, aunque haya uno.
- La comparación es exacta y distingue mayúsculas.
- Si repites una clave en el mismo nivel, solo cuenta la última.

| Operador | Ejemplo | Bus | Pipes |
|---|---|---|---|
| Igual | `"state": ["running"]` | Sí | Sí |
| OR de valores | `"state": ["stopped", "terminated"]` | Sí | Sí |
| `equals-ignore-case` | `"env": [{"equals-ignore-case": "prod"}]` | Sí | Sí |
| `prefix` | `"region": [{"prefix": "us-"}]` | Sí | Sí |
| `suffix` | `"key": [{"suffix": ".png"}]` | Sí | Sí |
| `prefix` o `suffix` sin distinguir mayúsculas | `"key": [{"suffix": {"equals-ignore-case": ".PNG"}}]` | Sí | Sí |
| `anything-but` | `"state": [{"anything-but": ["pending", "running"]}]` | Sí | Sí |
| `anything-but` con `prefix`, `suffix`, `wildcard` o `equals-ignore-case` | `"region": [{"anything-but": {"prefix": "us-"}}]` | Sí | No |
| `wildcard` | `"key": [{"wildcard": "logs/*/error.txt"}]` | Sí | No |
| `numeric` | `"total": [{"numeric": [">", 100, "<=", 500]}]` | Sí | Sí |
| `cidr` | `"sourceIPAddress": [{"cidr": "10.0.0.0/24"}]` | Sí | (sin verificar) |
| `exists` | `"errorCode": [{"exists": false}]` | Sí | Sí |
| Null y vacío | `"userId": [null]`, `"name": [""]` | Sí | Sí |
| `$or` | `"$or": [{"a": ["x"]}, {"b": ["y"]}]` | Sí | Sí |

`exists` solo funciona en nodos hoja. Un bus admite 30 reglas con wildcards. `$or` no puede generar más de 1.000 combinaciones.

**Ejemplo 1. Terminación o parada de instancias:**

```json
{
  "source": ["aws.ec2"],
  "detail-type": ["EC2 Instance State-change Notification"],
  "detail": { "state": ["stopped", "terminated"] }
}
```

**Ejemplo 2. Cambios de security groups que tuvieron éxito, hechos fuera del pipeline:**

```json
{
  "source": ["aws.ec2"],
  "detail-type": ["AWS API Call via CloudTrail"],
  "detail": {
    "eventSource": ["ec2.amazonaws.com"],
    "eventName": ["AuthorizeSecurityGroupIngress", "ModifySecurityGroupRules"],
    "errorCode": [{ "exists": false }],
    "userIdentity": {
      "arn": [{ "anything-but": { "prefix": "arn:aws:sts::111122223333:assumed-role/deploy-pipeline/" } }]
    }
  }
}
```

Sin el filtro `errorCode`, la regla también dispara con llamadas denegadas: CloudTrail registra las que fallan.

**Ejemplo 3. Fallos de despliegue de CodePipeline en producción:**

```json
{
  "source": ["aws.codepipeline"],
  "detail-type": ["CodePipeline Pipeline Execution State Change"],
  "detail": { "state": ["FAILED"], "pipeline": [{ "suffix": "-prod" }] }
}
```

**Ejemplo 4. Pedidos grandes o de clientes VIP (`$or`):**

```json
{
  "source": ["com.example.orders"],
  "detail": {
    "$or": [
      { "total": [{ "numeric": [">=", 1000] }] },
      { "customerTier": ["vip"] }
    ]
  }
}
```

Valida los patrones antes de desplegar:

```bash
aws events test-event-pattern \
  --event-pattern file://pattern.json \
  --event file://sample-event.json
```

### 2.5 Input: qué recibe el target

Hay cuatro opciones por target: el evento completo (por defecto), una parte (`InputPath`), una constante (`Input`) o una plantilla (`InputTransformer`).

```json
{
  "InputPathsMap": {
    "instance": "$.detail.instance-id",
    "state": "$.detail.state",
    "time": "$.time"
  },
  "InputTemplate": "\"La instancia <instance> pasó a <state> a las <time>. Regla: <aws.events.rule-name>\""
}
```

Variables reservadas: `aws.events.rule-arn`, `aws.events.rule-name`, `aws.events.event.ingestion-time`, `aws.events.event` y `aws.events.event.json`.

Uso típico en el examen: transformar el evento en los parámetros que espera un runbook, sin escribir una Lambda intermedia. Si una variable apunta a un JSON path inexistente, no aparece en la salida y no hay error de validación.

### 2.6 Targets y permisos

Targets frecuentes: Lambda, SQS, SNS, Kinesis Data Streams, Firehose, Step Functions, ECS task, SSM Automation, SSM Run Command, SSM OpsItem, CodeBuild, CodePipeline, Batch, CloudWatch Logs, API Gateway, otro event bus, API destinations (HTTP externo, con *connection* para credenciales).

| Mecanismo | Targets |
|---|---|
| **Resource-based policy** en el target con `Principal: events.amazonaws.com` | Lambda, SNS, SQS, CloudWatch Logs |
| **IAM role** que EventBridge asume | Kinesis, Step Functions, ECS, SSM, CodeBuild, CodePipeline, Batch, buses de otra cuenta, API destinations |

Causa habitual de "la regla coincide pero no llega nada": con la consola se crea la policy automáticamente; con CLI, API o CloudFormation, no. En una cola SQS cifrada con KMS además hace falta que la **key policy** autorice a `events.amazonaws.com`.

```yaml
# Regla -> Lambda con el permiso, retry policy y DLQ explícitos
StopRule:
  Type: AWS::Events::Rule
  Properties:
    EventPattern:
      source: [aws.ec2]
      detail-type: ["EC2 Instance State-change Notification"]
      detail:
        state: [stopped]
    Targets:
      - Id: handler
        Arn: !GetAtt HandlerFunction.Arn
        RetryPolicy:
          MaximumRetryAttempts: 10
          MaximumEventAgeInSeconds: 3600
        DeadLetterConfig:
          Arn: !GetAtt RuleDlq.Arn

AllowEvents:
  Type: AWS::Lambda::Permission
  Properties:
    FunctionName: !Ref HandlerFunction
    Action: lambda:InvokeFunction
    Principal: events.amazonaws.com
    SourceArn: !GetAtt StopRule.Arn

RuleDlq:
  Type: AWS::SQS::Queue
  Properties:
    MessageRetentionPeriod: 1209600   # 14 días

RuleDlqPolicy:
  Type: AWS::SQS::QueuePolicy
  Properties:
    Queues: [!Ref RuleDlq]
    PolicyDocument:
      Statement:
        - Effect: Allow
          Principal: { Service: events.amazonaws.com }
          Action: sqs:SendMessage
          Resource: !GetAtt RuleDlq.Arn
          Condition:
            ArnEquals: { "aws:SourceArn": !GetAtt StopRule.Arn }
```

### 2.7 Reintentos y DLQ

- Por defecto, EventBridge reintenta durante **24 horas y hasta 185 veces**, con backoff exponencial y jitter.
- Agotados los intentos, el evento **se descarta** si no hay DLQ.
- Los errores no recuperables (sin permisos, target borrado, dirección inválida) **no se reintentan**: van directos al DLQ, o se pierden.
- El DLQ es **por target**, debe ser una cola SQS **standard** (no FIFO) y estar en la **misma Region** que la regla. Puede estar en otra cuenta si se añade la policy.
- El mensaje incluye atributos como `RULE_ARN`, `TARGET_ARN`, `ERROR_CODE` y `RETRY_ATTEMPTS`.
- Métricas para alarmas: `FailedInvocations`, `InvocationsSentToDlq`, `InvocationsFailedToBeSentToDlq`, `ThrottledRules`. La documentación alterna las grafías `Dlq` y `DLQ`: copia el nombre exacto desde la consola al crear la alarma.

**Matiz con Lambda.** EventBridge invoca Lambda de forma asíncrona. Si Lambda acepta el evento, para EventBridge la entrega fue un éxito. Si luego tu código falla, el DLQ de la regla **no** recibe nada: debes configurar el on-failure destination o el DLQ **de la función**. Una arquitectura robusta tiene los dos, o pone una cola SQS entre la regla y la función.

### 2.8 Archive y replay

- Un **archive** guarda eventos de un único bus, con filtro por patrón y retención configurable. Por defecto, retención indefinida.
- Un **replay** reenvía los eventos de un intervalo de tiempo **al mismo bus de origen**, a todas las reglas o a las que elijas.
- Los eventos reproducidos llevan el campo `replay-name`. El archive usa una regla gestionada que los excluye para no archivarlos dos veces.
- AWS recomienda esperar unos 10 minutos antes de reproducir eventos recientes, porque la llegada al archive no es inmediata.
- El replay no garantiza el orden original y puede volver a ejecutar efectos secundarios: los consumidores deben ser idempotentes. Puedes excluir reglas concretas con `"replay-name": [{"exists": false}]`.

Diferencia que preguntan: el **DLQ** recupera eventos cuya *entrega* falló. El **archive** recupera eventos que se entregaron bien pero se procesaron mal por un bug, o alimenta un consumidor nuevo con historia.

### 2.9 Schema registry

Guarda esquemas de eventos de AWS (registro `aws.events`), los descubiertos en un bus (schema discovery) y los tuyos. Genera *code bindings* para Java, Python, TypeScript y Go. Resuelve "los equipos no saben qué formato tienen los eventos". No valida ni bloquea eventos en `PutEvents` en el modelo Classic.

### 2.10 EventBridge Pipes

Un pipe es una integración **punto a punto**: una fuente, filtro opcional, enriquecimiento opcional, un target.

```mermaid
flowchart TB
  A["<b>Fuente</b> (poll)<br/>SQS, Kinesis, DynamoDB Streams,<br/>MSK / Kafka / MQ"] --> B["<b>Filtro</b>"] --> C["<b>Enriquecimiento</b><br/>Lambda, Step Functions (Express),<br/>API Gateway, API destination"] --> D["<b>Transformación</b>"] --> E["<b>Target</b><br/>Step Functions, SQS, EventBridge bus,<br/>Lambda, ECS, Kinesis, etc."]:::key
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- Fuentes: SQS, Kinesis, DynamoDB Streams, Amazon MQ, Amazon MSK y Apache Kafka autogestionado. **No** acepta un event bus como fuente; el bus puede ser target.
- Mantiene el orden si la fuente lo ofrece.
- Solo se cobran los eventos que pasan el filtro.
- El tamaño de batch no puede superar lo que admite el target (por ejemplo, 10 si el target es SQS).

Cuándo elegirlo: "se usa una Lambda solo para leer de DynamoDB Streams, filtrar y mandar a Step Functions; hay que eliminar código propio". Eso es un pipe.

### 2.11 EventBridge Scheduler

| Criterio | Regla programada | EventBridge Scheduler |
|---|---|---|
| Expresiones | `rate`, `cron` | `rate`, `cron` y **one-time** (`at()`) |
| Zona horaria y DST | UTC | Configurable |
| Escala | Cuota de reglas por bus | Millones de schedules |
| Targets | Los de EventBridge, hasta 5 | Uno por schedule; targets con plantilla o *universal target* (miles de API) |
| Ventana flexible | No | Sí, para repartir carga |
| Reintentos y DLQ | Por target | Por schedule (hasta 24 h y 185 reintentos; DLQ SQS standard) |

Ejemplo: recordar algo a cada usuario a una hora concreta, con autoborrado:

```bash
aws scheduler create-schedule --name remind-o-123 \
  --schedule-expression "at(2027-01-15T09:00:00)" \
  --schedule-expression-timezone "Europe/Madrid" \
  --flexible-time-window '{"Mode":"FLEXIBLE","MaximumWindowInMinutes":10}' \
  --action-after-completion DELETE \
  --target '{
    "Arn":"arn:aws:lambda:eu-west-1:111122223333:function:remind",
    "RoleArn":"arn:aws:iam::111122223333:role/scheduler-invoke",
    "Input":"{\"orderId\":\"o-123\"}",
    "RetryPolicy":{"MaximumRetryAttempts":5,"MaximumEventAgeInSeconds":3600},
    "DeadLetterConfig":{"Arn":"arn:aws:sqs:eu-west-1:111122223333:scheduler-dlq"}
  }'
```

Scheduler siempre usa un IAM role con trust a `scheduler.amazonaws.com`.

### 2.12 Global endpoints

Dan failover automático de la **ingesta** entre dos Regions:

- Endpoint gestionado que enruta al bus primario o al secundario según un **Route 53 health check**.
- El health check suele vigilar una alarma de CloudWatch sobre `IngestionToInvocationStartLatency` (umbral recomendado: más de 30 s durante 5 minutos).
- Requisito: un bus **propio (Classic) con el mismo nombre y en la misma cuenta** en ambas Regions, y reglas equivalentes en las dos.
- **Event replication** (opcional, recomendada) envía los eventos a las dos Regions con reglas gestionadas. Hace falta para que el retorno a la primaria sea automático, y obliga a que los consumidores sean idempotentes.
- Solo cubre eventos propios publicados con `PutEvents` usando el endpoint ID. No cubre los eventos de servicios de AWS.
- El SDK necesita soporte de SigV4A (en boto3, el extra `crt`).

### 2.13 Cross-account y cross-Region

Patrón central: cada cuenta miembro reenvía a un bus de la cuenta de operaciones o de seguridad.

```mermaid
flowchart LR
  A["Cuenta A<br/>default bus"] -->|"regla"| X
  B["Cuenta B<br/>default bus"] -->|"regla"| X
  C["Cuenta C<br/>default bus"] -->|"regla"| X
  X["Cuenta central<br/>security-bus"]:::key -->|"reglas"| Y["SNS, Lambda,<br/>SIEM"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

**1. Policy del bus receptor**, abierta a toda la organización:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowOrgPutEvents",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "events:PutEvents",
    "Resource": "arn:aws:events:us-east-1:111122223333:event-bus/security-bus",
    "Condition": { "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" } }
  }]
}
```

**2. Regla en cada cuenta emisora**, desplegada con StackSets y auto-deployment, con un role que permita `events:PutEvents` sobre el bus destino.

**3. Regla en la cuenta receptora**. El campo `account` del evento conserva la cuenta de origen, así que puedes filtrar por él.

Puntos finos:

- No hay reenvío a una tercera cuenta: el evento recibido de otra cuenta no se puede volver a mandar a otra más (en el DLQ aparece `THIRD_ACCOUNT_HOP_DETECTED`, y para Regions `THIRD_REGION_HOP_DETECTED`).
- Cross-Region: el target es un **event bus** de la otra Region. No puedes poner una Lambda de otra Region como target directo.
- Cross-account directo, sin bus intermedio: desde finales de 2024 una regla puede apuntar a SQS, SNS, Lambda, Kinesis o API Gateway de **otra cuenta en la misma Region**, con execution role en origen y resource policy en destino. Antes era obligatorio el bus a bus, y muchos materiales aún lo dicen.
- Se cobra a la cuenta emisora.
- Los eventos de solo lectura necesitan el estado `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS` en **las dos** reglas, la que reenvía y la que recibe.

## 3. CloudTrail como fuente de eventos

### 3.1 Evento de servicio frente a "AWS API Call via CloudTrail"

| Aspecto | Evento directo del servicio | AWS API Call via CloudTrail |
|---|---|---|
| Ejemplo | `EC2 Instance State-change Notification` | `RunInstances`, `CreateBucket`, `PutBucketPolicy` |
| Qué describe | Un **cambio de estado** ocurrido | Una **llamada a la API**, con éxito o no |
| Requiere trail | No | **Sí**, un trail con logging activo |
| Incluye quién lo hizo | Normalmente no | Sí: `userIdentity`, `sourceIPAddress`, `userAgent` |
| Cobertura | Lo que el servicio decida emitir | Casi cualquier API |

Usa el evento directo cuando exista. Usa CloudTrail cuando el servicio no emita el evento o cuando necesites saber **quién**.

### 3.2 Requisitos y límites

- Sin un trail activo, las reglas con estos `detail-type` no reciben nada. El Event history de 90 días no basta.
- **Management events de escritura**: funcionan con la regla en `ENABLED`.
- **Management events de lectura**: el trail debe registrar `ReadOnly` o `All`, y la regla debe estar en `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS`.
- **Data events** (`GetObject`, `PutObject`, `Invoke` de Lambda, operaciones de item de DynamoDB): el trail debe tener event selectors para ellos. Tienen coste por evento. La regla en `ENABLED` es suficiente.
- **Network activity events** (llamadas a través de VPC endpoints): también exigen selectores específicos.
- Todos llegan **solo al default bus**.
- Servicios globales como IAM, STS global y CloudFront emiten sus eventos en **us-east-1**. Una regla para `CreateAccessKey` creada en `eu-west-1` no dispara nunca.
- Otros `detail-type`: `AWS Console Signin via CloudTrail` (así lo escribe la guía actual; mucho material usa `Sign In`, y por eso el ejemplo de abajo incluye las dos formas), `AWS Service Event via CloudTrail`, `AWS Insight via CloudTrail`.
- La latencia es cercana al tiempo real pero no instantánea.

Alerta por uso del usuario root:

```json
{
  "detail-type": ["AWS API Call via CloudTrail", "AWS Console Signin via CloudTrail", "AWS Console Sign In via CloudTrail"],
  "detail": { "userIdentity": { "type": ["Root"] } }
}
```

Alternativa clásica: CloudTrail a CloudWatch Logs, metric filter, alarma y SNS. Elige esa ruta cuando el requisito es **contar** ("más de 5 inicios de sesión fallidos en 5 minutos"), porque EventBridge evalúa evento a evento y no agrega.

> **Estado actual.** CloudTrail Lake está en modo mantenimiento y no admite clientes nuevos desde 2026. Para analizar trails con SQL, la opción por defecto es S3 con Athena.

## 4. AWS Health

### 4.1 Qué es

AWS Health informa de eventos del lado de AWS que te afectan. Tiene dos vistas en el **AWS Health Dashboard**:

- **Service health**: estado público de todos los servicios. No requiere iniciar sesión.
- **Your account health**: eventos específicos de tu cuenta y recursos, notificaciones y cambios programados (antes "Personal Health Dashboard").

Categorías (`eventTypeCategory`): `issue`, `scheduledChange`, `accountNotification` e `investigation`. Alcance (`eventScopeCode`): `PUBLIC` o `ACCOUNT_SPECIFIC`.

### 4.2 Qué exige plan de soporte y qué no

| Función | Plan de pago |
|---|---|
| Dashboard | No |
| Eventos de Health en EventBridge | No |
| Activar organizational view desde la consola | No |
| **AWS Health API** (`DescribeEvents`, `DescribeAffectedEntities`, etc.) | **Sí**. Sin él: `SubscriptionRequiredException` |

La documentación antigua y el examen hablan de Business, Enterprise On-Ramp y Enterprise. La documentación actual de la API nombra **Business Support+, Enterprise Support y Unified Operations**. Ante la pregunta "la empresa tiene plan Basic o Developer y quiere automatizar avisos de Health", la respuesta es EventBridge, no la API.

### 4.3 Organizational view

- Agrega los eventos de todas las cuentas de la organización. Requiere **all features** en AWS Organizations y se activa desde la **management account**.
- Admite hasta **5 delegated administrators** (`health.amazonaws.com`), que es la práctica recomendada para no trabajar en la management account.
- Con la vista activada, la management account o la cuenta delegada recibe en **EventBridge** un feed con los eventos de Health de todas las cuentas. No hace falta desplegar reglas en cada miembro.
- Retención de 90 días. Para más tiempo, exporta por EventBridge a S3.

```bash
aws health enable-health-service-access-for-organization
aws organizations register-delegated-administrator \
  --account-id 111122223333 --service-principal health.amazonaws.com
```

### 4.4 Eventos de Health en EventBridge y Regions

- El `source` debe ser exactamente `"aws.health"`. Un patrón con comodín en `source` no funciona.
- Los eventos llegan a la **Region afectada**, y por eso clásicamente se crea una regla por Region.
- Hay una Region de respaldo: **us-west-2** para todas las demás, y **us-east-1** para us-west-2. Cada evento de cuenta se envía a la Region afectada y a la de respaldo.
- Atajo: una única regla en **us-west-2** recibe los eventos **específicos de cuenta** de todas las Regions estándar. No recibe así los públicos.
- Los eventos **públicos** solo llegan a la Region de respaldo si existe también una regla válida en la Region afectada.
- Los eventos **globales** (IAM, por ejemplo) requieren una regla en **us-east-1**.
- Si usas dos Regions por alta disponibilidad, deduplica con `communicationId` y `eventArn`. Si no quieres duplicados, filtra `detail.backupEvent`.

### 4.5 Casos típicos

**Retiro de una instancia EC2.** AWS detecta un fallo irreparable del hardware y programa el retiro. En instancias con raíz en EBS basta **stop y start** (no reboot): la instancia arranca en otro host.

```json
{
  "source": ["aws.health"],
  "detail-type": ["AWS Health Event"],
  "detail": {
    "service": ["EC2"],
    "eventTypeCategory": ["scheduledChange"],
    "eventTypeCode": ["AWS_EC2_PERSISTENT_INSTANCE_RETIREMENT_SCHEDULED"]
  }
}
```

Target: SSM Automation con `AWS-RestartEC2Instance` y un input transformer que pasa el ID de la instancia. Para instancias con raíz en instance store el código es `AWS_EC2_INSTANCE_RETIREMENT_SCHEDULED` y no vale stop/start: hay que lanzar un reemplazo. Si la instancia está en un ASG, lo más limpio es terminarla y dejar que el grupo la sustituya.

**Clave de acceso expuesta.** Si AWS encuentra una clave tuya en un repositorio público, emite `AWS_RISK_CREDENTIALS_EXPOSED` con `service: RISK`, puede adjuntar una policy de cuarentena al usuario (`AWSCompromisedKeyQuarantineV2` o `V3`) y abre un caso de soporte. El patrón clásico es EventBridge a Step Functions: desactivar o borrar la clave, resumir la actividad con CloudTrail y avisar a seguridad.

**AWS Health Aware (AHA).** Solución de código abierto de AWS que distribuye alertas de Health a Slack, Teams, email o EventBridge, también a nivel de organización. Usa la Health API, por lo que exige plan de soporte adecuado. Con las opciones nativas actuales (EventBridge organizativo y chat) suele sobrar, y el examen premia lo nativo con menor esfuerzo.

## 5. Amazon S3 Event Notifications

- Destinos: **SNS, SQS, Lambda y EventBridge**.
- SQS debe ser **standard**. Para una cola FIFO, pasa por EventBridge.
- Entrega at-least-once y sin orden garantizado. El campo `sequencer` permite ordenar eventos **de la misma clave**.
- Filtros solo por prefijo y sufijo literales. Dos configuraciones con el mismo tipo de evento no pueden tener prefijos o sufijos solapados (`Configuration is ambiguously defined`). Para enviar el mismo evento a varios destinos: SNS con fan-out o EventBridge.
- Riesgo de bucle: si la Lambda escribe en el mismo bucket y prefijo que la dispara. Usa otro bucket o filtra por prefijo.
- El bucket y el destino deben estar en la misma Region (sin verificar para casos especiales).

| Necesidad | S3 Event Notifications directas | S3 a EventBridge |
|---|---|---|
| Un destino sencillo, mínima latencia y coste | Sí | Posible |
| Filtrar por tamaño, metadatos, wildcards | No | **Sí** |
| Varios destinos por evento | Con SNS | **Sí** |
| Archive y replay | No | **Sí** |
| Step Functions, SQS FIFO y otros targets | No | **Sí** |
| Otra cuenta o Region | Limitado | Sí, bus a bus |

```yaml
UploadsBucket:
  Type: AWS::S3::Bucket
  Properties:
    NotificationConfiguration:
      EventBridgeConfiguration:
        EventBridgeEnabled: true     # envía todos los eventos del bucket al default bus
```

```json
{
  "source": ["aws.s3"],
  "detail-type": ["Object Created"],
  "detail": {
    "bucket": { "name": ["uploads-111122223333"] },
    "object": {
      "key": [{ "wildcard": "incoming/*/report-*.csv" }],
      "size": [{ "numeric": [">", 0] }]
    }
  }
}
```

A diferencia de `PutObject` vía CloudTrail, esto **no necesita** un trail con data events.

Policy para que S3 publique en una cola:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "s3.amazonaws.com" },
    "Action": "sqs:SendMessage",
    "Resource": "arn:aws:sqs:us-east-1:111122223333:uploads-queue",
    "Condition": {
      "ArnLike": { "aws:SourceArn": "arn:aws:s3:::uploads-111122223333" },
      "StringEquals": { "aws:SourceAccount": "111122223333" }
    }
  }]
}
```

Error típico al guardar la configuración: `Unable to validate the following destination configurations`. Causas: falta esta policy, o la cola o el topic están cifrados con una key cuya policy no autoriza a `s3.amazonaws.com`. La AWS managed key `aws/sqs` no sirve porque su policy no se puede editar.

## 6. Amazon SNS

### 6.1 Modelo

Pub/sub con push: un mensaje, muchos suscriptores. Protocolos: SQS, Lambda, HTTP/S, email, SMS, push móvil y Amazon Data Firehose. No persiste mensajes: si no hay suscriptor, el mensaje se pierde.

| Aspecto | Standard | FIFO |
|---|---|---|
| Orden | Best effort | Estricto por `MessageGroupId` |
| Duplicados | Posibles | Deduplicación de 5 minutos por `MessageDeduplicationId` o por contenido |
| Suscriptores | Todos | Colas SQS (FIFO y standard) |
| Archive y replay | No nativo; se usa Firehose a S3 | Sí, hasta 365 días |
| Suscripciones por topic | 12,5 millones | 100 |

El tamaño por defecto es de 256 KiB y se puede subir hasta 1 MiB con el atributo `MaximumMessageSize` del topic.

### 6.2 Filtering

Una **subscription filter policy** hace que cada suscriptor reciba solo lo que le interesa, sin código. `FilterPolicyScope` decide dónde mira:

- `MessageAttributes` (por defecto).
- `MessageBody`: el cuerpo JSON. Es el que necesitas cuando el productor es S3, EventBridge u otro servicio de AWS, porque no ponen atributos.

```yaml
RefundsSubscription:
  Type: AWS::SNS::Subscription
  Properties:
    TopicArn: !Ref OrdersTopic
    Protocol: sqs
    Endpoint: !GetAtt RefundsQueue.Arn
    RawMessageDelivery: true
    FilterPolicyScope: MessageBody
    FilterPolicy:
      type: [refund]
      amount: [{ numeric: [">", 100] }]
    RedrivePolicy:
      deadLetterTargetArn: !GetAtt RefundsSnsDlq.Arn
```

Los cambios en una filter policy pueden tardar hasta 15 minutos en aplicarse. Un cambio que "no funciona" justo después de desplegar suele ser esto.

### 6.3 Raw message delivery

Sin raw, SNS envuelve el mensaje en un JSON con `Type`, `MessageId`, `Message`, etc., y el consumidor tiene que extraer `Message`. Con raw, SQS, HTTP/S y Firehose reciben el cuerpo tal cual. Con raw hacia SQS, un mensaje con más de 100 atributos se descarta como error de cliente (el límite clásico era 10).

### 6.4 Reintentos y DLQ

| Destino | Reintentos ante error del servidor |
|---|---|
| SQS, Lambda, Firehose (gestionados por AWS) | 100.015 intentos en 23 días |
| Email, SMS, push móvil | 50 intentos en unas 6 horas |
| HTTP/S | Policy configurable (por topic o suscripción) |

- Los errores del **lado del cliente** (endpoint borrado, permisos retirados) **no se reintentan**.
- El DLQ se configura en la **suscripción**, no en el topic. Es una cola SQS de la misma cuenta y Region que la suscripción. Las suscripciones de un topic FIFO usan un DLQ FIFO, y las de un topic standard, un DLQ standard.
- La cola necesita una policy que permita `sqs:SendMessage` a `sns.amazonaws.com`.

### 6.5 Cross-account y cifrado

Para que una cola de la cuenta B se suscriba a un topic de la cuenta A:

1. El topic de A permite `sns:Subscribe` a la cuenta B.
2. La cola de B permite `sqs:SendMessage` al service principal `sns.amazonaws.com` con `aws:SourceArn` igual al topic.
3. La suscripción la crea preferiblemente la cuenta dueña de la cola, y así no hay que confirmarla.

**Cifrado.** Dos piezas que se confunden:

- Topic cifrado: quien publica necesita `kms:GenerateDataKey*` y `kms:Decrypt` sobre la key del topic. Si publica un **servicio** (CloudWatch alarms, EventBridge, S3), la key debe ser **customer managed** y su policy debe autorizar al service principal.
- Cola cifrada suscrita: la key policy de la cola debe autorizar a `sns.amazonaws.com`.

Escenario clásico: "la alarma pasa a ALARM pero no llega ninguna notificación desde que se cifró el topic con `alias/aws/sns`". Solución: customer managed key con permisos para `cloudwatch.amazonaws.com`.

```json
{
  "Sid": "AllowServicesToUseKey",
  "Effect": "Allow",
  "Principal": { "Service": ["cloudwatch.amazonaws.com", "events.amazonaws.com"] },
  "Action": ["kms:GenerateDataKey*", "kms:Decrypt"],
  "Resource": "*"
}
```

## 7. Amazon SQS

### 7.1 Standard y FIFO

| Aspecto | Standard | FIFO |
|---|---|---|
| Entrega | At-least-once | Sin duplicados dentro de la ventana de deduplicación (5 min) |
| Orden | Best effort | Estricto por `MessageGroupId` |
| Throughput | Prácticamente ilimitado | 300 operaciones/s por API, 3.000 mensajes/s con batch; mucho más con high throughput |
| Nombre | Libre | Termina en `.fifo` |
| Conversión | No se puede convertir una en otra: se crea una nueva | |

En FIFO, el paralelismo lo da el número de message groups. Un solo `MessageGroupId` equivale a procesar en serie, y un mensaje fallido bloquea a su grupo.

### 7.2 Parámetros

| Parámetro | Valor por defecto | Rango | Para qué |
|---|---|---|---|
| `VisibilityTimeout` | 30 s | 0 s a 12 h | Tiempo que el mensaje queda oculto tras leerlo |
| `MessageRetentionPeriod` | 4 días | 60 s a 14 días | Vida del mensaje |
| `ReceiveMessageWaitTimeSeconds` | 0 | 0 a 20 s | Mayor que 0 activa **long polling** |
| `DelaySeconds` | 0 | 0 a 15 min | Retraso inicial |
| Tamaño | 1 MiB | | Antes 256 KB. Para más, claim check con S3 |

**Visibility timeout.** Si el consumidor tarda más, otro consumidor recibe el mismo mensaje: aparecen duplicados. Soluciones: subir el timeout o ampliarlo durante el proceso con `ChangeMessageVisibility` (heartbeat). Un valor excesivo retrasa el reintento tras un fallo.

**Long polling.** Reduce respuestas vacías y coste. Es la respuesta a "muchas llamadas `ReceiveMessage` vacías".

### 7.3 DLQ y redrive

- Se define con `RedrivePolicy` en la cola de origen: `deadLetterTargetArn` y `maxReceiveCount`.
- El DLQ debe ser del mismo tipo que la cola (FIFO con FIFO), y en la misma cuenta y Region.
- En colas standard, al mover un mensaje al DLQ **se conserva la fecha de encolado original**. Por eso la retención del DLQ debe ser **mayor** que la de origen; usa 14 días.
- `RedriveAllowPolicy` en el DLQ limita qué colas pueden usarlo.
- **DLQ redrive** (`StartMessageMoveTask`) devuelve mensajes al origen o a otra cola, con velocidad configurable. No vale para DLQ de SNS o de Lambda, solo de colas SQS.
- `maxReceiveCount: 1` es una trampa: cualquier fallo transitorio manda el mensaje al DLQ. Con Lambda se recomienda 5 o más.

Alarmas: `ApproximateNumberOfMessagesVisible` mayor que 0 en el DLQ y `ApproximateAgeOfOldestMessage` en la cola principal.

### 7.4 Escalar consumidores en ASG o ECS

`ApproximateNumberOfMessagesVisible` a secas no es buena métrica para target tracking, porque no guarda relación con el tamaño de la flota. Se usa **backlog por instancia**: mensajes visibles dividido entre instancias en servicio, publicada como métrica propia o calculada con metric math, con un objetivo derivado de la latencia aceptable.

### 7.5 Cifrado y permisos

- SSE-SQS: gestionado por SQS, sin configurar permisos.
- SSE-KMS: el productor necesita `kms:GenerateDataKey` y `kms:Decrypt`; el consumidor, `kms:Decrypt`.
- Si el productor es un servicio (S3, SNS, EventBridge), hace falta customer managed key con el service principal en la key policy.

```mermaid
flowchart LR
  S["S3, SNS o<br/>EventBridge"] --> Q[["Cola SQS<br/>con SSE-KMS"]]:::key
  P1["<b>Queue policy</b><br/>permite sqs:SendMessage<br/>al servicio"] -.->|"requisito 1"| Q
  P2["<b>Key policy</b><br/>permite kms:GenerateDataKey<br/>y kms:Decrypt al servicio"] -.->|"requisito 2"| Q
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Si falta cualquiera de las dos, el mensaje no llega y la cola queda vacía, sin error visible en ella.

## 8. Kinesis Data Streams y la comparación con el resto

### 8.1 Lo esencial de Kinesis

- El stream se divide en **shards**. Cada shard admite 1 MB/s o 1.000 registros/s de escritura y 2 MB/s de lectura **compartida** entre consumidores clásicos.
- **Enhanced fan-out**: 2 MB/s por shard **para cada** consumidor registrado, por push. Se usa cuando varios consumidores compiten o piden latencia baja.
- La **partition key** decide el shard. Una clave poco variada crea un *hot shard* y aparece `ProvisionedThroughputExceededException` aunque el total del stream esté por debajo del límite.
- Retención: 24 horas por defecto, hasta 365 días. Leer no borra: cada consumidor lleva su posición y puede releer.
- Modos: **provisioned** (gestionas shards con split y merge) y **on-demand** (escala solo).
- El tamaño máximo de registro ha pasado de 1 MB a 10 MiB.

Métricas: `GetRecords.IteratorAgeMilliseconds` (el consumidor se retrasa), `WriteProvisionedThroughputExceeded`, `ReadProvisionedThroughputExceeded`.

**Amazon Data Firehose** no es lo mismo: es entrega gestionada a S3, Redshift, OpenSearch, Splunk u HTTP, con buffer, transformación opcional con Lambda y sin replay. "Cargar en S3 casi en tiempo real sin administrar consumidores" es Firehose.

### 8.2 Tabla de decisión

| Criterio | SQS | SNS | EventBridge | Kinesis Data Streams | Amazon MSK |
|---|---|---|---|---|---|
| Modelo | Cola, pull | Pub/sub, push | Bus con reglas, push | Stream, pull (push con EFO) | Kafka, pull |
| Consumidores por mensaje | Uno | Muchos | Muchos (por reglas) | Muchos, independientes | Muchos (consumer groups) |
| Persistencia | Hasta 14 días, se borra al consumir | No (FIFO: archive) | No (archive opcional) | 24 h a 365 días | Configurable |
| Replay | No (solo redrive de DLQ) | Solo FIFO | Con archive | **Sí** | **Sí** |
| Orden | FIFO por grupo | FIFO por grupo | No (default y Classic) | Por shard | Por partición |
| Filtrado | No en la cola (sí en el ESM de Lambda) | Por suscripción | **El más rico** | En el ESM de Lambda | En el consumidor |
| Fuentes AWS y SaaS nativas | Pocas | Algunas | **Más de 200 y SaaS** | Pocas | No |
| Latencia | Baja | Muy baja | Baja, mayor que SNS | Baja | Muy baja |
| Úsalo para | Desacoplar y absorber picos | Fan-out simple y masivo, avisos a personas | Eventos de AWS, enrutado por contenido, cross-account | Telemetría, logs, clickstream, orden y varios lectores | Aplicaciones ya hechas en Kafka |

Palabras del enunciado que inclinan la balanza:

| El escenario dice | Elige | Por qué no la alternativa |
|---|---|---|
| "Each message processed by one worker, absorb spikes" | SQS | SNS no guarda; Kinesis exige gestionar posiciones |
| "Several applications must read the same data independently and replay it" | Kinesis | SQS borra el mensaje al consumirlo |
| "React to AWS service state changes" | EventBridge | SNS no recibe la mayoría de eventos |
| "Millions of subscribers" o "SMS and email" | SNS | EventBridge no notifica a personas directamente |
| "Existing Kafka clients, minimal code change" | MSK | Kinesis tiene otra API |
| "Strict ordering per customer, exactly-once processing" | SQS FIFO con `MessageGroupId` = customer | Standard no ordena |
| "Third-party SaaS events, no polling" | EventBridge partner bus | Un webhook propio es más trabajo |
| "Load into S3 with no code" | Firehose | Kinesis necesita consumidor |

## 9. Lambda como consumidor

### 9.1 Los tres modelos

| Modelo | Quién invoca | Fuentes | Reintentos | Dónde va lo que falla |
|---|---|---|---|---|
| **Síncrono** | El cliente espera la respuesta | API Gateway, ALB, Function URL, Step Functions, Cognito | Los hace el cliente | Error al cliente |
| **Asíncrono** | Lambda encola internamente | S3, SNS, EventBridge | 2 reintentos por defecto; edad máxima del evento 6 h | DLQ o on-failure destination **de la función** |
| **Polling (event source mapping, ESM)** | Lambda lee por ti e invoca en síncrono | SQS, Kinesis, DynamoDB Streams, MSK, Kafka, MQ, DocumentDB | Según la fuente | SQS: DLQ **de la cola**. Streams: on-failure destination **del ESM** |

Permisos: en push (síncrono y asíncrono) la función necesita una **resource-based policy** para el invocador. En polling es el **execution role** quien necesita permisos de lectura sobre la fuente (por ejemplo `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes`).

### 9.2 Invocación asíncrona

- `MaximumRetryAttempts`: 0 a 2. `MaximumEventAgeInSeconds`: 60 a 21.600.
- Con throttling (429) o errores del sistema, Lambda devuelve el evento a su cola interna y reintenta hasta que caduca.
- **Destinations**: `OnSuccess` y `OnFailure` a SQS, SNS, Lambda o EventBridge (y S3 solo para fallos). Incluyen contexto de petición y respuesta, y por eso AWS los recomienda frente al DLQ clásico, que solo guarda el evento.

### 9.3 SQS a Lambda

- Visibility timeout de la cola: **al menos 6 veces** el timeout de la función, más la batch window.
- Por defecto, si la función falla, **todo el batch** vuelve a la cola, incluidos los mensajes ya procesados. Con `ReportBatchItemFailures` devuelves solo los fallidos:

```python
def handler(event, context):
    failures = []
    for record in event["Records"]:
        try:
            process(record["body"])          # debe ser idempotente
        except Exception:
            failures.append({"itemIdentifier": record["messageId"]})
    return {"batchItemFailures": failures}
```

```yaml
Mapping:
  Type: AWS::Lambda::EventSourceMapping
  Properties:
    EventSourceArn: !GetAtt OrdersQueue.Arn
    FunctionName: !Ref WorkerFunction
    BatchSize: 10
    FunctionResponseTypes: [ReportBatchItemFailures]
    ScalingConfig:
      MaximumConcurrency: 20      # protege la base de datos de destino
```

- En **FIFO**, para no romper el orden, deja de procesar tras el primer fallo y devuelve ese mensaje y todos los siguientes.
- Una lista vacía significa éxito total. Si la función lanza una excepción, falla el batch entero.
- **`MaximumConcurrency` en el ESM frente a reserved concurrency.** Con reserved concurrency baja, el poller sigue leyendo, recibe throttles, los mensajes acumulan recepciones y acaban en el DLQ sin haberse procesado nunca. `MaximumConcurrency` limita sin leer de más. Es la respuesta correcta para "limitar las conexiones a la base de datos sin mandar mensajes al DLQ".

### 9.4 Kinesis y DynamoDB Streams a Lambda

Por defecto, un registro que falla ("poison pill") **bloquea su shard**: Lambda reintenta el batch hasta que el registro caduca. Mientras tanto crece `IteratorAge`. Controles del ESM:

| Parámetro | Efecto |
|---|---|
| `BisectBatchOnFunctionError` | Divide el batch en dos para aislar el registro malo |
| `MaximumRetryAttempts` | Por defecto -1 (sin límite) |
| `MaximumRecordAgeInSeconds` | Por defecto -1 (sin límite); descarta registros viejos |
| `DestinationConfig.OnFailure` | SQS o SNS reciben **metadatos** (shard y sequence numbers), no el registro. S3 guarda también el registro |
| `ParallelizationFactor` | 1 a 10 batches simultáneos por shard; mantiene el orden por partition key |
| `FunctionResponseTypes: ReportBatchItemFailures` | Reintenta desde el primer registro fallido |
| `StartingPosition` | `TRIM_HORIZON`, `LATEST` o `AT_TIMESTAMP` (este último en Kinesis) |

Si el mensaje de error solo trae los números de secuencia, tienes hasta que caduque la retención del stream para recuperar los datos.

```bash
aws lambda update-event-source-mapping --uuid EXAMPLE-uuid \
  --bisect-batch-on-function-error \
  --maximum-retry-attempts 3 \
  --maximum-record-age-in-seconds 3600 \
  --parallelization-factor 5 \
  --destination-config '{"OnFailure":{"Destination":"arn:aws:sqs:us-east-1:111122223333:stream-failures"}}'
```

Si `IteratorAge` crece **sin errores**, el problema es capacidad: sube memoria de la función, batch size, `ParallelizationFactor` o el número de shards.

## 10. Step Functions en workflows de eventos

| Aspecto | Standard | Express |
|---|---|---|
| Duración máxima | 1 año | 5 minutos |
| Semántica | Exactly-once | At-least-once (asíncrono), at-most-once (síncrono) |
| Historial | En el servicio, 90 días | CloudWatch Logs, si lo activas |
| `.sync` y `.waitForTaskToken` | Sí | No |
| Cobro | Por transición | Por ejecuciones, duración y memoria |
| Uso | Remediación, aprobaciones, procesos largos | Alto volumen y corta duración |

El tipo no se puede cambiar después de crear la máquina.

- **`Retry` y `Catch`** por estado, con `IntervalSeconds`, `BackoffRate`, `MaxAttempts` y `JitterStrategy`. Sustituyen el código de reintentos dentro de la Lambda.
- **`.waitForTaskToken`**: pausa hasta que alguien llama a `SendTaskSuccess` o `SendTaskFailure`. Es el patrón de aprobación humana.
- **Redrive**: reanuda una ejecución Standard fallida desde el paso que falló, dentro de los 14 días siguientes, con la definición original.
- **Integraciones SDK**: llaman a casi cualquier API sin Lambda.

Workflow de respuesta a una clave expuesta:

```json
{
  "Comment": "Respuesta a AWS_RISK_CREDENTIALS_EXPOSED",
  "StartAt": "DeactivateKey",
  "States": {
    "DeactivateKey": {
      "Type": "Task",
      "Resource": "arn:aws:states:::lambda:invoke",
      "Parameters": {
        "FunctionName": "deactivate-access-key",
        "Payload": { "accessKeyId.$": "$.detail.affectedEntities[0].entityValue" }
      },
      "Retry": [{
        "ErrorEquals": ["Lambda.TooManyRequestsException", "Lambda.ServiceException"],
        "IntervalSeconds": 2, "MaxAttempts": 4, "BackoffRate": 2, "JitterStrategy": "FULL"
      }],
      "Catch": [{ "ErrorEquals": ["States.ALL"], "ResultPath": "$.error", "Next": "NotifyFailure" }],
      "ResultPath": "$.deactivation",
      "Next": "SummarizeActivity"
    },
    "SummarizeActivity": {
      "Type": "Task",
      "Resource": "arn:aws:states:::lambda:invoke",
      "Parameters": { "FunctionName": "cloudtrail-summary", "Payload.$": "$" },
      "ResultSelector": { "summary.$": "$.Payload" },
      "ResultPath": "$.activity",
      "Catch": [{ "ErrorEquals": ["States.ALL"], "ResultPath": "$.error", "Next": "NotifyFailure" }],
      "Next": "NotifySecurity"
    },
    "NotifySecurity": {
      "Type": "Task",
      "Resource": "arn:aws:states:::sns:publish",
      "Parameters": {
        "TopicArn": "arn:aws:sns:us-east-1:111122223333:security-alerts",
        "Message.$": "States.JsonToString($.activity)"
      },
      "End": true
    },
    "NotifyFailure": {
      "Type": "Task",
      "Resource": "arn:aws:states:::sns:publish",
      "Parameters": {
        "TopicArn": "arn:aws:sns:us-east-1:111122223333:security-alerts",
        "Message.$": "States.Format('Fallo en la respuesta automática: {}', States.JsonToString($.error))"
      },
      "Next": "Failed"
    },
    "Failed": { "Type": "Fail", "Error": "AutomatedResponseFailed" }
  }
}
```

**Coreografía frente a orquestación.** EventBridge y SNS coreografían: cada servicio reacciona por su cuenta, con bajo acoplamiento pero sin una vista única del proceso. Step Functions orquesta: hay estado central, compensaciones y visibilidad. Si el enunciado pide "track the status of each step", "roll back previous steps" o "human approval", es Step Functions.

## 11. Patrones

### 11.1 Fan-out

```mermaid
flowchart LR
  T["SNS orders"]:::key
  T --> A[["SQS inventario"]] --> A1["Lambda"]
  T --> B[["SQS facturación"]] --> B1["ECS"]
  T --> C[["SQS analítica"]] --> C1["Lambda"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Cada cola tiene su propia DLQ.

SNS con una SQS por consumidor aísla fallos y ritmos. Suscribir las Lambdas directamente al topic funciona, pero pierdes el buffer: ante un pico, hay throttling. Variante con EventBridge si necesitas filtrar por contenido, archive o cross-account.

### 11.2 Claim check

El payload grande se guarda en S3 y por el canal solo viaja la referencia (bucket, key y version ID). Las Extended Client Libraries de SQS y SNS lo automatizan. Cuida que la expiración del objeto en S3 sea posterior a la retención de la cola y del DLQ.

### 11.3 Saga

Transacción distribuida como una serie de pasos locales, cada uno con su **compensación**. Con Step Functions: `Catch` en cada estado que salta a la cadena de compensaciones en orden inverso (reembolsar, liberar stock, cancelar pedido). Las compensaciones también tienen que ser idempotentes y reintentables.

### 11.4 Idempotencia

Casi todas las entregas son at-least-once. Patrón con DynamoDB:

```python
import time, boto3
from botocore.exceptions import ClientError

table = boto3.client("dynamodb")

def already_processed(event_key: str) -> bool:
    try:
        table.put_item(
            TableName="idempotency",
            Item={"pk": {"S": event_key},
                  "ttl": {"N": str(int(time.time()) + 86400)}},
            ConditionExpression="attribute_not_exists(pk)",
        )
        return False
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return True
        raise
```

Limitación: si el proceso falla **después** de escribir la clave, el reintento la verá como procesada. Por eso las implementaciones serias guardan un estado `IN_PROGRESS` con caducidad y pasan a `COMPLETED` al terminar, como hace Powertools for AWS Lambda.

### 11.5 Dónde va cada DLQ

| Tramo | Dónde se configura | Tipo |
|---|---|---|
| Regla de EventBridge a target | En el target de la regla | SQS standard |
| Scheduler a target | En el schedule | SQS standard |
| SNS a suscriptor | En la suscripción | SQS |
| SQS a consumidor | En la cola (`RedrivePolicy`) | SQS del mismo tipo |
| Lambda asíncrona | En la función (DLQ o destination) | SQS o SNS; más opciones con destinations |
| Lambda con stream | En el ESM (`OnFailure`) | SQS, SNS o S3 |

### 11.6 Buffer delante de Lambda

"EventBridge invoca una Lambda que llama a una API externa con límite de peticiones; en picos se pierden eventos." Solución: EventBridge a SQS, y Lambda con `MaximumConcurrency` y DLQ en la cola.

## 12. Notificaciones en chat: Amazon Q Developer in chat applications

> **Estado actual.** AWS Chatbot se llama **Amazon Q Developer in chat applications** desde febrero de 2025. No cambian ni las API ni los permisos (`chatbot`). El examen puede usar cualquiera de los dos nombres.

- Integra Slack, Microsoft Teams y Amazon Chime. Recibe por **SNS**.
- Entiende CloudWatch alarms, eventos de servicios de AWS por EventBridge, AWS Health, Security Hub, GuardDuty, Budgets, CloudFormation y notificaciones de los servicios Code*.
- Un mensaje arbitrario publicado en SNS **no se muestra** (en los logs aparece "Event received is not supported"). Para mensajes propios se usa el esquema de *custom notifications*.
- Permite ejecutar comandos y runbooks desde el canal, dentro de los límites del **channel IAM role** y de las **guardrail policies**.
- Es la respuesta de menor esfuerzo frente a "escribir una Lambda que llame al webhook de Slack".

Con un topic cifrado, la key policy debe permitir al servicio que publica (`cloudwatch.amazonaws.com`, `events.amazonaws.com`), como en cualquier otro caso.

## 13. Tabla de decisión general

| Si el escenario dice | Elige | Y por qué no |
|---|---|---|
| Avisos de Health de toda la organización, mínimo esfuerzo | Organizational view con cuenta delegada y una regla de EventBridge | Health API con sondeo: plan de soporte y código. Reglas por cuenta: innecesarias |
| Reaccionar a una API que no emite evento propio | Regla sobre `AWS API Call via CloudTrail`, con trail | Config avisa del cambio de configuración, no de la llamada ni de quién |
| Contar errores en una ventana | Metric filter y alarma | EventBridge no agrega |
| Reprocesar eventos tras corregir un bug | Archive y replay | DLQ solo guarda entregas fallidas |
| No perder eventos cuando el target no está disponible | DLQ en el target de la regla, o SQS como target | Archive exige saber qué falló y reproducir manualmente |
| Mandar streams de DynamoDB a otro servicio sin código | EventBridge Pipes | Lambda es código que mantener |
| Millones de tareas a una hora concreta | EventBridge Scheduler | Reglas: cuota por bus |
| Failover de ingesta de eventos entre Regions | Global endpoint con event replication | Dos `PutEvents` en la app: más código |
| Centralizar eventos de seguridad | Bus central con policy por `aws:PrincipalOrgID` y reglas por StackSets | SNS cross-account por evento: más piezas |
| Procesar en orden por entidad y a gran volumen con varios lectores | Kinesis con partition key por entidad | SQS FIFO tiene un único consumidor lógico |

## 14. Trampas y distractores

1. **"Crear la regla para `CreateUser` en la Region principal."** IAM emite en us-east-1.
2. **"EventBridge capta todas las API sin configurar nada."** Hace falta un trail para los eventos `via CloudTrail`.
3. **"El DLQ de la regla recoge los errores de la Lambda."** Solo los de entrega. Los errores de código son de la función.
4. **"Usar una cola FIFO como DLQ de EventBridge."** Solo standard.
5. **"S3 Event Notifications a una cola FIFO."** No se admite de forma directa.
6. **"Cifrar con `aws/sqs` o `aws/sns` y recibir de S3, EventBridge o CloudWatch."** Necesitas customer managed key.
7. **"SQS para que tres aplicaciones lean el mismo mensaje."** Cada mensaje lo consume una. Fan-out o Kinesis.
8. **"Reserved concurrency para frenar el consumo de SQS."** Provoca throttles y DLQ. `MaximumConcurrency`.
9. **"Reboot para una instancia con retirement programado."** El reboot no cambia de host. Stop y start.
10. **"La Health API con plan Basic."** No está disponible. EventBridge sí.
11. **"Kinesis Data Streams a S3 sin código."** Es Firehose.
12. **"Cinco targets no bastan, pido aumento de cuota."** No es ampliable. Otra regla con el mismo patrón o SNS como target.
13. **"Un evento de otra cuenta puede reenviarse a una tercera."** No.
14. **"Express Workflow para esperar una aprobación."** Dura 5 minutos y no admite task tokens.

## 15. Troubleshooting de eventos

| Síntoma | Causa probable | Dónde mirar | Solución |
|---|---|---|---|
| La regla no dispara (`TriggeredRules` en 0) | Patrón incorrecto, bus o Region equivocados | `test-event-pattern`; regla temporal que envía todo `source` a CloudWatch Logs | Corregir mayúsculas, `detail-type`, arrays y Region |
| La regla `via CloudTrail` no dispara | No hay trail, o es evento de solo lectura, o data event sin selector | Configuración del trail y `State` de la regla | Trail activo, selector, estado `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS` |
| La regla coincide pero el target no recibe | Falta resource policy, role o key policy | `FailedInvocations`; mensaje del DLQ con `ERROR_CODE` | Añadir permiso |
| Lambda se invoca dos veces | At-least-once o dos reglas solapadas | Logs con el `id` del evento | Idempotencia |
| Bucle infinito de eventos | La acción de la regla genera el mismo evento | Métrica `Invocations` creciente | Excluir en el patrón el role de la automatización |
| Alarma en ALARM, sin email | Topic con `aws/sns` o suscripción sin confirmar | Historial de la alarma (`Failed to execute action`) | Customer managed key; confirmar suscripción |
| Mensajes procesados varias veces en SQS | Visibility timeout menor que el proceso | `ApproximateReceiveCount` | Subir timeout, heartbeat, idempotencia |
| Mensajes en el DLQ sin logs de la función | Throttling por reserved concurrency | Métrica `Throttles` | `MaximumConcurrency`, subir `maxReceiveCount` |
| Mensajes que desaparecen del DLQ | Retención igual a la de origen | Atributos de ambas colas | DLQ a 14 días |
| `IteratorAge` crece con errores | Registro envenenado | Logs de la función | Bisect, reintentos limitados, on-failure destination |
| `IteratorAge` crece sin errores | Falta de paralelismo | `Duration`, `ConcurrentExecutions` | `ParallelizationFactor`, shards, memoria |
| Escrituras con throttling y stream poco usado | Hot shard | Enhanced (shard-level) metrics | Partition key con más cardinalidad |
| Suscriptor SNS no recibe | Filter policy demasiado estricta o scope incorrecto | Métricas `NumberOfNotificationsFilteredOut*` | `FilterPolicyScope: MessageBody`; esperar hasta 15 min |
| El canal de Slack no muestra el mensaje | Formato no soportado | Logs de Amazon Q Developer in chat applications | Esquema de custom notifications |

## 16. Laboratorio opcional

**Objetivo:** ver un DLQ y un replay en acción. Coste muy bajo, dentro de lo habitual de una cuenta de pruebas, pero no nulo. Borra todo al terminar.

1. Crea un bus y un archive:

   ```bash
   aws events create-event-bus --name lab-bus
   aws events create-archive --archive-name lab-archive \
     --event-source-arn arn:aws:events:us-east-1:111122223333:event-bus/lab-bus \
     --retention-days 1
   ```

2. Crea las colas `lab-target` y `lab-dlq`. Añade la policy solo a `lab-dlq` para `events.amazonaws.com`, y deja `lab-target` **sin** policy.
3. Crea una regla con patrón `{"source": ["lab.app"]}`, target `lab-target` y `DeadLetterConfig` apuntando a `lab-dlq`.
4. Publica un evento con `put-events`. Comprueba que llega a `lab-dlq` y lee sus message attributes: el `ERROR_CODE` indica falta de permisos, y ha ido directo, sin 24 horas de reintentos.
5. Añade la policy a `lab-target` y publica otra vez. Ahora llega.
6. Espera unos 10 minutos e inicia un replay:

   ```bash
   aws events start-replay --replay-name lab-replay-1 \
     --event-source-arn arn:aws:events:us-east-1:111122223333:archive/lab-archive \
     --event-start-time 2026-12-26T10:00:00Z --event-end-time 2026-12-26T11:00:00Z \
     --destination '{"Arn":"arn:aws:events:us-east-1:111122223333:event-bus/lab-bus"}'
   ```

7. Comprueba el campo `replay-name` en los mensajes nuevos.

**Limpieza:** `remove-targets`, `delete-rule`, `delete-archive`, `delete-event-bus` y borrar las dos colas.

## 17. Repaso rápido

- EventBridge: 5 targets por regla; reintentos 24 h y 185 veces; DLQ SQS standard por target; sin orden.
- Los eventos de AWS llegan solo al **default bus**.
- `via CloudTrail` exige trail. Lecturas: `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS`.
- IAM y otros globales: us-east-1.
- Archive: reprocesar. DLQ: entregas fallidas.
- Pipes: punto a punto con fuentes de polling. Scheduler: tiempo, zonas horarias y one-time.
- Global endpoint: health check de Route 53, eventos propios, buses con el mismo nombre.
- Health: EventBridge gratis; la API requiere plan de soporte; organizational view con hasta 5 cuentas delegadas; respaldo en us-west-2.
- Retiro de EC2 con raíz EBS: stop y start.
- S3: standard sí, FIFO no; EventBridge para filtros ricos y varios destinos.
- SNS: DLQ en la suscripción; `MessageBody` para filtrar por cuerpo; raw para quitar el envoltorio.
- SQS: visibility 30 s (máx. 12 h), retención 4 días (máx. 14), long polling 20 s; DLQ con retención mayor.
- Lambda y SQS: visibility 6 veces el timeout; `ReportBatchItemFailures`; `MaximumConcurrency`.
- Lambda y streams: bisect, max retry, max age, on-failure, parallelization 1 a 10.
- Lambda asíncrona: 2 reintentos, 6 horas, destinations mejor que DLQ.
- Kinesis: 1 MB/s de entrada y 2 MB/s de salida por shard; EFO por consumidor; retención hasta 365 días.
- Step Functions: Standard 1 año y exactly-once; Express 5 minutos.
- Cifrado con servicios productores: siempre customer managed key.
- AWS Chatbot = Amazon Q Developer in chat applications.

## 18. Fuentes

- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-what-is.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-create-pattern-operators.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-transform-target-input.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-targets.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-archive.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-replay-archived-event.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-global-endpoints.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cross-account.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cross-region.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html
- https://aws.amazon.com/blogs/compute/introducing-cross-account-targets-for-amazon-eventbridge-event-buses/
- https://docs.aws.amazon.com/scheduler/latest/UserGuide/managing-schedule.html
- https://docs.aws.amazon.com/health/latest/ug/aggregate-events.html
- https://docs.aws.amazon.com/health/latest/ug/register-a-delegated-administrator.html
- https://docs.aws.amazon.com/health/latest/ug/choosing-a-region.html
- https://docs.aws.amazon.com/health/latest/ug/about-public-events.html
- https://docs.aws.amazon.com/health/latest/ug/automating-instance-actions.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-filtering.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/grant-destinations-permissions-to-s3.html
- https://docs.aws.amazon.com/sns/latest/dg/sns-dead-letter-queues.html
- https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html
- https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering-scope.html
- https://docs.aws.amazon.com/sns/latest/dg/sns-large-payload-raw-message-delivery.html
- https://docs.aws.amazon.com/sns/latest/dg/fifo-message-archiving-replay.html
- https://docs.aws.amazon.com/sns/latest/dg/large-message-payloads.html
- https://docs.aws.amazon.com/general/latest/gr/sns.html
- https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html
- https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html
- https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-key-management.html
- https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/setting-up-dead-letter-queue-retention.html
- https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html
- https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html
- https://docs.aws.amazon.com/lambda/latest/dg/kinesis-on-failure-destination.html
- https://docs.aws.amazon.com/lambda/latest/api/API_CreateEventSourceMapping.html
- https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html
- https://docs.aws.amazon.com/step-functions/latest/dg/redrive-executions.html
- https://docs.aws.amazon.com/chatbot/latest/adminguide/service-rename.html
- https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html
