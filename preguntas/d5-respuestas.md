# Preguntas D5: respuestas

## D5-001: D

Con la organizational view activada, la cuenta delegada recibe en EventBridge un feed con los eventos de Health de todas las cuentas, incluidas las nuevas. EventBridge no exige plan de soporte de pago, a diferencia de la Health API, y no hay que desplegar nada en los miembros.

- **A:** AWS Config evalúa configuración de recursos. Un aggregator no recopila eventos de AWS Health.
- **B:** Los eventos de Health no son llamadas a la API registradas en CloudTrail; llegan a EventBridge con source aws.health.
- **C:** La AWS Health API exige un plan de soporte de pago; con Basic devuelve SubscriptionRequiredException. Además despliega código en cada cuenta.

<https://docs.aws.amazon.com/health/latest/ug/aggregate-events.html>  
<https://docs.aws.amazon.com/health/latest/ug/register-a-delegated-administrator.html>

## D5-002: B

En el estado ENABLED, una regla no recibe los management events de solo lectura entregados por CloudTrail. Hay que usar el estado ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS, que se configura por CLI, API o CloudFormation, y que el trail registre las lecturas.

- **A:** Solo los servicios globales emiten en us-east-1. Secrets Manager es regional y emite en su Region.
- **C:** Los eventos de CloudTrail solo llegan al default bus; un trail no puede publicar en un bus propio.
- **D:** DescribeSecret es un management event de lectura, no un data event, y el trail ya lo registra.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail.html>

## D5-003: A

El archive guarda los eventos y el replay los reenvía al mismo bus, con ventana temporal y limitándolo a las reglas elegidas. Como el replay puede repetir efectos, el consumidor debe ser idempotente.

- **B:** El DLQ solo guarda entregas fallidas. Aquí las entregas tuvieron éxito, así que estaría vacío, y no actúa de forma retroactiva.
- **C:** Los reintentos se aplican a errores de entrega. EventBridge no reintenta eventos entregados con éxito.
- **D:** Es código propio innecesario y CloudTrail no es un almacén de los payloads de eventos de negocio.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-archive.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-replay-archived-event.html>

## D5-004: C, E

Con CloudFormation la queue policy no se crea sola, y EventBridge necesita sqs:SendMessage. Además, para escribir en una cola con SSE-KMS el servicio necesita permisos en la key policy, y eso exige una customer managed key.

- **A:** Los errores de permisos no son recuperables: más reintentos no los resuelven.
- **B:** Una cola standard es un target válido. El tipo de cola no causa el fallo, y no se puede convertir una cola existente.
- **D:** La policy de una AWS managed key no se puede modificar.

<https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-key-management.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html>

## D5-005: B

Con reserved concurrency baja, el poller sigue leyendo mensajes, la invocación recibe throttling y sube el contador de recepciones hasta llegar al DLQ. MaximumConcurrency en el event source mapping limita las invocaciones concurrentes sin leer mensajes de más.

- **A:** Reducir el visibility timeout acelera las recepciones fallidas y lleva los mensajes antes al DLQ.
- **C:** Los fallos parciales sirven cuando la función se ejecuta. Aquí la invocación sufre throttling antes de empezar.
- **D:** Provisioned concurrency reduce cold starts; no limita las conexiones a la base de datos.

<https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html>

## D5-006: A, D

Por defecto Lambda reintenta el batch hasta que caduca y bloquea el shard. Bisect aísla el registro y el límite de reintentos permite avanzar. El destino S3 conserva el registro completo; SQS y SNS solo reciben metadatos.

- **B:** El DLQ de la función solo se aplica a invocaciones asíncronas. Un stream se consume por polling e invocación síncrona.
- **C:** Da más paralelismo por shard, pero no descarta ni guarda el registro que falla.
- **E:** Aumenta el throughput, pero el registro malo sigue bloqueando su shard.

<https://docs.aws.amazon.com/lambda/latest/dg/kinesis-on-failure-destination.html>  
<https://docs.aws.amazon.com/lambda/latest/api/API_CreateEventSourceMapping.html>

## D5-007: B

La integración de S3 con EventBridge permite filtrar por tamaño y clave, usar Step Functions y SQS FIFO como targets, y añadir un archive para el replay, sin código.

- **A:** Obliga a mantener código de enrutado y a pagar data events, sin aportar replay.
- **C:** S3 Event Notifications no admite Step Functions ni colas FIFO como destino, ni filtrar por tamaño.
- **D:** Una máquina de estados no puede suscribirse a SNS, y un topic standard no entrega a una cola FIFO. Tampoco hay replay.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-archive.html>

## D5-008: D

Kinesis ofrece orden por partition key, varios consumidores independientes y relectura dentro de la retención. Enhanced fan-out da a un consumidor 2 MB/s dedicados por shard con entrega push de baja latencia.

- **A:** En una cola cada mensaje lo procesa un consumidor y luego se borra. No permite tres lectores independientes ni releer.
- **B:** Firehose acumula en buffer antes de entregar, así que no cumple la latencia del detector de fraude.
- **C:** Standard no garantiza orden por usuario, y un mensaje consumido no se puede volver a leer.

<https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html>

## D5-009: A

CloudWatch necesita kms:GenerateDataKey y kms:Decrypt sobre la key del topic. La key gestionada por AWS no permite concederlos, así que hay que usar una customer managed key cuya policy autorice al servicio.

- **B:** La key policy de una AWS managed key no se puede editar.
- **C:** Raw message delivery cambia el formato entregado; no resuelve los permisos de cifrado.
- **D:** Las alarmas no asumen un IAM role para publicar en SNS; el permiso se da al service principal en la key policy.

<https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-key-management.html>  
<https://docs.aws.amazon.com/sns/latest/dg/sns-dead-letter-queues.html>

## D5-010: C, E

El bus central acepta eventos de toda la organización con aws:PrincipalOrgID, sin listar cuentas. En cada miembro hace falta una regla con role hacia ese bus, y StackSets con auto-deployment cubre las cuentas nuevas.

- **A:** El default bus no se comparte así para este fin; el patrón es una regla en origen que reenvía al bus central.
- **B:** Una regla solo evalúa eventos que llegan a su bus. Sin reenvío desde los miembros no recibe nada, y la lista exige cambios.
- **D:** EventBridge no ofrece un administrador delegado que se suscriba a los default buses de los miembros.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cross-account.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-concepts.html>

## D5-011: C

EventBridge Pipes conecta punto a punto una fuente de polling como DynamoDB Streams con un target, e incluye filtrado y enriquecimiento con API Gateway, por lo que elimina la función.

- **A:** Firehose entrega datos a almacenes y endpoints; no inicia workflows de Step Functions.
- **B:** Los registros de DynamoDB Streams no se publican en el default bus, y una regla no enriquece con una API.
- **D:** Scheduler invoca targets por tiempo; no lee streams ni filtra registros.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/pipes-enrichment.html>

## D5-012: D, E, F

Un global endpoint enruta la ingesta a la Region secundaria según un health check de Route 53. Necesita buses con el mismo nombre en ambas Regions, y los publicadores deben indicar el endpoint ID. La replicación permite la recuperación automática.

- **A:** Un replay solo se envía al bus de origen del archive, y es una acción manual.
- **B:** No se puede enrutar así el endpoint público del servicio: las firmas SigV4 son por Region.
- **C:** Si us-east-1 está afectada, la ingesta en esa Region falla antes de que la regla pueda reenviar.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-global-endpoints.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-ge-create-endpoint.html>

## D5-013: C

EventBridge invoca Lambda de forma asíncrona. Cuando Lambda acepta el evento, la entrega es correcta para la regla. Los errores del código se gestionan en la configuración asíncrona de la función, y un on-failure destination incluye el contexto del error.

- **A:** Ya es el valor por defecto, y solo cubre fallos de entrega, no errores del código de la función.
- **B:** EventBridge solo admite colas standard como DLQ, y la entrega a Lambda no está fallando.
- **D:** El archive filtra por el contenido del evento; no sabe qué invocaciones fallaron ni guarda el error.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html>

## D5-014: A

Una regla gestionada de Config evalúa recursos existentes y nuevos, y la remediación automática ejecuta un runbook de Automation gestionado por AWS. No hay código propio.

- **B:** Solo reacciona a cambios nuevos; no evalúa los security groups que ya existían, y requiere código.
- **C:** Funciona, pero hay que escribir y mantener código que ya cubre una regla gestionada con remediación.
- **D:** El modo proactive evalúa antes del despliegue, pero no bloquea ni corrige recursos.

<https://docs.aws.amazon.com/config/latest/developerguide/restricted-ssh.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/remediation.html>  
<https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-disablepublicaccessforsecuritygroup.html>

## D5-015: B

La remediación la ejecuta Systems Manager Automation, que asume el role de AutomationAssumeRole. Por eso la trust policy debe permitir ssm.amazonaws.com.

- **A:** Las remediaciones de Config solo admiten documentos de SSM como destino.
- **C:** Más intentos no corrigen un fallo de permisos; solo retrasan la excepción de remediación.
- **D:** La remediación no usa la service-linked role de Config, sino el role indicado en AutomationAssumeRole.

<https://docs.aws.amazon.com/config/latest/developerguide/setup-autoremediation.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/remediation.html>

## D5-016: A, E, F

Un organization conformance pack despliega reglas y remediaciones como una unidad que los miembros no pueden modificar. Requiere el recorder activo y que el role de remediación exista en cada cuenta.

- **B:** Las organization rules no admiten acciones de remediación asociadas.
- **C:** Una SCP limita permisos; no crea ni exige recursos.
- **D:** Un aggregator es una vista de solo lectura: no activa Config ni despliega reglas.

<https://docs.aws.amazon.com/config/latest/developerguide/conformance-packs.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/config-rule-multi-account-deployment.html>  
<https://repost.aws/knowledge-center/add-config-remediation-actions>

## D5-017: D, E

Sacar la instancia del ASG mantiene el servicio y evita que el grupo la termine. El runbook de contención aplica un cambio de security groups en dos pasos para cortar también las conexiones rastreadas, y los snapshots preservan el disco.

- **A:** Afecta a toda la flota y, además, las conexiones ya rastreadas pueden continuar.
- **B:** Parar la instancia borra la memoria, y al arrancar el malware puede volver a comunicarse.
- **C:** Terminar la instancia destruye la memoria, que es evidencia requerida.

<https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-awssupport-containec2instance.html>

## D5-018: A

El lifecycle hook retiene la instancia en Terminating:Wait mientras el runbook para la aplicación y copia el fichero. Después se llama a CompleteLifecycleAction para continuar.

- **B:** User data se ejecuta al arrancar, no al terminar, y el grace period no afecta al scale-in.
- **C:** El fichero solo existe tras parar la aplicación, y la protección impide el scale-in que se necesita.
- **D:** Cuando la instancia está en terminated ya no hay sistema del que copiar el fichero.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/tutorial-lifecycle-hook-lambda.html>

## D5-019: C

Un instance refresh con mínimo 100 lanza antes de terminar. La alarma hace fallar la operación y AutoRollback devuelve el grupo a la configuración anterior, siempre que se use una versión concreta del launch template.

- **A:** El rollback no se admite cuando la configuración usa $Latest o $Default, porque no hay una versión fija a la que volver.
- **B:** Patch Manager aplica parches al sistema operativo; no cambia la AMI de una instancia.
- **D:** Es manual, baja la capacidad al terminar antes de lanzar y no ofrece rollback automático.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-overview.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/understand-instance-refresh-default-values.html>

## D5-020: C

Los change sets drift-aware comparan la plantilla nueva, la anterior y el estado real. REVERT_DRIFT permite revisar y restaurar los valores de la plantilla.

- **A:** Un change set estándar compara plantillas. Sin cambios en ellas no muestra nada que aplicar.
- **B:** Ese comando solo sirve para un stack en UPDATE_ROLLBACK_FAILED.
- **D:** La detección de drift solo informa; no tiene una acción que corrija.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/drift-aware-change-sets.html>

## D5-021: B

Los eventos de Health llegan a EventBridge sin plan de soporte de pago. El runbook hace stop y start, con lo que la instancia con raíz en EBS arranca en otro host y conserva IP privada y volúmenes.

- **A:** Un retiro programado no dispara esa métrica de antemano, y el reboot conserva el host.
- **C:** La sustitución crea una instancia nueva, con otra IP privada y sin los datos de los volúmenes.
- **D:** La Health API requiere un plan superior, y un reboot no mueve la instancia a otro hardware.

<https://docs.aws.amazon.com/health/latest/ug/automating-instance-actions.html>  
<https://docs.aws.amazon.com/health/latest/ug/cloudwatch-events-health.html>

## D5-022: B

State Manager aplica el estado deseado de forma recurrente, incluye los nodos nuevos que cumplen el tag y publica el resultado en Compliance.

- **A:** Run Command es una ejecución puntual; no cubre instancias futuras ni reinstala el agente.
- **C:** Una regla de Config evalúa cumplimiento; por sí misma no instala software en el sistema operativo.
- **D:** Una patch baseline aprueba parches de los repositorios; no garantiza la instalación de un agente de terceros.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/state-manager-associations-creating.html>

## D5-023: D, E

La SCP previene la acción en las cuentas miembro, incluso para administradores. EventBridge detecta la llamada StopLogging en segundos y la función llama a StartLogging sobre el mismo trail.

- **A:** Es una evaluación periódica; no restaura el logging en un minuto.
- **B:** Ese runbook crea un trail nuevo; no reactiva el logging del trail existente.
- **C:** No se puede aplicar un permissions boundary al usuario root, y no cubre a los demás principals.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail.html>  
<https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-enablecloudtrail.html>

## D5-024: B

Las custom policy rules usan Guard para evaluar propiedades del configuration item, sin Lambda, y se disparan con los cambios de configuración.

- **A:** Cumple la función, pero obliga a mantener una Lambda, que es lo que el equipo quiere evitar.
- **C:** AWS Config no evalúa cumplimiento a partir de eventos enviados así por una regla.
- **D:** Solo cubre recursos creados desde ese pipeline y no publica resultados en AWS Config.

<https://docs.aws.amazon.com/config/latest/developerguide/evaluate-config_develop-rules_cfn-guard.html>

## D5-025: A

Si todos los eventos quedan en Skipped, el agente nunca recibió el trabajo: no está instalado o arrancado, no tiene credenciales o no llega por 443 a los endpoints. La AMI nueva y las subnets privadas apuntan a eso.

- **B:** Eso haría fallar AllowTraffic, después de que los demás eventos se hubieran ejecutado.
- **C:** Un mínimo de cero hace más permisivo el despliegue; no provoca que se omitan todos los eventos.
- **D:** Ese evento aparecería como Failed y habría salida del script; aquí todos están en Skipped.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html>

## D5-026: A

ApplicationStop ejecuta el script de la última revisión instalada con éxito, no el de la nueva. La opción ignore-application-stop-failures permite continuar e instalar la revisión corregida.

- **B:** BeforeInstall se ejecuta después de ApplicationStop, que seguiría fallando con el script antiguo.
- **C:** El hook usa el AppSpec de la revisión anterior, así que el cambio en la nueva no tiene efecto.
- **D:** La última revisión correcta contiene el script defectuoso, así que ese despliegue falla igual.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>

## D5-027: C, D, F

En subnets sin salida hacen falta endpoints para todos los servicios implicados: ECR (api y dkr), S3 para las capas, Secrets Manager y CloudWatch Logs. El secreto inyectado se lee con el execution role.

- **A:** La task falla antes de arrancar; el health check no interviene.
- **B:** Sin IP pública, la task no puede usar el internet gateway.
- **E:** Esos permisos los usa el agente a través del execution role, no del task role.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/vpc-endpoints.html>  
<https://repost.aws/knowledge-center/ecs-unable-to-pull-secrets>

## D5-028: D

El exit code 137 significa SIGKILL, y el motivo confirma falta de memoria. Subir la memoria de la task estabiliza el servicio mientras se busca la fuga.

- **A:** stopTimeout ayuda si el proceso ignora SIGTERM. Aquí la razón indica falta de memoria.
- **B:** El contenedor muere por memoria, no por un health check fallido.
- **C:** La CPU es baja, así que la policy no actúa, y cada task seguiría con el mismo límite de memoria.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/stopped-task-error-codes.html>  
<https://repost.aws/knowledge-center/ecs-task-stopped>

## D5-029: D

continue-update-rollback con resources-to-skip omite el recurso que no se puede restaurar y lleva el stack a UPDATE_ROLLBACK_COMPLETE. Después hay que alinear plantilla y realidad, porque el recurso omitido queda incoherente.

- **A:** En UPDATE_ROLLBACK_FAILED no se puede actualizar el stack; antes hay que completar el rollback.
- **B:** La detección de drift no recrea recursos ni continúa un rollback.
- **C:** Es innecesariamente destructivo: borra los demás recursos y deja la base de datos fuera del stack.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-continueupdaterollback.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html>

## D5-030: D

El ASG lanza con la service-linked role AWSServiceRoleForAutoScaling. Con una customer managed key, esa role necesita permisos en la key policy. El administrador ya los tiene y por eso su lanzamiento manual funciona.

- **A:** Una cuota o falta de capacidad daría otro mensaje, y el lanzamiento manual también fallaría.
- **B:** El volumen lo descifra el servicio que lanza la instancia, no el role de la instancia.
- **C:** La instancia termina durante el lanzamiento, antes de cualquier health check.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ts-as-instancelaunchfailure.html>

## D5-031: C

Si el target cierra una conexión inactiva que el ALB aún reutiliza, el balanceador recibe un RST o FIN y devuelve 502. El keep-alive de la aplicación debe superar el idle timeout del ALB, que es de 60 segundos por defecto.

- **A:** Un bloqueo de red produciría 504 y afectaría de forma constante, no ocasional.
- **B:** El fallo ocurre con poco tráfico y targets sanos; no es falta de capacidad.
- **D:** Aumentarlo amplía la diferencia con el keep-alive de la aplicación y puede empeorar el problema.

<https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-troubleshooting.html>

## D5-032: B, E

Las access entries se gestionan con la API de EKS, no con la de Kubernetes, así que permiten recuperar el acceso. Hay que activar un modo que incluya API, crear la entrada y asociar la policy de administrador.

- **A:** Es una policy para el role del clúster. Un permiso de IAM no concede acceso a la API de Kubernetes.
- **C:** No se puede usar kubectl, porque ninguna identidad logra autenticarse.
- **D:** Un cambio del node group no restaura los mapeos de administradores.

<https://docs.aws.amazon.com/eks/latest/userguide/grant-k8s-access.html>  
<https://docs.aws.amazon.com/eks/latest/userguide/migrating-access-entries.html>

## D5-033: A

Una función en una VPC solo tiene IP privadas. Para salir a internet debe estar en subnets privadas cuya ruta por defecto apunte a un NAT gateway situado en una subnet pública.

- **B:** Ese endpoint sirve para llamar a la API de Lambda desde la VPC, no para salir hacia una API externa.
- **C:** Las interfaces de Lambda no reciben IP pública, aunque la subnet la asigne automáticamente.
- **D:** La conexión nunca se establece; más tiempo solo retrasa el error.

<https://repost.aws/knowledge-center/lambda-function-etimedout-error>

## D5-034: C

Reachability Analyzer analiza la configuración sin enviar paquetes, muestra la ruta salto a salto e identifica el componente que bloquea.

- **A:** Genera tráfico y confirma el fallo, pero no señala el componente que lo causa.
- **B:** X-Ray traza peticiones de aplicaciones instrumentadas; no analiza rutas ni security groups.
- **D:** Requiere tráfico real, y un REJECT no identifica qué componente lo provocó.

<https://docs.aws.amazon.com/vpc/latest/reachability/how-reachability-analyzer-works.html>

## D5-035: B, E

En un acceso cross-account a objetos con SSE-KMS hacen falta permisos en ambos lados: la key policy de la cuenta B y la identity policy del role en la cuenta A deben permitir kms:Decrypt.

- **A:** Reduce llamadas y coste de KMS, pero no concede permisos.
- **C:** Las acciones de KMS no se conceden en una bucket policy, y GenerateDataKey es para escribir.
- **D:** El rol ya lee objetos sin cifrar, así que los permisos de S3 son suficientes.

<https://repost.aws/knowledge-center/s3-cross-account-access-denied>

## D5-036: C

Para ejecutar el daemon de Docker dentro del build, el proyecto de CodeBuild debe tener privileged mode activado.

- **A:** El daemon es local al contenedor de build; el error no se debe a la red.
- **B:** La versión 0.1 ejecuta cada comando en un shell distinto; no activa Docker.
- **D:** Los comandos usan el role de CodeBuild, y el error no es de permisos de ECR.

<https://docs.aws.amazon.com/codebuild/latest/userguide/troubleshooting.html>

## D5-037: D

Con health checks de ELB, si el grace period es menor que el arranque, el ASG marca la instancia como no sana y la sustituye en bucle. El health check es correcto, porque una instancia ya arrancada lo supera.

- **A:** No se menciona ningún hook, y ampliar su heartbeat no cambia la evaluación de salud.
- **B:** Un máximo mayor no evita que las instancias se marquen como no sanas al arrancar.
- **C:** Detiene el bucle, pero anula la sustitución de instancias realmente dañadas.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/ts-as-instancelaunchfailure.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/understand-how-suspending-processes-affects-other-processes.html>

## D5-038: B, E

CloudFormation espera una respuesta en la URL prefirmada, por defecto hasta 3.600 segundos. La función debe responder siempre, también ante errores, y ServiceTimeout limita la espera si no lo hace.

- **A:** La función falla en segundos; ni más tiempo ni más concurrencia hacen que responda.
- **C:** Cambia el orden de creación, no la falta de respuesta.
- **D:** Un WaitCondition espera sus propias señales; no acorta la espera del custom resource.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/template-custom-resources.html>  
<https://repost.aws/knowledge-center/cfn-troubleshoot-custom-resource-failures>
