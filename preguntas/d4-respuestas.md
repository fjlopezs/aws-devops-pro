# Preguntas D4: respuestas

## D4-001: B

La memoria solo se obtiene con el CloudWatch agent. Como CloudWatch no agrega métricas personalizadas entre dimensiones, `aggregation_dimensions` hace que el agente publique además una serie por `AutoScalingGroupName`. Esa serie es estable aunque cambien los `InstanceId`.

- **A:** EC2 no publica memoria, con o sin detailed monitoring: el hipervisor no ve el uso interno del sistema operativo.
- **C:** Funciona a nivel de instancia, pero no mide el promedio del grupo y agrega código y alarmas que hay que limpiar.
- **D:** `SEARCH` devuelve varias series y no se admite como expresión de una alarma.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Agent-Configuration-File-Details.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html>

## D4-002: A, D

El patrón entre cuentas usa un CloudWatch Logs destination en la cuenta receptora, con un rol que escribe en el stream y una access policy. Con `aws:PrincipalOrgID` la política cubre las cuentas futuras. Cada cuenta de origen crea su subscription filter hacia el ARN del destination.

- **B:** Un subscription filter solo puede apuntar directamente a un stream de la misma cuenta. Entre cuentas hace falta un destination.
- **C:** Obliga a cambiar la política con cada cuenta nueva y no sustituye al destination de CloudWatch Logs.
- **E:** `CreateExportTask` exporta por lotes a S3, no a Kinesis, y los datos pueden tardar hasta 12 horas en estar disponibles.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CrossAccountSubscriptions.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CreateDestination.html>

## D4-003: C

CloudWatch Logs llama a KMS como `logs.REGION.amazonaws.com`, de modo que la key policy debe autorizar a ese principal. Los permisos de IAM del operador no lo sustituyen. La condición sobre `kms:EncryptionContext:aws:logs:arn` limita el uso a los log groups previstos.

- **A:** CloudWatch Logs solo admite claves simétricas.
- **B:** Quien cifra es el servicio CloudWatch Logs, no la aplicación que escribe los eventos.
- **D:** La clave se puede asociar a un log group existente con la CLI o la API. El problema es la key policy.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/encrypt-log-data-kms.html>

## D4-004: B, E

Son dos necesidades distintas. La tarea de exportación copia el histórico en un lote. El subscription filter con Firehose cubre el flujo continuo sin código ni servidores.

- **A:** Los subscription filters no son retroactivos: solo entregan eventos nuevos y no tienen una fecha de inicio.
- **C:** Los datos pueden tardar hasta 12 horas en estar listos para exportar y solo hay una tarea activa por cuenta.
- **D:** La clase no se puede cambiar después de crear el log group y no mueve datos a tu bucket.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/S3Export.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Subscriptions.html>

## D4-005: B

El default value se publica cuando llegan eventos y ninguno coincide con el patrón. Como la aplicación escribe de forma constante, la métrica tendrá datos con valor 0 y la alarma quedará en `OK`.

- **A:** Las dimensiones multiplican las métricas, no crean datos sin coincidencias, y además son incompatibles con un default value.
- **C:** Una resolución mayor produce aún más períodos vacíos.
- **D:** Funciona, pero añade código, costo de consultas y mantenimiento a algo que el metric filter ya resuelve.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/MonitoringLogData.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html>

## D4-006: A

Con EMF la función solo escribe un log y CloudWatch extrae las métricas de forma asíncrona, sin latencia por llamadas. Las dimensiones deben ser de baja cardinalidad. El resto de campos permanece en el evento y se busca con Logs Insights.

- **B:** Cada transaction ID crearía una métrica personalizada distinta, con un costo muy alto.
- **C:** Conserva las llamadas a la API y su throttling, y usa el identificador de alta cardinalidad como métrica.
- **D:** Lambda Insights publica métricas del entorno de ejecución, no métricas de negocio por proveedor.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Embedded_Metric_Format_Specification.html>

## D4-007: D

Los metric streams envían las métricas de forma continua a Firehose, que entrega a endpoints HTTP de proveedores. Los filtros de inclusión limitan los namespaces y el costo.

- **A:** Mantiene el modelo de polling, que es la causa del retraso y del throttling.
- **B:** El agente recolecta datos del sistema operativo. No reenvía métricas que publican los servicios de AWS.
- **C:** CloudWatch no emite un evento por cada datapoint; solo por cambios de estado de alarmas.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Metric-Streams.html>

## D4-008: C

Infrequent Access, ahora llamada Essentials, no admite metric filters, subscription filters, Live Tail ni EMF. Como la clase es inmutable, hay que crear log groups Standard y dirigir allí los logs.

- **A:** La clase de un log group no se puede cambiar después de crearlo.
- **B:** Los subscription filters tampoco están disponibles en esa clase.
- **D:** La extracción de métricas de EMF también requiere la clase Standard.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html>

## D4-009: A

En FireLens, el sidecar es un contenedor de la tarea y usa las credenciales del task role. El execution role lo usa la plataforma ECS para descargar imágenes, leer secretos y el driver `awslogs`.

- **B:** Esa política cubre la descarga de imágenes y `awslogs`. El execution role no se entrega a los contenedores.
- **C:** La llamada la hace el contenedor con las credenciales del task role, no el servicio ECS.
- **D:** Un problema de red daría un timeout. `AccessDeniedException` indica que la llamada llegó y fue denegada por permisos.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/using_firelens.html>

## D4-010: B

El particionado dinámico solo se activa al crear el stream, así que se necesita uno nuevo. La expresión jq extrae `tenant_id` y la conversión integrada escribe Parquet con un esquema de Glue, sin código.

- **A:** El particionado dinámico no se puede activar en un stream existente, y la Lambda es código innecesario.
- **C:** Lifecycle cambia la clase de almacenamiento o elimina objetos. No los reorganiza ni convierte su formato.
- **D:** Exige cambiar los productores y administrar un stream por cliente.

<https://docs.aws.amazon.com/firehose/latest/dev/dynamic-partitioning-enable.html>  
<https://docs.aws.amazon.com/firehose/latest/dev/record-format-conversion.html>

## D4-011: D

Los logs de la función de indexación también se envían a Firehose, generan nuevos objetos y vuelven a invocar la función: es una recursión. `selection-criteria` excluye los log groups que participan en la entrega y conserva la cobertura automática del resto.

- **A:** Reduce almacenamiento y objetos, pero el bucle continúa generando ingesta.
- **B:** Rompe el bucle, pero los log groups nuevos quedarían sin cubrir.
- **C:** Ralentiza el bucle y retrasa el procesamiento, sin eliminar la causa.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Subscriptions-recursion-prevention.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/SubscriptionFilters-AccountLevel.html>

## D4-012: A, C, F

Parameter Store centraliza la configuración y el prefijo `AmazonCloudWatch-` coincide con lo que permite `CloudWatchAgentServerPolicy`. State Manager mantiene las asociaciones sobre instancias actuales y futuras con el tag.

- **B:** Permite escribir en Parameter Store y excede lo que necesita un servidor. Solo hace falta donde se genera la configuración.
- **D:** Una ejecución única no alcanza a las instancias que se lancen después.
- **E:** Detailed monitoring no incluye memoria, y SSM Agent no recolecta esas métricas.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/prerequisites.html>  
<https://aws.amazon.com/blogs/mt/getting-started-with-cloudwatch-agent-and-collectd/>  
<https://repost.aws/knowledge-center/unified-cloudwatch-agent>

## D4-013: C

Para la entrega clásica de access logs del ALB a S3, la única opción de cifrado del lado del servidor admitida es SSE-S3. El resto de la configuración descrita es correcta.

- **A:** La entrega clásica de access logs del ALB a S3 no admite SSE-KMS, aunque la key policy sea amplia.
- **B:** Un ALB no usa un rol de IAM tuyo para entregar sus access logs.
- **D:** El bucket puede estar en otra cuenta, pero eso no cambia la limitación de cifrado.

<https://docs.aws.amazon.com/elasticloadbalancing/latest/application/enable-access-logging.html>

## D4-014: B, D

Compliance mode impide borrar o acortar la retención a cualquier usuario, incluido root. Deep Archive es la clase de menor costo y su recuperación, de hasta 48 horas, cabe en el margen aceptado. Las transiciones de clase son compatibles con Object Lock.

- **A:** En governance mode, quien tenga `s3:BypassGovernanceRetention` puede borrar los objetos.
- **C:** MFA delete permite borrar a quien tenga el dispositivo, y la validación detecta cambios pero no los impide.
- **E:** Cumple con el acceso, pero cuesta más que Deep Archive y el escenario tolera hasta dos días de recuperación.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html>  
<https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html>

## D4-015: D

Una composite alarm con `ALARM(errores) AND ALARM(latencia)` genera un solo aviso. El actions suppressor silencia sus acciones mientras la alarma de despliegue está activa, sin código.

- **A:** Reproduce con código propio lo que una composite alarm hace de forma nativa.
- **B:** Retrasa la detección de incidentes reales y mantiene varios avisos por incidente.
- **C:** Sumar latencia y errores no expresa que ambos estén altos, y el paso manual es propenso a olvidos.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-combining.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-suppression.html>

## D4-016: A

Cuando la ausencia del dato es el problema, como en un heartbeat, `TreatMissingData=breaching` hace que los períodos vacíos cuenten como incumplimiento y la alarma pase a `ALARM`.

- **B:** Con `notBreaching`, la ausencia de datos se interpreta como normal y oculta el fallo.
- **C:** Si el job no arranca, no escribe logs y no hay errores que contar.
- **D:** El modelo analiza valores publicados. No es la forma directa de detectar que falta un heartbeat.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html>

## D4-017: C

Anomaly detection aprende patrones por hora, día y semana y calcula una banda esperada. Con la comparación por encima y por debajo de la banda se detectan picos y caídas sin umbrales manuales.

- **A:** Hay que mantener umbrales y horarios, y no contempla las diferencias entre días de la semana.
- **B:** Suaviza la variación, pero una caída de una hora pasaría inadvertida o se detectaría muy tarde.
- **D:** Identifica los principales contribuyentes. No modela la estacionalidad del tráfico.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Anomaly_Detection.html>

## D4-018: B

X-Ray indexa las annotations para usarlas en expresiones de filtro. La metadata admite cualquier objeto, pero solo se ve al abrir la traza, que es justo el síntoma descrito.

- **A:** Las expresiones de filtro de los grupos tampoco pueden usar metadata, y un grupo por cliente no escala.
- **C:** El muestreo decide qué trazas se registran. La metadata no se indexa con ningún porcentaje.
- **D:** Cambiar el namespace de la metadata no la hace indexable.

<https://docs.aws.amazon.com/xray/latest/devguide/xray-concepts.html>

## D4-019: C, E

El SDK envía segmentos por UDP a un daemon, que en Fargate debe ser un contenedor de la misma tarea. En `awsvpc` lo encuentra en localhost. El daemon necesita permisos de escritura de X-Ray en el task role. El SDK y el daemon están en modo de mantenimiento, pero el patrón sigue siendo válido.

- **A:** El execution role lo usa la plataforma ECS. El daemon usa las credenciales del task role.
- **B:** En Fargate no hay instancias de contenedor que administrar, así que ese patrón corresponde a ECS sobre EC2.
- **D:** `TracingConfig: Active` es un ajuste de Lambda, no de ECS.

<https://docs.aws.amazon.com/xray/latest/devguide/xray-daemon-ecs.html>

## D4-020: A, B

Cross-account observability usa un sink en la monitoring account y un link en cada source account. Comparte métricas, logs y trazas sin copiarlos. La política con el ID de la organización y StackSets con despliegue automático cubren las cuentas nuevas.

- **C:** CloudTrail registra llamadas de API. No ofrece métricas, logs de aplicación ni trazas.
- **D:** Copia los datos, no cubre las trazas y añade costo de entrega.
- **E:** Obliga a cambiar de cuenta y no da una vista única.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Unified-Cross-Account.html>

## D4-021: D

`DeleteObject` es un data event, que los trails no registran por defecto. Un advanced event selector permite limitarlo por bucket y por nombre de evento, lo que reduce el costo.

- **A:** Insights señala volúmenes anómalos de API. No registra cada borrado de objetos por sí mismo.
- **B:** Event history guarda solo 90 días de management events, y no es ampliable.
- **C:** Se entregan en modo best effort, así que no son un registro fiable, y abarcar todos los buckets aumenta el costo.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html>  
<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-concepts.html>

## D4-022: A

Con partition projection, Athena calcula las particiones a partir de las propiedades de la tabla. No hay crawlers ni `ALTER TABLE ADD PARTITION`, y el filtro por fecha limita los datos leídos.

- **B:** Añade código y ejecuciones constantes, y se vuelve lento cuando hay muchas particiones.
- **C:** El límite del workgroup cancela consultas. No reduce lo que necesitan leer, y `LIMIT` no actúa como filtro de partición.
- **D:** Un dominio permanente para consultas ocasionales es costoso y requiere administración.

<https://docs.aws.amazon.com/athena/latest/ug/create-alb-access-logs-table-partition-projection.html>

## D4-023: C

Los consumidores compartidos se reparten 2 MB/s y cinco llamadas `GetRecords` por segundo y shard. Enhanced fan-out da a cada consumidor registrado 2 MB/s por shard, con entrega push y menor latencia.

- **A:** Evita perder datos, pero no reduce el retraso ni el throttling de lectura.
- **B:** La escritura no está saturada. El límite alcanzado es el de lectura compartida.
- **D:** Reduce el número de shards y, con ello, la capacidad total de lectura.

<https://docs.aws.amazon.com/streams/latest/dev/enhanced-consumers.html>  
<https://docs.aws.amazon.com/streams/latest/dev/monitoring-with-cloudwatch.html>

## D4-024: B

Una cola de disco creciente con IOPS planas en el valor aprovisionado indica que el almacenamiento está saturado. En gp3 las IOPS se pueden aumentar de forma independiente del tamaño, pero en RDS para PostgreSQL, MySQL, MariaDB y Db2 solo a partir de 400 GiB (base de 12.000 IOPS). Por debajo de ese tamaño quedan fijas en 3.000, y habría que ampliar el almacenamiento o cambiar a io2.

- **A:** La CPU está al 25 %, así que el cómputo no es el cuello de botella.
- **C:** Las conexiones están lejos del máximo, y el proxy no aumenta las IOPS.
- **D:** Actúa cuando falta espacio libre, no cuando se agotan las IOPS.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-metrics.html>

## D4-025: D

CloudWatch necesita usar la clave para publicar en un topic cifrado. Eso exige una customer managed key cuya key policy autorice al principal `cloudwatch.amazonaws.com`.

- **A:** Las políticas de las claves administradas por AWS no se pueden editar.
- **B:** Los permisos sobre una clave se dan en su key policy, no en la política del topic.
- **C:** Las acciones de SNS de una alarma no usan un rol de ejecución configurable.

<https://repost.aws/knowledge-center/cloudwatch-configure-alarm-sns>

## D4-026: D, E

El Inspector actual escanea EC2 y ECR de forma continua, sin plantillas. Un delegated administrator lo activa en toda la organización. Los hallazgos se publican en EventBridge, donde un patrón filtra por severidad y notifica con SNS.

- **A:** Las assessment templates son de Inspector Classic, ya retirado, y requieren programar ejecuciones.
- **B:** GuardDuty detecta amenazas y comportamiento malicioso. No es un inventario de CVE en paquetes.
- **C:** Config evalúa la configuración de recursos. No contrasta paquetes con una base de datos de CVE.

<https://docs.aws.amazon.com/inspector/latest/user/what-is-inspector.html>  
<https://docs.aws.amazon.com/inspector/latest/user/scanning-ec2.html>

## D4-027: C

Backlog por instancia = mensajes visibles / instancias en servicio. El valor aceptable es la latencia tolerada entre el tiempo por mensaje: 60 / 2 = 30. Esta métrica sí es proporcional a la capacidad y se puede calcular con metric math.

- **A:** El total de mensajes no varía en proporción a la capacidad del grupo, así que no es apto para target tracking.
- **B:** La CPU no refleja el trabajo pendiente en procesos que esperan a otros servicios.
- **D:** No responde a la carga real y mantiene capacidad ociosa.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-target-tracking.html>

## D4-028: A

Por defecto, el Auto Scaling group solo considera los status checks de EC2, que no ven la aplicación. Con el tipo ELB reemplaza también los targets unhealthy. El grace period evita terminar instancias que aún arrancan.

- **B:** El balanceador solo deja de enviar tráfico. No reemplaza instancias, por rápido que las detecte.
- **C:** El fallo está en la aplicación. El status check del sistema sigue siendo correcto.
- **D:** Afecta al reparto y al drenado de conexiones, no al reemplazo de instancias.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-health-checks.html>

## D4-029: B, C

Config evalúa los security groups existentes y los nuevos, muestra su cumplimiento y ejecuta la remediación con SSM Automation sin código. La automatización necesita un rol asumible por Systems Manager con permisos para modificar los grupos.

- **A:** Requiere código, no corrige las infracciones existentes y no muestra el estado de cumplimiento.
- **D:** Bloquea todas las reglas de entrada, incluidas las legítimas, y no corrige las existentes.
- **E:** Detecta tráfico, no configuración, y no corrige nada.

<https://docs.aws.amazon.com/config/latest/developerguide/remediation.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/restricted-ssh.html>  
<https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-disablepublicaccessforsecuritygroup.html>

## D4-030: D

EventBridge recibe las llamadas de API que registra CloudTrail. El input transformer extrae campos como el ARN y el nombre del trail y compone la frase, sin Lambda.

- **A:** El mensaje de la alarma informa del umbral. No incluye el ARN del usuario ni el nombre del trail.
- **B:** Funciona, pero añade una función que mantener cuando EventBridge ya puede dar formato al mensaje.
- **C:** Depende del retraso de entrega a S3 y exige una programación y consultas continuas.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-create-pattern-operators.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html>

## D4-031: B

Con EventBridge activado en el bucket, el patrón filtra por comodines en la clave y por tamaño numérico. Una regla admite varios targets, incluidos Step Functions y SQS FIFO, y el archive permite reproducir eventos.

- **A:** S3 no notifica directamente a Step Functions ni a SQS FIFO, y rechaza configuraciones solapadas para el mismo evento.
- **C:** Un topic estándar no entrega a SQS FIFO, y ni Step Functions ni DynamoDB son suscriptores de SNS.
- **D:** Funciona, pero concentra en código el filtrado, la distribución y el almacenamiento.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-create-pattern-operators.html>

## D4-032: A, E

El capacity provider con managed scaling ajusta el Auto Scaling group según `CapacityProviderReservation`. La protección administrada de terminación, que requiere scale-in protection en el grupo, evita terminar instancias con tareas.

- **B:** Otra política sobre el mismo grupo entra en conflicto con la que administra ECS.
- **C:** Pide todavía más tareas, sin añadir instancias donde colocarlas.
- **D:** Cambia la distribución de las tareas. No crea capacidad.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/cluster-auto-scaling.html>

## D4-033: C

Un GSI tiene su propia capacidad. Si no puede absorber las escrituras que se le propagan, DynamoDB limita las escrituras de la tabla base. El auto scaling se configura por separado para cada índice.

- **A:** La tabla tiene capacidad de sobra. El límite está en el índice.
- **B:** DAX acelera lecturas. Las escrituras siguen consumiendo la capacidad de la tabla y del índice.
- **D:** Los GSI no admiten lecturas con consistencia fuerte, y el problema es de escritura.

<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/AutoScaling.html>  
<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/metrics-dimensions.html>

## D4-034: D

Un health check basado en una alarma permite vigilar recursos privados mediante sus métricas. Route 53 evalúa el flujo de datos de la alarma, que debe usar una métrica de resolución estándar y una estadística simple.

- **A:** Los health checkers públicos de Route 53 no alcanzan direcciones IP privadas, aunque el security group lo permita.
- **B:** Depende de código y de la API de Route 53 durante un fallo, y no usa el failover nativo.
- **C:** Un calculated health check combina otros health checks, no alarmas. Route 53 tampoco admite alarmas de alta resolución ni metric math.

<https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-types.html>  
<https://docs.aws.amazon.com/Route53/latest/APIReference/API_AlarmIdentifier.html>

## D4-035: A

Recover traslada la instancia a otro host y conserva instance ID, direcciones IP, volúmenes EBS y metadatos. Se aplica a fallos del sistema subyacente, que refleja `StatusCheckFailed_System`.

- **B:** La acción recover no se admite sobre `StatusCheckFailed_Instance`, que además indica un problema del sistema operativo.
- **C:** Reemplaza la instancia por otra, con un instance ID distinto.
- **D:** La instancia restaurada tendría otro ID, y el lanzamiento necesitaría automatización propia.

<https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-recover.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/UsingAlarmActions.html>

## D4-036: B

RDS storage autoscaling amplía el volumen cuando el espacio libre es del 10 % o menos durante al menos cinco minutos, hasta el máximo configurado. Es nativo y no requiere código.

- **A:** Resuelve el problema, pero con código que hay que mantener y proteger de modificaciones repetidas.
- **C:** Se paga capacidad ociosa, y RDS no permite reducir el almacenamiento asignado.
- **D:** Application Auto Scaling no administra el almacenamiento de instancias RDS.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIOPS.Autoscaling.html>

## D4-037: C, D

La DLQ conserva los eventos que agotan los reintentos, 24 horas o 185 intentos por defecto. El archive guarda todos los eventos que coinciden, incluidos los entregados con éxito, y replay los reenvía tras corregir el error.

- **A:** El máximo es de 24 horas y 185 reintentos, menos de lo que duró la interrupción.
- **B:** Duplica el procesamiento, y ambas entregas fallarían durante la misma interrupción.
- **E:** No evita que los eventos caduquen ni permite reenviar los ya entregados.

<https://aws.amazon.com/blogs/compute/improved-failure-recovery-for-amazon-eventbridge/>  
<https://repost.aws/knowledge-center/eventbridge-resolve-failedinvocation-errors>

## D4-038: C

Karpenter observa los pods que no se pueden programar y lanza directamente instancias EC2 con el tipo y tamaño adecuados a sus peticiones, normalmente en menos de un minuto.

- **A:** Crea más pods, que también quedarán pendientes por falta de nodos.
- **B:** Peticiones mayores hacen que los pods sean todavía más difíciles de colocar.
- **D:** La CPU media no refleja los pods pendientes, y el grupo solo añade nodos de un mismo tipo.

<https://docs.aws.amazon.com/eks/latest/userguide/autoscaling.html>

## D4-039: A, D

SQS almacena los eventos y la concurrencia máxima limita la carga sobre OpenSearch. Con `ReportBatchItemFailures` solo se reintentan los mensajes fallidos, y la DLQ conserva los que fallan de forma repetida.

- **B:** No reduce la presión sobre el dominio ni conserva los archivos cuando la invocación falla.
- **C:** No cumple el plazo de minutos y volvería a procesar archivos ya indexados.
- **E:** Triplica la carga sobre un dominio ya saturado y duplica documentos.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html>  
<https://aws.amazon.com/blogs/compute/introducing-maximum-concurrency-of-aws-lambda-functions-when-using-amazon-sqs-as-an-event-source/>  
<https://repost.aws/knowledge-center/lambda-retrying-valid-sqs-messages>

## D4-040: D

Un lifecycle hook de terminación mantiene la instancia en `Terminating:Wait`, una hora por defecto. EventBridge puede iniciar la automatización que sube los archivos y llama a `CompleteLifecycleAction`. Se aplica a toda terminación iniciada por el grupo.

- **A:** Es manual, bloquea la reducción del grupo y no protege frente al reemplazo por un health check fallido.
- **B:** Da tiempo a cerrar conexiones, pero nada asegura que la subida se ejecute y termine.
- **C:** La alarma llega tarde y no detiene la terminación.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks.html>
