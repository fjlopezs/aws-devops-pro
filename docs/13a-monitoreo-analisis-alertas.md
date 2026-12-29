# Monitoreo II: auditoría, análisis y alertas

## 1. Qué cubre de la guía del examen y por qué importa

Este capítulo desarrolla la **task 4.2** ("Audit, monitor, and analyze logs and metrics to detect issues") del dominio 4 (15 % del examen). La automatización que responde a esos hallazgos (task 4.3) está en el capítulo "Monitoreo III: automatización a partir de eventos y métricas".

La guía pide conocer:

- Alarmas de detección de anomalías.
- Métricas y logs comunes de CloudWatch: CPU de EC2, longitud de cola de RDS, errores 5xx de un ALB.
- Amazon Inspector y sus plantillas de evaluación.
- Reglas de AWS Config y eventos de CloudTrail.

Y poder:

- Crear dashboards de CloudWatch y visualizaciones en Quick Sight.
- Asociar alarmas a métricas estándar y personalizadas.
- Configurar X-Ray para contenedores, API Gateway y Lambda.
- Analizar flujos de logs en tiempo real con Kinesis Data Streams.
- Analizar logs con Athena y Logs Insights.

Las preguntas suelen describir un síntoma y pedir la métrica, la configuración de alarma o la herramienta que lo localiza con menos trabajo.

| Datadog | Equivalente en AWS |
|---|---|
| Monitor | CloudWatch alarm |
| Composite monitor | Composite alarm |
| Anomaly monitor | Anomaly detection alarm |
| APM y Service Map | X-Ray, Application Signals y Trace Map |
| Synthetics | CloudWatch Synthetics (canaries) |
| RUM | CloudWatch RUM |
| Downtime | Alarm mute rules, o suppressor alarm en una composite |
| Tags indexados de un span | Annotations de X-Ray |

## 2. Alarmas de CloudWatch

### 2.1 Tipos y estados

| Tipo | Observa | Acciones |
|---|---|---|
| **Metric alarm** | Una métrica, una expresión de metric math o una consulta de Metrics Insights | SNS, Lambda, EC2, Auto Scaling, Systems Manager |
| **Composite alarm** | El estado de otras alarmas | SNS, Lambda, Systems Manager. **No** EC2 ni Auto Scaling |

Estados:

- `OK`: dentro del umbral.
- `ALARM`: fuera del umbral.
- `INSUFFICIENT_DATA`: recién creada, métrica no disponible o datos insuficientes. **No** significa que haya un problema.

Una acción se ejecuta al **cambiar de estado**, no mientras se mantiene. Si la alarma sigue en `ALARM` tres horas, SNS recibe un solo aviso. La excepción son las acciones de Auto Scaling, que se repiten mientras el estado dura. Para reenviar avisos periódicos hace falta otra lógica, por ejemplo EventBridge Scheduler con Lambda.

Cada cambio de estado genera además un evento en EventBridge (`CloudWatch Alarm State Change`), aunque la alarma no tenga acciones.

### 2.2 Period, Evaluation Periods y Datapoints to Alarm

- **Period**: segundos que resume cada datapoint.
- **Evaluation Periods (N)**: cuántos períodos recientes se consideran.
- **Datapoints to Alarm (M)**: cuántos de esos N deben incumplir.

Si `M = N`, deben ser consecutivos. Si `M < N`, es una alarma **M out of N**, y no necesitan ser consecutivos.

```text
Period = 60 s, N = 5, M = 3, umbral = CPU > 80

minuto:   1    2    3    4    5
CPU:      85   60   90   88   70
incumple: x         x    x          -> 3 de 5: ALARM
```

| Objetivo | Configuración |
|---|---|
| Ignorar picos cortos | M out of N, por ejemplo 3 de 5 |
| Reaccionar en segundos | Métrica de alta resolución y período de 10, 20 o 30 s |
| Detectar tendencia lenta | Período largo con `Average` o percentil |
| Evitar flapping | Aumentar N o M, no solo el umbral |

Frecuencia: las alarmas con período de 1 minuto o más se evalúan cada minuto; las de alta resolución, cada 10 segundos. Una alarma de período de 10 segundos sobre una métrica **estándar** no sirve: solo llega un dato por minuto.

### 2.3 Datos faltantes

Es una de las configuraciones más preguntadas.

| `TreatMissingData` | Cómo trata el hueco | Cuándo usarlo |
|---|---|---|
| `missing` (por defecto) | Ni bueno ni malo; si faltan todos, `INSUFFICIENT_DATA` | Acciones de EC2 como recover; uso general |
| `notBreaching` | Como dentro del umbral | Métricas que solo existen cuando hay errores |
| `breaching` | Como incumplimiento | Heartbeats: la ausencia **es** el problema |
| `ignore` | Mantiene el estado actual | Fuentes intermitentes. Es el valor por defecto en `AWS/DynamoDB` |

Ejemplos:

- `HTTPCode_ELB_5XX_Count` no se publica si no hay errores. Usa `notBreaching`; de otro modo pasará tiempo en `INSUFFICIENT_DATA`.
- Un job nocturno publica `JobSucceeded=1`. Para detectar que no corrió, `breaching` con el período adecuado.
- `procstat pid_count` de un proceso crítico: `breaching`, para cubrir también la caída de toda la instancia o del agente.

CloudWatch consulta un rango mayor que N (el *evaluation range*). Por eso, si faltan datos recientes, puede usar datos reales algo más antiguos antes de aplicar el tratamiento.

### 2.4 Ejemplo: tasa de error con metric math

Un umbral absoluto (50 errores) falla con tráfico variable. Mejor un porcentaje, con un mínimo de tráfico.

```yaml
Resources:
  ApiErrorRateAlarm:
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: orders-api-5xx-rate
      AlarmDescription: "5xx por encima del 5% con al menos 100 peticiones por minuto"
      ComparisonOperator: GreaterThanThreshold
      Threshold: 5
      EvaluationPeriods: 5
      DatapointsToAlarm: 3
      TreatMissingData: notBreaching
      AlarmActions: [!Ref OpsTopic]
      OKActions: [!Ref OpsTopic]
      Metrics:
        - Id: rate                       # Única con ReturnData true: es la que se evalúa
          Expression: "IF(req > 100, 100 * FILL(err, 0) / req, 0)"
          Label: ErrorRatePercent
          ReturnData: true
        - Id: err
          ReturnData: false
          MetricStat:
            Metric:
              Namespace: AWS/ApplicationELB
              MetricName: HTTPCode_Target_5XX_Count
              Dimensions:
                - Name: LoadBalancer
                  Value: !GetAtt LoadBalancer.LoadBalancerFullName
            Period: 60
            Stat: Sum
        - Id: req
          ReturnData: false
          MetricStat:
            Metric:
              Namespace: AWS/ApplicationELB
              MetricName: RequestCount
              Dimensions:
                - Name: LoadBalancer
                  Value: !GetAtt LoadBalancer.LoadBalancerFullName
            Period: 60
            Stat: Sum
```

Una alarma de metric math debe producir **una sola serie temporal**. `SEARCH` devuelve varias y no se admite en alarmas.

### 2.5 Detección de anomalías

CloudWatch entrena un modelo con hasta 2 semanas de historia, aprende patrones por hora, día y semana, y calcula una **banda** de valores esperados.

- `ANOMALY_DETECTION_BAND(m1, 2)`: el segundo argumento es el ancho en desviaciones. Un número **mayor** da una banda **más ancha** y menos alarmas.
- Puedes alarmar por encima, por debajo o fuera de la banda en ambos sentidos.
- El modelo es específico de una métrica y una estadística.
- Puedes excluir períodos del entrenamiento, por ejemplo un despliegue fallido o una campaña.
- Estas alarmas **no admiten acciones de Auto Scaling**.

```yaml
  TrafficAnomalyAlarm:
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: orders-traffic-anomaly
      ComparisonOperator: LessThanLowerOrGreaterThanUpperThreshold
      EvaluationPeriods: 3
      ThresholdMetricId: band          # Sustituye a Threshold
      AlarmActions: [!Ref OpsTopic]
      Metrics:
        - Id: band
          Expression: ANOMALY_DETECTION_BAND(m1, 2)
          ReturnData: true
        - Id: m1
          ReturnData: true
          MetricStat:
            Metric:
              Namespace: AWS/ApplicationELB
              MetricName: RequestCount
              Dimensions:
                - Name: LoadBalancer
                  Value: !GetAtt LoadBalancer.LoadBalancerFullName
            Period: 300
            Stat: Sum
```

Elige anomalías cuando el escenario dice "traffic varies by time of day" o "a static threshold generates false alarms". Elige un umbral fijo si hay un límite real: disco al 90 % o un SLA de 500 ms.

### 2.6 Composite alarms

Reducen el ruido combinando alarmas con `AND`, `OR` y `NOT`.

```yaml
  ServiceDown:
    Type: AWS::CloudWatch::CompositeAlarm
    Properties:
      AlarmName: orders-service-impact
      AlarmRule: !Sub >-
        ALARM("${HighErrorRate}") AND
        (ALARM("${HighLatency}") OR ALARM("${LowHealthyHosts}"))
      AlarmActions: [!Ref PagerTopic]
      ActionsSuppressor: !GetAtt DeploymentInProgress.Arn
      ActionsSuppressorWaitPeriod: 60
      ActionsSuppressorExtensionPeriod: 60
```

- Solo la composite tiene acción de paging. Las hijas se quedan sin acciones, o avisan a un canal de menor prioridad.
- Las hijas deben estar en la **misma cuenta y Region**.
- `AT_LEAST(2, ALARM, (a, b, c))` expresa quórum.
- El **suppressor** es una alarma que, mientras está en `ALARM`, silencia las acciones de la composite. `WaitPeriod` da tiempo al suppressor para activarse; `ExtensionPeriod`, a la composite para volver a `OK`.
- Una composite **no puede** ejecutar acciones de EC2 ni de Auto Scaling.

> **Estado actual.** Existen **alarm mute rules** para silenciar acciones en ventanas programadas. No impiden los eventos de cambio de estado en EventBridge. La forma tradicional es `disable-alarm-actions` y `enable-alarm-actions`.

### 2.7 Acciones de alarma

| Acción | Detalle |
|---|---|
| SNS | Correo, SMS, HTTPS, Lambda, SQS |
| Lambda | Invocación directa; requiere permiso para `lambda.alarms.cloudwatch.amazonaws.com` en la función |
| EC2 | Stop, terminate, reboot, recover |
| Auto Scaling | Step y simple scaling policies |
| Systems Manager | OpsItem en OpsCenter o incidente en Incident Manager |

**EC2 recover** se aplica a `StatusCheckFailed_System` (fallo del hardware o host de AWS). Migra la instancia a otro host y **conserva** instance ID, IP privadas y Elastic IP, volúmenes EBS y metadatos. **Pierde** la memoria RAM y los datos de instance store. `StatusCheckFailed_Instance` indica un problema dentro del sistema operativo: la acción es **reboot**, no recover.

```yaml
  RecoverInstance:
    Type: AWS::CloudWatch::Alarm
    Properties:
      Namespace: AWS/EC2
      MetricName: StatusCheckFailed_System
      Dimensions: [{ Name: InstanceId, Value: !Ref Instance }]
      Statistic: Maximum
      Period: 60
      EvaluationPeriods: 2
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      AlarmActions:
        - !Sub "arn:${AWS::Partition}:automate:${AWS::Region}:ec2:recover"
```

Muchas instancias tienen activada por defecto la *simplified automatic recovery*, sin necesidad de alarma.

**SNS cifrado**: si el topic usa la clave `alias/aws/sns`, CloudWatch **no puede publicar**, porque la política de esa clave no se puede editar. Usa una CMK que permita a `cloudwatch.amazonaws.com` las acciones `kms:Decrypt` y `kms:GenerateDataKey*`. El fallo aparece en el historial de la alarma.

### 2.8 Alarmas entre cuentas

- **Con OAM**: la monitoring account crea alarmas sobre métricas de sus source accounts, dentro de la misma Region.
- **Con la consola cross-account cross-Region**: rol `CloudWatch-CrossAccountSharingRole` en la cuenta que comparte y `AWSServiceRoleForCloudWatchCrossAccount` en la que monitorea.
- Alternativa: alarmas locales en cada cuenta (con StackSets) y sus eventos enviados a un event bus central.

Probar una alarma sin provocar el incidente:

```bash
aws cloudwatch set-alarm-state --alarm-name orders-api-5xx-rate \
  --state-value ALARM --state-reason "Prueba de notificacion"
```

El estado forzado dura hasta la siguiente evaluación.

## 3. Métricas clave por servicio

### 3.1 Cómputo

| Servicio y métrica | Estadística | Qué diagnostica |
|---|---|---|
| EC2 `CPUUtilization` | Average, Maximum | Falta de cómputo |
| EC2 `CPUCreditBalance` | Minimum | Instancias T sin créditos: CPU limitada aunque parezca baja |
| EC2 `StatusCheckFailed_System` | Maximum | Fallo de infraestructura de AWS: recover, o stop y start |
| EC2 `StatusCheckFailed_Instance` | Maximum | Fallo del sistema operativo: kernel, red, memoria agotada |
| EC2 `StatusCheckFailed_AttachedEBS` | Maximum | Volúmenes EBS inaccesibles |
| ASG `GroupInServiceInstances` y `GroupDesiredCapacity` | Average | Si divergen, las instancias no arrancan o no pasan los health checks. Requiere activar group metrics |
| Lambda `Errors` / `Invocations` | Sum | Tasa de error. Incluye timeouts, **no** throttles |
| Lambda `Throttles` | Sum | Se alcanzó la concurrencia reservada o de la cuenta |
| Lambda `Duration` | p99 | Cercanía al timeout |
| Lambda `ConcurrentExecutions` | Maximum | Cercanía a la cuota |
| Lambda `IteratorAge` | Maximum | Retraso leyendo Kinesis o DynamoDB Streams |
| Lambda `DeadLetterErrors`, `DestinationDeliveryFailures` | Sum | No se pudo enviar el evento fallido: permisos o tamaño |
| Lambda `AsyncEventAge` | Maximum | Eventos asíncronos esperando |
| ECS `CPUUtilization`, `MemoryUtilization` | Average | Por servicio: uso frente a lo reservado por sus tareas. Por cluster (solo EC2): uso frente al total de las instancias. Lo reservado del cluster está en `CPUReservation` y `MemoryReservation` |
| ECS `RunningTaskCount` (Container Insights) | Minimum | Tareas que no se mantienen vivas |

### 3.2 Balanceadores y API

| Servicio y métrica | Estadística | Qué diagnostica |
|---|---|---|
| ALB `HTTPCode_ELB_5XX_Count` | Sum | El error lo generó **el balanceador**: sin targets registrados o en uso (503), target cerró la conexión (502), timeout (504) |
| ALB `HTTPCode_Target_5XX_Count` | Sum | El error lo generó **la aplicación** |
| ALB `TargetResponseTime` | p95, p99 | Latencia del backend |
| ALB `UnHealthyHostCount`, `HealthyHostCount` | Maximum, Minimum | Targets que fallan. Es por target group y por AZ |
| ALB `TargetConnectionErrorCount` | Sum | No se pudo abrir la conexión: puerto, security group, proceso caído |
| ALB `RejectedConnectionCount` | Sum | Límite de conexiones del ALB |
| ALB `RequestCountPerTarget` | Sum | Peticiones por target sano. Base para target tracking |
| NLB `ActiveFlowCount`, `NewFlowCount` | Average, Sum | Conexiones activas y nuevas |
| NLB `TCP_Target_Reset_Count` | Sum | El target cierra conexiones |
| NLB `TCP_ELB_Reset_Count` | Sum | El NLB cierra: idle timeout |
| NLB `UnHealthyHostCount` | Maximum | Targets fuera de servicio |
| API Gateway `5XXError`, `4XXError` | Sum (total), Average (tasa) | Backend frente a cliente. 429 cuenta como 4XX |
| API Gateway `Latency` e `IntegrationLatency` | p99 | Si `Latency` es alta y `IntegrationLatency` baja, el retraso está en API Gateway: authorizer o mapping |
| API Gateway `CacheHitCount`, `CacheMissCount` | Sum | Eficacia de la caché |

Un **NLB no publica métricas HTTP**: opera en capa 4 y no conoce códigos de estado. Los balanceadores reportan sobre todo cuando hay tráfico, y métricas como `HTTPCode_ELB_5XX_Count` solo existen si el valor es distinto de cero.

### 3.3 Bases de datos y almacenamiento

| Servicio y métrica | Estadística | Qué diagnostica |
|---|---|---|
| RDS `DiskQueueDepth` | Average | Operaciones de E/S en espera: almacenamiento saturado. Es la "longitud de cola" que nombra la guía |
| RDS `ReadIOPS`, `WriteIOPS` | Average | Comparar con las IOPS aprovisionadas |
| RDS `ReadLatency`, `WriteLatency` | Average, p99 | Latencia de disco |
| RDS `FreeStorageSpace` | Minimum | Disco por agotarse |
| RDS `FreeableMemory`, `SwapUsage` | Minimum, Maximum | Falta de memoria |
| RDS `DatabaseConnections` | Maximum | Fuga o falta de pool: evaluar RDS Proxy |
| RDS `ReplicaLag` | Maximum | Retraso de read replica, en segundos |
| RDS `BurstBalance` | Minimum | Créditos de E/S en volúmenes gp2 |
| Aurora `AuroraReplicaLag` | Maximum | Retraso de réplica, en milisegundos |
| Aurora `VolumeBytesUsed`, `FreeLocalStorage` | Average, Minimum | Crecimiento del volumen y almacenamiento temporal |
| Aurora `ServerlessDatabaseCapacity`, `ACUUtilization` | Maximum | Aurora Serverless cerca del máximo |
| DynamoDB `ThrottledRequests` | Sum | Capacidad insuficiente o partición caliente. En operaciones batch solo cuenta si se limitan todas; compáralo con `ReadThrottleEvents` y `WriteThrottleEvents` |
| DynamoDB `ConsumedReadCapacityUnits` | Sum | Dividir por los segundos del período para comparar con lo aprovisionado |
| DynamoDB `SystemErrors`, `UserErrors` | Sum | 5xx de AWS frente a 4xx del cliente. `UserErrors` es un total por cuenta y Region, y excluye throttling y condiciones fallidas. `SystemErrors` exige las dimensiones `TableName` y `Operation` juntas: con solo la tabla, la alarma queda en `INSUFFICIENT_DATA` |
| DynamoDB `SuccessfulRequestLatency` | p99 | Latencia por operación |
| EBS `VolumeQueueLength` | Average | E/S en espera |
| EBS `BurstBalance` | Minimum | gp2, st1 y sc1 sin créditos |
| EBS `VolumeThroughputPercentage` | Average | Solo Provisioned IOPS: IOPS entregadas frente a contratadas |

Lectura combinada: `DiskQueueDepth` alto con `CPUUtilization` baja apunta a almacenamiento, y la solución es más IOPS (gp3 o io2) o mejores índices. CPU alta con cola baja apunta a consultas o tamaño de instancia.

Para ver **qué consulta** causa la carga, las métricas no alcanzan: se usa **CloudWatch Database Insights**.

> **Estado actual.** **Performance Insights** terminó el 31 de julio de 2026 y sus usuarios pasaron a **CloudWatch Database Insights** (modos Standard y Advanced). En el examen puede figurar todavía como Performance Insights: carga de la base por consulta, espera y usuario.

### 3.4 Mensajería y streaming

| Servicio y métrica | Estadística | Qué diagnostica |
|---|---|---|
| SQS `ApproximateNumberOfMessagesVisible` | Maximum | Trabajo pendiente |
| SQS `ApproximateAgeOfOldestMessage` | Maximum | Consumidores que no dan abasto. Mejor indicador de retraso que el número de mensajes |
| SQS `ApproximateNumberOfMessagesNotVisible` | Maximum | Mensajes en proceso; alto y estable sugiere consumidores bloqueados |
| SQS DLQ `ApproximateNumberOfMessagesVisible` | Maximum | Alarma con umbral mayor que 0 |
| Kinesis `GetRecords.IteratorAgeMilliseconds` | Maximum | Consumidor retrasado; si se acerca a la retención, habrá pérdida |
| Kinesis `WriteProvisionedThroughputExceeded` | Sum | Escritura limitada: más shards o mejor partition key |
| Kinesis `ReadProvisionedThroughputExceeded` | Sum | Demasiados consumidores compartiendo: enhanced fan-out |
| Firehose `DeliveryToS3.DataFreshness` | Maximum | Entrega retrasada |
| EventBridge `FailedInvocations` | Sum | El target no se pudo invocar |
| SNS `NumberOfNotificationsFailed` | Sum | Entregas fallidas |

`NumberOfMessagesSent` no sirve para vigilar una DLQ: los mensajes que SQS mueve por redrive no lo incrementan. Usa `ApproximateNumberOfMessagesVisible`.

## 4. Dashboards y visualización

### 4.1 CloudWatch dashboards

- Son **globales**: un dashboard puede mezclar widgets de varias Regions y cuentas.
- Widgets: líneas, número, gauge, texto, estado de alarmas, tablas de Logs Insights y **custom widgets** respaldados por Lambda.
- **Variables** para cambiar de Region, entorno o recurso sin duplicar dashboards.
- Se pueden compartir con personas sin acceso a la cuenta: por correo con contraseña, públicamente o con SSO mediante un proveedor de Cognito.
- Se definen como JSON, así que se versionan en CloudFormation (`AWS::CloudWatch::Dashboard`).

```json
{
  "widgets": [
    {
      "type": "metric",
      "x": 0, "y": 0, "width": 12, "height": 6,
      "properties": {
        "title": "Latencia p99 y 5xx",
        "region": "us-east-1",
        "period": 60,
        "metrics": [
          ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", "app/orders/50dc6c495c0c9188", { "stat": "p99" }],
          [".", "HTTPCode_Target_5XX_Count", ".", ".", { "stat": "Sum", "yAxis": "right" }]
        ]
      }
    },
    {
      "type": "metric",
      "x": 12, "y": 0, "width": 12, "height": 6,
      "properties": {
        "title": "CPU de la flota (dinamico)",
        "region": "us-east-1",
        "metrics": [
          [{ "expression": "SEARCH('{AWS/EC2,InstanceId} MetricName=\"CPUUtilization\"', 'Average', 300)", "id": "e1" }]
        ]
      }
    },
    {
      "type": "log",
      "x": 0, "y": 6, "width": 24, "height": 6,
      "properties": {
        "title": "Errores por operacion",
        "region": "us-east-1",
        "view": "table",
        "query": "SOURCE '/checkout/prod/orders-api' | filter level = 'ERROR' | stats count(*) as n by operation | sort n desc"
      }
    }
  ]
}
```

### 4.2 Cross-account observability (OAM)

```mermaid
flowchart LR
  A["Source account A"] -->|"link"| M
  B["Source account B"] -->|"link"| M
  C["Source account C"] -->|"link"| M
  M["<b>Monitoring account</b><br/>sink (1 por Region)<br/>métricas, logs, trazas,<br/>Application Signals"]:::key
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- El **sink** vive en la monitoring account; el **link**, en cada source account.
- Es **regional**: se configura por Region.
- Comparte métricas, log groups, trazas de X-Ray, Application Signals, Application Insights e Internet Monitor. **No copia** los datos.
- Hasta 100,000 source accounts por monitoring account, y hasta 5 monitoring accounts por source account. No es transitivo.
- Con Organizations, la política del sink puede autorizar a toda la organización, y las cuentas nuevas se enlazan con StackSets.

| | Cross-account observability (OAM) | Consola cross-account cross-Region |
|---|---|---|
| Alcance | Una Region | Varias Regions |
| Consultar logs y trazas de otras cuentas | Sí, integrado | Limitado a cambiar de cuenta o dashboards |
| Mecanismo | Sink y link | Roles de IAM |
| Recomendación | Primera opción | Dashboards de varias Regions |

### 4.3 Quick Sight

Herramienta de BI para audiencias de negocio: dashboards interactivos, informes programados por correo y consultas en lenguaje natural.

- Fuentes: Athena, S3, Redshift, RDS, OpenSearch y otras.
- **SPICE** es su motor en memoria: importa los datos y acelera las consultas. Los datos se refrescan según un calendario.
- Para Athena necesita permisos sobre Athena **y** sobre los buckets, incluido el de resultados. Si S3 usa SSE-KMS, también sobre la clave.
- *Row-level security* limita filas por usuario.

> **Estado actual.** QuickSight se llama ahora **Quick Sight** y forma parte de **Amazon Quick**. En el examen puede figurar como "Amazon QuickSight".

Regla: métricas operativas en tiempo real, CloudWatch dashboards. Informes de negocio desde logs en S3, Athena más Quick Sight. Prometheus o varias fuentes para ingeniería, Managed Grafana.

## 5. Monitoreo de aplicaciones

### 5.1 Container Insights

Métricas y logs de clusters, nodos, servicios, tareas y pods.

- **ECS**: se activa en el cluster (`containerInsights=enhanced` o `enabled`) o por defecto en la cuenta.
- **EKS**: add-on `amazon-cloudwatch-observability`, que instala el CloudWatch agent y Fluent Bit. Necesita permisos con IRSA, EKS Pod Identity o el rol del nodo.
- Escribe eventos EMF en `/aws/containerinsights/CLUSTER/performance` (EKS) o `/aws/ecs/containerinsights/CLUSTER/performance` (ECS). Requieren clase Standard.
- La versión con **enhanced observability** llega al nivel de contenedor. Existe además una variante basada en OpenTelemetry, que es la recomendada hoy.

```bash
aws ecs update-cluster-settings --cluster prod \
  --settings name=containerInsights,value=enhanced

aws eks create-addon --cluster-name prod \
  --addon-name amazon-cloudwatch-observability \
  --pod-identity-associations serviceAccount=cloudwatch-agent,roleArn=arn:aws:iam::111122223333:role/CWAgentEKS
```

### 5.2 Lambda Insights

Extensión que se agrega como **Lambda layer**. Publica métricas del entorno de ejecución que Lambda no da por defecto: memoria usada, CPU, red, disco y cold starts. Requiere la política `CloudWatchLambdaInsightsExecutionRolePolicy` en el execution role.

Caso típico: "la función falla de forma intermitente y se sospecha de una fuga de memoria". `Duration` y `Errors` no lo muestran; Lambda Insights sí.

### 5.3 Application Signals

APM con autoinstrumentación para Java, Python, Node.js y .NET en EKS, ECS, EC2 y Lambda. Muestra latencia, disponibilidad, errores y dependencias de cada servicio, y permite definir **SLO** con error budget y alarmas de *burn rate*. Es lo más cercano a Datadog APM. Usa ADOT y el CloudWatch agent.

### 5.4 Synthetics

**Canaries**: scripts en Node.js, Python o Java (Puppeteer, Playwright, Selenium) que corren sobre Lambda con frecuencia de hasta una vez por minuto.

- Detectan fallos **antes que los usuarios**, incluso sin tráfico.
- Blueprints: heartbeat, API, enlaces rotos, comparación visual, grabador y flujo de interfaz.
- Guardan capturas, archivos HAR y logs en S3.
- Publican `SuccessPercent` y `Duration` en `CloudWatchSynthetics`.
- Pueden correr en una **VPC** para probar endpoints privados. Necesitan salida a S3 y CloudWatch por NAT o endpoints.

Una canary no es un health check de Route 53: el health check hace una petición simple y puede dirigir DNS; la canary recorre un flujo de varios pasos.

### 5.5 RUM

Mide la experiencia **real** en el navegador: tiempos de carga, Core Web Vitals, errores de JavaScript, por país y dispositivo. Se integra con un fragmento de JavaScript y suele autorizarse con un identity pool de Cognito. Conserva los datos 30 días; se pueden copiar a CloudWatch Logs para guardarlos más tiempo.

| Pregunta | Herramienta |
|---|---|
| ¿Funciona el checkout a las 3 a. m. sin usuarios? | Synthetics |
| ¿Por qué es lento para usuarios de Chile en móvil? | RUM |
| ¿Qué microservicio añade latencia? | X-Ray o Application Signals |
| ¿Qué contenedor agota la memoria? | Container Insights |
| ¿Qué clientes generan más tráfico o errores? | Contributor Insights |

### 5.6 Contributor Insights

Analiza logs y ordena los **principales contribuyentes** (top N): IP con más errores, usuarios con más consumo, claves más accedidas. Se define con reglas JSON sobre log groups de clase Standard. Para DynamoDB existe una integración que muestra las **claves más accedidas y las más limitadas**: es la respuesta para encontrar una partición caliente.

### 5.7 Managed Prometheus y Managed Grafana

- **Amazon Managed Service for Prometheus (AMP)**: almacena métricas de Prometheus y se consulta con PromQL. Recibe datos por `remote_write` firmado con SigV4, o mediante un recolector administrado sin agente en EKS. Su alert manager notifica a SNS.
- **Amazon Managed Grafana**: visualización de AMP, CloudWatch, X-Ray, OpenSearch, Athena y otras fuentes. La autenticación es por **IAM Identity Center** o **SAML**, no con usuarios de IAM.

Elígelos si el escenario menciona PromQL, dashboards de Grafana existentes o Kubernetes con Prometheus y "minimal operational overhead".

## 6. AWS X-Ray

### 6.1 Conceptos

| Concepto | Descripción |
|---|---|
| **Trace** | Recorrido completo de una petición, con un trace ID |
| **Segment** | Trabajo de un servicio. Documento de hasta 64 KB |
| **Subsegment** | Detalle interno: consulta SQL, llamada HTTP, función |
| **Inferred segment** | Nodo deducido para servicios que no envían datos, como DynamoDB |
| **Annotation** | Par clave-valor **indexado**; se filtra y agrupa por él. Hasta 50 por trace |
| **Metadata** | Cualquier objeto, **no indexado**: solo se ve al abrir el trace |
| **Trace map** | Grafo de servicios con latencia y errores (antes service map) |
| **Group** | Expresión de filtro guardada, con su propio mapa y métricas |

Clasificación: **Error** es 4xx, **Fault** es 5xx y **Throttle** es 429. Las trazas se conservan 30 días.

La pregunta clásica: "los desarrolladores deben buscar trazas por `customer_id`". Respuesta: **annotation**. Con metadata la búsqueda es imposible.

```text
# Expresiones de filtro
service("orders-api") AND fault
responsetime > 2
annotation[customer_id] = "C-1042"
http.url CONTAINS "/checkout" AND error
```

El contexto viaja en una cabecera HTTP:

```text
X-Amzn-Trace-Id: Root=1-5759e988-bd862e3fe1be46a994272793;Parent=53995c3f42cd8ad8;Sampled=1
```

Un ALB agrega o actualiza esa cabecera pero **no envía segmentos** ni aparece como nodo del mapa.

### 6.2 Muestreo

Por defecto se registra la **primera petición de cada segundo** (reservoir de 1) y el **5 %** del resto (fixed rate).

- Las **sampling rules** centralizadas se cambian en la consola o la API sin redesplegar.
- Se evalúan por **prioridad ascendente** (1 a 9999) y gana la primera que coincide.
- Coinciden por nombre y tipo de servicio, host, método, ruta, ARN y atributos.
- Decide el **primer servicio** de la cadena; los siguientes respetan `Sampled`.

```json
{
  "SamplingRule": {
    "RuleName": "checkout-high",
    "Priority": 100,
    "ReservoirSize": 10,
    "FixedRate": 0.5,
    "ServiceName": "orders-api",
    "ServiceType": "*",
    "Host": "*",
    "HTTPMethod": "POST",
    "URLPath": "/checkout",
    "ResourceARN": "*",
    "Version": 1
  }
}
```

Cálculo: 110 peticiones por segundo con reservoir 10 y tasa 0.5 dan 10 + (100 x 0.5) = 60 trazas por segundo. Para excluir health checks, crea una regla con prioridad alta (número bajo), reservoir 0 y tasa 0 sobre `/healthz`.

### 6.3 Instrumentación y daemon

```mermaid
flowchart LR
  subgraph T["Forma tradicional"]
    direction TB
    A["App + X-Ray SDK"] -->|"UDP 2000"| B["X-Ray daemon"] -->|"HTTPS"| C["X-Ray API"]
  end
  subgraph N["Forma actual"]
    direction TB
    D["App + OpenTelemetry<br/>(ADOT)"] -->|"OTLP"| E["Collector o<br/>CloudWatch agent"]:::key --> F["X-Ray"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

> **Estado actual.** Los **X-Ray SDK y el X-Ray daemon están en modo de mantenimiento desde el 25 de febrero de 2026**: solo reciben correcciones de seguridad. AWS recomienda migrar a **OpenTelemetry**, con ADOT o el CloudWatch agent. El **servicio** X-Ray sigue plenamente soportado. En el examen, las respuestas con "X-Ray daemon as a sidecar" siguen siendo válidas.

Permisos: `AWSXRayDaemonWriteAccess`, que incluye `xray:PutTraceSegments`, `xray:PutTelemetryRecords`, `xray:GetSamplingRules` y `xray:GetSamplingTargets`.

### 6.4 Configuración por plataforma

| Plataforma | Cómo se activa | Detalle de examen |
|---|---|---|
| **EC2** | Instalar daemon o CloudWatch agent (user data, SSM) | Permisos en el instance profile |
| **ECS** | Contenedor sidecar del daemon o collector | Permisos en el **task role**; puerto UDP 2000 |
| **EKS** | DaemonSet o sidecar, o el add-on de observabilidad | Permisos con IRSA o Pod Identity |
| **Lambda** | `TracingConfig: Active` | No se instala daemon: lo ejecuta Lambda. Permisos en el execution role |
| **API Gateway** | `TracingEnabled: true` en el **stage** | Solo REST API |
| **Elastic Beanstalk** | Opción `XRayEnabled` | El daemon viene en la plataforma; no en Multicontainer Docker |

Sidecar en ECS:

```json
{
  "family": "orders",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "taskRoleArn": "arn:aws:iam::111122223333:role/orders-task-role",
  "executionRoleArn": "arn:aws:iam::111122223333:role/orders-execution-role",
  "containerDefinitions": [
    {
      "name": "app",
      "image": "111122223333.dkr.ecr.us-east-1.amazonaws.com/orders:1.4.2",
      "essential": true,
      "portMappings": [{ "containerPort": 8080 }]
    },
    {
      "name": "xray-daemon",
      "image": "public.ecr.aws/xray/aws-xray-daemon:latest",
      "essential": false,
      "cpu": 32,
      "memoryReservation": 256,
      "portMappings": [{ "containerPort": 2000, "protocol": "udp" }]
    }
  ]
}
```

En `awsvpc`, la aplicación encuentra el daemon en localhost. En modo `bridge`, define `AWS_XRAY_DAEMON_ADDRESS=xray-daemon:2000` y un link entre contenedores.

Beanstalk:

```yaml
# .ebextensions/xray.config
option_settings:
  aws:elasticbeanstalk:xray:
    XRayEnabled: true
```

Lambda y API Gateway con SAM:

```yaml
Globals:
  Function:
    Tracing: Active
  Api:
    TracingEnabled: true
```

En Lambda, el segmento principal lo crea el servicio y el código **no puede modificarlo**: agrega annotations en un **subsegmento**. Con tracing activo se ven los nodos de Lambda, pero para ver las llamadas a DynamoDB o HTTP hay que instrumentar el código.

### 6.5 Transaction Search

Ingiere el **100 % de los spans** en el log group `aws/spans` y permite buscarlos con cualquier atributo, no solo annotations. Un porcentaje configurable se indexa además como trace summaries. Útil si el muestreo oculta casos raros.

## 7. AWS CloudTrail

### 7.1 Tipos de eventos

| Tipo | Qué registra | ¿Por defecto? |
|---|---|---|
| **Management events** | Plano de control: `RunInstances`, `CreateBucket`, `ConsoleLogin` | Sí |
| **Data events** | Plano de datos: `GetObject`, `PutObject`, `Invoke` de Lambda, operaciones de ítems en DynamoDB | No; con costo adicional |
| **Network activity events** | Llamadas que pasan por VPC endpoints | No |
| **Insights events** | Volumen o tasa de error anómalos de API | No; con costo adicional |

- **Event history**: 90 días, solo management events, por Region y sin crear un trail. Si piden 6 meses atrás o data events, no alcanza.
- **Trail**: entrega a S3 de forma continua, con entrega opcional a CloudWatch Logs y notificación por SNS.
- Los trails creados en la **consola** son de todas las Regions. Con la **CLI**, el valor por defecto es una sola Region: usa `--is-multi-region-trail`.
- Los eventos de servicios globales, como IAM, se registran en us-east-1.
- Máximo 5 trails por Region.

```bash
aws cloudtrail create-trail --name org-trail \
  --s3-bucket-name example-org-trail \
  --is-organization-trail \
  --is-multi-region-trail \
  --enable-log-file-validation \
  --kms-key-id arn:aws:kms:us-east-1:111122223333:key/11112222-3333-4444-5555-666677778888
aws cloudtrail start-logging --name org-trail     # La CLI no lo inicia sola
```

### 7.2 Organization trail

- Lo crea la management account o un delegated administrator.
- Se replica en todas las cuentas miembro, presentes y futuras. Los miembros lo ven, pero **no pueden modificarlo ni borrarlo**.
- La bucket policy debe permitir a `cloudtrail.amazonaws.com` escribir en `AWSLogs/ORG_ID/*`, y conviene restringirla con `aws:SourceArn`.
- Complemento habitual: una SCP que niegue `cloudtrail:StopLogging` y `cloudtrail:DeleteTrail`.

### 7.3 Integridad

`--enable-log-file-validation` genera cada hora un **digest file** firmado con el hash de los archivos. `aws cloudtrail validate-logs` detecta archivos modificados o borrados. Detecta la alteración; para impedirla, S3 Object Lock.

### 7.4 Insights

Aprende el ritmo normal de llamadas y señala desviaciones de dos tipos: **API call rate** y **API error rate**. Ejemplo: un script que lanza miles de `RunInstances` o una ola de `AccessDenied`. No confundir con CloudWatch anomaly detection (métricas) ni con GuardDuty (amenazas).

### 7.5 Del evento a la alerta

| Requisito | Camino |
|---|---|
| Reaccionar en segundos a una llamada concreta | EventBridge: `AWS API Call via CloudTrail` |
| Contar ocurrencias y alarmar por umbral | CloudTrail, CloudWatch Logs, metric filter, alarma |
| Investigar meses de actividad | Athena sobre el bucket |
| Buscar algo de la última semana | Event history |

Para que EventBridge reciba llamadas de API debe existir un **trail** que registre ese tipo de evento. Los eventos de solo lectura (`List*`, `Get*`, `Describe*`) requieren además que la regla tenga el estado `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS`.

> **Estado actual.** **CloudTrail Lake está cerrado a clientes nuevos desde el 31 de mayo de 2026**. Los clientes existentes pueden seguir usándolo, y AWS orienta a CloudWatch como alternativa. Para el examen, recuerda que Lake guarda eventos en *event data stores* inmutables y los consulta con SQL, sin administrar S3 ni tablas.

## 8. Athena sobre logs

SQL sin servidores sobre S3, con pago por datos escaneados. Buenas prácticas: **particionar**, usar **Parquet**, comprimir y evitar archivos diminutos. Los workgroups separan equipos, imponen cifrado y limitan los datos escaneados por consulta.

### 8.1 Partition projection

Las particiones se calculan desde la configuración de la tabla. No hace falta `MSCK REPAIR TABLE`, `ALTER TABLE ADD PARTITION` ni un crawler, y las particiones nuevas se consultan al instante.

```sql
CREATE EXTERNAL TABLE cloudtrail_logs (
  eventversion STRING,
  useridentity STRUCT<
    type: STRING,
    principalid: STRING,
    arn: STRING,
    accountid: STRING,
    invokedby: STRING,
    accesskeyid: STRING,
    username: STRING>,
  eventtime STRING,
  eventsource STRING,
  eventname STRING,
  awsregion STRING,
  sourceipaddress STRING,
  useragent STRING,
  errorcode STRING,
  errormessage STRING,
  requestparameters STRING,
  responseelements STRING,
  eventid STRING,
  readonly STRING,
  eventtype STRING,
  recipientaccountid STRING
)
PARTITIONED BY (`day` STRING)
ROW FORMAT SERDE 'org.apache.hive.hcatalog.data.JsonSerDe'
STORED AS INPUTFORMAT 'com.amazon.emr.cloudtrail.CloudTrailInputFormat'
OUTPUTFORMAT 'org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat'
LOCATION 's3://example-org-trail/AWSLogs/111122223333/CloudTrail/us-east-1/'
TBLPROPERTIES (
  'projection.enabled' = 'true',
  'projection.day.type' = 'date',
  'projection.day.format' = 'yyyy/MM/dd',
  'projection.day.range' = '2025/01/01,NOW',
  'projection.day.interval' = '1',
  'projection.day.interval.unit' = 'DAYS',
  'storage.location.template' =
    's3://example-org-trail/AWSLogs/111122223333/CloudTrail/us-east-1/${day}'
);
```

### 8.2 Consultas de ejemplo

```sql
-- Quién eliminó un bucket
SELECT eventtime, useridentity.arn, sourceipaddress, requestparameters
FROM cloudtrail_logs
WHERE day BETWEEN '2026/12/01' AND '2026/12/07'   -- Siempre filtra la partición
  AND eventsource = 's3.amazonaws.com'
  AND eventname = 'DeleteBucket';
```

```sql
-- Identidades con más accesos denegados en un día
SELECT useridentity.arn AS identity, eventsource, eventname, count(*) AS denied
FROM cloudtrail_logs
WHERE day = '2026/12/07'
  AND errorcode IN ('AccessDenied', 'Client.UnauthorizedOperation')
GROUP BY 1, 2, 3
ORDER BY denied DESC
LIMIT 25;
```

```sql
-- ALB: rutas con más 5xx generados por el backend y su latencia
SELECT request_url,
       count(*) AS errors,
       approx_percentile(target_processing_time, 0.99) AS p99_seconds
FROM alb_access_logs
WHERE day = '2026/12/07'
  AND target_status_code LIKE '5%'
GROUP BY request_url
ORDER BY errors DESC
LIMIT 20;
```

```sql
-- VPC Flow Logs: principales conversaciones rechazadas
SELECT srcaddr, dstaddr, dstport, sum(packets) AS packets
FROM vpc_flow_logs
WHERE day = '2026/12/07' AND action = 'REJECT'
GROUP BY srcaddr, dstaddr, dstport
ORDER BY packets DESC
LIMIT 20;
```

El identificador `day` puede chocar con funciones del motor en algunos contextos; si una consulta falla, enciérralo entre comillas dobles en `SELECT`.

## 9. Kinesis Data Streams

### 9.1 Capacidad y consumidores

| Por shard | Límite |
|---|---|
| Escritura | 1 MB/s o 1,000 registros/s |
| Lectura compartida | 2 MB/s entre todos los consumidores, 5 llamadas `GetRecords` por segundo |
| Enhanced fan-out | 2 MB/s **por consumidor**, con entrega push |

- La **partition key** determina el shard. Una clave poco variada crea un *hot shard*.
- Retención de 24 horas, ampliable hasta 365 días.
- **On-demand** ajusta la capacidad; **provisioned** exige planificar shards.

> **Estado actual.** El tamaño máximo de registro es ahora de **10 MiB**. Muchos materiales y preguntas asumen 1 MB.

| | Consumo compartido | Enhanced fan-out |
|---|---|---|
| Modelo | Pull (`GetRecords`) | Push (`SubscribeToShard`, HTTP/2) |
| Latencia típica | Unos 200 ms con un consumidor; crece al añadir más | Unos 70 ms |
| Costo | Incluido | Adicional por consumidor y datos |

### 9.2 KCL

Kinesis Client Library reparte shards entre workers, gestiona checkpoints y se adapta a splits y merges.

- Guarda **leases y checkpoints en una tabla de DynamoDB**. Si esa tabla sufre throttling, el consumidor se retrasa aunque el stream esté bien.
- Cada shard lo procesa un solo worker. Más instancias que shards no aportan.
- Garantía *at-least-once*: el procesamiento debe ser idempotente.
- Permisos del consumidor: Kinesis, DynamoDB y CloudWatch.

> **Estado actual.** KCL 1.x terminó su soporte el 30 de enero de 2026. La versión actual es 3.x.

### 9.3 Diagnóstico de retraso

`GetRecords.IteratorAgeMilliseconds` en aumento significa que el consumidor no alcanza al productor.

| Consumidor | Acciones |
|---|---|
| Lambda | Aumentar **parallelization factor** (hasta 10 por shard), batch size o memoria; más shards; enhanced fan-out |
| KCL | Más workers hasta igualar los shards; luego más shards |
| Todos | Ampliar la retención como **mitigación** para no perder datos |

Si una Lambda se atasca en un registro defectuoso, el shard se bloquea hasta que el registro expira. Configura `BisectBatchOnFunctionError`, `MaximumRetryAttempts`, `MaximumRecordAgeInSeconds` y un destino de fallos.

## 10. AWS Config

Config registra la **configuración** de los recursos y su historial, y evalúa si cumplen reglas. CloudTrail dice *quién hizo qué llamada*; Config, *cómo quedó el recurso y si cumple*.

- **Desencadenantes**: por cambio de configuración, periódico (1, 3, 6, 12 o 24 horas) o híbrido.
- **Tipos**: reglas administradas, personalizadas con Lambda y personalizadas con Guard.
- Las reglas **detectan**; no bloquean cambios. Para prevenir, usa SCP. La evaluación *proactive* revisa recursos antes de desplegarlos si tu pipeline la invoca.
- **Conformance packs**: conjuntos de reglas y remediaciones, desplegables en toda la organización.
- **Aggregator**: vista de cumplimiento de varias cuentas y Regions. Solo lectura.

Reglas que conviene reconocer: `cloudtrail-enabled`, `encrypted-volumes`, `s3-bucket-public-read-prohibited`, `restricted-ssh` (identificador `INCOMING_SSH_DISABLED`), `required-tags`, `approved-amis-by-id`, `rds-storage-encrypted`, `cw-loggroup-retention-period-check` y `ec2-managedinstance-association-compliance-status-check`.

La remediación se trata en el capítulo siguiente.

## 11. Amazon Inspector

### 11.1 Servicio actual

Escaneo **continuo y automático**, sin programar evaluaciones.

| Recurso | Qué busca |
|---|---|
| EC2 | CVE en paquetes y exposición de red. Con SSM Agent, o sin agente mediante snapshots de EBS |
| Imágenes en ECR | CVE al subir la imagen y cuando aparecen nuevos CVE |
| Lambda | CVE en dependencias y, opcionalmente, vulnerabilidades en el código |

- La red se revisa cada 12 horas. Los paquetes, cuando cambia el software o se publica un CVE relevante.
- En Organizations, un delegated administrator activa el servicio en las cuentas miembro.
- Los hallazgos van a **EventBridge** y a **Security Hub CSPM**.
- El *Inspector score* ajusta la gravedad CVSS según el contexto, por ejemplo si la instancia es accesible desde internet.
- Si una instancia aparece como no administrada, revisa el SSM Agent, el instance profile y la conectividad con Systems Manager.

### 11.2 Assessment templates (Inspector Classic)

La guía aún menciona "common assessment templates". Ese concepto es de **Inspector Classic**:

- **Assessment target**: instancias EC2 elegidas por tags.
- **Assessment template**: paquetes de reglas, duración y topic de SNS.
- **Assessment run**: ejecución, programada por ejemplo con EventBridge.
- **Rules packages**: Common Vulnerabilities and Exposures, CIS Benchmarks, Security Best Practices y Network Reachability. Este último funcionaba sin agente, que solo era necesario para ver los procesos que escuchan en cada puerto.

> **Estado actual.** El soporte de **Inspector Classic terminó el 20 de mayo de 2026**. En una pregunta que hable de "assessment templates", piensa en Classic: agente propio, objetivos por tag y ejecuciones programadas. Si habla de "continuous scanning", ECR o Lambda, es el servicio actual.

| Necesidad | Servicio |
|---|---|
| CVE en EC2, ECR o Lambda | Inspector |
| Amenazas activas (malware, credenciales robadas, criptominería) | GuardDuty |
| Configuración incorrecta | Config o Security Hub CSPM |
| Datos sensibles en S3 | Macie |
| Instalar parches | Systems Manager Patch Manager |

## 12. Decisiones de examen

| Si el escenario dice | Elige | Por qué no otra |
|---|---|---|
| Umbral fijo da falsas alarmas por estacionalidad | Anomaly detection | Subir el umbral oculta fallos reales |
| Decenas de avisos por un mismo incidente | Composite alarm | Quitar alarmas pierde el diagnóstico |
| Avisar si un job no se ejecutó | Alarma con `breaching` | Un metric filter de errores no ve la ausencia |
| Buscar trazas por ID de cliente | Annotations | Metadata no se indexa |
| Trazar una API en Fargate | Sidecar y permisos en el task role | No hay host donde instalar el daemon |
| Ver logs, métricas y trazas de 30 cuentas juntas | OAM | Un organization trail solo cubre llamadas de API |
| Probar el flujo de compra cada 5 minutos | Synthetics | RUM necesita usuarios reales |
| Clave de DynamoDB que causa throttling | Contributor Insights | `ThrottledRequests` no dice qué clave |
| Quién borró un objeto de S3 | CloudTrail **data events** | Los management events no incluyen objetos |
| Consultar un año de access logs con SQL | Athena con partition projection | OpenSearch requiere un dominio permanente |
| `IteratorAge` alto con varios consumidores | Enhanced fan-out | Más Lambda no elimina el límite compartido |
| Informe semanal para gerencia desde logs en S3 | Athena + Quick Sight | Los dashboards de CloudWatch no leen S3 |

## 13. Trampas típicas

1. `HTTPCode_ELB_5XX` y `HTTPCode_Target_5XX` apuntan a responsables distintos.
2. `INSUFFICIENT_DATA` no significa que haya un fallo, solo que faltan datos.
3. Una composite alarm **no** puede recuperar una instancia ni escalar un grupo.
4. El recover de EC2 es para `StatusCheckFailed_System`, no `_Instance`.
5. Un topic SNS cifrado con `alias/aws/sns` no recibe alarmas.
6. Los permisos de X-Ray en ECS van en el task role, no en el execution role.
7. El tracing de API Gateway es solo para REST API.
8. Event history no guarda data events ni pasa de 90 días.
9. Config detecta; no previene.
10. OAM es regional: con dos Regions, se configura dos veces.
11. Lambda `Errors` no incluye throttles.
12. En anomaly detection, un número mayor hace la alarma **menos** sensible.

## 14. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| Alarma siempre en `INSUFFICIENT_DATA` | Dimensiones distintas a las publicadas, unidad errónea o métrica esporádica | Copiar las dimensiones exactas; quitar la unidad; ajustar datos faltantes |
| Alarma en `ALARM` sin notificación | Suscripción SNS sin confirmar, política del topic o KMS | Revisar el historial de la alarma |
| La alarma oscila | Umbral justo o N pequeño | M out of N y período mayor |
| Traza cortada entre servicios | No se propaga la cabecera | Instrumentar el cliente HTTP |
| Trazas ausentes en ECS | Task role sin permisos, o `AWS_XRAY_DAEMON_ADDRESS` | Agregar `AWSXRayDaemonWriteAccess` |
| Solo aparecen algunas trazas | Muestreo | Ajustar la sampling rule o Transaction Search |
| Container Insights vacío en EKS | Add-on sin permisos | IRSA o Pod Identity para el service account |
| Athena devuelve cero filas | Ruta o formato de partición incorrectos | Comparar `storage.location.template` con las rutas reales |
| Athena devuelve `Access Denied` | Sin permiso en el bucket, en el de resultados o en KMS | Completar los permisos |
| La source account no aparece en la monitoring account | Falta el link o la política del sink | Crear el link; revisar los tipos compartidos |
| Una canary en VPC falla siempre | Sin ruta a S3 o CloudWatch | NAT o VPC endpoints |

## 15. Laboratorio opcional

Alarmas y composite sobre una métrica propia. Costo bajo, no gratuito: alarmas y métricas personalizadas.

```bash
# 1. Topic y suscripción (confirma el correo)
aws sns create-topic --name lab-alerts
aws sns subscribe --topic-arn arn:aws:sns:us-east-1:111122223333:lab-alerts \
  --protocol email --notification-endpoint you@example.com

# 2. Dos alarmas hijas sin acciones
aws cloudwatch put-metric-alarm --alarm-name lab-errors --namespace Lab \
  --metric-name Errors --statistic Sum --period 60 --evaluation-periods 1 \
  --threshold 5 --comparison-operator GreaterThanThreshold \
  --treat-missing-data notBreaching
aws cloudwatch put-metric-alarm --alarm-name lab-latency --namespace Lab \
  --metric-name Latency --extended-statistic p99 --period 60 --evaluation-periods 1 \
  --threshold 500 --comparison-operator GreaterThanThreshold \
  --treat-missing-data notBreaching

# 3. Composite con la notificación
aws cloudwatch put-composite-alarm --alarm-name lab-impact \
  --alarm-rule 'ALARM("lab-errors") AND ALARM("lab-latency")' \
  --alarm-actions arn:aws:sns:us-east-1:111122223333:lab-alerts

# 4. Provoca solo una: no debe llegar correo. Después, ambas
aws cloudwatch put-metric-data --namespace Lab --metric-name Errors --value 10
aws cloudwatch put-metric-data --namespace Lab --metric-name Latency --value 900

# 5. Limpieza: primero la composite
aws cloudwatch delete-alarms --alarm-names lab-impact
aws cloudwatch delete-alarms --alarm-names lab-errors lab-latency
aws sns delete-topic --topic-arn arn:aws:sns:us-east-1:111122223333:lab-alerts
```

## 16. Lista de repaso rápido

- M out of N; por defecto `missing`; las acciones se disparan al cambiar de estado.
- `breaching` para heartbeats, `notBreaching` para errores esporádicos.
- Composite: misma cuenta y Region, sin acciones EC2 ni Auto Scaling, con suppressor.
- Recover: `StatusCheckFailed_System`; conserva ID, IP y EBS.
- ELB 5xx es del balanceador; Target 5xx, de la aplicación.
- `DiskQueueDepth`, `ApproximateAgeOfOldestMessage`, `IteratorAge`: las métricas de espera.
- X-Ray: annotations indexadas (50), metadata no; 1 por segundo más 5 %; UDP 2000; 30 días.
- X-Ray SDK y daemon en mantenimiento; OpenTelemetry es el camino actual.
- CloudTrail: 90 días de historial, data events opcionales, trail de organización inmutable para los miembros, Lake cerrado a clientes nuevos.
- Athena: partition projection evita `MSCK REPAIR TABLE`.
- Kinesis: 1 MB/s de escritura y 2 MB/s de lectura por shard; enhanced fan-out da 2 MB/s por consumidor.
- Inspector actual es continuo; assessment templates son de Classic, retirado.

## 17. Fuentes

- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-evaluation.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-actions.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-combining.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-suppression.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Anomaly_Detection.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/UsingAlarmActions.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Unified-Cross-Account.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_dashboard_variables_pattern.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Application-Monitoring-Sections.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/ContainerInsights.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries_metrics.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/ContributorInsights.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Transaction-Search.html
- https://repost.aws/knowledge-center/cloudwatch-configure-alarm-sns
- https://aws.amazon.com/blogs/mt/introducing-cloudwatch-lambda-insights/
- https://aws.amazon.com/blogs/aws/cloudwatch-rum/
- https://docs.aws.amazon.com/prometheus/latest/userguide/AMP-secure-metric-ingestion.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_metrics_with_cloudwatch.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-recover.html
- https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html
- https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-metrics-and-dimensions.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-cloudwatch-metrics.html
- https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-available-cloudwatch-metrics.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraMySQL.Replication.html
- https://docs.aws.amazon.com/quick/latest/userguide/troubleshoot-athena.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-concepts.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-console-sampling.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-migration.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-ecs.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-beanstalk.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-services-lambda.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-services-apigateway.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-services-elb.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-concepts.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-insights-events-with-cloudtrail.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-lake-service-availability-change.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html
- https://docs.aws.amazon.com/athena/latest/ug/create-cloudtrail-table-partition-projection.html
- https://docs.aws.amazon.com/athena/latest/ug/create-alb-access-logs-table-partition-projection.html
- https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html
- https://docs.aws.amazon.com/streams/latest/dev/enhanced-consumers.html
- https://docs.aws.amazon.com/streams/latest/dev/monitoring-with-cloudwatch.html
- https://docs.aws.amazon.com/streams/latest/dev/kcl.html
- https://docs.aws.amazon.com/streams/latest/dev/shared-throughput-kcl-consumers.html
- https://docs.aws.amazon.com/config/latest/developerguide/config-concepts.html
- https://docs.aws.amazon.com/inspector/latest/user/what-is-inspector.html
- https://docs.aws.amazon.com/inspector/latest/user/scanning-ec2.html
- https://docs.aws.amazon.com/managedservices/latest/onboardingguide/inspector.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-cloudwatch-metrics.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-metrics.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.AuroraMonitoring.Metrics.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.setting-capacity.html
- https://aws.amazon.com/blogs/database/understanding-amazon-aurora-mysql-storage-space-utilization/
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/metrics-dimensions.html
- https://docs.aws.amazon.com/ebs/latest/userguide/using_cloudwatch_ebs.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/available-metrics.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service_utilization.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-metrics.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Database-Insights.html
- https://aws.amazon.com/blogs/aws/amazon-inspector-automated-security-assessment-service/
- https://aws.amazon.com/blogs/security/amazon-inspector-assess-network-exposure-ec2-instances-aws-network-reachability-assessments/
