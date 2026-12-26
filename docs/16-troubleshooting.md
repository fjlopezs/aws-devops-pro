# Troubleshooting de fallos de sistemas y aplicaciones (task 5.3)

## 1. Qué cubre del exam guide y por qué importa

**Domain 5: Incident and Event Response (14%)**. Task statement 5.3: diagnosticar fallos de sistemas y aplicaciones.

- Conocimientos: métricas y logging (CloudWatch, X-Ray), servicios de salud (AWS Health, CloudWatch, Systems Manager OpsCenter) y análisis de causa raíz.
- Skills: analizar despliegues fallidos (CodePipeline, CodeBuild, CodeDeploy, CloudFormation, CloudWatch synthetic monitoring) e incidentes de procesos fallidos (Auto Scaling, Amazon ECS, Amazon EKS).

Las preguntas dan un síntoma y dos o tres datos sueltos. Uno de ellos decide la respuesta: "no hay logs de los scripts", "todos los eventos aparecen como Skipped", "exit code 137", "solo falla en las subnets privadas". Este capítulo es un catálogo de esas parejas síntoma y causa.

## 2. Método de análisis de causa raíz

```text
1. Delimitar     Qué falla, desde cuándo, a quién afecta, qué sigue funcionando
2. Mitigar       Rollback, desvío de tráfico, escalar. Antes que entender del todo
3. Correlacionar Qué cambió: despliegues, CloudTrail, Config timeline, AWS Health
4. Hipótesis     Una cada vez, con una prueba que pueda descartarla
5. Confirmar     Reproducir o encontrar la evidencia (log, traza, evento)
6. Corregir      La causa, no el síntoma, y en el código de IaC
7. Prevenir      Alarma, test, canary, runbook, regla de Config. Post-mortem sin culpables
```

### 2.1 Qué herramienta responde a qué pregunta

| Pregunta | Herramienta |
|---|---|
| ¿Quién cambió esto y cuándo? | CloudTrail |
| ¿Cómo estaba configurado antes? | AWS Config timeline |
| ¿Es un problema de AWS? | AWS Health |
| ¿Qué dicen los logs de todos los servicios a la vez? | CloudWatch Logs Insights |
| ¿Qué salto de la petición es lento o falla? | X-Ray, Application Signals |
| ¿Lo nota el usuario? | Synthetics (sintético), RUM (usuarios reales) |
| ¿Llega el paquete? | VPC Flow Logs |
| ¿Debería llegar según la configuración? | Reachability Analyzer |
| ¿Qué policy deniega? | Mensaje de error, IAM policy simulator, `decode-authorization-message` |
| ¿Qué hay dentro de la instancia o el contenedor? | Session Manager, ECS Exec, `kubectl` |
| ¿Dónde sigo el problema? | OpsCenter |

### 2.2 Consultas de Logs Insights para un incidente

```text
fields @timestamp, @logStream, @message
| filter @message like /(?i)(error|exception|timed out)/
| stats count(*) as n by bin(5m), @logStream
| sort n desc
```

```text
# Lambda: duración, memoria usada y arranques en frío
filter @type = "REPORT"
| stats max(@duration) as maxDur, pct(@duration, 99) as p99,
        max(@maxMemoryUsed) / 1000 / 1000 as usedMB,
        max(@memorySize) / 1000 / 1000 as sizeMB,
        count(@initDuration) as coldStarts by bin(5m)
```

```text
# CloudTrail en CloudWatch Logs: denegaciones por principal y acción
fields @timestamp, userIdentity.arn, eventSource, eventName, errorCode
| filter errorCode in ["AccessDenied", "Client.UnauthorizedOperation"]
| stats count(*) as n by userIdentity.arn, eventSource, eventName
| sort n desc
```

## 3. Herramientas de observabilidad y su estado actual

### 3.1 AWS X-Ray

- **Trace**: el recorrido completo de una petición. **Segment**: el trabajo de un servicio. **Subsegment**: una llamada interna o a otro servicio.
- **Annotations**: indexadas, se pueden filtrar (`annotation.customer = "vip"`). **Metadata**: no indexada.
- **Sampling**: por defecto, la primera petición de cada segundo y el 5% del resto. Las reglas se cambian de forma centralizada, sin redesplegar.
- **Trace map**: verde correcto, amarillo errores 4xx, rojo fallos 5xx, morado throttling 429.

| Síntoma | Causa | Solución |
|---|---|---|
| No hay trazas | Role sin `xray:PutTraceSegments` y `xray:PutTelemetryRecords` | `AWSXRayDaemonWriteAccess` |
| No hay trazas en ECS o EC2 | Falta el daemon, el CloudWatch agent o el collector | Sidecar o agente |
| Lambda sin trazas | Active tracing desactivado | `TracingConfig: Active` |
| Traza cortada entre servicios | No se propaga `X-Amzn-Trace-Id` | Instrumentar el cliente HTTP |
| Falta la petición concreta | Muestreo | Regla de muestreo más alta para esa ruta |
| Subred privada sin trazas | Sin salida | NAT o interface endpoint de X-Ray |

> **Estado actual.** Los **SDK y el daemon de X-Ray** están en modo mantenimiento desde el 25 de febrero de 2026: solo reciben correcciones de seguridad. El **servicio** X-Ray continúa. AWS recomienda instrumentar con **OpenTelemetry** (ADOT o CloudWatch agent). El examen sigue preguntando por segments, annotations y daemon.

### 3.2 CloudWatch Synthetics

Un **canary** es un script programado (Node.js con Puppeteer o Playwright, Python con Selenium, o Java) que se ejecuta sobre Lambda y prueba endpoints como lo haría un usuario. Detecta fallos aunque no haya tráfico real.

- Resultados en S3 (capturas, archivos HAR, logs), métricas `SuccessPercent`, `Duration` y `Failed` en el namespace `CloudWatchSynthetics`, y logs en `/aws/lambda/cwsyn-<nombre>-<id>`.
- Blueprints: heartbeat, API, broken link checker, visual monitoring, canary recorder y GUI workflow.

| Síntoma | Causa | Solución |
|---|---|---|
| El canary falla tras un despliegue | El despliegue rompió la página | Rollback y revisar captura y HAR |
| Falla solo el canary, los usuarios bien | WAF o bot control lo bloquea | Regla que permita el canary |
| `Waiting for selector ... failed` | Cambió la interfaz | Actualizar el script; revisar la captura |
| Timeout en un canary dentro de una VPC | Sin NAT ni endpoints para S3 y CloudWatch | NAT o VPC endpoints |
| No alcanza un endpoint interno | El canary no está en la VPC | Configurar subnets y SG |
| Sin artefactos | Role sin permisos en el bucket | `s3:PutObject`, `s3:GetBucketLocation` |

Uso en despliegues: una alarma sobre `SuccessPercent` conectada al rollback de CodeDeploy o CloudFormation.

### 3.3 DevOps Guru e investigaciones

**DevOps Guru** aplica ML a métricas y eventos para detectar anomalías operativas y crea *insights* (reactivos y proactivos) con recomendaciones. Puede generar OpsItems.

> **Estado actual.** DevOps Guru no admite clientes nuevos desde el 29 de octubre de 2026, y su soporte termina el **30 de septiembre de 2027**. Alternativas: anomaly detection de CloudWatch y Amazon DevOps Agent. En el examen, "ML-powered service that detects abnormal operating patterns with minimal configuration" describe a DevOps Guru.

Relacionados: **CloudWatch investigations** (análisis asistido por IA con informe de incidente), **Application Signals** (SLO y métricas de aplicación), **Container Insights**, **Lambda Insights**, **Contributor Insights** (top-N, por ejemplo qué IP o qué clave genera la carga).

### 3.4 AWS Health y OpsCenter

Consulta AWS Health **pronto**: evita una hora buscando en tu código un problema de AWS. OpsCenter agrupa el problema con sus recursos, alarmas y runbooks.

## 4. CodePipeline

| Síntoma | Causa | Dónde mirar | Solución |
|---|---|---|---|
| El push no inicia el pipeline | Falta la regla de EventBridge (CodeCommit, S3, ECR) o los trigger filters no coinciden | Regla de EventBridge, triggers V2 | Crear la regla; revisar branch, tag o file path |
| La fuente S3 no se detecta | El bucket no emite eventos o no tiene versionado | Propiedades del bucket | Activar EventBridge y versioning |
| Conexión de GitHub en `PENDING` | Creada por API o IaC y sin autorizar | Consola de Developer Tools | Completar el handshake a mano |
| Source: permiso denegado | El service role no tiene `codeconnections:UseConnection` | Detalle de la acción | Añadir el permiso |
| Una acción cross-account falla con AccessDenied | Artefactos cifrados con `aws/s3` | Bucket y key policy | Customer managed key, bucket policy y role en la cuenta destino |
| Acción en otra Region: `InternalError` o artefacto no encontrado | Falta el artifact store en esa Region | `artifactStores` | Un bucket por Region |
| CodeBuild no puede leer el repo en full clone | El role de **CodeBuild** no tiene acceso a la conexión | Log del build | `codeconnections:UseConnection` en ese role |
| `CodeDeployToECS`: `Exception while trying to read the task definition artifact file` | Nombre de fichero incorrecto, artefacto equivocado o demasiado grande | Artefacto de entrada | Corregir `TaskDefinitionTemplatePath` y contenido |
| Deploy estándar a ECS: `imagedefinitions.json` no válido | Formato o nombre de contenedor incorrecto | Artefacto | `[{"name":"web","imageUri":"..."}]` |
| Ejecuciones sustituidas por otras | Modo `SUPERSEDED` | Historial | `QUEUED` o `PARALLEL` |
| No deja reintentar una stage | Cambió la estructura del pipeline | Historial | Nueva ejecución |
| La stage queda esperando | Manual approval sin respuesta | Estado de la acción | Aprobar; caduca a los 7 días por defecto |
| Falla el rollback de stage | No hay ejecución previa correcta con la misma estructura | Historial | Desplegar la versión anterior como ejecución nueva |

Pautas: el error de CodePipeline suele ser un resumen. Ve al servicio que ejecutó la acción (log del build, despliegue de CodeDeploy, eventos del stack).

Para distinguir roles: el **service role del pipeline** arranca acciones y mueve artefactos; el **role de CodeBuild** ejecuta los comandos del buildspec; el **role de la acción** (cross-account) es el que se asume en la cuenta destino; el **role de CloudFormation** crea los recursos.

## 5. CodeBuild

| Síntoma | Causa | Solución |
|---|---|---|
| `AccessDenied` en un comando del buildspec | Falta permiso en el **service role de CodeBuild** | Añadirlo a ese role, no al del pipeline |
| `Parameter does not exist` o `AccessDeniedException` en `DOWNLOAD_SOURCE` | El role no puede leer el parámetro; el autogenerado solo cubre `/CodeBuild/` | `ssm:GetParameters` y `kms:Decrypt` |
| `Cannot connect to the Docker daemon` | Falta **privileged mode** | Activarlo |
| `BUILD_CONTAINER_UNABLE_TO_PULL_IMAGE` | Permisos de ECR, imagen inexistente o sin red | Repository policy, `imagePullCredentialsType`, NAT |
| `toomanyrequests` de Docker Hub | Límite de descargas anónimas | Autenticarse, pull through cache de ECR o ECR Public |
| Build colgado y timeout en VPC | Subnet sin NAT; CodeBuild en VPC no recibe IP pública | Subnet privada con NAT o endpoints |
| `INSUFFICIENT_SUBNET` en `QUEUED` | Subnet sin IP libres | Más subnets o más grandes |
| Variables perdidas entre comandos | `version: 0.1` ejecuta cada comando en un shell | `version: 0.2` |
| `Build container found dead before completing the build` | Sin memoria, o imagen no compatible | Compute type mayor |
| `YAML_FILE_ERROR` | Buildspec mal formado o en otra ruta | Validar YAML, `--buildspec` |
| No encuentra artefactos | Ruta de `artifacts.files` o `base-directory` errónea | `ls -R` en `post_build` |
| Se suben artefactos pese a fallar los tests | `post_build` corre aunque `build` falle | Comprobar `CODEBUILD_BUILD_SUCCEEDING` u `on-failure: ABORT` |
| Lento en cada ejecución | Sin caché | Caché local (capas Docker, source) o S3 |
| `x509: certificate signed by unknown authority` | Certificado propio | Instalar la CA o configurar el certificado del source |
| Builds en cola mucho tiempo | Límite de concurrencia | Pedir cuota; reserved capacity |

**Depuración interactiva**: con `codebuild-breakpoint` en el buildspec y la opción de session debugging, entras en el contenedor con Session Manager. El role necesita permisos de `ssmmessages`.

## 6. CodeDeploy en EC2

### 6.1 Dónde mirar

```bash
aws deploy get-deployment --deployment-id d-EXAMPLE \
  --query 'deploymentInfo.[status,errorInformation]'
aws deploy get-deployment-target --deployment-id d-EXAMPLE --target-id i-0123456789abcdef0
# En la instancia
sudo systemctl status codedeploy-agent
sudo tail -100 /var/log/aws/codedeploy-agent/codedeploy-agent.log
sudo less /opt/codedeploy-agent/deployment-root/deployment-logs/codedeploy-agent-deployments.log
```

### 6.2 Orden de los eventos en un despliegue in-place con balanceador

```mermaid
flowchart LR
  subgraph P1["Antes de instalar (con ELB)"]
    direction TB
    A1["BeforeBlockTraffic"] --> A2["BlockTraffic"] --> A3["AfterBlockTraffic"]
  end
  subgraph P2["Siempre"]
    direction TB
    B1["ApplicationStop"] --> B2["DownloadBundle"] --> B3["BeforeInstall"] --> B4["Install"] --> B5["AfterInstall"] --> B6["ApplicationStart"] --> B7["ValidateService"]
  end
  subgraph P3["Después de validar (con ELB)"]
    direction TB
    C1["BeforeAllowTraffic"] --> C2["AllowTraffic"] --> C3["AfterAllowTraffic"]
  end
  P1 --> P2 --> P3
```

`DownloadBundle`, `Install`, `BlockTraffic` y `AllowTraffic` son internos: no admiten scripts.

**Dato clave:** `ApplicationStop`, `BeforeBlockTraffic` y `AfterBlockTraffic` ejecutan los scripts de la **última revisión instalada con éxito**, no de la nueva. Un script roto en esa revisión hace fallar **todos** los despliegues siguientes, aunque la nueva lo corrija.

### 6.3 Catálogo

| Síntoma | Causa | Solución |
|---|---|---|
| **Todos** los eventos `Skipped` y `HEALTH_CONSTRAINTS` | Agente parado, sin instalar, sin red (443) o sin instance profile | Instalar o arrancar el agente, corregir red y role, reiniciar el agente |
| `Missing credentials` | Instancia lanzada sin instance profile | Asociarlo y reiniciar el agente |
| `ApplicationStop` falla siempre | Script malo en la revisión anterior | `--ignore-application-stop-failures` |
| `DownloadBundle` falla: `UnknownError: not opened for reading` | El **instance profile** no puede leer S3, o el bucket está en otra Region | `s3:GetObject` y `kms:Decrypt` en el instance profile |
| `The specified file already exists at this location` | El fichero no lo creó CodeDeploy o cambió el deployment group | `fileExistsBehavior: OVERWRITE` o `RETAIN`, o borrar en `BeforeInstall` |
| `AllowTraffic` falla **sin logs** | Health check del target group mal configurado | Revisar path, puerto y códigos en el ELB |
| Se agota el tiempo en `ApplicationStart` | Un proceso en segundo plano mantiene abiertos stdout y stderr | `> /dev/null 2> /dev/null < /dev/null &` o systemd |
| `Script at specified location ... failed to complete in N seconds` | `timeout` del hook corto | Subirlo o acelerar el script |
| `The overall deployment failed because too many individual instances failed` | Se rompió minimum healthy hosts | Ver los eventos de la primera instancia fallida |
| `AppSpec file not found` | `appspec.yml` no está en la raíz del bundle | Empaquetar el contenido, no la carpeta |
| `Permission denied` en un script | Sin bit de ejecución o `runas` incorrecto | `chmod +x`, `runas: root` |
| No se encuentran instancias | Los tags no coinciden | Revisar grupos de tags (AND entre grupos, OR dentro) |
| El agente falla con `InvalidSignatureException` | Reloj desincronizado | Chrony / Amazon Time Sync |
| El rollback automático no conserva datos | El rollback es un **despliegue nuevo** de la última revisión buena | Diseñar scripts reversibles; migraciones compatibles |

### 6.4 Minimum healthy hosts

- `HOST_COUNT` o `FLEET_PERCENT`. En porcentaje se redondea hacia arriba.
- El despliegue sigue mientras las instancias sanas no bajen del mínimo.
- Con 10 instancias y 85%, el mínimo es 9. Se despliega de una en una y un segundo fallo no cabe; en la práctica basta un fallo para que no pueda continuar, porque actualizar otra dejaría 8 sanas.
- Con `AllAtOnce`, el despliegue se da por bueno si **al menos una** instancia tuvo éxito.
- `OneAtATime` tolera que falle la **última**.

### 6.5 CodeDeploy con Auto Scaling

| Síntoma | Causa | Solución |
|---|---|---|
| Instancias que se lanzan y terminan en bucle | El despliegue falla en las nuevas; el lifecycle hook devuelve `ABANDON` | Corregir la revisión; ver logs antes de que terminen (suspender `Terminate`) |
| Instancias nuevas con versión vieja | Se lanzaron en mitad de un despliegue | CodeDeploy lanza un despliegue de seguimiento; comprobarlo o redesplegar |
| `Heartbeat Timeout` | Agente no instalado a tiempo, o user data muy largo | Agente en la AMI; user data más corto |
| Hook huérfano tras borrar el deployment group | El hook de CodeDeploy sigue en el ASG | Borrarlo |
| Blue/green falla al crear el ASG | El service role no tiene `ec2:RunInstances`, `ec2:CreateTags` e `iam:PassRole` con launch template | Añadirlos |
| Un scale-in rompe el despliegue | El ASG termina instancias en curso | Suspender procesos durante el despliegue |

### 6.6 CodeDeploy en ECS y Lambda

| Síntoma | Causa | Solución |
|---|---|---|
| Blue/green de ECS se queda en `Install` | Las tasks nuevas no llegan a estar sanas | Eventos del service y `stoppedReason` |
| Rollback por el hook `AfterAllowTestTraffic` | La Lambda de validación devolvió `Failed` o no llamó a `PutLifecycleEventHookExecutionStatus` | Permiso `codedeploy:PutLifecycleEventHookExecutionStatus` y revisar la función |
| El hook espera una hora | La función nunca informa del estado | Llamar siempre a la API, también en el error |
| Canary de Lambda revierte | Alarma en `ALARM` | Revisar la métrica por alias y versión |

## 7. CloudFormation

### 7.1 Primero, el evento correcto

En la lista de eventos busca **el primer** `CREATE_FAILED` o `UPDATE_FAILED` en orden cronológico. Los siguientes suelen decir `Resource creation cancelled`: son consecuencia. En stacks anidados, baja al stack hijo.

```bash
aws cloudformation describe-stack-events --stack-name app \
  --query 'reverse(StackEvents[?contains(ResourceStatus, `FAILED`)].[Timestamp,LogicalResourceId,ResourceStatusReason])' \
  --output table
```

Para que los recursos fallidos no desaparezcan mientras investigas: `--disable-rollback` u `--on-failure DO_NOTHING`.

### 7.2 Catálogo

| Síntoma o estado | Causa | Solución |
|---|---|---|
| `ROLLBACK_COMPLETE` y no deja actualizar | Falló la **primera** creación | Borrar el stack y crearlo de nuevo |
| `UPDATE_ROLLBACK_FAILED` | El rollback no pudo restaurar un recurso (cambiado o borrado fuera, permisos, cuota) | Arreglar la causa y `continue-update-rollback`; si no hay más remedio, `--resources-to-skip` |
| `DELETE_FAILED` | Bucket no vacío, SG en uso, recurso con protección | Vaciar o liberar; `--retain-resources`; `FORCE_DELETE_STACK` |
| `WaitCondition timed out` o `Failed to receive N resource signal(s)` | `cfn-signal` no se ejecutó, user data falló o sin salida a internet | `/var/log/cloud-init-output.log`, `cfn-init.log`; NAT o endpoint de CloudFormation |
| Custom resource bloqueado en `CREATE_IN_PROGRESS` | La Lambda no respondió a la `ResponseURL` | `try/except` que siempre responda; `ServiceTimeout`; salida a S3 si está en VPC |
| `Requires capabilities: [CAPABILITY_NAMED_IAM]` | La plantilla crea IAM | Aceptar la capability |
| `No updates are to be performed` | Plantilla y parámetros iguales | Normal; en CI usar `deploy --no-fail-on-empty-changeset` |
| `Export ... cannot be deleted as it is in use by` | Otro stack importa el output | Quitar el `ImportValue` antes |
| `already exists` | Nombre fijo ya ocupado, o recurso retenido | Nombre generado o resource import |
| `Circular dependency between resources` | Referencias mutuas (dos SG, por ejemplo) | Reglas de SG en recursos separados |
| `API: ec2:... You are not authorized` | Role del stack o SCP | `decode-authorization-message`; ajustar el role |
| `Template validation error` o `Unresolved resource dependencies` | Referencia inexistente | `cfn-lint`, `validate-template` |
| La actualización reemplazó la base de datos | Propiedad con *Replacement* | Change set antes; `DeletionPolicy` y `UpdateReplacePolicy`; stack policy |
| ASG: `Received 0 SUCCESS signal(s)` en una actualización | `UpdatePolicy` con `WaitOnResourceSignals` sin señal | Corregir `cfn-signal` y `PauseTime` |
| El stack se queda horas en un ECS service | Tasks que no se estabilizan | Eventos de ECS; circuit breaker |

**Sobre `--resources-to-skip`.** Solo admite recursos en `UPDATE_FAILED` por el propio rollback. CloudFormation los marca como completos aunque no lo estén: el stack queda incoherente con la realidad. Después hay que corregir la plantilla o el recurso.

```bash
aws cloudformation continue-update-rollback --stack-name app \
  --resources-to-skip MyDbInstance
```

### 7.3 StackSets

| Síntoma | Causa | Solución |
|---|---|---|
| Instancia `OUTDATED` | La operación falló o no llegó a esa cuenta | Ver `StatusReason`; repetir la operación |
| Instancia `INOPERABLE` | Un borrado falló y quedó inconsistente | `delete-stack-instances --retain-stacks` y limpiar a mano |
| `Account ... should have 'AWSCloudFormationStackSetExecutionRole' role with trust relationship` | Falta el role en self-managed | Crear el role en la cuenta destino |
| Cuentas nuevas sin desplegar | Auto-deployment desactivado o permisos self-managed | Service-managed con auto-deployment |
| Operación `FAILED` con parte sin ejecutar | Se superó failure tolerance | Corregir y subir la tolerancia si procede |
| La management account no recibe el stack | Service-managed no despliega en ella | Stack normal o self-managed |
| `SKIPPED_SUSPENDED_ACCOUNT` | Cuenta suspendida | Sacarla del target |
| Falla solo en una Region | Region opt-in no activada, AMI o servicio no disponible | Activar Region; mapear por Region |
| `AlreadyExists` en un role de IAM en la segunda Region | IAM es global y el StackSet crea el mismo nombre dos veces | Separar los recursos globales en una sola Region |
| Operación lenta | Despliegue secuencial | `RegionConcurrencyType: PARALLEL`, `MaxConcurrent` mayor |
| Cuentas bloqueadas por SCP | La SCP deniega la acción o Region | Excepción para el execution role |

## 8. Auto Scaling groups

```bash
aws autoscaling describe-scaling-activities --auto-scaling-group-name web-asg \
  --query 'Activities[].[StartTime,StatusCode,StatusMessage,Cause]' --output table
```

| Síntoma o mensaje | Causa | Solución |
|---|---|---|
| Instancias que se lanzan y mueren en bucle, "unhealthy" | Grace period menor que el arranque, o el health check del ELB falla | Subir `HealthCheckGracePeriod`; corregir el endpoint |
| La app no responde pero no se sustituye | Health check de tipo `EC2`, no `ELB` | Activar `ELB` |
| `InsufficientInstanceCapacity` | Sin capacidad de ese tipo en la AZ | Más AZ, mixed instances, otro tipo |
| `Client.InternalError: Client error on launch` | La service-linked role no puede usar la **KMS key** del EBS | Key policy o grant para `AWSServiceRoleForAutoScaling` |
| `The image id ... does not exist` | AMI borrada, de otra Region o sin compartir | Actualizar el launch template |
| `The security group ... does not exist` | SG borrado | Actualizar el launch template |
| `Your quota allows for 0 more running instance(s)` | Cuota de vCPU | Service Quotas |
| `Your requested instance type is not supported in your requested Availability Zone` | Tipo no disponible en la AZ | Cambiar subnets o tipo |
| No escala aunque la alarma salta | Proceso suspendido, `MaxSize` alcanzado o cooldown | `describe-auto-scaling-groups`: `SuspendedProcesses` |
| Instancias en servicio que no están en el target group | `AddToLoadBalancer` suspendido al lanzarse | Reanudar y **registrarlas a mano** |
| Queda en `Pending:Wait` | Lifecycle hook sin completar | `complete-lifecycle-action` |
| No lanza y el proceso `Launch` aparece suspendido solo | Suspensión administrativa tras fallos prolongados | Corregir y `resume-processes` |
| Escala de más o hace flapping | Métrica no proporcional o warmup corto | Target tracking adecuado, `DefaultInstanceWarmup` |
| Un cambio de launch template no se nota | No afecta a lo existente | Instance refresh |
| El reparto entre AZ queda desigual | `AZRebalance` suspendido | Reanudarlo |

Efectos de suspender procesos: `Launch` detiene el escalado hacia fuera y los reemplazos; `Terminate` detiene el escalado hacia dentro; `ReplaceUnhealthy` deja las instancias malas en su sitio, útil para investigar; `HealthCheck` deja de marcar unhealthy.

## 9. Amazon ECS

### 9.1 Dónde mirar

```bash
aws ecs describe-services --cluster prod --services web --query 'services[0].events[:10]'
aws ecs describe-tasks --cluster prod --tasks EXAMPLE-task-id \
  --query 'tasks[].[stopCode,stoppedReason,containers[].[name,exitCode,reason]]'
```

Las tasks detenidas solo se pueden consultar durante **aproximadamente una hora**. Para conservarlas, regla de EventBridge sobre `ECS Task State Change` con `lastStatus: STOPPED` hacia CloudWatch Logs.

### 9.2 Exit codes

| Código | Significado | Siguiente paso |
|---|---|---|
| 0 | Terminó bien. En un service es un problema: el proceso principal no debe acabar | Comando en primer plano |
| 1 | Error de la aplicación | Logs |
| 126 / 127 | Comando no ejecutable / no encontrado | `ENTRYPOINT`, permisos |
| **137** | SIGKILL: **falta de memoria** o no atendió a SIGTERM dentro de `stopTimeout` (30 s) | Si `reason` dice `OutOfMemoryError`, subir memoria; si no, gestionar SIGTERM |
| **139** | Segmentation fault | Binario, librería nativa, arquitectura |
| **143** | SIGTERM: parada ordenada (despliegue, scale-in, health check) | Mirar quién la pidió en `stoppedReason` |
| 255 | Error sin código definido o contenedor que no arrancó bien | Logs |

### 9.3 Catálogo

| `stoppedReason` o síntoma | Causa | Solución |
|---|---|---|
| `CannotPullContainerError: ... i/o timeout` | Subnet sin salida a ECR | NAT, o endpoints `ecr.api`, `ecr.dkr` y **gateway de S3** |
| `CannotPullContainerError: ... not found` | Tag o digest inexistente | Corregir; revisar lifecycle policy de ECR |
| `CannotPullContainerError` con 403 | **Execution role** sin permisos o repository policy cross-account | `AmazonECSTaskExecutionRolePolicy` y policy del repo |
| `ResourceInitializationError: unable to pull secrets or registry auth` | Execution role o red hacia Secrets Manager, SSM o KMS | Permisos en el **execution** role; endpoints o NAT |
| `ResourceInitializationError: failed to validate logger args` | El log group no existe o no hay red a CloudWatch Logs | Crear el log group; endpoint `logs` |
| La app recibe `AccessDenied` al llamar a S3 o DynamoDB | Permisos en el role equivocado | Van en el **task role** |
| `Task failed ELB health checks` | Path, puerto, SG o arranque lento | `healthCheckGracePeriodSeconds`; SG del ALB a las tasks |
| `Task failed container health checks` | El comando no existe en la imagen o falla | Instalar `curl` o cambiar el comando; `startPeriod` |
| `Essential container in task exited` | Un contenedor essential terminó | Exit code y logs |
| `OutOfMemoryError: Container killed due to memory usage` | Superó el límite duro | Subir memoria o corregir la fuga |
| `unable to place a task because no container instance met all of its requirements` | Sin CPU, memoria, puertos o atributos (EC2) | Capacity provider con managed scaling, `awsvpc` |
| Despliegue que nunca acaba | Tasks nuevas que fallan sin circuit breaker | `deploymentCircuitBreaker` con `rollback: true` |
| El despliegue no avanza con `minimumHealthyPercent` 100 y `maximumPercent` 100 | No puede ni parar ni lanzar | Dar margen en uno de los dos |
| 502 o 504 al desplegar | La app muere antes de terminar conexiones | Gestionar SIGTERM, `stopTimeout` acorde al deregistration delay |
| `exec format error` | Imagen de otra arquitectura (ARM y x86) | `runtimePlatform` e imagen multi-arch |
| ECS Exec no conecta | `enableExecuteCommand` desactivado, o task role sin `ssmmessages` | Activar y redesplegar |

| Role | Quién lo usa | Para qué |
|---|---|---|
| **Execution role** | El agente de ECS o Fargate | Bajar imagen, enviar logs, leer secretos inyectados |
| **Task role** | Tu código | Llamar a las API de AWS |

## 10. Amazon EKS

### 10.1 Primeros comandos

```bash
kubectl get events -A --sort-by=.lastTimestamp | tail -30
kubectl describe pod web-0 -n app
kubectl logs web-0 -n app --previous
kubectl get nodes -o wide
kubectl describe node ip-10-0-1-23.ec2.internal
```

### 10.2 Pods

| Estado | Causa | Solución |
|---|---|---|
| `Pending`, `Insufficient cpu/memory` | Sin capacidad | Karpenter o Cluster Autoscaler; ajustar requests |
| `Pending`, `had untolerated taint` o affinity | Reglas de scheduling | Tolerations, labels |
| `Pending`, `volume node affinity conflict` | El EBS está en otra AZ | `WaitForFirstConsumer`; nodos en esa AZ |
| `ContainerCreating`, `failed to assign an IP address to container` | Subnet o ENI sin IP | Prefix delegation, subnets mayores, custom networking |
| `ImagePullBackOff` | Imagen, permisos del **node role** o red a ECR | `AmazonEC2ContainerRegistryPullOnly` o `ReadOnly`; NAT o endpoints |
| `CrashLoopBackOff` | La app sale o la liveness probe la mata | `logs --previous`, exit code, `startupProbe` |
| `OOMKilled` (137) | Superó el memory limit | Subir el límite o corregir la fuga |
| `CreateContainerConfigError` | ConfigMap o Secret inexistente | Crearlo |
| `Running` pero sin tráfico | Readiness probe falla o el selector no coincide | `kubectl get endpointslices` |
| `Evicted` | Presión de disco o memoria en el nodo | Requests, limpieza, disco mayor |
| `AccessDenied` al llamar a AWS | IRSA o Pod Identity mal configurado | Trust policy con el `sub` correcto; association; reiniciar el pod |
| El Ingress no crea el ALB | AWS Load Balancer Controller sin permisos o subnets sin tags | Logs del controller; `kubernetes.io/role/elb` |

### 10.3 Nodos

| Síntoma | Causa | Solución |
|---|---|---|
| `NodeCreationFailure: Instances failed to join the kubernetes cluster` | Sin ruta al API server, role sin acceso o sin políticas | NAT o endpoints, access entry, `AmazonEKSWorkerNodePolicy` |
| El nodo arranca y no aparece | `aws-auth` con el ARN del **instance profile**, o con path | Usar el ARN del **role**, sin path |
| `NotReady` | kubelet caído, disco lleno, CNI | `describe node`, logs de kubelet; `AWSSupport-TroubleshootEKSWorkerNode` |
| `cni plugin not initialized` | `aws-node` no corre o sin `AmazonEKS_CNI_Policy` | Revisar el DaemonSet y permisos |
| `Ec2LaunchTemplateVersionMismatch` | Se cambió el launch template fuera de EKS | Volver a la versión gestionada |
| `AsgInstanceLaunchFailures` | Capacidad, cuota, AMI | Actividad del ASG |
| La actualización del node group falla con `PodEvictionFailure` | Un PodDisruptionBudget impide el drain | Ajustar el PDB o forzar |

### 10.4 Acceso de IAM al clúster

`error: You must be logged in to the server (Unauthorized)` es **autenticación**: la identidad de IAM no está mapeada. `Forbidden: User cannot list resource` es **autorización**: está mapeada, pero le falta RBAC o una access policy.

- Modos: `CONFIG_MAP`, `API_AND_CONFIG_MAP` y `API`. El cambio es de una sola dirección: hacia access entries.
- Con ambos, **la access entry tiene precedencia** sobre `aws-auth`.
- Si alguien rompe `aws-auth`, se recupera el acceso con access entries, sin abrir un caso.

```bash
aws eks update-cluster-config --name prod \
  --access-config authenticationMode=API_AND_CONFIG_MAP
aws eks create-access-entry --cluster-name prod \
  --principal-arn arn:aws:iam::111122223333:role/platform-admin
aws eks associate-access-policy --cluster-name prod \
  --principal-arn arn:aws:iam::111122223333:role/platform-admin \
  --policy-arn arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy \
  --access-scope type=cluster
```

El control plane solo emite logs a CloudWatch si los activas (`api`, `audit`, `authenticator`, `controllerManager`, `scheduler`). Para fallos de acceso, mira `authenticator`.

## 11. AWS Lambda

| Síntoma | Causa | Dónde mirar | Solución |
|---|---|---|---|
| `Task timed out after N seconds` | Dependencia lenta, sin red o poca CPU | `Duration`, X-Ray | Timeouts en el cliente, memoria, corregir red |
| Timeout **desde que se puso en una VPC** | Subnet sin NAT: una función en VPC nunca tiene IP pública | Rutas de la subnet | Subnets privadas con NAT, o VPC endpoints |
| `TooManyRequestsException` (429) | Límite de concurrencia de la cuenta o reserved concurrency | `Throttles`, `ConcurrentExecutions` | Subir cuota o reserva; SQS delante |
| `Runtime.ExitError` o `signal: killed` | Sin memoria | `Max Memory Used` | Más memoria |
| `Unable to import module` | Falta la dependencia o la arquitectura no coincide | Log | Empaquetar para el runtime y arquitectura; layer |
| `AccessDeniedException` en la función | Falta permiso en el **execution role** | Log, CloudTrail | Añadirlo |
| El servicio no puede invocarla | Falta **resource-based policy** | `get-policy` | `add-permission` con `source-arn` |
| No crea logs | Role sin permisos de CloudWatch Logs | IAM | `AWSLambdaBasicExecutionRole` |
| No se puede crear en la VPC | Faltan permisos de ENI | Error de API | `AWSLambdaVPCAccessExecutionRole` |
| Cold starts altos | Inicialización pesada | `Init Duration` | Provisioned concurrency, SnapStart |
| Agota conexiones de RDS | Una conexión por entorno | `DatabaseConnections` | **RDS Proxy**, limitar concurrencia |
| Eventos duplicados | At-least-once | Logs | Idempotencia |
| Cambio desplegado que no se ve | El alias apunta a otra versión | Alias y versión | Publicar y mover el alias |
| `KMSAccessDeniedException` | Sin acceso a la key de las variables | Key policy | `kms:Decrypt` |

`IteratorAge`, bisect y batch failures se tratan en el capítulo de eventos.

## 12. ALB y API Gateway: 502, 503 y 504

### 12.1 Application Load Balancer

Primero, distingue **quién** generó el error: `HTTPCode_ELB_5XX_Count` (el balanceador) o `HTTPCode_Target_5XX_Count` (la aplicación). En los access logs, `target_status_code` vacío (`-`) indica que el target no llegó a responder.

| Código | Causas | Solución |
|---|---|---|
| **502** | El target cerró la conexión; keep-alive de la app **menor** que el idle timeout del ALB; respuesta mal formada; fallo TLS con el target; Lambda con error o respuesta no válida | Keep-alive de la app mayor que el idle timeout (60 s por defecto); revisar formato y logs |
| **503** | Target group sin targets registrados o todos sin usar | Registrar targets; revisar service, ASG y AZ activas |
| **504** | No conecta en 10 s (SG, NACL) o el target tarda más que el idle timeout | SG y puertos efímeros 1024-65535 en NACL; optimizar o subir el timeout |
| **460** | El cliente cerró antes de tiempo | Timeout del cliente |
| **464** | Protocolo incompatible con la versión del target group | Ajustar HTTP/1, HTTP/2 o gRPC |
| **403** | AWS WAF | Logs de WAF |
| **561** | Error del IdP en la autenticación | Configuración OIDC |

Si **todos** los targets están unhealthy, el ALB envía tráfico a todos (*fail open*): ves errores de aplicación, no necesariamente 503.

Health check que falla con la app viva: ruta que exige login (302 o 401), `Host` que la app no reconoce (el ALB usa la IP del target), puerto equivocado o SG del target que no admite al del ALB.

### 12.2 API Gateway

| Código | Causa | Solución |
|---|---|---|
| **502** | Respuesta de Lambda proxy con formato incorrecto (`Malformed Lambda proxy response`) o excepción | Devolver `statusCode`, `headers` y `body` como **string** |
| **504** | La integración superó el timeout (29 s por defecto) | Proceso asíncrono (SQS, Step Functions); en REST Regional y privadas se puede pedir más |
| **500** `Invalid permissions on Lambda function` | Falta la resource policy para esa stage o método | `add-permission` con el `source-arn` correcto |
| **500** tras cambiar una stage variable de alias | El permiso existe para otro alias | Añadir el permiso al alias |
| **429** | Throttling de cuenta, stage, método o usage plan | Subir límites, reintentos con backoff |
| **403** `Missing Authentication Token` | Ruta o método inexistente, o API sin desplegar | Desplegar la stage; revisar la URL |
| **403** `Forbidden` | API key, WAF, resource policy o custom domain sin mapping | Revisar cada uno |
| **401** | Authorizer o token | Logs del authorizer |
| **503** en HTTP API o VPC link | Destino no disponible | Targets del NLB o ALB |
| Los cambios no aparecen | REST API sin nuevo deployment | Crear el deployment |
| Sin logs de ejecución | Falta el role de CloudWatch **a nivel de cuenta** | Configurar `cloudwatchRoleArn` |

Métricas: `Latency` menos `IntegrationLatency` es el tiempo del propio API Gateway. `4XXError` y `5XXError` separan cliente y servidor.

## 13. Systems Manager: "la instancia no aparece"

Un nodo gestionado necesita **tres** cosas: agente activo, identidad con permisos y red hacia los endpoints.

| Síntoma | Causa | Solución |
|---|---|---|
| No aparece en Fleet Manager | Sin instance profile o sin `AmazonSSMManagedInstanceCore` | Asociar el role, o Default Host Management Configuration |
| Con role correcto, sigue sin aparecer | Subnet privada sin salida | NAT, o interface endpoints `ssm`, `ssmmessages` y `ec2messages` |
| Hay endpoints y no conecta | El SG del **endpoint** no admite 443 desde la instancia, o private DNS desactivado | Regla de entrada 443; activar private DNS |
| AMI propia sin agente | No instalado o parado | Instalar en la AMI |
| `ConnectionLost` | Agente caído, instancia parada o sin red | Estado de la instancia; reiniciar el agente |
| El role se añadió después y no aparece | El agente guarda credenciales anteriores | Reiniciar el agente |
| Session Manager cierra al iniciar | Falta `ssmmessages` o permisos de KMS o S3 para el log de sesión | Endpoint y permisos |
| Run Command `Undeliverable` o `Delivery Timed Out` | Nodo no disponible | Revisar `PingStatus` |
| Run Command `Access Denied` | El usuario no tiene `ssm:SendCommand` sobre documento **e** instancia | Ampliar la policy |
| Patch Manager falla al descargar | Sin acceso a S3 o al repositorio | Gateway endpoint de S3, NAT |
| Parameter Store `AccessDenied` con SecureString | Falta `kms:Decrypt` | Permiso en la key |
| Dos nodos con el mismo ID híbrido | Imagen clonada con el registro | Registrar de nuevo |

```bash
sudo ssm-cli get-diagnostics --output table
aws ssm describe-instance-information \
  --query 'InstanceInformationList[].[InstanceId,PingStatus,AgentVersion,LastPingDateTime]' --output table
```

En Regions lanzadas desde 2024 no existe `ec2messages`: el agente usa `ssmmessages`.

## 14. Amazon RDS y Aurora

| Síntoma | Causa | Dónde mirar | Solución |
|---|---|---|---|
| Timeout al conectar | SG, subnet, ruta o instancia privada | Reachability Analyzer | SG de la app como origen en el SG de la DB |
| `Access denied for user` | Credencial rotada o equivocada | Secrets Manager | Leer el secreto en cada conexión y reintentar |
| Falla tras la rotación | La app cachea el secreto | Logs | Caché con refresco; estrategia de usuarios alternos |
| La rotación falla | La Lambda de rotación no llega a la DB o a Secrets Manager | Logs de la función | SG, NAT o endpoint |
| `too many connections` | Sin pool | `DatabaseConnections` | RDS Proxy |
| CPU alta | Consultas sin índice | Database Insights, slow query log | Índices, réplica, escalar |
| `storage-full` | Disco lleno | `FreeStorageSpace` | Ampliar; storage autoscaling |
| Latencia de disco | IOPS o burst agotados | `BurstBalance`, `DiskQueueDepth` | gp3 o io2 |
| `ReplicaLag` alto | Réplica pequeña o escrituras intensas | `ReplicaLag` | Escalar la réplica, partir transacciones |
| Errores durante un failover | La app cachea DNS o apunta a la IP | TTL de DNS | Usar el endpoint, TTL corto, RDS Proxy |
| Escrituras fallan tras un failover de Aurora | Se conecta a un instance endpoint | Cadena de conexión | **Cluster endpoint** |
| Un cambio de parámetro no se aplica | Parámetro estático, `pending-reboot` | Estado del parameter group | Reiniciar |
| No se puede restaurar cifrado en otra cuenta | Snapshot con `aws/rds` | Key | Copiar con customer managed key y compartirla |
| Una modificación espera | Maintenance window | `PendingModifiedValues` | `--apply-immediately` |

> **Estado actual.** La consola de **Performance Insights** se retiró el 30 de noviembre de 2025 y su experiencia pasó a **CloudWatch Database Insights**. La API sigue disponible. El examen puede decir "Performance Insights": carga de la base de datos por waits, SQL, host o usuario.

## 15. Redes: VPC

### 15.1 Reachability Analyzer y Flow Logs

| Aspecto | Reachability Analyzer | VPC Flow Logs |
|---|---|---|
| Qué hace | Análisis **estático** de la configuración | Registro del tráfico **real** |
| Envía paquetes | No | No, observa |
| Resultado | Ruta salto a salto y componente que bloquea | `ACCEPT` o `REJECT` por flujo |
| Úsalo para | "Which component is blocking" | "Is traffic arriving", histórico, forense |
| No ve | Problemas del sistema operativo o la app | Motivo exacto del rechazo ni contenido |

```bash
aws ec2 create-network-insights-path --source i-0aaaaaaaaaaaaaaaa \
  --destination i-0bbbbbbbbbbbbbbbb --protocol tcp --destination-port 5432
aws ec2 start-network-insights-analysis --network-insights-path-id nip-EXAMPLE
```

### 15.2 Interpretar Flow Logs

- `ACCEPT` de entrada y `REJECT` de salida: **NACL**. Es stateless y falta la salida a puertos efímeros. Un SG es stateful y no produciría eso.
- `REJECT` de entrada: SG o NACL.
- Sin registros: el paquete no llega (ruta, DNS u origen), o es tráfico que no se registra (DNS de Amazon, metadatos `169.254.169.254`, DHCP).
- `ACCEPT` en ambos sentidos y la app falla: el problema es la aplicación.

### 15.3 Catálogo

| Síntoma | Causa | Solución |
|---|---|---|
| Subnet privada sin internet | Falta ruta al NAT, o el NAT está en una subnet privada | Ruta `0.0.0.0/0` al NAT; NAT en subnet pública |
| Subnet pública sin internet | Sin IP pública o sin ruta al IGW | Asignar IP; ruta |
| `ErrorPortAllocation` en el NAT | Demasiadas conexiones a un mismo destino | Más IP en el NAT, más NAT, endpoints |
| Conexiones que se cortan inactivas | Idle timeout del NAT, 350 s | TCP keepalive menor |
| Peering activo sin tráfico | Rutas en un solo lado o SG | Rutas en **ambos** lados |
| Peering A-B y B-C, A no llega a C | No es transitivo | Peering directo o Transit Gateway |
| El interface endpoint no se usa | Private DNS desactivado | Activarlo y habilitar DNS en la VPC |
| `AccessDenied` a S3 solo desde la VPC | **Endpoint policy** | Ampliar la policy |
| Nombre interno que no resuelve | Private hosted zone sin asociar | Asociar la VPC |
| Fallos solo en una AZ | Ruta, NACL o NAT de esa AZ | Comparar tablas de rutas |
| Latencia entre AZ | Dependencia cross-AZ | Afinidad de zona |
| Paquetes grandes se pierden | MTU y Path MTU Discovery | Permitir ICMP tipo 3 código 4 |

## 16. IAM, KMS y S3: AccessDenied

### 16.1 Leer el mensaje

Muchos mensajes nombran el tipo de policy:

| Texto | Significa |
|---|---|
| `because no identity-based policy allows the ... action` | Falta un Allow |
| `with an explicit deny in a service control policy` | SCP: no se arregla en la cuenta |
| `with an explicit deny in a resource-based policy` | Bucket, key, queue o endpoint |
| `because no permissions boundary allows` | El boundary recorta |
| `because no session policy allows` | Sesión asumida con policy reducida |

### 16.2 Herramientas

```bash
# Mensaje codificado de EC2 y otros servicios
aws sts decode-authorization-message --encoded-message EXAMPLE \
  --query DecodedMessage --output text | jq .

# Simular
aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::111122223333:role/app \
  --action-names s3:GetObject \
  --resource-arns arn:aws:s3:::app-data-111122223333/file.txt
```

- `decode-authorization-message` exige `sts:DecodeAuthorizationMessage`. Devuelve si fue deny explícito, principal, acción, recurso y condition keys.
- El **policy simulator** no hace llamadas reales y no reproduce todo el contexto. Su resultado puede diferir del entorno real, en especial con resource policies y condiciones.
- **CloudTrail**: filtra `errorCode`. Ahí ves la identidad que hizo la llamada de verdad, a menudo distinta de la que creías.
- **Access Analyzer**: valida policies y genera una policy a partir de la actividad.

### 16.3 S3 y KMS

Acceso cross-account a un objeto cifrado con SSE-KMS: **tres** permisos, y falta uno casi siempre.

```mermaid
flowchart LR
  subgraph B["Cuenta B"]
    R["<b>Role</b><br/>identity policy:<br/>s3:GetObject y kms:Decrypt"]:::key
  end
  subgraph A["Cuenta A"]
    direction TB
    S[("<b>Bucket con SSE-KMS</b><br/>bucket policy: permite a B")]
    K["<b>Customer managed key</b><br/>key policy: permite a B"]
  end
  R -->|"s3:GetObject"| S
  R -->|"kms:Decrypt"| K
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Hacen falta los tres permisos. Con `aws/s3` es imposible, porque su key policy no se puede editar: usa una customer managed key.

| Síntoma | Causa | Solución |
|---|---|---|
| `GetObject` denegado y `ListBucket` correcto | ARN sin `/*`, o falta `kms:Decrypt` | `arn:aws:s3:::bucket/*`; permiso de KMS |
| 403 para un objeto que no existe | Sin `s3:ListBucket`, S3 responde 403 y no 404 | Añadir `ListBucket` o corregir la key |
| Se puede leer pero no subir | Falta `kms:GenerateDataKey` | Añadirlo; multipart exige también `kms:Decrypt` |
| Falla solo en objetos subidos por otra cuenta | Object Ownership antiguo con ACL | `BucketOwnerEnforced` |
| Falla fuera de la VPC | Condición `aws:SourceVpce` | Entrar por el endpoint |
| Un admin no puede usar la key | La key policy no delega en IAM | Statement con `arn:aws:iam::111122223333:root` |
| `ThrottlingException` de KMS | Muchas peticiones | **S3 Bucket Keys**, caché de data keys |
| `KMSInvalidStateException` | Key deshabilitada o pendiente de borrado | Habilitar o `cancel-key-deletion` |
| Público pese a la bucket policy | No: Block Public Access lo impide | Es el comportamiento esperado; CloudFront con OAC |
| 307 o `PermanentRedirect` | Region equivocada | Endpoint regional |
| `AssumeRole` denegado | La trust policy no incluye al llamante, o falta `sts:ExternalId` | Trust **y** permiso en el origen |

## 17. Tabla de decisión: el dato que resuelve la pregunta

| Dato del enunciado | Causa más probable |
|---|---|
| Todos los lifecycle events `Skipped` | Agente de CodeDeploy, red o instance profile |
| `AllowTraffic` falla y no hay logs | Health check del ELB |
| `ApplicationStop` falla con la revisión corregida | Script de la revisión anterior |
| Instancias en bucle justo después de activar el health check ELB | Grace period corto |
| `Client.InternalError` en el ASG | KMS key del EBS |
| Exit code 137 | Memoria o SIGTERM ignorado |
| `unable to pull secrets` | Execution role o red |
| Falla solo en subnets privadas | NAT o endpoints (y gateway de S3 para ECR) |
| Timeout tras meter Lambda en la VPC | Sin NAT |
| 502 esporádicos con poca carga | Keep-alive de la app menor que el del ALB |
| 503 inmediato | Target group vacío |
| 504 exactamente a los 29 s | API Gateway |
| `UPDATE_ROLLBACK_FAILED` | `continue-update-rollback` |
| `ROLLBACK_COMPLETE` | Borrar y recrear |
| `Unauthorized` en kubectl | Access entry o `aws-auth` |
| Encoded authorization message | `sts decode-authorization-message` |
| "Which network component blocks" | Reachability Analyzer |
| "No real traffic yet, detect failures" | Synthetics |
| Custom resource una hora en progreso | La Lambda no responde |

## 18. Trampas y distractores

1. **Dar permisos al role equivocado.** Execution role y task role, pipeline y CodeBuild, instance profile y service role de CodeDeploy.
2. **"Aumentar el timeout"** cuando el problema es de red. Un security group que bloquea agota cualquier timeout.
3. **"Añadir un internet gateway a la subnet de la Lambda."** Una función en VPC no recibe IP pública. Hace falta NAT.
4. **"Borrar y recrear el stack"** en `UPDATE_ROLLBACK_FAILED`. Es destructivo; se continúa el rollback.
5. **"Reachability Analyzer para ver tráfico real."** Es estático.
6. **"X-Ray para saber quién borró el recurso."** Es CloudTrail.
7. **"CloudTrail para depurar errores de la aplicación."** Son los logs y las trazas.
8. **"Security group con deny."** No existe. La NACL sí.
9. **"Endpoints de ECR y ya está."** Sin el gateway de S3 no se descargan las capas.
10. **"Subir `maximumPercent`"** cuando las tasks mueren por un secreto. No arregla la causa.
11. **"El rollback de CodeDeploy restaura el estado anterior."** Redespliega la revisión previa.
12. **"`--resources-to-skip` arregla el recurso."** Solo lo ignora.

## 19. Laboratorio opcional

**Objetivo:** provocar y resolver tres fallos. **Coste:** instancias o Fargate por minutos y, si usas NAT, su tarifa por hora. Borra todo al terminar.

1. **ECS, exit 137.** Lanza en Fargate una task de 512 MB con un proceso que reserve 1 GB. Comprueba `stoppedReason` y `exitCode`. Sube la memoria y repite.
2. **CloudFormation, custom resource.** Crea uno cuya Lambda no responda, con `ServiceTimeout: 60`. Observa el fallo al minuto. Añade la respuesta y repite.
3. **VPC.** Dos instancias; quita la regla del SG del destino. Ejecuta Reachability Analyzer (tiene coste por análisis) y lee el componente que bloquea. Restaura la regla.
4. **Limpieza:** stacks, tasks, instancias, network insights paths, log groups y NAT.

## 20. Repaso rápido

- Primer evento `FAILED` en orden cronológico. El resto son consecuencias.
- Mitigar antes de investigar: rollback primero.
- `ApplicationStop` y los hooks de `BlockTraffic`: scripts de la revisión anterior.
- `ROLLBACK_COMPLETE`: borrar. `UPDATE_ROLLBACK_FAILED`: continuar.
- Custom resource: siempre responder; 1 hora por defecto.
- ECS: 137 memoria o SIGKILL, 139 segfault, 143 SIGTERM; tasks detenidas visibles alrededor de 1 hora.
- ECR en subnet privada: `ecr.api`, `ecr.dkr`, gateway de S3 y `logs`.
- EKS: `Unauthorized` es autenticación, `Forbidden` es RBAC.
- ALB: 502 respuesta mala, 503 sin targets, 504 timeout.
- API Gateway: 29 s; 502 por formato; 403 `Missing Authentication Token` por ruta.
- Lambda en VPC: NAT o endpoints.
- SSM: agente, permisos y red.
- NACL stateless: puertos efímeros.
- SSE-KMS cross-account: identidad, bucket y key; nunca la AWS managed key.
- X-Ray: SDK y daemon en mantenimiento, el servicio sigue. DevOps Guru: cerrado a clientes nuevos, fin en septiembre de 2027.

## 21. Fuentes

- https://docs.aws.amazon.com/codepipeline/latest/userguide/troubleshooting.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-retry.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/troubleshooting.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-auto-scaling.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/instances-health.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-auto-scaling.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-continueupdaterollback.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/template-custom-resources.html
- https://repost.aws/knowledge-center/cfn-troubleshoot-custom-resource-failures
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-concepts.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ts-as-instancelaunchfailure.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/understand-how-suspending-processes-affects-other-processes.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/stopped-task-error-codes.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/vpc-endpoints.html
- https://repost.aws/knowledge-center/ecs-task-stopped
- https://repost.aws/knowledge-center/ecs-unable-to-pull-secrets
- https://docs.aws.amazon.com/eks/latest/userguide/troubleshooting.html
- https://docs.aws.amazon.com/eks/latest/userguide/grant-k8s-access.html
- https://docs.aws.amazon.com/eks/latest/userguide/migrating-access-entries.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-troubleshooting.html
- https://repost.aws/knowledge-center/api-gateway-internal-server-error
- https://repost.aws/knowledge-center/api-gateway-timeout-limit
- https://repost.aws/knowledge-center/lambda-function-etimedout-error
- https://repost.aws/knowledge-center/systems-manager-vpc-connectivity
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-setting-up-messageAPIs.html
- https://docs.aws.amazon.com/vpc/latest/reachability/how-reachability-analyzer-works.html
- https://repost.aws/knowledge-center/s3-cross-account-access-denied
- https://repost.aws/knowledge-center/ec2-not-auth-launch
- https://docs.aws.amazon.com/cli/latest/reference/sts/decode-authorization-message.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries_Troubleshoot.html
- https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html
- https://docs.aws.amazon.com/devops-guru/latest/userguide/devops-guru-end-of-support.html
- https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html
