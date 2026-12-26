# Monitoreo I: recolección, agregación y almacenamiento de logs y métricas

## 1. Qué cubre de la guía del examen y por qué importa

Este capítulo desarrolla la **task 4.1** ("Configure the collection, aggregation, and storage of logs and metrics") del dominio 4, *Monitoring and Logging*, que pesa un 15 % del examen DOP-C02.

La guía pide saber:

- Monitorear aplicaciones e infraestructura.
- Entender las métricas de CloudWatch: namespaces, métricas, dimensiones y resolución.
- Ingerir logs en tiempo real.
- Cifrar logs y métricas en reposo y en tránsito, del lado del cliente y del servidor, con KMS.
- Definir la seguridad necesaria: roles y permisos de IAM para recolectar logs.

Y pide poder hacer:

- Almacenar logs de forma segura y administrar su ciclo de vida (S3 lifecycle, retención de log groups).
- Crear métricas desde logs (metric filters) y métricas personalizadas (CloudWatch agent).
- Usar metric streams hacia S3 o Firehose.
- Procesar logs con subscriptions (Kinesis, Lambda, OpenSearch).
- Buscar con la sintaxis de filtros y patrones o con Logs Insights.

El patrón típico de pregunta da un requisito ("casi en tiempo real", "sin administrar servidores", "retener siete años al menor costo", "sin modificar el código", "desde 40 cuentas") y ofrece cuatro arquitecturas que funcionan a medias. Casi siempre la diferencia está en un detalle de este capítulo: qué métrica no existe por defecto, qué destino exige la misma cuenta, qué función no admite una clase de logs o qué servicio entrega solo a cierta Region.

Si usas Datadog a diario, esta tabla te ahorra tiempo:

| Datadog | Equivalente en AWS | Diferencia que importa en el examen |
|---|---|---|
| Datadog Agent | CloudWatch agent | El agente de CloudWatch no autodescubre integraciones; todo se declara en un JSON |
| DogStatsD | Sección `statsd` del agente | Admite tags, que se convierten en dimensiones |
| Tags de métricas | Dimensiones | CloudWatch no agrega métricas personalizadas entre dimensiones: cada combinación es otra métrica |
| Log pipelines | Log transformers, o Lambda en Firehose | Los transformers actúan solo en la ingesta |
| Logs sin indexar y archives | Clase Essentials (Infrequent Access), o S3 vía Firehose | La clase no se cambia después de crear el log group |
| Generate metrics from logs | Metric filters | No son retroactivos |
| Log Explorer | Logs Insights | Se cobra por datos escaneados, salvo que uses field indexes para reducirlos |
| Integración de AWS por metric stream | CloudWatch metric streams más Firehose | Es el mismo mecanismo que usa Datadog para recibir métricas con baja latencia |

## 2. Métricas de CloudWatch

### 2.1 Modelo de datos

Una métrica es una serie temporal identificada por tres cosas: **namespace**, **nombre** y **conjunto de dimensiones**.

- **Namespace**: contenedor lógico. Los de AWS siguen el formato `AWS/servicio`, por ejemplo `AWS/EC2`. No hay namespace por defecto: al publicar debes indicarlo. Máximo 255 caracteres.
- **Dimensión**: par nombre-valor que forma parte de la identidad. Hasta **30 dimensiones** por métrica.
- **Timestamp**: puede estar hasta 2 semanas en el pasado y 2 horas en el futuro. Se recomienda UTC.
- **Unidad**: `Seconds`, `Bytes`, `Count`, `Percent`, etc. Los datos con unidades distintas se agregan por separado.
- Las métricas son **regionales**. No se pueden borrar: expiran solas después de 15 meses sin datos nuevos.

La consecuencia más preguntada: estas dos publicaciones crean **dos métricas distintas**.

```bash
# Métrica 1: identidad = (MyApp, Latency, {Env=prod, Host=a})
aws cloudwatch put-metric-data --namespace MyApp --metric-name Latency \
  --dimensions Env=prod,Host=a --value 120 --unit Milliseconds

# Métrica 2: identidad = (MyApp, Latency, {Env=prod, Host=b})
aws cloudwatch put-metric-data --namespace MyApp --metric-name Latency \
  --dimensions Env=prod,Host=b --value 95 --unit Milliseconds
```

Si pides estadísticas de `{Env=prod}`, CloudWatch **no devuelve nada**: esa combinación nunca se publicó. CloudWatch no agrega métricas personalizadas entre dimensiones. Tienes tres salidas:

1. Publicar también la métrica con solo `Env=prod`.
2. En el CloudWatch agent, usar `aggregation_dimensions`.
3. Consultar con `SEARCH` en metric math o con Metrics Insights (`GROUP BY`).

Los servicios de AWS sí publican agregados propios. Por ejemplo, EC2 ofrece `CPUUtilization` por `InstanceId`, por `AutoScalingGroupName`, por `InstanceType` y por `ImageId`.

### 2.2 Resolución y retención

| Tipo | Granularidad | Cómo se activa |
|---|---|---|
| Resolución estándar | 1 minuto | Valor por defecto |
| Alta resolución | 1 segundo | `StorageResolution=1` en `PutMetricData` o en EMF |

Una métrica de alta resolución se puede leer con períodos de 1, 5, 10, 30 segundos o cualquier múltiplo de 60. No confundas **alta resolución** (métrica personalizada, por debajo del minuto) con **detailed monitoring** de EC2 (métricas de AWS cada minuto en vez de cada 5).

La retención no se configura. Los datos se van agregando a períodos más gruesos:

| Período del dato | Disponible durante |
|---|---|
| Menor de 60 s | 3 horas |
| 60 s | 15 días |
| 300 s (5 min) | 63 días |
| 3600 s (1 h) | 455 días (15 meses) |

Implicaciones:

- Un dato de 1 segundo sigue disponible después de 3 horas, pero solo agregado a 1 minuto.
- Para conservar detalle durante años, exporta con **metric streams** a S3. No existe una opción de "aumentar la retención".
- Una métrica sin datos en las últimas 2 semanas deja de aparecer en la consola y en `list-metrics`. Sus datos se siguen leyendo con `get-metric-data` si conoces su nombre y dimensiones.

### 2.3 Estadísticas y percentiles

Estadísticas básicas: `SampleCount`, `Sum`, `Average`, `Minimum`, `Maximum`. Además hay percentiles (`p50`, `p99`, `p99.9`) y otras estadísticas extendidas, como la media recortada (`tm99`).

- Para **latencia**, usa percentiles. El promedio esconde la cola: con 1 % de peticiones a 10 s y el resto a 50 ms, el promedio parece razonable y `p99` no.
- Para **contadores** (errores, peticiones), usa `Sum`. Un `Average` de `HTTPCode_Target_5XX_Count` es una trampa frecuente.
- Para **concurrencia o saturación**, usa `Maximum`.

Los percentiles necesitan datos sin resumir. Si publicas un *statistic set*, solo hay percentiles cuando `SampleCount` es 1 o cuando `Min` y `Max` son iguales. Tampoco hay percentiles si la métrica incluye valores negativos.

### 2.4 Publicar métricas con PutMetricData

```bash
# Valor individual en alta resolución
aws cloudwatch put-metric-data --namespace Checkout --metric-name QueueDepth \
  --value 42 --unit Count --storage-resolution 1

# Statistic set: resumen precalculado para reducir llamadas
aws cloudwatch put-metric-data --namespace Checkout --metric-name OrderValue \
  --statistic-values Sum=1100,Minimum=20,Maximum=500,SampleCount=3 \
  --dimensions Environment=prod

# Lectura: get-metric-statistics usa la forma Name=...,Value=...
aws cloudwatch get-metric-statistics --namespace Checkout --metric-name OrderValue \
  --dimensions Name=Environment,Value=prod \
  --start-time 2026-12-01T00:00:00Z --end-time 2026-12-01T01:00:00Z \
  --period 300 --statistics Sum SampleCount
```

Buenas prácticas:

- Si el dato es esporádico (por ejemplo, errores), publica **0** en vez de no publicar. Así distingues "no hubo errores" de "la aplicación no reporta" y las alarmas no caen en `INSUFFICIENT_DATA`.
- Agrupa datos en una sola llamada. `PutMetricData` tiene una cuota por defecto de 500 TPS por Region y se puede ampliar.
- Una métrica nueva puede tardar hasta 2 minutos en ofrecer estadísticas y hasta 15 minutos en aparecer en `list-metrics`.

La acción de IAM `cloudwatch:PutMetricData` **no admite permisos a nivel de recurso**. Para limitarla se usa la condición `cloudwatch:namespace`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublishOnlyToCheckoutNamespace",
      "Effect": "Allow",
      "Action": "cloudwatch:PutMetricData",
      "Resource": "*",
      "Condition": {
        "StringEquals": { "cloudwatch:namespace": "Checkout" }
      }
    }
  ]
}
```

> **Estado actual.** La documentación recomienda ahora las métricas de **OpenTelemetry** como opción para métricas personalizadas: admiten hasta 150 labels, se consultan con PromQL y permiten alarmas PromQL. El examen DOP-C02 sigue centrado en el modelo clásico de namespace y dimensiones, que continúa vigente.

### 2.5 Embedded Metric Format (EMF)

EMF permite publicar métricas **escribiendo un log en JSON**. CloudWatch Logs lee el objeto `_aws` y crea las métricas de forma asíncrona. Es la opción preferida en Lambda y contenedores porque no añade latencia por llamadas a la API y conserva el evento completo para investigarlo.

```json
{
  "_aws": {
    "Timestamp": 1766707200000,
    "CloudWatchMetrics": [
      {
        "Namespace": "Checkout",
        "Dimensions": [["Service", "Environment"], ["Service"]],
        "Metrics": [
          { "Name": "ProcessingTime", "Unit": "Milliseconds", "StorageResolution": 60 },
          { "Name": "OrdersPlaced", "Unit": "Count" }
        ]
      }
    ]
  },
  "Service": "orders-api",
  "Environment": "prod",
  "ProcessingTime": 87,
  "OrdersPlaced": 1,
  "requestId": "3f2c0f7e-example",
  "customerTier": "gold"
}
```

Lectura del ejemplo:

- `Dimensions` es una lista de conjuntos. Aquí se crean dos series por métrica: por `Service` y `Environment`, y otra solo por `Service`. Es la forma de resolver la falta de agregación de la sección 2.1.
- `requestId` y `customerTier` quedan en el log, buscables con Logs Insights, pero **no** son dimensiones.
- `Timestamp` va en milisegundos.

Límites: 100 definiciones de métricas por evento, 30 claves por conjunto de dimensiones y 1 MB por evento. La entrega es *at-least-once*.

Trampa de costo: si pones `requestId` como dimensión, cada petición crea una métrica personalizada nueva. Los campos de alta cardinalidad van como propiedades, no como dimensiones.

EMF **requiere un log group de clase Standard**.

### 2.6 Metric math y SEARCH

Metric math calcula series nuevas a partir de otras, en gráficos, dashboards y alarmas.

```text
# Tasa de error de Lambda en porcentaje (m1 = Errors, m2 = Invocations)
100 * m1 / m2

# Evitar huecos: trata los períodos sin errores como 0
100 * FILL(m1, 0) / m2

# Uso de concurrencia frente a la cuota de la cuenta (para métricas de uso)
m1 / SERVICE_QUOTA(m1) * 100

# Bytes por segundo a partir de un acumulado por período
m1 / DIFF_TIME(m1)

# Banda de anomalías con ancho 2
ANOMALY_DETECTION_BAND(m1, 2)

# Todas las CPU de instancias, sin enumerarlas: incluye las que se creen después
SEARCH('{AWS/EC2,InstanceId} MetricName="CPUUtilization"', 'Average', 300)

# Suma de todas las series encontradas
SUM(SEARCH('{Checkout,Host} MetricName="OrdersPlaced"', 'Sum', 60))
```

`SEARCH` es ideal en **dashboards dinámicos**, por ejemplo con un Auto Scaling group donde los `InstanceId` cambian. No se puede usar en alarmas porque devuelve varias series. Para alarmar sobre una flota cambiante, usa Metrics Insights o la dimensión agregada (`AutoScalingGroupName`).

### 2.7 Metrics Insights

Es un motor SQL sobre métricas, pensado para flotas.

```sql
-- Las 10 instancias con mayor CPU
SELECT MAX(CPUUtilization)
FROM SCHEMA("AWS/EC2", InstanceId)
GROUP BY InstanceId
ORDER BY MAX() DESC
LIMIT 10
```

```sql
-- Errores 5xx por balanceador
SELECT SUM(HTTPCode_Target_5XX_Count)
FROM SCHEMA("AWS/ApplicationELB", LoadBalancer)
GROUP BY LoadBalancer
ORDER BY SUM() DESC
```

Límites verificados:

- Consulta hasta 2 semanas para visualización; las alarmas evalúan como máximo las 3 horas más recientes.
- Procesa hasta 10,000 métricas y devuelve hasta 500 series.
- No admite períodos menores de un minuto.
- Una consulta por operación `GetMetricData`.
- 200 alarmas de Metrics Insights por Region.

### 2.8 Metric streams

Un metric stream envía métricas de forma continua y con baja latencia a un destino, en lugar de que un tercero haga *polling* a la API.

```mermaid
flowchart TB
  A["Métricas de CloudWatch"] --> B["Metric stream"]:::key --> C["Amazon Data Firehose"]
  C --> D[("S3<br/>JSON u OTel;<br/>Parquet vía Firehose")]
  C --> E["Endpoint HTTP<br/>de un proveedor"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- **Tres formas de crearlo**: custom con tu Firehose, *Quick S3 setup* y *Quick partner setup* (Datadog, Dynatrace, Elastic, Grafana Cloud, New Relic, Splunk, Sumo Logic).
- **Formatos**: JSON, OpenTelemetry 1.0.0 y OpenTelemetry 0.7.0.
- **Filtros**: incluir **o** excluir namespaces y métricas, no ambos a la vez. Hasta 1000 filtros.
- **Estadísticas**: siempre envía `Min`, `Max`, `SampleCount` y `Sum`. Los percentiles y otras estadísticas adicionales se configuran y cuestan más.
- **Costo**: por actualización de métrica, más Firehose. Filtrar namespaces es la palanca principal.
- **Multicuenta**: una monitoring account de cross-account observability puede incluir las métricas de sus source accounts en un mismo stream.
- **Permisos**: el stream usa un rol que confía en `streams.metrics.cloudwatch.amazonaws.com` con `firehose:PutRecord` y `firehose:PutRecordBatch`.

```yaml
Resources:
  MetricsStream:
    Type: AWS::CloudWatch::MetricStream
    Properties:
      Name: metrics-to-s3
      FirehoseArn: !GetAtt MetricsFirehose.Arn
      RoleArn: !GetAtt MetricStreamRole.Arn
      OutputFormat: json
      IncludeFilters:            # No se combina con ExcludeFilters
        - Namespace: AWS/EC2
        - Namespace: AWS/ApplicationELB
      StatisticsConfigurations:  # Percentiles adicionales
        - AdditionalStatistics: [p99]
          IncludeMetrics:
            - Namespace: AWS/ApplicationELB
              MetricName: TargetResponseTime

  MetricStreamRole:
    Type: AWS::IAM::Role
    Properties:
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal:
              Service: streams.metrics.cloudwatch.amazonaws.com
            Action: sts:AssumeRole
      Policies:
        - PolicyName: put-to-firehose
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Effect: Allow
                Action: ["firehose:PutRecord", "firehose:PutRecordBatch"]
                Resource: !GetAtt MetricsFirehose.Arn
```

Cuándo elegirlo: retención de métricas mayor de 15 meses, análisis con Athena o entrega a un proveedor. Cuándo no: si solo quieres una alarma o un dashboard, no hace falta.

## 3. CloudWatch agent

### 3.1 Qué mide EC2 por defecto y qué no

El hipervisor ve la instancia desde fuera. Por eso EC2 publica CPU, red, operaciones de disco de *instance store*, métricas EBS en instancias Nitro, créditos de CPU y status checks, pero no puede ver el interior del sistema operativo.

| Dato | ¿Por defecto? | Cómo obtenerlo |
|---|---|---|
| `CPUUtilization`, `NetworkIn`, `NetworkOut` | Sí, cada 5 min (1 min con detailed monitoring) | Namespace `AWS/EC2` |
| `StatusCheckFailed_*` | Sí, cada 1 min | Namespace `AWS/EC2` |
| `DiskReadOps`, `DiskWriteOps` | Sí, solo instance store | Para EBS, `EBSReadOps` y similares, o `AWS/EBS` |
| **Memoria usada** | **No** | Agente: `mem_used_percent` |
| **Porcentaje de disco usado** | **No** | Agente: `disk_used_percent` |
| **Swap** | **No** | Agente: `swap_used_percent` |
| **Procesos** | **No** | Agente: `processes`, `procstat` |
| **Logs del sistema o la aplicación** | **No** | Agente: sección `logs` |

Detailed monitoring **no** agrega memoria ni disco: solo cambia la frecuencia. Es un distractor clásico.

### 3.2 Instalación y despliegue con Systems Manager

Flujo recomendado para una flota:

```text
1. Rol de instancia: CloudWatchAgentServerPolicy + AmazonSSMManagedInstanceCore
2. Run Command o State Manager: AWS-ConfigureAWSPackage (paquete AmazonCloudWatchAgent)
3. Configuración JSON en Parameter Store: AmazonCloudWatch-linux
4. Run Command o State Manager: AmazonCloudWatch-ManageAgent
   (action=configure, mode=ec2, source=ssm, location=AmazonCloudWatch-linux, restart=yes)
```

- **CloudWatchAgentServerPolicy**: para los servidores. Permite publicar métricas y logs, y **leer** parámetros cuyo nombre empieza por `AmazonCloudWatch-`. Si nombras el parámetro de otra forma, debes ampliar `ssm:GetParameter`.
- **CloudWatchAgentAdminPolicy**: permite además **escribir** en Parameter Store. Se usa solo en la máquina donde generas la configuración, no en toda la flota.
- Con **State Manager** la asociación se aplica a instancias nuevas que cumplan el tag. Con Run Command se ejecuta una vez.

Generar y arrancar manualmente:

```bash
# Asistente interactivo: genera el JSON y opcionalmente lo guarda en Parameter Store
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-config-wizard

# Descargar configuración de Parameter Store y arrancar
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
  -a fetch-config -m ec2 -s -c ssm:AmazonCloudWatch-linux

# Agregar una segunda configuración sin reemplazar la primera
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
  -a append-config -m ec2 -s -c file:/opt/app/cw-extra.json

# Estado
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a status
```

`fetch-config` **reemplaza** la configuración; `append-config` la combina. Si un equipo de plataforma y otro de aplicación tienen archivos separados, el segundo debe usar `append-config`.

Rutas útiles en Linux:

- Configuración: `/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json`, con copias en `etc/amazon-cloudwatch-agent.d`.
- Log del propio agente: `/opt/aws/amazon-cloudwatch-agent/logs/amazon-cloudwatch-agent.log`.

En Windows la configuración está en `$Env:ProgramData\Amazon\AmazonCloudWatchAgent\`.

### 3.3 Configuración completa para Linux

El JSON real no admite comentarios. La explicación va después del bloque.

```json
{
  "agent": {
    "metrics_collection_interval": 60,
    "run_as_user": "cwagent",
    "logfile": "/opt/aws/amazon-cloudwatch-agent/logs/amazon-cloudwatch-agent.log",
    "debug": false
  },
  "metrics": {
    "namespace": "Checkout/Hosts",
    "append_dimensions": {
      "AutoScalingGroupName": "${aws:AutoScalingGroupName}",
      "InstanceId": "${aws:InstanceId}",
      "InstanceType": "${aws:InstanceType}"
    },
    "aggregation_dimensions": [["AutoScalingGroupName"], ["InstanceId"], []],
    "force_flush_interval": 60,
    "metrics_collected": {
      "cpu": {
        "measurement": ["cpu_usage_idle", "cpu_usage_iowait"],
        "totalcpu": true,
        "resources": ["*"]
      },
      "mem": {
        "measurement": ["mem_used_percent"]
      },
      "swap": {
        "measurement": ["swap_used_percent"]
      },
      "disk": {
        "measurement": ["used_percent", "inodes_free"],
        "resources": ["/", "/data"],
        "ignore_file_system_types": ["sysfs", "devtmpfs", "tmpfs"]
      },
      "procstat": [
        {
          "pattern": "java.*orders-api",
          "measurement": ["cpu_usage", "memory_rss", "pid_count"],
          "metrics_collection_interval": 10
        }
      ],
      "statsd": {
        "service_address": ":8125",
        "metrics_collection_interval": 10,
        "metrics_aggregation_interval": 60
      },
      "collectd": {
        "service_address": "udp://127.0.0.1:25826",
        "metrics_aggregation_interval": 60
      }
    }
  },
  "logs": {
    "logs_collected": {
      "files": {
        "collect_list": [
          {
            "file_path": "/var/log/orders-api/app-*.log",
            "log_group_name": "/checkout/prod/orders-api",
            "log_stream_name": "{instance_id}",
            "retention_in_days": 30,
            "log_group_class": "STANDARD",
            "timestamp_format": "%Y-%m-%dT%H:%M:%S",
            "timezone": "UTC",
            "multi_line_start_pattern": "{timestamp_format}",
            "filters": [
              { "type": "exclude", "expression": "GET /healthz" }
            ]
          },
          {
            "file_path": "/var/log/secure",
            "log_group_name": "/checkout/prod/os-secure",
            "log_stream_name": "{instance_id}",
            "retention_in_days": 365
          }
        ]
      }
    },
    "force_flush_interval": 5
  }
}
```

Sección `agent`:

- `metrics_collection_interval`: por defecto 60 s. Un valor menor de 60 publica **métricas de alta resolución**, con mayor costo.
- `run_as_user`: por defecto `root`. Si usas otro usuario, necesita lectura sobre los logs y ejecución sobre los directorios que los contienen. Es la causa número uno de "métricas sí, logs no".
- `region` y `credentials.role_arn`: permiten enviar a otra Region o asumir un rol en otra cuenta.

Sección `metrics`:

- `namespace`: por defecto `CWAgent`.
- `append_dimensions` global: **solo** acepta `ImageId`, `InstanceId`, `InstanceType` y `AutoScalingGroupName`. Al usarlo, se elimina la dimensión `host`. Las dimensiones propias (por ejemplo `Environment`) van en el `append_dimensions` de cada tipo de métrica.
- `aggregation_dimensions`: publica series adicionales. `["AutoScalingGroupName"]` permite una alarma o política de escalado por memoria a nivel de grupo; `[]` agrega todo.
- `drop_original_metrics`: evita pagar la serie original si solo quieres la agregada.
- `metrics_destinations`: puede ser `cloudwatch` o `amp` (Amazon Managed Service for Prometheus).
- `endpoint_override`: apunta a un VPC interface endpoint cuando la instancia no tiene salida a internet.

Sección `logs`:

- `file_path` admite comodines y `**`. Si varios archivos coinciden, el agente envía **solo el más reciente** según su fecha de modificación. Es ideal para rotación, pero no para leer varios archivos activos a la vez con un mismo patrón: en ese caso, declara una entrada por archivo.
- `log_stream_name`: por defecto usa el instance ID. Admite `{instance_id}`, `{hostname}`, `{local_hostname}` e `{ip_address}`.
- `retention_in_days`: si lo omites, un log group nuevo **no expira nunca**.
- `filters`: descarta en origen. Reduce el costo de ingesta, que suele ser el componente mayor.
- `multi_line_start_pattern`: junta stack traces en un solo evento.

### 3.4 procstat

Mide procesos individuales: CPU, memoria, descriptores abiertos y número de procesos. Se elige el proceso con **uno** de estos selectores:

| Selector | Qué compara |
|---|---|
| `pid_file` | Archivo con el PID |
| `exe` | Regex sobre el nombre del ejecutable |
| `pattern` | Regex sobre la línea de comandos completa |

Si defines varios, solo se usa uno: primero `pid_file`, luego `exe`. No funciona en Fargate.

Caso de examen: "alertar si el proceso `nginx` deja de ejecutarse, sin cambiar la aplicación". Respuesta: `procstat` con `pid_count` y una alarma sobre valor menor de 1, con **missing data como `breaching`**.

### 3.5 StatsD y collectd

| | StatsD | collectd |
|---|---|---|
| Sistema operativo | Linux y Windows | Solo Linux |
| Puerto por defecto | UDP 8125 | UDP 25826, en 127.0.0.1 |
| Quién emite | Tu código | El daemon collectd con sus plugins |
| Caso de uso | Métricas de negocio desde la aplicación | Métricas de software instalado, como bases de datos o servidores web |

```bash
# Formato StatsD: Nombre:valor|tipo|@frecuencia|#tag:valor
echo "orders.placed:1|c|#env:prod,tier:gold" | nc -u -w1 127.0.0.1 8125
```

En collectd, `collectd_security_level` es `encrypt` por defecto y exige un archivo de autenticación (`/etc/collectd/auth_file`). Si no llegan métricas de collectd, revisa eso primero.

### 3.6 Servidores on-premises

Diferencias respecto a EC2:

- No hay rol de instancia ni metadatos. Usa `-m onPremise`.
- **Credenciales**: el agente lee un perfil llamado `AmazonCloudWatchAgent` de un archivo de credenciales, que se indica en `common-config.toml`. La Region sale de ese mismo perfil.
- Con **hybrid activation** de Systems Manager, el servidor aparece como nodo administrado `mi-...`, y puedes distribuir el agente y su configuración igual que en EC2. Las credenciales temporales de la activación evitan claves de larga duración si configuras el agente para usar ese archivo de credenciales.

```toml
# /opt/aws/amazon-cloudwatch-agent/etc/common-config.toml
[credentials]
  shared_credential_profile = "AmazonCloudWatchAgent"
  shared_credential_file = "/etc/aws/credentials"
```

> El **CloudWatch Logs agent** antiguo (`awslogs`) y los scripts Perl de monitoreo son soluciones obsoletas. Si aparecen en una opción junto con el "unified CloudWatch agent", la respuesta es el agente unificado.

## 4. CloudWatch Logs

### 4.1 Estructura

- **Log event**: timestamp y mensaje, máximo 1 MB.
- **Log stream**: secuencia de eventos de una misma fuente (una instancia, un contenedor, un entorno de ejecución de Lambda).
- **Log group**: conjunto de streams que comparten retención, cifrado, clase, filtros y permisos. Es la unidad de configuración.

La retención es **Never expire** por defecto. Valores válidos en días: 1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1827, 2192, 2557, 2922, 3288 y 3653.

```bash
aws logs create-log-group --log-group-name /checkout/prod/orders-api \
  --log-group-class STANDARD
aws logs put-retention-policy --log-group-name /checkout/prod/orders-api \
  --retention-in-days 30
```

Para imponer retención en toda la organización, el patrón habitual es una regla de EventBridge sobre `CreateLogGroup` (vía CloudTrail) que invoca una Lambda con `PutRetentionPolicy`, o la regla administrada de Config `cw-loggroup-retention-period-check` con remediación.

### 4.2 Clases de log group

La clase se elige al crear el log group y **no se puede cambiar después**.

| Capacidad | Standard | Essentials (antes Infrequent Access) | Delivery |
|---|---|---|---|
| Propósito | Uso operativo completo | Consulta ocasional, menor costo de ingesta | Solo reenviar logs de Lambda a S3 o Firehose |
| Logs Insights | Sí | Sí, sin `pattern`, `diff`, `unmask` ni `filterIndex` | No |
| Metric filters | Sí | **No** | No |
| Subscription filters | Sí | **No** | No |
| Live Tail | Sí | **No** | No |
| EMF | Sí | **No** | No |
| Anomaly detection y transformers | Sí | **No** | No |
| `GetLogEvents` y `FilterLogEvents` | Sí | **No** | No |
| Exportar a S3 | Sí | Sí | No |
| KMS y data protection | Sí | Sí | No aplica al caso típico |
| Retención | Configurable | Configurable | Fija de 2 días |

> **Estado actual.** Infrequent Access se renombró a **Essentials**. Desde diciembre de 2026 las API de lectura devuelven `ESSENTIALS`, y como entrada se aceptan ambos valores. En el examen es probable que veas todavía "Infrequent Access" o `INFREQUENT_ACCESS`.

Trampa: el ahorro está en la **ingesta**. El almacenamiento y las consultas cuestan lo mismo que en Standard. Y si el escenario pide una alarma desde los logs, la clase económica queda descartada porque no admite metric filters ni EMF.

### 4.3 Permisos para escribir logs

Permisos mínimos de una aplicación:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "WriteApplicationLogs",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogStreams"
      ],
      "Resource": "arn:aws:logs:us-east-1:111122223333:log-group:/checkout/prod/*"
    }
  ]
}
```

Hay dos mecanismos distintos y el examen los mezcla:

- **Identity policy en un rol**: para EC2, ECS, Lambda y API Gateway.
- **Resource policy de CloudWatch Logs**: para que un *servicio* escriba directamente. Por ejemplo, Route 53 (`route53.amazonaws.com`), EventBridge (`events.amazonaws.com`) o los vended logs (`delivery.logs.amazonaws.com`). Hay un máximo de 10 resource policies por Region y cuenta, así que conviene usar comodines en los nombres.

```bash
aws logs put-resource-policy --policy-name eventbridge-to-logs --policy-document '{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": ["events.amazonaws.com", "delivery.logs.amazonaws.com"] },
    "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
    "Resource": "arn:aws:logs:us-east-1:111122223333:log-group:/aws/events/*:*"
  }]
}'
```

### 4.4 Cifrado con KMS

CloudWatch Logs **siempre cifra en reposo** y usa TLS en tránsito. Asociar una clave propia (customer managed key) agrega control: política, rotación, auditoría en CloudTrail y revocación.

Requisitos y comportamiento:

- Solo claves **simétricas**, en la misma Region que el log group.
- La key policy debe permitir al principal `logs.REGION.amazonaws.com`. Dar permisos en IAM al usuario no basta.
- Solo afecta a los datos **ingeridos después** de asociar la clave. El cambio puede tardar hasta 5 minutos.
- Al desasociarla, los datos antiguos siguen cifrados con esa clave. Si la deshabilitas o eliminas, esos logs **dejan de poder leerse**.
- En un log group existente se asocia con la CLI o la API, no desde la consola.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AccountAdministration",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:root" },
      "Action": "kms:*",
      "Resource": "*"
    },
    {
      "Sid": "AllowCloudWatchLogs",
      "Effect": "Allow",
      "Principal": { "Service": "logs.us-east-1.amazonaws.com" },
      "Action": [
        "kms:Encrypt",
        "kms:Decrypt",
        "kms:ReEncrypt*",
        "kms:GenerateDataKey*",
        "kms:Describe*"
      ],
      "Resource": "*",
      "Condition": {
        "ArnLike": {
          "kms:EncryptionContext:aws:logs:arn": "arn:aws:logs:us-east-1:111122223333:log-group:/checkout/prod/*"
        }
      }
    }
  ]
}
```

```bash
aws logs associate-kms-key --log-group-name /checkout/prod/orders-api \
  --kms-key-id arn:aws:kms:us-east-1:111122223333:key/11112222-3333-4444-5555-666677778888
```

La condición con el *encryption context* limita el uso de la clave a esos log groups. Es la respuesta cuando piden "least privilege" en la key policy.

Si el requisito es que **ni AWS vea el texto claro**, el cifrado del lado del servidor no alcanza: hay que cifrar en el cliente (por ejemplo, con AWS Encryption SDK) antes de enviar el log. A cambio, pierdes la búsqueda sobre esos campos.

### 4.5 Data protection policies

Detectan y **enmascaran datos sensibles** (correos, tarjetas, credenciales) con identificadores administrados o regex propias.

- Se aplican a un log group o a toda la cuenta.
- Enmascaran en todos los puntos de salida: consola, Insights, metric filters y subscription filters.
- Solo cubren datos ingeridos **después** de crear la política.
- Ver el dato original exige el permiso `logs:Unmask` y, en Insights, el comando `unmask`.
- Los hallazgos se auditan hacia CloudWatch Logs, S3 o Firehose, y la métrica `LogEventsWithFindings` permite crear alarmas.

```json
{
  "Name": "mask-pii",
  "Version": "2021-06-01",
  "Statement": [
    {
      "Sid": "audit",
      "DataIdentifier": ["arn:aws:dataprotection::aws:data-identifier/EmailAddress"],
      "Operation": {
        "Audit": {
          "FindingsDestination": {
            "CloudWatchLogs": { "LogGroup": "/security/pii-findings" }
          }
        }
      }
    },
    {
      "Sid": "redact",
      "DataIdentifier": ["arn:aws:dataprotection::aws:data-identifier/EmailAddress"],
      "Operation": { "Deidentify": { "MaskConfig": {} } }
    }
  ]
}
```

La política necesita **ambos** bloques, `Audit` y `Deidentify`, con la misma lista de identificadores. No la confundas con **Amazon Macie**, que busca datos sensibles en objetos de **S3**.

### 4.6 Sintaxis de filtros y patrones

La usan metric filters, subscription filters, `FilterLogEvents` y Live Tail. Es distinta del lenguaje de Logs Insights. Distingue mayúsculas de minúsculas.

**Texto sin estructura**

| Patrón | Coincide con |
|---|---|
| `ERROR` | Eventos que contienen ERROR |
| `ERROR timeout` | Contienen **ambos** términos (AND) |
| `?ERROR ?WARN` | Contienen **alguno** (OR) |
| `"Internal Server Error"` | La frase exacta |
| `ERROR -healthcheck` | Contienen ERROR y no healthcheck |
| `%5[0-9]{2}%` | Expresión regular |
| `" "` | Todos los eventos |

No mezcles `?` con términos sin `?`: los opcionales se ignoran. Por ejemplo, `?ERROR ?WARN checkout` se comporta como `checkout`.

**JSON**

```text
{ $.level = "ERROR" }
{ $.status >= 500 && $.path = "/checkout*" }
{ ($.errorCode = "*UnauthorizedOperation") || ($.errorCode = "AccessDenied*") }
{ $.user.id NOT EXISTS }
{ $.error IS NULL }
{ $.retry IS TRUE }
{ $.items[0].sku = "A-100" }
{ $.['http.status_code'] = 503 }
{ $.sourceIPAddress = %^10\.1\..*% }
```

No existen `IS NOT` ni `EXISTS`. Las regex van entre `%`, no admiten paréntesis, y hay un máximo de 2 por patrón y 5 patrones con regex por log group.

**Delimitado por espacios**

```text
# Evento:
127.0.0.1 - frank [10/Oct/2025:13:25:15 -0700] "GET /index.html HTTP/1.0" 404 1534

# Errores 4xx
[ip, id, user, timestamp, request, status_code=4*, size]

# 5xx en /checkout; los corchetes y las comillas del evento cuentan como un solo campo
[ip, id, user, timestamp, request=*/checkout*, status_code=5*, size]

# No sé cuántos campos hay al principio
[..., status_code=404 || status_code=410, size]
```

### 4.7 Metric filters

Convierten coincidencias en una métrica. Características que se preguntan:

- **No son retroactivos**: solo cuentan eventos que llegan después de crearlos.
- Solo en clase **Standard**. Hasta 100 por log group.
- El valor puede ser fijo (`1`) o extraído del evento (`$.latency`, `$size`).
- **Default value**: se emite cuando llegan logs y ninguno coincide. Si no llega ningún log, no se emite nada.
- **Dimensiones**: hasta 3, solo con patrones JSON o delimitados. Una métrica **con dimensiones no puede tener default value**.
- Si un filtro genera demasiadas combinaciones de dimensiones (la documentación cita 1000 pares distintos en cierto lapso), CloudWatch Logs lo **deshabilita** para evitar cargos accidentales.

```yaml
Resources:
  Server5xxFilter:
    Type: AWS::Logs::MetricFilter
    Properties:
      LogGroupName: /checkout/prod/access
      FilterPattern: '[ip, id, user, timestamp, request, status_code=5*, size]'
      MetricTransformations:
        - MetricNamespace: Checkout/Web
          MetricName: Http5xx
          MetricValue: "1"
          DefaultValue: 0        # Evita INSUFFICIENT_DATA cuando hay tráfico sin errores
          Unit: Count

  LatencyFilter:
    Type: AWS::Logs::MetricFilter
    Properties:
      LogGroupName: /checkout/prod/orders-api
      FilterPattern: '{ $.latencyMs = * && $.operation = * }'
      MetricTransformations:
        - MetricNamespace: Checkout/Api
          MetricName: Latency
          MetricValue: $.latencyMs   # Valor tomado del evento
          Unit: Milliseconds
          Dimensions:                # Con dimensiones no se permite DefaultValue
            - Key: Operation
              Value: $.operation
```

Ejemplo de seguridad clásico, sobre el log group de CloudTrail: uso del usuario root.

```text
{ $.userIdentity.type = "Root" && $.userIdentity.invokedBy NOT EXISTS && $.eventType != "AwsServiceEvent" }
```

Prueba el patrón antes de crearlo:

```bash
aws logs test-metric-filter \
  --filter-pattern '{ $.status >= 500 }' \
  --log-event-messages '{"status":503}' '{"status":200}'
```

### 4.8 Subscription filters

Entregan logs casi en tiempo real (normalmente en menos de 3 minutos) a un destino.

| Destino | Cuándo elegirlo |
|---|---|
| **Kinesis Data Streams** | Varios consumidores, relectura, procesamiento propio, cuentas cruzadas |
| **Amazon Data Firehose** | Archivar en S3, OpenSearch, Splunk o un proveedor, sin código |
| **Lambda** | Transformar o reaccionar evento por evento |
| **OpenSearch Service** | Búsqueda; la consola crea una Lambda intermedia |
| **Endpoint HTTPS OTLP** | Opción nueva, solo en la misma cuenta |

Detalles operativos:

- Hasta **5 subscription filters por log group**, además de uno a nivel de cuenta por Region.
- Los datos llegan comprimidos con **gzip**. En Lambda, además, en base64 dentro de `awslogs.data`.
- Kinesis y Firehose requieren un **rol** que CloudWatch Logs asume (`--role-arn`). Lambda requiere un **resource-based permission** (`lambda add-permission` con principal `logs.amazonaws.com`).
- Los errores recuperables se reintentan durante 24 horas. Los no recuperables, como `AccessDenied` o `ResourceNotFound`, deshabilitan el filtro hasta 10 minutos y esos logs se **pierden**.
- Métricas para vigilarlo en `AWS/Logs`: `ForwardedLogEvents`, `DeliveryErrors` y `DeliveryThrottling`.

```python
import base64
import gzip
import json


def handler(event, context):
    """Decodifica un lote entregado por un subscription filter."""
    payload = gzip.decompress(base64.b64decode(event["awslogs"]["data"]))
    data = json.loads(payload)

    # CONTROL_MESSAGE: CloudWatch Logs comprueba que el destino es accesible
    if data["messageType"] == "CONTROL_MESSAGE":
        return

    for log_event in data["logEvents"]:
        print(json.dumps({
            "group": data["logGroup"],
            "stream": data["logStream"],
            "ts": log_event["timestamp"],
            "message": log_event["message"],
        }))
```

**Suscripción a nivel de cuenta**: cubre todos los log groups actuales y futuros de la Region, sin automatización propia.

```bash
aws logs put-account-policy \
  --policy-name org-log-forwarding \
  --policy-type SUBSCRIPTION_FILTER_POLICY \
  --scope ALL \
  --selection-criteria 'LogGroupName NOT IN ["/aws/lambda/log-processor", "/aws/kinesisfirehose/logs"]' \
  --policy-document '{
    "DestinationArn": "arn:aws:firehose:us-east-1:111122223333:deliverystream/central-logs",
    "RoleArn": "arn:aws:iam::111122223333:role/CWLtoFirehose",
    "FilterPattern": "",
    "Distribution": "Random"
  }'
```

**Recursión infinita**: si el filtro incluye los logs de la propia Lambda o de otro componente que procesa la entrega, cada entrega genera más logs, que generan más entregas. Excluye esos log groups con `selection-criteria`.

### 4.9 Exportar a S3 frente a suscribirse

| | `CreateExportTask` | Subscription filter + Firehose |
|---|---|---|
| Modo | Lote, bajo demanda | Continuo |
| Latencia | Los datos pueden tardar hasta 12 h en estar disponibles para exportar | Minutos |
| Concurrencia | **1 tarea activa por cuenta** | Sin ese límite |
| Datos históricos | **Sí** | No, solo desde que se crea |
| Formato | gzip | gzip, Parquet, ORC, particionado |
| Caso típico | Migrar o archivar una vez | Archivado permanente, analítica |

Un escenario completo suele necesitar ambos: la tarea de exportación para el histórico y la suscripción para lo nuevo. Si dice "near real time" u "ongoing", `CreateExportTask` programado con Lambda es el distractor.

El bucket de exportación necesita una bucket policy que permita a `logs.REGION.amazonaws.com` las acciones `s3:GetBucketAcl` y `s3:PutObject`. Admite SSE-S3 y SSE-KMS, no DSSE-KMS.

### 4.10 Logs Insights

Consulta interactiva sobre uno o varios log groups. Descubre campos automáticamente en JSON y en logs conocidos (Lambda, VPC Flow Logs, Route 53, CloudTrail). Campos de sistema: `@timestamp`, `@message`, `@logStream`, `@log`, `@ingestionTime`.

Comandos principales: `fields`, `filter`, `stats`, `sort`, `limit`, `parse`, `display`, `dedup`, `pattern`, `diff`, `anomaly`, `unmask`, `unnest`, `join`, `lookup` y `filterIndex`.

```text
# 1. Últimos 50 errores
fields @timestamp, @logStream, @message
| filter @message like /(?i)(error|exception)/
| sort @timestamp desc
| limit 50
```

```text
# 2. Errores por minuto, para graficar
filter level = "ERROR"
| stats count(*) as errors by bin(1m)
```

```text
# 3. Percentiles de latencia por operación (logs JSON)
filter ispresent(latencyMs)
| stats avg(latencyMs) as avg_ms, pct(latencyMs, 95) as p95, pct(latencyMs, 99) as p99, count(*) as n by operation
| sort p99 desc
```

```text
# 4. Texto sin estructura: extraer campos con parse
parse @message "user=* action=* status=*" as user, action, status
| filter status = "denied"
| stats count(*) as denied by user
| sort denied desc
| limit 20
```

```text
# 5. parse con expresión regular y grupos con nombre
parse @message /status=(?<code>\d{3}) duration=(?<ms>\d+)/
| stats count(*) as n, max(ms) as max_ms by code
```

```text
# 6. Lambda: cold starts y su duración
filter @type = "REPORT"
| stats count(*) as invocations, count(@initDuration) as cold_starts, avg(@initDuration) as avg_init_ms by bin(5m)
```

```text
# 7. Lambda: memoria sobredimensionada
filter @type = "REPORT"
| stats max(@memorySize / 1000 / 1000) as provisioned_mb, max(@maxMemoryUsed / 1000 / 1000) as max_used_mb
```

```text
# 8. Lambda: timeouts
filter @message like /Task timed out/
| stats count(*) as timeouts by bin(15m)
```

```text
# 9. VPC Flow Logs: principales orígenes rechazados
filter action = "REJECT"
| stats count(*) as rejects, sum(bytes) as total_bytes by srcAddr, dstPort
| sort rejects desc
| limit 25
```

```text
# 10. CloudTrail: quién modificó security groups
filter eventSource = "ec2.amazonaws.com" and eventName like /SecurityGroup(Ingress|Egress)/
| fields @timestamp, eventName, userIdentity.arn, sourceIPAddress, requestParameters.groupId
| sort @timestamp desc
```

```text
# 11. CloudTrail: accesos denegados por identidad
filter errorCode like /AccessDenied|UnauthorizedOperation/
| stats count(*) as denied by userIdentity.arn, eventSource, eventName
| sort denied desc
```

```text
# 12. Agrupar mensajes parecidos y comparar con el período anterior (solo Standard)
filter level = "ERROR"
| pattern @message
| sort @sampleCount desc
```

```text
# 13. Un registro por petición: el más reciente
fields @timestamp, requestId, status
| sort @timestamp desc
| dedup requestId
```

Optimización y costo:

- Pagas por **datos escaneados**. Reduce el rango temporal y elige menos log groups. Un `limit` no reduce lo escaneado.
- **Field indexes** permiten saltar eventos que no contienen el valor. El filtro debe ser de igualdad (`requestId = "abc"`) y la clase, Standard.
- Hay tres lenguajes: Logs Insights QL, OpenSearch PPL y OpenSearch SQL.
- Hasta 100 consultas QL concurrentes, y 15 en PPL o SQL.
- Las **scheduled queries** ejecutan consultas recurrentes y envían el resultado a S3 o EventBridge.
- Con cross-account observability, una monitoring account consulta log groups de sus source accounts.

### 4.11 Live Tail, anomalías y transformaciones

- **Live Tail**: vista en vivo de los eventos que llegan, con filtro y resaltado. Hasta 15 sesiones concurrentes y 10 log groups por sesión. Es el equivalente del Live Tail de Datadog. También en CLI: `aws logs start-live-tail`.
- **Log anomaly detection**: aprende patrones durante unas 2 semanas y señala mensajes nuevos o frecuencias inusuales. Permite crear una alarma sin definir umbrales ni patrones.
- **Log transformers**: convierten logs a JSON estructurado en la ingesta, con parsers para formatos conocidos o reglas propias. Solo en Standard. Se conserva el original y la versión transformada. `GetLogEvents` y `FilterLogEvents` devuelven el original; Insights, metric filters y subscription filters pueden usar la versión transformada. Un transformer del log group tiene prioridad sobre el de cuenta.

> **Estado actual.** Existen **log alarms** (`PutLogAlarm`), que evalúan una consulta programada de Logs Insights sin crear antes un metric filter. En el examen, el camino esperado para alarmar desde logs sigue siendo metric filter o EMF más una alarma de métrica.

## 5. Centralizar logs entre cuentas

### 5.1 Destinos de suscripción

El patrón clásico del examen usa un **CloudWatch Logs destination** en la cuenta receptora.

```mermaid
flowchart TB
  subgraph A["Cuenta A (111122223333)"]
    L["Log group"] --> F["Subscription filter<br/>con destination-arn"]
  end
  subgraph B["Cuenta de logs (444455556666)"]
    D["<b>Logs destination</b><br/>access policy: quién puede suscribirse<br/>rol: logs.amazonaws.com puede escribir"]:::key --> K["Kinesis Data Streams / Firehose"]
    K --> S[("S3<br/>archivo")]
    K --> O["OpenSearch<br/>búsqueda"]
  end
  F --> D
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Pasos en la **cuenta receptora**:

```bash
# 1. Stream
aws kinesis create-stream --stream-name central-logs --shard-count 4

# 2. Rol que confía en logs.amazonaws.com y permite kinesis:PutRecord
#    La trust policy usa aws:SourceArn con las cuentas de origen y destino

# 3. Destination
aws logs put-destination \
  --destination-name central-logs \
  --target-arn arn:aws:kinesis:us-east-1:444455556666:stream/central-logs \
  --role-arn arn:aws:iam::444455556666:role/CWLtoKinesis

# 4. Política del destination
aws logs put-destination-policy \
  --destination-name central-logs \
  --access-policy file://destination-policy.json
```

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowOrganization",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "logs:PutSubscriptionFilter",
      "Resource": "arn:aws:logs:us-east-1:444455556666:destination:central-logs",
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" }
      }
    }
  ]
}
```

Paso en la **cuenta de origen**:

```bash
aws logs put-subscription-filter \
  --log-group-name /checkout/prod/orders-api \
  --filter-name to-central \
  --filter-pattern "" \
  --destination-arn arn:aws:logs:us-east-1:444455556666:destination:central-logs
```

Reglas:

- El log group y el destination deben estar en la **misma Region**. El stream detrás del destination puede estar en otra.
- Apuntar directamente al ARN de un stream, Firehose o Lambda **de otra cuenta no funciona**: solo sirve dentro de la misma cuenta.
- Usar `aws:PrincipalOrgID` evita editar la política cada vez que se crea una cuenta.

### 5.2 Log centralization

CloudWatch Logs ofrece ahora una centralización administrada: **reglas de Organizations** que copian logs de cuentas y Regions a una cuenta de destino, con una Region de respaldo opcional.

- Requiere trusted access con Organizations. La administra la management account o un delegated administrator.
- Solo copia datos nuevos.
- Agrega contexto con `@aws.account`, `@aws.region` y `@source.log`.
- Si el destino usa una clave de KMS propia, la clave necesita el tag `LogsManaged=true`.

### 5.3 Comparación de estrategias

| Necesidad | Solución | Por qué no las otras |
|---|---|---|
| Ver métricas, logs y trazas de varias cuentas sin copiar datos | Cross-account observability (OAM) | Una suscripción duplica datos y costo |
| Copia de logs en una cuenta de auditoría, con mínima operación | Log centralization | OAM no copia: si se borra el original, se pierde |
| Entregar a S3, OpenSearch o Splunk con transformación | Destination + Firehose | Log centralization deja los datos en CloudWatch Logs |
| Auditoría de API de toda la organización | Organization trail a un bucket central | No hace falta suscribir log groups |
| Logs que nacen en S3 (ALB, CloudFront clásico) | Bucket central con bucket policy | No pasan por CloudWatch Logs |

## 6. Amazon Data Firehose

### 6.1 Componentes

Firehose es un servicio administrado que **recibe, almacena en buffer, transforma y entrega**. No hay shards ni consumidores que administrar, y escala solo. Antes se llamaba Kinesis Data Firehose.

```mermaid
flowchart TB
  subgraph O["Origen"]
    direction LR
    O1["Direct PUT"]
    O2["Kinesis Data Streams"]
    O3["Amazon MSK"]
    O4["CloudWatch Logs"]
  end
  P["<b>Procesamiento</b><br/>descompresión de CloudWatch Logs<br/>Lambda (transformar, filtrar)<br/>conversión a Parquet u ORC<br/>particionado dinámico"]:::key
  subgraph D["Destino"]
    direction LR
    D1[("S3")]
    D2["Redshift<br/>(vía S3 + COPY)"]
    D3["OpenSearch Service /<br/>Serverless"]
    D4["Splunk, HTTP endpoint,<br/>Iceberg, Snowflake"]
  end
  O --> P --> D
  P --> E[("S3: errores<br/>y backup")]:::bad
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Es **casi en tiempo real**, no en tiempo real: entrega cuando se llena el buffer **o** vence el intervalo, lo primero que ocurra. En S3 los valores por defecto son 5 MB y 300 segundos.

Límites útiles:

- Registro máximo de 1,000 KiB. `PutRecordBatch`: 500 registros o 4 MiB.
- Con Direct PUT, retiene datos hasta **24 horas** si el destino falla. Con Kinesis como origen, manda la retención del stream.
- El cobro redondea cada registro al múltiplo de 5 KB superior, así que muchos registros pequeños salen caros. Agrégalos antes.

> **Estado actual.** El destino **Snowflake** deja de aceptar clientes nuevos el 14 de enero de 2027 y termina el 15 de diciembre de 2027.

### 6.2 Transformación con Lambda

Firehose invoca la función de forma síncrona con un lote. La función debe devolver **todos** los `recordId` recibidos, con un resultado:

| `result` | Efecto |
|---|---|
| `Ok` | Se entrega |
| `Dropped` | Se descarta intencionalmente, sin contarse como error |
| `ProcessingFailed` | Va al prefijo de errores `processing-failed/` |

```python
import base64
import json


def handler(event, context):
    output = []
    for record in event["records"]:
        try:
            payload = json.loads(base64.b64decode(record["data"]))
            if payload.get("path") == "/healthz":
                output.append({
                    "recordId": record["recordId"],
                    "result": "Dropped",
                    "data": record["data"],
                })
                continue

            payload.pop("password", None)
            line = json.dumps(payload) + "\n"  # Un objeto por línea para Athena
            output.append({
                "recordId": record["recordId"],
                "result": "Ok",
                "data": base64.b64encode(line.encode()).decode(),
            })
        except (ValueError, UnicodeDecodeError):
            output.append({
                "recordId": record["recordId"],
                "result": "ProcessingFailed",
                "data": record["data"],
            })
    return {"records": output}
```

Límites: payload de 6 MB por invocación, timeout de hasta 5 minutos, buffer de 0.2 a 3 MB (1 MB por defecto). Si la invocación falla, reintenta 3 veces y envía el lote a `processing-failed/`.

### 6.3 Conversión a Parquet u ORC

Athena cobra por datos escaneados. El formato columnar comprimido reduce mucho el costo y el tiempo.

- La entrada debe ser **JSON**. Si llega CSV o texto, transforma antes con Lambda.
- El esquema sale de una tabla de **AWS Glue Data Catalog**. El rol de Firehose necesita permisos sobre Glue.
- Deserializador: OpenX JSON SerDe o Hive JSON SerDe.
- Un array de objetos JSON no es una entrada válida: deben ser objetos individuales.

### 6.4 Particionado dinámico

Escribe en prefijos S3 según el contenido del registro.

- Las claves se obtienen con expresiones **jq** (inline parsing) o en la Lambda.
- Solo para destino **S3**.
- Se habilita **únicamente al crear** el stream, y no se puede deshabilitar después.
- 500 particiones activas por defecto. Si se supera, los registros excedentes van al prefijo de errores.

```yaml
Resources:
  LogsFirehose:
    Type: AWS::KinesisFirehose::DeliveryStream
    Properties:
      DeliveryStreamType: DirectPut
      DeliveryStreamEncryptionConfigurationInput:
        KeyType: CUSTOMER_MANAGED_CMK
        KeyARN: !GetAtt LogsKey.Arn
      ExtendedS3DestinationConfiguration:
        BucketARN: !GetAtt LogsBucket.Arn
        RoleARN: !GetAtt FirehoseRole.Arn
        Prefix: "service=!{partitionKeyFromQuery:service}/dt=!{timestamp:yyyy-MM-dd}/"
        ErrorOutputPrefix: "errors/!{firehose:error-output-type}/dt=!{timestamp:yyyy-MM-dd}/"
        BufferingHints:
          SizeInMBs: 128          # Objetos grandes: mejor para Athena
          IntervalInSeconds: 300
        DynamicPartitioningConfiguration:
          Enabled: true           # Solo al crear el stream
        ProcessingConfiguration:
          Enabled: true
          Processors:
            - Type: MetadataExtraction
              Parameters:
                - ParameterName: MetadataExtractionQuery
                  ParameterValue: "{service: .service}"
                - ParameterName: JsonParsingEngine
                  ParameterValue: JQ-1.6
        DataFormatConversionConfiguration:
          Enabled: true
          InputFormatConfiguration:
            Deserializer:
              OpenXJsonSerDe: {}
          OutputFormatConfiguration:
            Serializer:
              ParquetSerDe:
                Compression: SNAPPY
          SchemaConfiguration:
            DatabaseName: !Ref LogsDatabase
            TableName: !Ref LogsTable
            RoleARN: !GetAtt FirehoseRole.Arn
            Region: !Ref AWS::Region
```

### 6.5 Logs de CloudWatch hacia Firehose

CloudWatch Logs envía lotes en **gzip con un sobre JSON** (`logGroup`, `logStream`, `logEvents`). Si los mandas a S3 sin más, el archivo contiene muchos eventos dentro de cada registro y Athena no los lee bien.

- Activa la **descompresión** integrada de Firehose. Es necesaria para convertir a Parquet o particionar dinámicamente.
- La opción de **message extraction** deja solo el mensaje, sin el sobre.
- Usa ese stream solo para suscripciones de CloudWatch Logs.

### 6.6 Fallos de entrega

| Destino | Qué ocurre si falla |
|---|---|
| S3 | Reintenta hasta 24 horas; después, los datos se pierden |
| Redshift | Reintenta de 0 a 7200 s; luego deja un manifiesto en `errors/` del bucket intermedio |
| OpenSearch | Reintenta de 0 a 7200 s; luego guarda en S3 bajo `AmazonOpenSearchService_failed/` |
| Splunk y HTTP | Reintenta el tiempo configurado; luego, al bucket de backup |

En OpenSearch, Splunk y HTTP puedes elegir respaldar **solo los fallidos** o **todos** los registros en S3. Si el escenario pide "búsqueda en OpenSearch y archivo completo de bajo costo", la respuesta es un solo stream con backup de todos los documentos en S3.

Métrica principal: `DeliveryToS3.DataFreshness`, la antigüedad del registro más viejo sin entregar. Si crece, la entrega no va al ritmo o falla.

### 6.7 Firehose o Kinesis Data Streams

| Requisito | Data Firehose | Kinesis Data Streams |
|---|---|---|
| Entregar a S3, OpenSearch o Splunk sin código | **Sí** | Requiere un consumidor |
| Latencia menor de un segundo | No es su propósito | **Sí** |
| Varios consumidores independientes | No | **Sí** |
| Volver a leer los datos (replay) | No | **Sí**, de 24 h a 365 días |
| Orden por clave | No | **Sí**, por partition key |
| Administración | Ninguna | Shards, o modo on-demand |

Combinación habitual: Data Streams como entrada y Firehose como uno de sus consumidores, para archivar.

## 7. Logs de los servicios de AWS y dónde se entregan

### 7.1 Tabla general

La columna "clásico" es lo que asumen casi todas las preguntas. La columna "hoy" recoge ampliaciones recientes.

| Servicio y log | Destino clásico | Hoy | Detalle que se pregunta |
|---|---|---|---|
| ALB access logs | S3 | También CloudWatch Logs y Firehose | Desactivados por defecto; bucket en la misma Region; solo SSE-S3 |
| NLB access logs | S3 | También CloudWatch Logs y Firehose | En la entrega clásica, solo para listeners TLS |
| CloudFront standard logs | S3 | También CloudWatch Logs y Firehose | Best effort: no son un registro contable |
| CloudFront real-time logs | Kinesis Data Streams | Igual | Para segundos, no minutos |
| S3 server access logs | S3 | También CloudWatch Logs y Firehose | Best effort; para auditoría fiable, CloudTrail data events |
| VPC Flow Logs | CloudWatch Logs, S3, Firehose | Igual | Metadatos, no contenido; no se modifican tras crearlos |
| Route 53 public query logs | CloudWatch Logs | Igual | El log group **debe estar en us-east-1** |
| Route 53 Resolver query logs | CloudWatch Logs, S3, Firehose | Igual | Consultas DNS que salen de la VPC |
| API Gateway execution logs | CloudWatch Logs | Igual | Requiere un rol a nivel de cuenta y Region |
| API Gateway access logs | CloudWatch Logs, Firehose (REST) | Igual | Formato personalizable con `$context` |
| RDS y Aurora | CloudWatch Logs | Igual | Hay que activar la exportación **y** los parámetros del motor |
| Lambda | CloudWatch Logs | También S3 y Firehose | El execution role necesita permisos de logs |
| ECS | Lo que defina el log driver | Igual | `awslogs` o FireLens |
| EKS control plane | CloudWatch Logs | Igual | Desactivado por defecto; cinco tipos |
| AWS WAF | CloudWatch Logs, S3, Firehose | Igual | El nombre del destino debe empezar por `aws-waf-logs-` |
| CloudTrail | S3, y opcionalmente CloudWatch Logs | Igual | Entrega a S3 con minutos de retraso |
| Network Firewall | CloudWatch Logs, S3, Firehose | Igual | Tipos alert, flow y TLS |
| Step Functions | CloudWatch Logs | Igual | Nivel ALL, ERROR, FATAL u OFF |

### 7.2 Elastic Load Balancing

Los access logs van a S3 en archivos comprimidos cada 5 minutos. Si la activación falla con `Access Denied`, casi siempre es la bucket policy.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowALBLogDelivery",
      "Effect": "Allow",
      "Principal": { "Service": "logdelivery.elasticloadbalancing.amazonaws.com" },
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::example-alb-logs/prod/AWSLogs/111122223333/*"
    }
  ]
}
```

- El principal antiguo era el **ID de cuenta de ELB de cada Region**. Puedes encontrarlo en preguntas o plantillas antiguas.
- El bucket debe estar en la misma Region que el balanceador, pero puede ser de otra cuenta.
- La entrega clásica a S3 admite solo **SSE-S3**. Un bucket cifrado por defecto con SSE-KMS es una causa típica de logs que no llegan.
- Existen también los **connection logs** (detalles de TLS) y los **health check logs**.

Campos útiles para diagnosticar: `request_processing_time`, `target_processing_time`, `response_processing_time`, `elb_status_code` y `target_status_code`. Si `elb_status_code` es 502 o 504 y `target_status_code` es `-`, el target no respondió correctamente o a tiempo.

### 7.3 VPC Flow Logs

Registran metadatos de tráfico IP por VPC, subnet o ENI. No capturan contenido: para eso existe **Traffic Mirroring**.

- Aplican al crear: no puedes cambiar su formato ni su destino. Hay que crear otro y borrar el anterior.
- Intervalo de agregación de 10 minutos por defecto, o 1 minuto. En instancias Nitro es siempre de 1 minuto o menos.
- **No capturan**: tráfico al DNS de Amazon, metadatos de instancia (169.254.169.254), Amazon Time Sync, DHCP, activación de licencias de Windows, la IP reservada del router ni el tráfico reflejado.
- Con NAT o balanceadores, usa el formato personalizado con `pkt-srcaddr` y `pkt-dstaddr` para ver las IP originales.
- A S3 pueden entregarse en Parquet con particiones por hora compatibles con Hive.

Lectura de un par ACCEPT y REJECT: si la petición entra con `ACCEPT` y la respuesta sale con `REJECT`, el problema es una **network ACL**, porque no tiene estado. Un security group sí lo tiene y dejaría salir la respuesta.

### 7.4 API Gateway

- **Execution logs**: detalle de cada paso (autorización, integración, mapping). Para depurar. Activar "data trace" registra el cuerpo completo: cuidado con datos sensibles.
- **Access logs**: una línea por petición, con el formato que definas.

Ambos exigen, una vez por cuenta y Region, un rol con la política administrada `AmazonAPIGatewayPushToCloudWatchLogs`, configurado en el campo `cloudWatchRoleArn` de los ajustes de cuenta de API Gateway.

```yaml
Resources:
  ApiAccount:
    Type: AWS::ApiGateway::Account
    Properties:
      CloudWatchRoleArn: !GetAtt ApiGatewayLogsRole.Arn

  ProdStage:
    Type: AWS::ApiGateway::Stage
    DependsOn: ApiAccount
    Properties:
      RestApiId: !Ref Api
      DeploymentId: !Ref ApiDeployment
      StageName: prod
      TracingEnabled: true
      AccessLogSetting:
        DestinationArn: !GetAtt ApiAccessLogs.Arn
        Format: '{"requestId":"$context.requestId","ip":"$context.identity.sourceIp","path":"$context.resourcePath","status":"$context.status","latency":"$context.responseLatency","integrationLatency":"$context.integrationLatency"}'
      MethodSettings:
        - ResourcePath: "/*"
          HttpMethod: "*"
          LoggingLevel: ERROR
          MetricsEnabled: true
          DataTraceEnabled: false
```

### 7.5 RDS y Aurora

La exportación a CloudWatch Logs requiere dos pasos:

1. **Generar** el log: parámetros en el DB parameter group. En MySQL, `slow_query_log=1`, `long_query_time` y `log_output=FILE`. En PostgreSQL, `log_min_duration_statement`.
2. **Publicarlo**: `EnableCloudwatchLogsExports` con los tipos deseados.

`log_output` vale `TABLE` por defecto en RDS for MySQL: si no lo cambias, los logs van a tablas de la base de datos y no aparecen en CloudWatch. **Enhanced Monitoring** (métricas del sistema operativo, hasta 1 segundo) se guarda en el log group `RDSOSMetrics`.

### 7.6 Lambda

Por defecto escribe en `/aws/lambda/NOMBRE`. El execution role necesita `AWSLambdaBasicExecutionRole` o equivalente. Opciones de `LoggingConfig`:

- Formato JSON o texto, y nivel de log por separado para la aplicación y el sistema.
- Log group personalizado, para que varias funciones compartan uno.
- Destino S3 o Firehose, mediante un log group de clase Delivery.

```yaml
  OrdersFunction:
    Type: AWS::Lambda::Function
    Properties:
      # ...
      LoggingConfig:
        LogFormat: JSON
        ApplicationLogLevel: INFO
        SystemLogLevel: WARN
        LogGroup: !Ref OrdersLogGroup

  OrdersLogGroup:          # Créalo tú: así controlas retención y cifrado
    Type: AWS::Logs::LogGroup
    Properties:
      LogGroupName: /checkout/prod/orders-fn
      RetentionInDays: 30
      KmsKeyId: !GetAtt LogsKey.Arn
```

### 7.7 ECS: awslogs y FireLens

**awslogs** envía stdout y stderr a CloudWatch Logs.

```json
{
  "logConfiguration": {
    "logDriver": "awslogs",
    "options": {
      "awslogs-group": "/ecs/orders",
      "awslogs-region": "us-east-1",
      "awslogs-stream-prefix": "orders",
      "awslogs-create-group": "true",
      "mode": "non-blocking",
      "max-buffer-size": "25m"
    }
  }
}
```

- En Fargate, los permisos van en el **task execution role**. `awslogs-create-group` requiere además `logs:CreateLogGroup`, que **no** está en la política administrada `AmazonECSTaskExecutionRolePolicy`.
- En Fargate, `awslogs-stream-prefix` es obligatorio.
- `blocking` detiene la aplicación si CloudWatch Logs no acepta logs; `non-blocking` los guarda en memoria y descarta si el buffer se llena.

> **Estado actual.** Desde el 25 de junio de 2025, el modo por defecto en ECS es `non-blocking`. Si un cumplimiento normativo prohíbe perder logs, configura `blocking` de forma explícita.

**FireLens** usa un sidecar con **Fluent Bit** o Fluentd para filtrar y enrutar a varios destinos (CloudWatch Logs, Firehose, OpenSearch, Datadog, etc.).

```json
{
  "containerDefinitions": [
    {
      "name": "log_router",
      "image": "public.ecr.aws/aws-observability/aws-for-fluent-bit:stable",
      "essential": true,
      "firelensConfiguration": {
        "type": "fluentbit",
        "options": { "enable-ecs-log-metadata": "true" }
      }
    },
    {
      "name": "app",
      "image": "111122223333.dkr.ecr.us-east-1.amazonaws.com/orders:1.4.2",
      "essential": true,
      "logConfiguration": {
        "logDriver": "awsfirelens",
        "options": {
          "Name": "kinesis_firehose",
          "region": "us-east-1",
          "delivery_stream": "central-logs"
        }
      }
    }
  ]
}
```

Los permisos hacia el destino van en el **task role**, porque quien envía es un contenedor de la tarea. Es la diferencia más preguntada frente a `awslogs`. No expongas el puerto 24224.

### 7.8 EKS

- **Control plane**: cinco tipos (`api`, `audit`, `authenticator`, `controllerManager`, `scheduler`), desactivados por defecto, solo a CloudWatch Logs en `/aws/eks/CLUSTER/cluster`.
- **Pods y nodos**: Fluent Bit como DaemonSet, que instala el add-on `amazon-cloudwatch-observability`.
- **Pods en Fargate**: no admiten DaemonSets. Se usa el enrutador de logs integrado, configurado con el ConfigMap `aws-logging` en el namespace `aws-observability`.

Para saber **quién** eliminó un deployment, el log es `audit`. CloudTrail solo registra la API de EKS (`CreateCluster`), no la API de Kubernetes.

### 7.9 AWS WAF

El destino debe llamarse `aws-waf-logs-*`. Para una web ACL de CloudFront, el log group debe estar en **us-east-1**. Puedes filtrar por acción o etiqueta y ocultar campos (*redacted fields*), como la cabecera `Authorization`.

### 7.10 Vended logs: permisos de entrega

Los servicios entregan con dos modelos:

- **V1**: resource policy en el destino para `delivery.logs.amazonaws.com`. AWS puede crearla si quien activa el log tiene permisos.
- **V2**: tres objetos, `DeliverySource`, `DeliveryDestination` y `Delivery`. Entre cuentas, solo con destinos S3 y Firehose, mediante `PutDeliveryDestinationPolicy`.

Si el bucket de destino usa SSE-KMS, la key policy debe autorizar también a `delivery.logs.amazonaws.com`.

## 8. Almacenamiento seguro y ciclo de vida

### 8.1 Bucket central de logs

```yaml
Resources:
  LogsBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    Properties:
      ObjectLockEnabled: true               # Solo se define con versionado
      VersioningConfiguration:
        Status: Enabled
      ObjectLockConfiguration:
        ObjectLockEnabled: Enabled
        Rule:
          DefaultRetention:
            Mode: COMPLIANCE                # Ni root puede borrar antes de tiempo
            Days: 365
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      OwnershipControls:
        Rules:
          - ObjectOwnership: BucketOwnerEnforced
      LifecycleConfiguration:
        Rules:
          - Id: archive-logs
            Status: Enabled
            Prefix: ""
            Transitions:
              - StorageClass: STANDARD_IA
                TransitionInDays: 30
              - StorageClass: GLACIER_IR
                TransitionInDays: 90
              - StorageClass: DEEP_ARCHIVE
                TransitionInDays: 365
            ExpirationInDays: 2557          # Siete años
            NoncurrentVersionExpiration:
              NoncurrentDays: 30
            AbortIncompleteMultipartUpload:
              DaysAfterInitiation: 7
```

Decisiones de diseño:

- **Cuenta separada** (Log Archive) con acceso de escritura para los servicios y de lectura solo para auditores.
- **S3 Object Lock** para inmutabilidad (WORM). `COMPLIANCE` no lo puede eludir nadie, ni root (la única salida es cerrar la cuenta); `GOVERNANCE` sí, con el permiso `s3:BypassGovernanceRetention`. Requiere versionado y protege cada versión del objeto.
- **Validación de integridad de CloudTrail** (digest files) para probar que los logs no se alteraron. Detecta cambios; Object Lock los impide.
- Los objetos pequeños no se benefician del lifecycle. Standard-IA y Glacier Instant Retrieval cobran un mínimo de 128 KB por objeto y, desde septiembre de 2024, las reglas nuevas **no transicionan objetos menores de 128 KB** salvo que agregues un filtro de tamaño. Aumenta el buffer de Firehose para generar objetos grandes.
- **Athena no lee** objetos en Glacier Flexible Retrieval ni Deep Archive sin restaurarlos antes: los omite sin error. Tras restaurarlos, la tabla necesita además la propiedad `read_restored_glacier_objects=true`. Si hay que consultar ocasionalmente con acceso inmediato, usa Glacier Instant Retrieval.

### 8.2 Retención: CloudWatch Logs o S3

Patrón estándar: 14 a 30 días en CloudWatch Logs para operación y años en S3 para cumplimiento. "Retener 7 años al menor costo" apunta a S3 con lifecycle hasta Deep Archive, no a `RetentionInDays: 2557` en CloudWatch Logs, que cumple pero cuesta más.

### 8.3 Cifrado de principio a fin

| Tramo | Mecanismo |
|---|---|
| Aplicación a AWS | TLS en los endpoints; VPC interface endpoints (`logs`, `monitoring`) para no salir a internet |
| Métricas en CloudWatch | Cifradas en reposo por el servicio; no se elige una clave propia para métricas |
| Log group | Cifrado por defecto; CMK opcional |
| Kinesis Data Streams | SSE con KMS; productores necesitan `kms:GenerateDataKey` y consumidores `kms:Decrypt` |
| Firehose | SSE en el stream y cifrado en destino |
| S3 | SSE-S3 por defecto; SSE-KMS con S3 Bucket Keys para reducir llamadas a KMS |
| SNS y SQS | SSE con CMK si publica un servicio de AWS |
| Entre cuentas | CMK con key policy que autorice a la otra cuenta. Una clave administrada por AWS (`aws/s3`) **no se puede compartir** |

## 9. OpenSearch Service para logs

Elige OpenSearch cuando pidan **búsqueda de texto completo**, dashboards interactivos o correlación sobre grandes volúmenes en casi tiempo real.

```mermaid
flowchart TB
  A["CloudWatch Logs"] --> B["Subscription filter"] --> C["Firehose"] --> D["OpenSearch Service"]:::key
  C --> E[("S3: backup de todos<br/>los documentos")]
  F[("S3: logs de ALB<br/>y CloudFront")] --> G["S3 Event Notification"] --> H["Lambda"] --> D
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- **Index State Management** administra el ciclo de vida: hot, **UltraWarm** (solo lectura, respaldado por S3), **cold** (también en S3; se adjunta a UltraWarm para consultarlo) y borrado. UltraWarm requiere dedicated master nodes, y cold requiere tener UltraWarm activo.
- Firehose puede rotar índices por hora, día, semana o mes. La rotación facilita borrar índices completos en vez de documentos.
- Las **direct queries** (integración zero-ETL) consultan S3 y CloudWatch Logs sin duplicar datos.
- Si el dominio está en una VPC, Firehose crea ENI en tus subnets y necesita un security group que permita 443.

| Necesidad | Herramienta |
|---|---|
| Consulta puntual sobre logs recientes en CloudWatch | Logs Insights |
| SQL sobre años de logs en S3, pago por consulta | Athena |
| Búsqueda de texto y dashboards permanentes | OpenSearch Service |
| Informes para negocio | Quick Sight |

## 10. Decisiones de examen

| Si el escenario dice | Elige | Por qué no otra |
|---|---|---|
| Alarma por memoria de EC2 | CloudWatch agent | Detailed monitoring no incluye memoria |
| Memoria agregada por Auto Scaling group | Agente con `append_dimensions` y `aggregation_dimensions` | Cada instancia sería una métrica distinta |
| Métricas de Lambda sin sumar latencia | EMF | `PutMetricData` añade una llamada síncrona |
| Contar errores de un log existente sin tocar el código | Metric filter | EMF exige cambiar la aplicación |
| Logs casi en tiempo real a S3 sin administrar infraestructura | Subscription filter + Firehose | `CreateExportTask` es por lotes |
| Archivar logs históricos ya existentes | `CreateExportTask` | La suscripción no es retroactiva |
| Varios equipos consumen el mismo flujo | Kinesis Data Streams | Firehose no permite consumidores ni replay |
| Métricas a un proveedor externo con baja latencia | Metric streams | El polling con `GetMetricData` añade retraso y throttling |
| Conservar métricas durante 5 años | Metric streams a S3 | CloudWatch conserva 15 meses |
| Logs de todas las cuentas presentes y futuras | Destination con `aws:PrincipalOrgID` y suscripción a nivel de cuenta | Una política por cuenta no escala |
| Ocultar tarjetas de crédito en CloudWatch Logs | Data protection policy | Macie analiza S3 |
| Enrutar logs de un contenedor a varios destinos | FireLens | `awslogs` solo entrega a CloudWatch Logs |
| Reducir costo de logs raramente consultados | Clase Essentials (Infrequent Access) | Pero no si necesita metric filters |
| Logs inmutables | S3 Object Lock en COMPLIANCE | El versionado por sí solo no impide borrar versiones |
| Configuración del agente igual en cientos de instancias | Parameter Store + State Manager | Incluirla en la AMI obliga a regenerarla con cada cambio |

## 11. Trampas típicas

1. **Detailed monitoring no es alta resolución** ni agrega memoria o disco.
2. **Metric filters no son retroactivos.** Crear uno hoy no cuenta los errores de ayer. Para el pasado, usa Logs Insights.
3. **Default value y dimensiones son incompatibles** en un metric filter.
4. **Route 53 public query logging** exige log group en us-east-1, y **WAF para CloudFront** también.
5. **Suscripción directa a otra cuenta**: siempre a través de un destination, no del ARN del stream.
6. **IAM no basta para KMS**: la key policy debe nombrar a `logs.REGION.amazonaws.com`.
7. **Task role frente a execution role**: `awslogs` usa el execution role; FireLens, el task role.
8. **Cambiar la clase de un log group** no es posible: se crea otro.
9. **Firehose no es "real-time"**. Si piden latencia menor de un segundo, es Kinesis Data Streams.
10. **Particionado dinámico** no se activa en un stream existente.
11. **Retención por defecto infinita**: los log groups que crean Lambda o el agente no expiran si no lo configuras.
12. **CloudWatch agent y SSM Agent son distintos.** SSM Agent ejecuta comandos y despliega; no publica memoria ni disco.
13. **El sufijo de percentiles con statistic sets**: sin datos crudos no hay `p99`.

## 12. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| El agente corre y no aparece ninguna métrica | Falta el rol de instancia, o no hay salida a los endpoints | Asociar `CloudWatchAgentServerPolicy`; revisar NAT o VPC endpoints `monitoring`, `logs` y `ec2`; leer el log del agente |
| Métricas sí, logs no | `run_as_user` sin permisos de lectura, o ruta que no coincide | Dar permisos o corregir `file_path` |
| `fetch-config` falla con Parameter Store | Nombre sin prefijo `AmazonCloudWatch-`, o falta endpoint `ssm` | Renombrar o ampliar la política |
| No hay métrica por Auto Scaling group | Falta `aggregation_dimensions` | Agregar `["AutoScalingGroupName"]` y recargar |
| Un servidor on-premises no envía | Sin `-m onPremise`, o sin Region en el perfil | Revisar `common-config.toml` |
| Logs de Lambda ausentes | El execution role no puede crear streams | `AWSLambdaBasicExecutionRole` |
| Una tarea de Fargate falla con `ResourceInitializationError` | El log group no existe o la subnet privada no llega a CloudWatch Logs | Crear el log group; agregar NAT o endpoint `logs` |
| Subscription filter creado y no llega nada | Rol sin permiso, destination policy sin la cuenta, o el patrón no coincide | Revisar `DeliveryErrors` y probar con patrón vacío |
| La Lambda suscrita dispara el costo | Recursión sobre sus propios logs | Excluir su log group |
| Metric filter sin datos | Patrón incorrecto, clase Essentials, o no hay eventos nuevos | `aws logs test-metric-filter` |
| Alarma de metric filter en `INSUFFICIENT_DATA` | Sin default value, o sin logs entrantes | `DefaultValue: 0` y tratar los datos faltantes como `notBreaching` |
| `AccessDenied` al leer un log group con CMK | Falta `kms:Decrypt`, o la clave está deshabilitada | Corregir la política o rehabilitar la clave |
| Los access logs del ALB no llegan | Bucket policy, otra Region o cifrado SSE-KMS | Corregir principal y prefijo; usar SSE-S3 |
| Firehose entrega en S3, pero Athena no lee | Sobre gzip de CloudWatch Logs, o falta el salto de línea | Descompresión y message extraction; delimitador de línea |
| `processing-failed/` crece | La Lambda no devuelve todos los `recordId` | Corregir la respuesta y revisar sus logs |
| API Gateway no permite activar logs | Falta el rol a nivel de cuenta | Configurar `cloudWatchRoleArn` |
| Los slow queries de RDS no aparecen | `log_output=TABLE`, o parámetro sin aplicar | Cambiar a `FILE` en un parameter group propio |

Método general para "los logs no llegan": **origen** (¿se generan?), **identidad** (¿rol o resource policy?), **red** (¿endpoint o NAT?), **cifrado** (¿key policy?), **destino** (¿existe, en la Region correcta, con el nombre correcto?).

## 13. Laboratorio opcional

Objetivo: log en JSON, métrica desde el log, alarma y archivo en S3. Costo bajo, pero **no gratuito**: hay ingesta de logs, Firehose y S3. Bórralo al terminar.

1. Crea el log group con retención de 1 día.

   ```bash
   aws logs create-log-group --log-group-name /lab/orders
   aws logs put-retention-policy --log-group-name /lab/orders --retention-in-days 1
   ```

2. Crea el metric filter.

   ```bash
   aws logs put-metric-filter --log-group-name /lab/orders \
     --filter-name errors --filter-pattern '{ $.level = "ERROR" }' \
     --metric-transformations \
     metricName=Errors,metricNamespace=Lab,metricValue=1,defaultValue=0
   ```

3. Envía eventos.

   ```bash
   aws logs create-log-stream --log-group-name /lab/orders --log-stream-name s1
   NOW=$(( $(date +%s) * 1000 ))
   aws logs put-log-events --log-group-name /lab/orders --log-stream-name s1 \
     --log-events "[{\"timestamp\":$NOW,\"message\":\"{\\\"level\\\":\\\"ERROR\\\",\\\"latencyMs\\\":900}\"}]"
   ```

4. Consulta en Logs Insights: `filter level = "ERROR" | stats count(*) by bin(1m)`.
5. Crea un Firehose hacia un bucket, con descompresión, y un subscription filter con patrón vacío. Envía más eventos y revisa S3 pasados unos minutos.
6. Comprueba que los eventos anteriores al filtro **no** aparecen en la métrica ni en S3.

Limpieza:

```bash
aws logs delete-subscription-filter --log-group-name /lab/orders --filter-name to-s3
aws logs delete-log-group --log-group-name /lab/orders
aws firehose delete-delivery-stream --delivery-stream-name lab-orders
aws s3 rb s3://example-lab-logs --force
# Borra también los roles de IAM creados
```

## 14. Lista de repaso rápido

- Identidad de una métrica: namespace + nombre + dimensiones. Hasta 30 dimensiones. Sin agregación entre dimensiones personalizadas.
- Retención de métricas: 3 h, 15 días, 63 días, 455 días.
- Alta resolución: 1 s. Detailed monitoring de EC2: 1 min.
- Memoria, disco usado, swap y procesos: solo con el agente.
- Agente: `CloudWatchAgentServerPolicy`, Parameter Store `AmazonCloudWatch-*`, `fetch-config` reemplaza y `append-config` agrega.
- StatsD en Linux y Windows; collectd solo en Linux.
- EMF y metric filters exigen clase Standard.
- Metric filters: 100 por log group, 3 dimensiones, no retroactivos.
- Subscription filters: 5 por log group, más 1 de cuenta por Region; gzip; `awslogs.data` en base64.
- Entre cuentas: destination + destination policy + rol, en la misma Region que el log group.
- `CreateExportTask`: hasta 12 h de retraso y una tarea a la vez.
- Firehose: buffer por tamaño o tiempo, Parquet solo desde JSON, particionado dinámico solo al crear.
- KMS en logs: clave simétrica, `logs.REGION.amazonaws.com`, encryption context.
- us-east-1: Route 53 public query logs y WAF de CloudFront.
- WAF: prefijo `aws-waf-logs-`.
- Object Lock COMPLIANCE para inmutabilidad; Glacier Instant Retrieval si Athena debe leer.

## 15. Fuentes

Métricas y agente:

- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/publishingMetrics.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_limits.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Embedded_Metric_Format_Specification.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Metric-Streams.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/query_with_cloudwatch-metrics-insights.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch-metrics-insights-limits.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Agent-Configuration-File-Details.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Agent-common-scenarios.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Agent-procstat-process-metrics.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Agent-custom-metrics-statsd.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Agent-custom-metrics-collectd.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/prerequisites.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/install-CloudWatch-Agent-on-premise.html
- https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_metrics_with_cloudwatch.html

CloudWatch Logs:

- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/FilterAndPatternSyntax.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/MonitoringLogData.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-logs-metricfilter-metrictransformation.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Subscriptions.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/SubscriptionFilters-AccountLevel.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Subscriptions-recursion-prevention.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CrossAccountSubscriptions.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CreateDestination.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogs_Centralization.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/cloudwatch_limits_cwl.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/encrypt-log-data-kms.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/S3Export.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch-Logs-Transformation.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/LogsAnomalyDetection.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AWS-logs-destinations-table.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AWS-vended-logs-permissions-V2.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_PutLogAlarm.html

Firehose:

- https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html
- https://docs.aws.amazon.com/firehose/latest/dev/data-transformation.html
- https://docs.aws.amazon.com/firehose/latest/dev/data-transformation-failure-handling.html
- https://docs.aws.amazon.com/firehose/latest/dev/record-format-conversion.html
- https://docs.aws.amazon.com/firehose/latest/dev/dynamic-partitioning.html
- https://docs.aws.amazon.com/firehose/latest/dev/dynamic-partitioning-enable.html
- https://docs.aws.amazon.com/firehose/latest/dev/retry.html
- https://docs.aws.amazon.com/firehose/latest/dev/limits.html
- https://docs.aws.amazon.com/firehose/latest/dev/writing-with-cloudwatch-logs-decompression.html

Logs de servicios:

- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/enable-access-logging.html
- https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs-limitations.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/query-logs.html
- https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-logging.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/using_awslogs.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/using_firelens.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-account-settings.html
- https://docs.aws.amazon.com/eks/latest/userguide/control-plane-logs.html
- https://docs.aws.amazon.com/waf/latest/developerguide/logging-destinations.html
- https://docs.aws.amazon.com/waf/latest/developerguide/logging-s3.html
- https://aws.amazon.com/blogs/compute/aws-lambda-introduces-tiered-pricing-for-amazon-cloudwatch-logs-and-additional-logging-destinations/

RDS, OpenSearch y S3:

- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_LogAccess.MySQL.LogFileSize.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_LogAccess.MySQLDB.PublishtoCloudWatchLogs.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_Monitoring.OS.CloudWatchLogs.html
- https://repost.aws/knowledge-center/rds-postgresql-query-logging
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_Monitoring.OS.Enabling.html
- https://docs.aws.amazon.com/firehose/latest/APIReference/API_AmazonopensearchserviceDestinationConfiguration.html
- https://docs.aws.amazon.com/opensearch-service/latest/developerguide/ism.html
- https://docs.aws.amazon.com/opensearch-service/latest/developerguide/ultrawarm.html
- https://docs.aws.amazon.com/opensearch-service/latest/developerguide/cold-storage.html
- https://docs.aws.amazon.com/opensearch-service/latest/developerguide/direct-query.html
- https://aws.amazon.com/blogs/big-data/ingest-streaming-data-into-amazon-opensearch-service-within-the-privacy-of-your-vpc-with-amazon-data-firehose/
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html
- https://aws.amazon.com/blogs/storage/identify-cold-objects-for-archiving-to-amazon-s3-glacier-storage-classes/
- https://docs.aws.amazon.com/athena/latest/ug/querying-glacier.html
