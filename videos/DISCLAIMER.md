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
| 01 | [CodePipeline](01a-codepipeline.mp4) | 7:25 | 1 |
| 01 | [CodeBuild](01b-codebuild.mp4) | 7:17 | Ninguno |
| 02 | [Pruebas en CI/CD](02-pruebas.mp4) | 9:03 | 2 |
| 03 | [Artefactos](03-artefactos.mp4) | 9:30 | Ninguno |
| 04a | [CodeDeploy](04a-codedeploy.mp4) | 8:37 | 1 |
| 04b | [Estrategias de despliegue](04b-estrategias-despliegue.mp4) | 7:26 | Ninguno |
| 05a | [CloudFormation I](05a-cloudformation-i.mp4) | 8:10 | Ninguno |
| 05b | [CloudFormation II](05b-cloudformation-ii.mp4) | 8:56 | 1 |
| 06 | [SAM, CDK, Service Catalog y AppConfig](06-sam-cdk-appconfig.mp4) | 5:58 | Ninguno |
| 07 | [Multi-cuenta y gobierno](07-multicuenta-gobierno.mp4) | 7:54 | Ninguno |
| 08 | [Systems Manager y automatización](08-systems-manager.mp4) | 9:29 | Ninguno |
| 09 | [Resiliencia y alta disponibilidad](09-resiliencia.mp4) | 8:22 | 1 |
| 10 | [Escalabilidad, serverless y contenedores](10-escalabilidad.mp4) | 8:20 | Ninguno |
| 11 | [Disaster recovery y backup](11-disaster-recovery.mp4) | 9:13 | 1 |
| 12 | [Logs y métricas](12-logs-metricas.mp4) | 9:23 | 1 |
| 13a | [Análisis y alertas](13a-analisis-alertas.mp4) | 9:59 | Ninguno |
| 13b | [Automatización con eventos y métricas](13b-automatizacion-eventos.mp4) | 8:30 | Ninguno |
| 14 | [Eventos y arquitecturas](14-eventos.mp4) | 7:05 | 1 |
| 15 | [Remediación automática](15-remediacion.mp4) | 6:37 | Ninguno |
| 16 | [Troubleshooting](16-troubleshooting.mp4) | 7:56 | 1 |
| 17 | [IAM e identidad a escala](17-iam.mp4) | 7:54 | Ninguno |
| 18 | [Protección de red y datos](18-proteccion-datos-red.mp4) | 10:37 | 2 |
| 19 | [Auditoría y detección](19-auditoria-deteccion.mp4) | 6:13 | 2 |

Los capítulos 00a y 00b no tienen vídeo porque son la guía del examen y el plan de estudio.

## Problemas conocidos

### Errores: el vídeo dice algo incorrecto

| Vídeo | Minuto | Qué dice | Lo correcto |
|---|---|---|---|
| Pruebas | 3:54 | La diapositiva dice que el enhanced scanning de ECR «detiene pipelines» | Solo informa. Para detener el pipeline hace falta la acción `InspectorScan` con umbrales. La voz lo explica bien |
| Resiliencia | 7:15 | La voz dice que Route 53 da por sano un destino cuando lo aprueban más del 85 % de sus checkers | Es más del **18 %**, como pone la diapositiva |
| Auditoría | 4:42 | La diapositiva habla de desactivar la «root key» | Es la access key filtrada, sea de quien sea |

### Simplificaciones: falta contexto, sobre todo en la diapositiva

| Vídeo | Minuto | Qué falta |
|---|---|---|
| CodePipeline | 4:12 | La fila de ECS de la diapositiva solo nombra `imageDetail.json`, que es para `CodeDeployToECS`. La action ECS estándar, con rolling, usa `imagedefinitions.json`. La voz lo explica bien |
| Pruebas | 3:44 | Los CloudFormation Hooks no ven cualquier despliegue: solo las operaciones de CloudFormation y de Cloud Control API. Un recurso creado con una llamada directa a la API del servicio no pasa por ellos |
| CodeDeploy | 5:27 | La diapositiva abrevia el nombre de la API. Es `PutLifecycleEventHookExecutionStatus`, como dice la voz |
| CloudFormation II | 8:20 | Los hooks no siempre bloquean: en modo `WARN` solo avisan y la operación sigue |
| Disaster recovery | 2:17 | La tabla da el mismo RTO, «minutos», a pilot light y a warm standby. El de pilot light suele ser de decenas de minutos |
| Logs y métricas | 3:26 | Mezcla el modo on-demand con Firehose. Firehose siempre escala solo; on-demand y provisioned son modos de Kinesis Data Streams |
| Eventos | 1:42 | «Exactamente un solo consumidor» no significa una sola entrega: una cola SQS estándar puede entregar un mensaje más de una vez |
| Troubleshooting | 3:00 | Un 504 no solo aparece si falla la conexión con el target: también si conecta y no responde antes del idle timeout |
| Protección | 6:26 | Para cifrar una base de datos de RDS existente solo nombra dos caminos, los dos con snapshot. También sirven una read replica cifrada o un blue/green deployment, que es el que menos interrumpe |
| Protección | 8:39 | Con una customer managed key, el service-linked role de Auto Scaling necesita también `kms:CreateGrant`, no solo permisos para generar claves de datos |
| Auditoría | 0:38 | El 17 % es el peso de todo el dominio 6, no solo de la parte 6.3 |

### Defectos generales

- Varias diapositivas comparan dos opciones sin poner el nombre de cada una. Hay que escuchar la voz para saber cuál es cuál.
- La voz pronuncia mal algunos nombres en inglés y siglas.
- Hay frases absolutas («siempre», «jamás») que ayudan a memorizar, pero que en AWS suelen tener excepciones.
