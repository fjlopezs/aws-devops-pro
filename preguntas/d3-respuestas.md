# Preguntas D3: respuestas

## D3-001: D

Un Multi-AZ DB cluster tiene un writer y dos readers en tres AZ; el failover automático suele completarse en menos de 35 s y los readers atienden consultas mediante el reader endpoint. Está disponible para PostgreSQL en RDS y no requiere automatización propia.

- **A:** Más capacidad alivia la carga, pero no garantiza un failover por debajo de 40 s ni da un endpoint de lectura.
- **B:** El standby de una Multi-AZ DB instance no acepta conexiones de lectura y el failover seguiría tardando 60–120 s.
- **C:** La replicación es asíncrona, la promoción necesita lógica propia y cambia el endpoint: incumple la restricción de no crear failover propio.

<https://aws.amazon.com/blogs/database/choose-the-right-amazon-rds-deployment-option-single-az-instance-multi-az-instance-or-multi-az-database-cluster/>  
<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html>

## D3-002: B

El origin failover de CloudFront solo se aplica a GET, HEAD y OPTIONS. Si el dominio del origen se resuelve con failover records de Route 53, cuando el health check del primario falla todo el tráfico, incluidos los POST, llega al ALB sano.

- **A:** Permitir POST lo reenvía al origen primario, pero no hace que CloudFront lo reintente en el secundario.
- **C:** Aunque se ajusten los códigos y tiempos, el origin failover solo actúa en GET, HEAD y OPTIONS.
- **D:** Un alternate domain name no puede estar en dos distribuciones a la vez, y no habría mecanismo de failover.

<https://aws.amazon.com/blogs/networking-and-content-delivery/improve-web-application-availability-with-cloudfront-and-route53-hybrid-origin-failover/>

## D3-003: C

Con MRSC, DynamoDB confirma la escritura solo después de replicarla de forma síncrona en al menos otra Region, con RPO cero y lecturas fuertes actualizadas en las réplicas. Exige tres Regions (o dos réplicas y un witness), y la tabla no usa las funciones incompatibles.

- **A:** Puede perder hasta una hora de escrituras y requiere restaurar antes de continuar.
- **B:** Streams y Lambda replican después de confirmar la escritura, por lo que puede haber pérdida, y es código propio que mantener.
- **D:** El modo por defecto replica de forma asíncrona: el RPO es mayor que cero y la lectura fuerte solo cubre las escrituras de su propia Region.

<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html>  
<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.html>

## D3-004: A

Global Accelerator entrega dos direcciones IP anycast fijas. Cuando un endpoint group deja de estar sano, las conexiones nuevas se dirigen al siguiente grupo sano sin cambio de DNS, y admite TCP y UDP.

- **B:** Sigue dependiendo de la caché DNS y de que la consola sepa probar otra dirección; no dirige a los usuarios a la Region más próxima.
- **C:** CloudFront atiende HTTP y HTTPS; no sirve para un protocolo TCP propio, y su origin group solo cubre métodos de lectura.
- **D:** Los clientes que ignoran el TTL seguirían usando la dirección antigua durante horas.

<https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoints-endpoint-weights.unhealthy-endpoints.html>  
<https://aws.amazon.com/blogs/networking-and-content-delivery/traffic-management-with-aws-global-accelerator/>

## D3-005: B

El switchover sincroniza el secundario antes de cambiar los roles, por lo que el RPO es 0, y mantiene el mismo número de clusters en las mismas Regions. Requiere clusters sanos con versiones compatibles, como en este caso, y es el método recomendado para rotaciones y ensayos.

- **A:** El failover está pensado para caídas no planificadas y su RPO es distinto de cero.
- **C:** Las escrituras se reenviarían al writer de eu-west-1: la producción seguiría dependiendo de esa Region.
- **D:** Separar el cluster rompe la topología y puede perder las escrituras pendientes de replicar.

<https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html>

## D3-006: C

Los routing controls cambian el estado de health checks a través de un cluster con endpoints en cinco Regions, que forma parte del data plane. Una assertion rule puede exigir que siempre quede al menos una Region activa.

- **A:** ChangeResourceRecordSets sigue siendo una operación del control plane de Route 53, justo la dependencia que hay que eliminar.
- **B:** Zonal shift aleja el tráfico de una Availability Zone dentro de una Region, no mueve tráfico entre Regions.
- **D:** Cambiar los pesos también usa el control plane y no evita dejar ambas Regions sin tráfico.

<https://docs.aws.amazon.com/r53recovery/latest/dg/routing-control.about.html>  
<https://docs.aws.amazon.com/whitepapers/latest/advanced-multi-az-resilience-patterns/control-planes-and-data-planes.html>

## D3-007: D

La replicación en vivo solo trata objetos nuevos. S3 Batch Replication replica bajo demanda los objetos existentes, los fallidos y las réplicas usando la configuración de replicación ya definida, sin código propio.

- **A:** Las acciones de lifecycle no provocan replicación.
- **B:** Recrear la regla o activar RTC solo afecta a los objetos que se escriban después.
- **C:** La copia crea objetos nuevos: no conserva los version ID ni usa las reglas de replicación.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-batch-replication-batch.html>  
<https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-what-is-isnot-replicated.html>

## D3-008: A

Los checkers públicos no alcanzan una IP privada. El patrón documentado consiste en publicar una métrica, crear una alarma y asociar a los failover records un health check basado en esa alarma. Funciona con private hosted zones y no abre el servicio.

- **B:** Expone el servicio a Internet, algo que el enunciado prohíbe.
- **C:** Un calculated health check solo agrega el estado de otros health checks; no lee métricas de CloudWatch.
- **D:** Un registro no alias hacia una IP privada no obtiene salud con ese ajuste, y publicar la zona expone nombres internos.

<https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-private-hosted-zones.html>

## D3-009: B

El blue/green deployment crea una copia sincronizada en la que se prueba la versión nueva. En el switchover, RDS comprueba que la replicación está al día y renombra los endpoints, de modo que la aplicación conserva su connection string con una interrupción breve.

- **A:** En una major version upgrade se actualizan primaria y standby a la vez, con indisponibilidad y sin validación previa.
- **C:** Las escrituras posteriores al snapshot se perderían, y obliga a gestionar el nombre y la sincronización por cuenta propia.
- **D:** Promover la réplica crea una base independiente con otro endpoint, así que cambia la connection string.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-switching.html>  
<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-considerations.html>

## D3-010: A

Con tres AZ y 18 instancias hay 6 por AZ; si cae una quedan 12, la demanda máxima, sin lanzar nada. Es static stability con el menor sobredimensionamiento de las opciones: 150% en tres AZ frente a 200% en dos.

- **B:** Al perder una AZ quedan 8 instancias y habría que lanzar otras durante el evento.
- **C:** Tras el fallo quedan 6 en servicio, y activar el warm pool depende del control plane; parte del pool puede estar en la AZ perdida.
- **D:** Cumple el requisito de static stability, pero mantiene 24 instancias cuando con tres AZ bastan 18.

<https://docs.aws.amazon.com/whitepapers/latest/advanced-multi-az-resilience-patterns/control-planes-and-data-planes.html>

## D3-011: D, E, F

Cada acción elimina uno de los tres SPOF: NAT independiente por AZ, sesiones externas replicadas entre AZ y una réplica que Aurora puede promover automáticamente. Aurora ya guarda los datos en tres AZ, pero con una sola instancia no hay reemplazo rápido de cómputo.

- **A:** Una route table solo admite una ruta por destino; no se puede repartir 0.0.0.0/0 entre tres NAT gateways.
- **B:** Stickiness ata al usuario a una instancia: si esta cae, la sesión se pierde igual.
- **C:** Backtrack corrige errores lógicos; no aporta disponibilidad de cómputo ante el fallo de una AZ.

<https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html>  
<https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html>

## D3-012: C, E

OAC firma las peticiones como el service principal de CloudFront, y cada bucket debe autorizarlo en su propia política. Con SSE-KMS también hace falta que la key policy de la clave usada por la réplica permita kms:Decrypt. Ambas configuraciones existían solo en el lado primario.

- **A:** Una KMS key de otra Region no puede cifrar objetos del bucket de us-east-1.
- **B:** El 403 lo devuelve ya el origen secundario; no hay un tercer origen al que acudir.
- **D:** Haría público el contenido y además un acceso anónimo no puede descifrar objetos SSE-KMS.

<https://aws.amazon.com/blogs/networking-and-content-delivery/amazon-cloudfront-introduces-origin-access-control-oac/>

## D3-013: B, E

PITR se configura por réplica. El modo por defecto resuelve conflictos con last writer wins, que descarta en silencio una de las escrituras concurrentes; asignar una Region de escritura por cliente evita el conflicto y mantiene ambas Regions activas.

- **A:** DAX es una caché regional; no serializa escrituras ni coordina Regions.
- **C:** La configuración de PITR no se sincroniza entre réplicas en ningún caso; recrear la tabla no lo cambia.
- **D:** En este modo una lectura fuerte solo refleja las escrituras de la Region local, así que no detecta la escritura concurrente de la otra.

<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.html>  
<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html>

## D3-014: A, E

Un zonal shift retira de inmediato el tráfico de la AZ en un fallo gris que los health checks no detectan, y expira solo. Zonal autoshift permite que AWS lo haga en eventos futuros y exige practice runs, que validan que la capacidad restante es suficiente.

- **B:** Un target que devuelve errores deprisa tiene pocas peticiones pendientes y puede recibir más tráfico, no menos.
- **C:** Funciona con cambios del control plane y pasos manuales para revertir; no es la mitigación más rápida ni segura.
- **D:** Los targets siguen pasando los health checks; cambiar el umbral no los marcará como unhealthy.

<https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-shift.resource-types.html>  
<https://aws.amazon.com/application-recovery-controller/single-region-recovery/>

## D3-015: C

El backlog por instancia relaciona trabajo pendiente y capacidad. El valor objetivo se obtiene dividiendo la latencia aceptable (5 minutos) entre el tiempo medio por mensaje, y la métrica baja al añadir instancias, como exige target tracking.

- **A:** La CPU no representa la carga de trabajo; el resultado sería impredecible y no ligado al límite de 5 minutos.
- **B:** Esa métrica no baja de forma proporcional al añadir instancias, por lo que no es válida para target tracking.
- **D:** El cooldown por defecto solo afecta a simple scaling y retrasaría aún más el escalado.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-target-tracking.html>

## D3-016: D

Las instancias del warm pool ya están inicializadas y en estado Stopped solo generan coste de almacenamiento. El lifecycle hook es necesario porque Auto Scaling no espera a que termine el user data antes de considerar lista la instancia.

- **A:** Mantiene muchas instancias en marcha y ociosas, el coste que se quiere evitar.
- **B:** Evita terminaciones prematuras, pero la instancia sigue tardando 12 minutos en estar lista.
- **C:** Predictive scaling necesita patrones recurrentes; el enunciado dice que los picos no se pueden prever.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-warm-pools.html>

## D3-017: A

Maximum concurrency limita en el event source mapping cuántas invocaciones simultáneas genera la cola: los pollers no toman más mensajes de los que la función puede tratar, así que no hay throttling ni aumento del receive count. AWS recomienda este ajuste en lugar de la reserved concurrency para limitar una cola.

- **B:** Aplaza la llegada a la DLQ sin evitar el throttling, y retrasa la detección de mensajes defectuosos.
- **C:** Reduce el número de invocaciones, pero no pone un techo a la concurrencia.
- **D:** Provisioned concurrency reduce cold starts; no limita cuántas invocaciones genera la cola.

<https://aws.amazon.com/blogs/compute/introducing-maximum-concurrency-of-aws-lambda-functions-when-using-amazon-sqs-as-an-event-source/>  
<https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html>

## D3-018: B

Managed scaling ajusta el ASG con la métrica CapacityProviderReservation, que tiene en cuenta las tareas que no caben. Un target capacity menor que 100 mantiene instancias con espacio libre para arrancar tareas sin esperar.

- **A:** La CPU de las instancias no refleja tareas pendientes que no caben por memoria, puertos o ENI.
- **C:** Binpack aprovecha mejor el espacio, pero no añade capacidad cuando el cluster está lleno.
- **D:** Puede funcionar, pero es código propio que duplica lo que hace managed scaling.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/cluster-auto-scaling.html>

## D3-019: C

EKS Pod Identity usa el principal pods.eks.amazonaws.com en la trust policy, igual para todos los clusters, y asocia role y service account mediante la API de EKS, sin OIDC provider. Los nodos son EC2, condición necesaria para el agente.

- **A:** IRSA exige un OIDC provider por cluster e incluir cada uno en la trust policy.
- **B:** Introduce credenciales de larga duración que hay que rotar, contrario a las buenas prácticas.
- **D:** Los permisos siguen siendo del nodo, se fragmenta la capacidad y no escala en 40 clusters.

<https://docs.aws.amazon.com/eks/latest/userguide/service-accounts.html>  
<https://docs.aws.amazon.com/eks/latest/best-practices/identity-and-access-management.html>

## D3-020: D

Lambda mantiene el orden por shard, de modo que un registro que siempre falla lo bloquea. Dividir el lote aísla el registro, el límite de reintentos permite descartarlo y el on-failure destination guarda los datos necesarios para localizarlo.

- **A:** El problema no es de throughput de lectura, y releer desde el principio vuelve a encontrar el mismo registro.
- **B:** Con reintentos ilimitados el registro defectuoso sigue bloqueando el shard hasta que caduca.
- **C:** El lote con el registro defectuoso seguiría reintentándose y bloqueando el avance; más paralelismo no elimina el error.

<https://docs.aws.amazon.com/lambda/latest/dg/kinesis-on-failure-destination.html>  
<https://aws.amazon.com/blogs/compute/new-aws-lambda-controls-for-stream-processing-and-asynchronous-invocations/>

## D3-021: C

La scale-in protection por instancia excluye a las instancias ocupadas de la selección al reducir, y las ociosas siguen siendo elegibles. La propia aplicación la activa al tomar un mensaje y la retira al acabar.

- **A:** La antigüedad de la instancia no indica si está procesando un trabajo.
- **B:** Impide reducir durante el día y el script nocturno también puede cortar trabajos.
- **D:** El cooldown no evalúa si una instancia está ocupada y solo se aplica a simple scaling.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-termination-policies.html>

## D3-022: B

Los usage plans de las REST APIs aplican throttling y cuota por API key, y la caché del stage responde los GET repetidos sin llegar al backend. HTTP API carece de estas funciones.

- **A:** Las reglas de WAF no gestionan cuotas mensuales por cliente, y usar ElastiCache requiere código en la aplicación.
- **C:** El control de cuotas en DynamoDB sería código propio, que se quiere evitar.
- **D:** HTTP API no ofrece API keys, límites por cliente ni caché de respuestas.

<https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html>  
<https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-caching.html>

## D3-023: A

Predictive scaling aprende el patrón diario y lanza capacidad con antelación, actualizando la previsión de forma periódica. Como solo aumenta capacidad, se combina con target tracking para reducirla y absorber variaciones.

- **B:** Predictive scaling solo escala hacia fuera; sin otra política, el grupo no reduciría ni cubriría picos imprevistos.
- **C:** Funciona, pero obliga a mantener horarios, algo que el equipo descarta.
- **D:** Sigue siendo reactiva: actúa cuando la carga ya ha subido y los 8 minutos de arranque persisten.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-predictive-scaling.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/predictive-scaling-policy-overview.html>

## D3-024: D

RDS Proxy mantiene un pool y multiplexa muchas conexiones de cliente sobre pocas conexiones de base de datos, lo que encaja con transacciones cortas. El único cambio necesario es el endpoint y la autenticación.

- **A:** Aumenta la frecuencia de conexiones y la latencia, y no reduce el máximo simultáneo.
- **B:** Mantiene entornos inicializados con conexiones abiertas, lo que no resuelve el límite y puede empeorarlo.
- **C:** Las transacciones de escritura van al writer; más réplicas no reducen sus conexiones.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html>

## D3-025: E, F

La base de 2 en FARGATE garantiza dos tareas On-Demand y el peso reparte el resto hacia Spot. Fargate Spot avisa con dos minutos y envía SIGTERM; un stopTimeout de 120 s, el máximo, da margen a los 90 s, frente a los 30 s por defecto.

- **A:** Una estrategia no puede mezclar proveedores Fargate con proveedores basados en Auto Scaling groups.
- **B:** Cortaría las peticiones en curso, que necesitan hasta 90 segundos.
- **C:** Las placement constraints no están disponibles en Fargate.
- **D:** ECS no sustituye capacidad Spot por On-Demand: las tareas quedarían sin lanzarse.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html>

## D3-026: C, E, F

AWS recomienda un visibility timeout de al menos seis veces el timeout de la función (6 x 60 = 360 s). ReportBatchItemFailures limita el reintento a los mensajes fallidos, y la redrive policy de la cola de origen aparta los que fallan de forma repetida.

- **A:** La DLQ de la función solo se aplica a invocaciones asíncronas, no a un event source mapping de SQS.
- **B:** Provoca throttling y no corrige ni el visibility timeout ni el reintento del lote.
- **D:** Reduce respuestas vacías; no influye en los duplicados ni en los fallos parciales.

<https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html>

## D3-027: B, E, F

Diversificar tipos y zonas amplía los pools disponibles; price-capacity-optimized elige los que tienen más capacidad a buen precio, y Capacity Rebalancing lanza el reemplazo cuando EC2 avisa de un riesgo elevado de interrupción.

- **A:** Lowest-price elige pools baratos con más riesgo de interrupción, y subir el precio máximo no evita interrupciones por falta de capacidad.
- **C:** Los warm pools no admiten Spot Instances.
- **D:** Scale-in protection no impide las interrupciones que realiza el servicio Spot.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/allocation-strategies.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-capacity-rebalancing.html>

## D3-028: A, D

El patrón fan-out de SNS con una cola SQS por consumidor da a cada equipo su copia, su ritmo y su aislamiento de fallos, y añadir un consumidor es solo una suscripción. La filter policy entrega a analytics únicamente los pedidos relevantes, sin código.

- **B:** En una cola compartida cada mensaje lo consume un solo equipo, no los tres.
- **C:** Sin cola, una caída prolongada del consumidor agota los reintentos y pierde pedidos, y no controla su ritmo.
- **E:** Acopla el servicio a cada consumidor y obliga a modificarlo al añadir otros.

<https://docs.aws.amazon.com/sns/latest/dg/sns-configure-dead-letter-queue.html>  
<https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html>

## D3-029: A

Pilot light mantiene los datos replicados con un retraso normalmente inferior a un segundo y deja el cómputo definido pero apagado. Encender instancias, promover Aurora y cambiar el tráfico cabe en 45 minutos con el menor coste de las opciones que cumplen el RPO.

- **B:** Cumple los objetivos, pero paga cómputo permanente que el negocio no necesita.
- **C:** Los snapshots horarios dan un RPO de hasta una hora, muy por encima de unos segundos.
- **D:** Es la opción más cara y obliga a cambiar el modelo de datos sin necesidad.

<https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html>  
<https://aws.amazon.com/blogs/architecture/disaster-recovery-dr-architecture-on-aws-part-iii-pilot-light-and-warm-standby/>

## D3-030: D

En compliance mode, una vez terminado el periodo de gracia, ni el root ni AWS pueden eliminar el lock ni borrar recovery points antes de que venza su retención. Los otros controles dependen de permisos que alguien puede cambiar.

- **A:** La access policy puede modificarse o eliminarse, así que no es inmutable.
- **B:** En governance, un usuario con permisos suficientes puede cambiar la política y quitar el lock.
- **C:** Un administrador de la management account puede cambiar la SCP, y no aporta retención inmutable.

<https://docs.aws.amazon.com/aws-backup/latest/devguide/vault-lock.html>

## D3-031: B

En recursos no completamente gestionados por AWS Backup, el recovery point queda cifrado con la clave del recurso. La copia entre cuentas requiere una customer managed key compartida mediante su key policy; una clave gestionada por AWS no puede compartirse.

- **A:** El role no puede dar a otra cuenta acceso a una clave gestionada por AWS.
- **C:** Las key policies de las claves gestionadas por AWS no se pueden modificar.
- **D:** Los backups de EBS conservan la clave del volumen, no la del vault, porque no son fully managed por AWS Backup.

<https://docs.aws.amazon.com/aws-backup/latest/devguide/create-cross-account-backup.html>  
<https://repost.aws/knowledge-center/backup-troubleshoot-cross-account-copy>

## D3-032: C

Las backup policies hacen referencia a un vault y un role que deben existir en cada cuenta. StackSets con permisos service-managed y despliegue automático los crea en las cuentas actuales y en las que se unan después.

- **A:** Es código que hay que desplegar y mantener en 150 cuentas y pierde el gobierno central.
- **B:** La política no crea vaults ni roles, sea cual sea el nivel al que se asocie.
- **D:** Un IAM role no se comparte con RAM, y el plan busca un vault local en cada cuenta.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_backup_syntax.html>  
<https://repost.aws/knowledge-center/backup-organization-backups>

## D3-033: C

Restore testing programa las restauraciones, mide su duración y elimina los recursos. El evento de restore job completado inicia una Lambda que ejecuta las consultas y comunica el resultado con PutRestoreValidationResult, lo que deja evidencia para la auditoría.

- **A:** Funciona, pero hay que construir y mantener lo que restore testing ya ofrece: selección, restauración, medición y limpieza.
- **B:** Audit Manager evalúa la configuración y la cobertura de los backups, no restaura ni valida los datos.
- **D:** Resilience Hub estima el RTO y RPO a partir de la configuración; no restaura los datos.

<https://docs.aws.amazon.com/aws-backup/latest/devguide/restore-testing-validation.html>

## D3-034: A

Elastic Disaster Recovery replica de forma continua a nivel de bloque hacia una staging area económica, con RPO de segundos y RTO de minutos. Las instancias a tamaño completo solo se lanzan en un drill o en una recuperación, y los drills no detienen la replicación.

- **B:** Los snapshots horarios dan un RPO de hasta una hora, y la recuperación de servidores sería manual.
- **C:** Los backups periódicos no alcanzan un RPO de segundos, y restaurar servidores completos lleva más tiempo.
- **D:** Copia archivos de forma programada, no el servidor completo con su sistema operativo.

<https://docs.aws.amazon.com/drs/latest/userguide/CloudEndure-Concepts.html>  
<https://docs.aws.amazon.com/drs/latest/userguide/Replication-Related-FAQ.html>

## D3-035: B

La opción force-failover del reboot provoca un failover real hacia el standby en otra AZ, con el mismo cambio de DNS que en un fallo. La base sigue operativa al terminar, por lo que la prueba se puede repetir.

- **A:** El standby no es una read replica y no se puede promover con esa operación.
- **C:** Reinicia la instancia en la misma AZ y no provoca el failover.
- **D:** Simula una parada, no el mecanismo de failover hacia el standby.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RebootInstance.html>  
<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html>

## D3-036: D

La replicación de automated backups copia snapshots y transaction logs a la otra Region y permite PITR allí sin una instancia en marcha. Al ser regionales las KMS keys, hay que indicar una clave de la Region de destino.

- **A:** Cumple el RPO y el RTO, pero mantiene una DB instance en marcha todo el tiempo, más cara de lo necesario.
- **B:** El RPO sería de hasta una hora y un snapshot no permite elegir un punto en el tiempo.
- **C:** Multi-AZ y los backups locales protegen dentro de la Region, no ante su pérdida.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/AutomatedBackups.Replicating.Enable.html>  
<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_CopySnapshot.html>

## D3-037: A

Resilience Hub importa la aplicación desde CloudFormation, la evalúa frente a una política con RTO y RPO por tipo de interrupción y devuelve si se cumple, junto con recomendaciones. El pipeline puede iniciar el assessment y detenerse si la política se incumple.

- **B:** Comprueba buenas prácticas por recurso, sin objetivos de RTO y RPO por aplicación.
- **C:** ARC orquesta la conmutación; no estima el cumplimiento de una política en cada release.
- **D:** FIS inyecta fallos reales, algo que se excluye en esta fase, y no compara con objetivos de RTO y RPO.

<https://aws.amazon.com/blogs/mt/how-to-use-the-aws-resilience-hub-score/>  
<https://docs.aws.amazon.com/resilience-hub/latest/userguide/next-gen-what-changes.html>

## D3-038: B, E, F

La alarma actúa de stop condition; stop-instances con startInstancesAfterDuration devuelve las instancias al servicio, y el target por tag, filtro de AZ y PERCENT(50) acota el radio de impacto a instancias aprobadas.

- **A:** Afectaría a todas las instancias en todas las AZ, no a la mitad de una zona.
- **C:** La terminación es irreversible: aparecerían instancias nuevas, no volverían las originales.
- **D:** Una stop condition detiene el experimento, pero no deshace acciones ya completadas.

<https://docs.aws.amazon.com/fis/latest/userguide/what-is.html>  
<https://docs.aws.amazon.com/fis/latest/userguide/fis-actions-reference.html>

## D3-039: D, E

En compliance mode nadie, ni el root, puede borrar una versión bloqueada antes de su fecha, y versioning es obligatorio. La réplica en otra cuenta y Region cubre las otras dos amenazas; si el origen tiene Object Lock, el destino también debe tenerlo.

- **A:** Una clase de almacenamiento no impide borrar los objetos.
- **B:** Un administrador podría concederse s3:BypassGovernanceRetention y borrar las versiones.
- **C:** Protege de borrados sin MFA, pero no fija una retención de 5 años ni cubre la pérdida de la Region.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html>  
<https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-requirements.html>

## D3-040: C, F

Las AMI son regionales, así que hay que copiarlas y referenciar el ID local. Un runbook de Automation alojado en la Region de DR ejecuta los pasos en orden, espera a cada estado e incluye la acción aws:approve, sin depender de la Region caída.

- **A:** Multi-AZ añade un standby a la réplica, pero esta sigue siendo de solo lectura hasta promoverla.
- **B:** Los permisos de lanzamiento comparten la AMI con otras cuentas; la imagen sigue siendo regional.
- **D:** Sigue siendo un proceso manual expuesto a errores de orden.
- **E:** Un health check no promueve bases de datos, y se eliminaría la aprobación humana.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-multiple-accounts-regions.html>  
<https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html>
