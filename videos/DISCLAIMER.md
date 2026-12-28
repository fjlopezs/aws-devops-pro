# Aviso sobre los vídeos

Estos vídeos se generaron con inteligencia artificial (Gemini Notebook) a partir de los capítulos de esta guía y de la documentación pública de AWS. No son material oficial de AWS ni están avalados por AWS.

Úsalos como repaso, no como referencia. **Si un vídeo y la guía (`docs/`) no coinciden, vale la guía**, y por encima de ella la documentación de AWS.

## Qué se ha revisado

- Las diapositivas de todos los vídeos se compararon con la guía.
- La narración se transcribió de forma automática y se leyó completa. La transcripción puede tener errores, así que puede quedar algún fallo sin detectar.
- Los vídeos no se han editado: los errores conocidos siguen en ellos y están en la lista de abajo.

## Vídeos

| Capítulo | Vídeo | Duración | Problemas conocidos |
|---|---|---|---|
| 01 | [CodePipeline](01a-codepipeline.mp4) | 8:14 | 1 |
| 01 | [CodeBuild](01b-codebuild.mp4) | 7:17 | Ninguno |
| 02 | [Pruebas en CI/CD](02-pruebas.mp4) | 7:55 | 3 |
| 03 | [Artefactos](03-artefactos.mp4) | 10:00 | 3 |
| 04a | [CodeDeploy](04a-codedeploy.mp4) | 8:51 | 2 |
| 04b | [Estrategias de despliegue](04b-estrategias-despliegue.mp4) | 10:05 | 2 |
| 05a | [CloudFormation I](05a-cloudformation-i.mp4) | 8:10 | Ninguno |
| 05b | [CloudFormation II](05b-cloudformation-ii.mp4) | 7:49 | 1 |
| 06 | [SAM, CDK, Service Catalog y AppConfig](06-sam-cdk-appconfig.mp4) | 5:58 | Ninguno |
| 07 | [Multi-cuenta y gobierno](07-multicuenta-gobierno.mp4) | 7:54 | Ninguno |
| 08 | [Systems Manager y automatización](08-systems-manager.mp4) | 8:31 | 1 |
| 09 | [Resiliencia y alta disponibilidad](09-resiliencia.mp4) | 10:16 | 3 |
| 10 | [Escalabilidad, serverless y contenedores](10-escalabilidad.mp4) | 7:32 | 1 |
| 11 | [Disaster recovery y backup](11-disaster-recovery.mp4) | 9:25 | 2 |
| 12 | [Logs y métricas](12-logs-metricas.mp4) | 9:28 | 3 |
| 13a | [Análisis y alertas](13a-analisis-alertas.mp4) | 9:13 | 3 |
| 13b | [Automatización con eventos y métricas](13b-automatizacion-eventos.mp4) | 6:21 | 2 |
| 14 | [Eventos y arquitecturas](14-eventos.mp4) | 7:53 | 4 |
| 15 | [Remediación automática](15-remediacion.mp4) | 6:37 | Ninguno |
| 16 | [Troubleshooting](16-troubleshooting.mp4) | 8:45 | 1 |
| 17 | [IAM e identidad a escala](17-iam.mp4) | 9:33 | 4 |
| 18 | [Protección de red y datos](18-proteccion-datos-red.mp4) | 9:48 | 5 |
| 19 | [Auditoría y detección](19-auditoria-deteccion.mp4) | 8:36 | 1 |

Los capítulos 00a y 00b no tienen vídeo porque son la guía del examen y el plan de estudio.

## Problemas conocidos

### Errores: el vídeo dice algo incorrecto

| Vídeo | Minuto | Qué dice | Lo correcto |
|---|---|---|---|
| CodePipeline | 3:02 y 3:27 | Para desplegar en otra cuenta, el pipeline necesita `iam:PassRole` | Lo esencial es la trust policy del role de destino y `sts:AssumeRole` desde el role del pipeline. `iam:PassRole` solo hace falta en acciones que entregan un role a otro servicio, como CloudFormation |
| Pruebas | 5:04 | Step Functions Standard admite ejecuciones de hasta 7 días | Hasta **un año**. Siete días es el plazo por defecto de una aprobación manual de CodePipeline |
| Pruebas | 3:09 | El basic scanning de ECR ocurre únicamente al hacer push | También se puede lanzar a mano |
| CodeDeploy | 4:12 | ECS y Lambda dependen solo de configuraciones canary y linear | También existe all-at-once, como el propio vídeo dice después para ECS con NLB |
| CodeDeploy | 7:41 | Lee la opción con guiones bajos | Es `--ignore-application-stop-failures`, con guiones |
| Estrategias | 3:55 y 8:40 | El circuit breaker de ECS solo ve si la tarea arranca | También cuenta las tareas que no pasan el health check. No detecta errores HTTP 500 si el health check sigue pasando |
| Resiliencia | 3:06 | Para un endpoint privado hace falta una alarma de CloudWatch junto con `EvaluateTargetHealth` | Son dos mecanismos distintos: un health check de Route 53 basado en una alarma, o `EvaluateTargetHealth` en un registro alias |
| Resiliencia | 9:29 | El cross-zone del ALB está siempre activo | Lo está a nivel de balanceador, pero se puede desactivar en cada target group |
| Escalabilidad | 4:29 | El visibility timeout debe ser exactamente seis veces el timeout de la función | Es **al menos** seis veces |
| Disaster recovery | 7:09 | Vault Lock en governance se salta con el permiso «bypass governance retention» | Ese permiso es de S3 Object Lock. En AWS Backup es `backup:DeleteBackupVaultLockConfiguration` |
| Logs y métricas | 7:06 | Kinesis Data Streams obliga a gestionar shards | Solo en modo provisioned. En modo on-demand escala solo |
| Análisis y alertas | 4:25 y 8:42 | `HTTPCode_ELB_5XX` significa que el problema está en el balanceador | La respuesta la genera el balanceador, pero la causa suele estar en los targets: 502 si cierran la conexión, 503 si no hay ninguno registrado o en uso y 504 si tardan demasiado |
| Análisis y alertas | 7:33 | El task execution role solo sirve para descargar la imagen | También envía logs con `awslogs` y lee los secretos de la task definition |
| Automatización | 3:12 y 3:30 | El Auto Scaling group solo reemplaza una instancia si el health check es de tipo ELB | Con el tipo EC2, el de por defecto, también reemplaza las que fallan los status checks. El tipo ELB hace falta para detectar una aplicación caída |
| Eventos | 1:26 | EventBridge no notifica a endpoints genéricos | Puede llamar a endpoints HTTP externos con API destinations |
| Eventos | 2:48 | La función Lambda devuelve `ReportBatchItemFailures` | `ReportBatchItemFailures` se activa en el event source mapping. La función devuelve `batchItemFailures` con los mensajes fallidos |
| Eventos | 3:33 | Una cola SQS cifrada exige una customer managed key para recibir mensajes de S3, SNS o EventBridge | Solo si usa SSE-KMS. Con SSE-SQS no hay que configurar ninguna clave |
| IAM | 5:54 | En un `Deny` para exigir MFA, `Bool` puede bloquear llamadas de servicios de AWS | El riesgo es el contrario: con `Bool`, una petición firmada con access keys largas no trae la clave `aws:MultiFactorAuthPresent`, el `Deny` no se aplica y pasa sin MFA. `BoolIfExists` sí la deniega |
| IAM | 6:15 | Las sesiones se revocan con una API | No hay una API para anular credenciales temporales. Se añade al role un `Deny` con `aws:TokenIssueTime`, que es lo que hace el botón Revoke active sessions |
| Protección | 5:51 | Para cifrar un EBS o un RDS existente hay que copiar el snapshot; «no hay atajos» | Es válido, pero no el único camino. En EBS se puede crear un volumen cifrado desde un snapshot sin cifrar. En RDS también se puede restaurar con `KmsKeyId`, usar una read replica cifrada o un blue/green deployment |
| Auditoría | 5:51 | Para aislar una instancia sin perder evidencia basta con separarla del Auto Scaling group, cambiar el security group y revocar sesiones | Falta preservar la evidencia: snapshots de EBS, y la memoria si hace falta, antes de reconstruir. Además avisa de que cambiar el security group no corta las conexiones establecidas, pero no dice cómo cortarlas: con un `Deny` en la NACL |

### Simplificaciones: falta contexto, sobre todo en la diapositiva

| Vídeo | Minuto | Qué falta |
|---|---|---|
| Pruebas | 6:12 | La diapositiva pregunta si falla el comando `tee`. Falla el comando anterior; `tee` devuelve 0 y oculta el error si no se activa `pipefail`. La voz lo explica bien |
| Artefactos | 2:50 | `sts:GetServiceBearerToken` va en la identity policy, no en la domain policy. La voz lo explica bien |
| Artefactos | 7:14 | La diapositiva mezcla dos ideas. El instance refresh hace falta después de actualizar el launch template, no por marcar una AMI como deprecated o disabled |
| Artefactos | 8:38 | La diapositiva atribuye el fallo de Fargate solo al role. La voz da por hecho que la red está bien; en un caso real revisa también NAT o los endpoints `ecr.api`, `ecr.dkr` y el gateway de S3 |
| Estrategias | 5:26 | «El alias nunca enruta hacia `$LATEST`» se refiere a los alias con pesos |
| CloudFormation II | 4:33 | En StackSets, un fallo en una Region solo detiene las demás si supera `FailureTolerance`. La voz lo explica bien |
| Systems Manager | 6:54 | Para parchear muchas cuentas propone Automation con `TargetLocations`. Es válido, pero AWS recomienda hoy las patch policies de Quick Setup, y suelen ser la respuesta con menos esfuerzo operativo |
| Resiliencia | 7:33 | «El standby no permite lecturas bajo ninguna circunstancia» vale para Multi-AZ DB instance. Un Multi-AZ DB cluster sí tiene dos standby legibles. La voz lo menciona |
| Disaster recovery | 7:30 | «El respaldo cruzado es la estrategia más barata y correcta» solo se cumple con RTO y RPO holgados, como 24 horas. La voz lo aclara |
| Logs y métricas | 4:24 | Kinesis Data Streams tiene latencia baja, no nula |
| Logs y métricas | 6:06 | De Route 53, solo los logs de consultas de zonas **públicas** exigen us-east-1. La voz lo aclara |
| Análisis y alertas | 2:33 | Las composite alarms sí ejecutan acciones: SNS, Lambda y Systems Manager. No pueden ejecutar acciones de EC2 ni de Auto Scaling |
| Automatización | 1:30 | CloudTrail solo es necesario para eventos de llamadas de API. Los eventos propios de cada servicio llegan a EventBridge sin un trail |
| Eventos | 6:48 | Los 2 MB/s de salida por shard se comparten entre consumidores, salvo con enhanced fan-out. La entrada también está limitada a 1.000 registros por segundo |
| Troubleshooting | 6:39 | Un VPC endpoint no sirve para cualquier API externa: solo para servicios de AWS o de terceros publicados con PrivateLink. Para el resto hace falta NAT |
| IAM | 0:51 | El 17 % corresponde a todo el dominio 6 (seguridad y compliance), no solo a IAM |
| IAM | 7:45 | Cambiar el bucket a una customer managed key solo afecta a los objetos nuevos. Los que ya usan `aws/s3` hay que volver a cifrarlos, por ejemplo copiándolos sobre sí mismos |
| Protección | 2:39 | El certificado de ACM en us-east-1 es el que ven los usuarios de CloudFront. El de un ALB de origen va en la Region del ALB |
| Protección | 3:39 | La key policy puede delegar en IAM: la que se crea por defecto habilita las políticas IAM de la cuenta. Sin esa delegación, IAM no basta |
| Protección | 5:18 | S3 replication no aprovecha las multi-Region keys: las trata como keys independientes, descifra y vuelve a cifrar. Sirven sobre todo para datos que cifra la propia aplicación (client-side encryption) |
| Protección | 6:15 | En S3 no hay que activar el cifrado por defecto: desde enero de 2023 todo objeto nuevo se cifra al menos con SSE-S3 |

### Defectos generales

- Varias diapositivas comparan dos opciones sin poner el nombre de cada una. Hay que escuchar la voz para saber cuál es cuál.
- La voz pronuncia mal algunos nombres en inglés y siglas.
- Hay frases absolutas («siempre», «jamás») que ayudan a memorizar, pero que en AWS suelen tener excepciones.
