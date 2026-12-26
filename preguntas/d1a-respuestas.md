# Preguntas D1A: respuestas

## D1A-001: B

El artifact store usa la clave gestionada por AWS `aws/s3`, cuya key policy no se puede editar. Ninguna identidad de otra cuenta puede descifrar con ella. Hay que usar una customer managed key, conceder permiso en la key policy (lado del recurso) y en la identity policy del rol de producción, e indicar el ARN de la clave en el pipeline. El ARN evita que un alias o ID se resuelva en la cuenta equivocada.

- **A:** Un permiso en la identity policy no basta: la key policy de `aws/s3` no autoriza a otras cuentas y no se puede modificar.
- **C:** La replicación no resuelve el cifrado y CodePipeline no lee artefactos de un bucket replicado en otra cuenta.
- **D:** Las key policies de las claves gestionadas por AWS no se pueden editar.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/S3-artifact-encryption.html>

## D1A-002: D

Los pipelines de tipo V2 admiten triggers con filtros de rama y de rutas de fichero para sources de CodeConnections. Es configuración nativa, sin código propio, y el pipeline ni siquiera arranca si no cambia nada en su directorio.

- **A:** Funciona, pero añade un endpoint, una función y un webhook que mantener.
- **B:** El pipeline arranca igualmente, y el primer stage solo admite source actions.
- **C:** Resuelve el problema a costa de reorganizar el código y de gestionar 12 repositorios.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-filter.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipeline-types-planning.html>

## D1A-003: A

En el modo por defecto, SUPERSEDED, una ejecución nueva adelanta a la que espera entre stages. QUEUED procesa las ejecuciones una a una, en orden y sin descartar ninguna, que es lo que piden los auditores. Requiere un pipeline V2.

- **B:** PARALLEL no descarta ejecuciones, pero son independientes y pueden terminar en otro orden.
- **C:** La aprobación bloquea el stage, y las ejecuciones que esperan detrás siguen pudiendo ser reemplazadas.
- **D:** Con la transición deshabilitada, la ejecución en espera también puede ser reemplazada por otra más nueva.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/execution-modes.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html>

## D1A-004: C, E

La fase `post_build` se ejecuta aunque falle `build`. Con `on-failure: ABORT` el build termina en la fase que falla. Con la comprobación de `CODEBUILD_BUILD_SUCCEEDING`, `post_build` se ejecuta pero no publica la imagen. Cada cambio resuelve el problema por separado.

- **A:** El bloque `finally` se ejecuta también cuando fallan los comandos, así que publicaría igualmente.
- **B:** `CONTINUE` sigue a la fase siguiente pese al fallo, justo lo que se quiere evitar.
- **D:** Privileged mode permite usar Docker, pero no influye en el flujo entre fases.

<https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/build-env-ref-env-vars.html>

## D1A-005: C, E

El rol debe confiar en el OIDC provider y limitar `sub` (`repo:org/repo:ref:refs/heads/main`), que es lo que restringe repositorio y rama; `aud` confirma el destinatario. En el workflow, `id-token: write` permite pedir el token a GitHub, que se cambia por credenciales temporales con `AssumeRoleWithWebIdentity`.

- **A:** Siguen siendo claves de un IAM user, y leer el secreto exige credenciales previas de AWS.
- **B:** Sin limitar `sub`, el rol no queda restringido al repositorio ni a la rama.
- **D:** La federación con GitHub se hace con OIDC, no confiando en una cuenta de AWS.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-idp_oidc.html>  
<https://aws.amazon.com/blogs/security/use-iam-roles-to-connect-github-actions-to-actions-in-aws/>

## D1A-006: B

CodePipeline no interpreta el valor devuelto por la función. Espera una llamada explícita a `PutJobSuccessResult` o `PutJobFailureResult` con el job ID. Si no llega, la action sigue en curso hasta el timeout.

- **A:** El valor de retorno de la función se ignora, sea JSON o no.
- **C:** Sin ese permiso la función no se habría invocado y no habría logs.
- **D:** La función terminó en 5 segundos, así que su timeout no intervino.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-invoke-lambda-function.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-Lambda.html>

## D1A-007: A, D

Un pipeline cross-Region definido fuera de la consola necesita `artifactStores`, con un bucket (y su clave regional) por cada Region en la que haya actions. Además, la action indica su Region en el campo `region`. CodePipeline copia los artefactos de entrada por sí mismo.

- **B:** CodePipeline ya copia los artefactos entre Regions; la replicación sobra.
- **C:** No hace falta un segundo pipeline y se perdería el control único de la release.
- **E:** Las source actions no admiten cross-Region y no son necesarias aquí.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-create-cross-region.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipeline-requirements.html>

## D1A-008: C, E

El approval rule template crea la regla de dos aprobaciones en cada pull request hacia `main` de los repositorios asociados. La política `Deny` con la condition key `codecommit:References` cierra la otra vía: el push directo, que `AWSCodeCommitPowerUser` permite. Hacen falta las dos piezas.

- **A:** Es manual y depende de que alguien lo recuerde en cada pull request.
- **B:** Actúa después del push y exige mantener código.
- **D:** CodeCommit no admite políticas basadas en recursos en los repositorios.

<https://docs.aws.amazon.com/codecommit/latest/userguide/approval-rule-templates.html>  
<https://docs.aws.amazon.com/codecommit/latest/userguide/how-to-conditional-branch.html>

## D1A-009: D

CodeBuild no asigna direcciones IP públicas a las interfaces de red que crea en la VPC, por lo que un internet gateway no le sirve. La configuración indicada es usar subnets privadas con salida por NAT gateway; el build sigue llegando a RDS por la red privada.

- **A:** El ajuste de la subnet no hace que CodeBuild asigne una IP pública a su interfaz.
- **B:** Los security groups son stateful y el tráfico es saliente; no falta ninguna regla de entrada.
- **C:** Privileged mode sirve para ejecutar Docker, no para cambiar la salida de red.

<https://docs.aws.amazon.com/codebuild/latest/userguide/vpc-support.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/enabling-vpc-access-in-projects.html>

## D1A-010: A

Una condición on success se evalúa cuando el stage termina bien. Con la regla gestionada `CloudWatchAlarm`, un tiempo de espera de 30 minutos y resultado Rollback, CodePipeline revierte el stage a la última ejecución correcta sin código propio.

- **B:** Exige intervención humana.
- **C:** Funciona con trabajo adicional, pero añade código y choca con el límite de 15 minutos por invocación.
- **D:** La condición de entrada se evalúa antes de desplegar, y Skip no admite la regla `CloudWatchAlarm`.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works-conditions.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/rule-reference-CloudWatchAlarm.html>

## D1A-011: C

Las conexiones creadas con CloudFormation, CLI o SDK quedan en estado `PENDING`. Hay que completar la autorización con el proveedor en la consola para que pasen a `AVAILABLE`; ese paso no se puede automatizar en la plantilla.

- **A:** El orden de creación no cambia el estado `PENDING` de la conexión.
- **B:** El recurso de conexión no usa un personal access token para GitHub.
- **D:** El proveedor de la action se sigue llamando `CodeStarSourceConnection` tras el cambio de nombre del servicio.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-codeconnections-connection.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CodestarConnectionSource.html>

## D1A-012: B, D

El acceso cross-account a un secreto exige permiso en ambos lados. Falta la resource policy del secreto y falta poder descifrar: la clave `aws/secretsmanager` no sirve para otras cuentas, así que hay que usar una customer managed key y autorizar `kms:Decrypt` en la key policy y en el rol.

- **A:** La replicación copia el secreto a otras Regions de la misma cuenta, no a otra cuenta.
- **C:** Expone la contraseña en texto plano en la configuración del proyecto y rompe la rotación.
- **E:** La key policy de una clave gestionada por AWS no se puede modificar.

<https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html>

## D1A-013: B

`CodeDeployToECS` admite artefactos de entrada de hasta 3 MB y solo necesita la task definition, el AppSpec y el detalle de la imagen. CodeBuild puede generar un artefacto con esos ficheros y dejar el repositorio como está.

- **A:** El límite de tamaño no se resuelve con un aumento de cuota y el problema es de diseño del artefacto.
- **C:** `CODEBUILD_CLONE_REF` solo lo pueden consumir actions de CodeBuild.
- **D:** Un despliegue a EC2 no actualiza un servicio de ECS.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/limits.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CodestarConnectionSource.html>

## D1A-014: D

Con una custom action, el job worker inicia siempre la conexión: consulta trabajos con `PollForJobs`, los confirma y envía el resultado a la API de CodePipeline por HTTPS. No hace falta abrir ninguna entrada en el firewall.

- **A:** Sin VPN ni Direct Connect, la VPC no llega a la red on-premises.
- **B:** SSH hacia la red corporativa es una conexión entrante, que el firewall bloquea.
- **C:** También requiere conexiones entrantes hacia el sistema de firma.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-create-custom-action.html>

## D1A-015: A

Si se omite `PollForSourceChanges`, la action hace polling por defecto. Junto con la regla de EventBridge, cada commit se detecta dos veces. Ponerlo en `false` deja solo la detección por eventos, que es la recomendada.

- **B:** Dejaría una sola ejecución, pero con polling, y el requisito es mantener los eventos.
- **C:** `QUEUED` ordena las ejecuciones; no fusiona duplicados.
- **D:** La regla dejaría de arrancar el pipeline y quedaría solo el polling.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/change-detection-methods.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-trigger-source-repo-changes-cli.html>

## D1A-016: C

`build-graph` permite declarar dependencias con `depend-on`: primero los tests, después las dos imágenes en paralelo y al final el manifest, cuando ambas han terminado. En el pipeline es una sola action con batch activado.

- **A:** `build-matrix` lanza combinaciones independientes; el manifest podría publicarse antes de que exista la otra imagen.
- **B:** `build-fanout` divide una suite de pruebas entre builds idénticos, sin orden entre ellos.
- **D:** `build-list` ejecuta tareas independientes; `fast-fail` detiene ante un fallo, pero no ordena.

<https://docs.aws.amazon.com/codebuild/latest/userguide/batch-build.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/batch-build-buildspec.html>

## D1A-017: B

`PutApprovalResult` se puede limitar al recurso `pipeline/stage/action`. Con ese ARN, más `GetPipeline`, `GetPipelineState` y `GetPipelineExecution` para ver el estado, el equipo aprueba solo esa action.

- **A:** Concede muchas más acciones de las necesarias, incluidas otras aprobaciones.
- **C:** `PutJobSuccessResult` es para job workers y Lambda, no para aprobaciones.
- **D:** Permite aprobar en cualquier pipeline; el alcance se define con el ARN del recurso, no con una condición de stage.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals-iam-permissions.html>

## D1A-018: D

CodePipeline asume el rol cross-account y, con esa identidad, llama a CloudFormation entregándole el rol de ejecución. Quien entrega el rol es quien necesita `iam:PassRole`, con el ARN del rol de ejecución como recurso.

- **A:** Invierte la relación: el rol de ejecución no entrega ningún rol.
- **B:** Ese rol debe confiar en `cloudformation.amazonaws.com`, y el error no es de trust policy.
- **C:** El pipeline no asume el rol de ejecución; lo usa CloudFormation.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CloudFormation.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html>

## D1A-019: C

La caché de S3 se comparte entre hosts y persiste entre builds separados por horas, y es compatible con VPC. Una clave basada en el hash de `pom.xml` la renueva solo cuando cambian las dependencias.

- **A:** La caché local no se admite en builds con VPC y, con uno o dos builds al día, el host raramente se reutiliza.
- **B:** Una fleet es capacidad permanente que se factura aunque no haya builds.
- **D:** Es caché local, no admitida en VPC, y guarda capas de Docker, no dependencias de Maven.

<https://docs.aws.amazon.com/codebuild/latest/userguide/caching-s3.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/caching-local.html>

## D1A-020: A, E

El rollback de stage vuelve a ejecutar el stage con las revisiones, artefactos y variables de una ejecución anterior. Esa ejecución debe haber tenido éxito en ese stage y pertenecer a la versión actual de la estructura del pipeline; si el pipeline se editó después, no es un destino válido.

- **B:** El rollback usa los artefactos ya guardados, no el estado actual de la rama.
- **C:** No hace falta ninguna aprobación para lanzar un rollback.
- **D:** El rollback de stage no está disponible en modo PARALLEL.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-rollback.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/execution-modes.html>

## D1A-021: B

CodeCommit publica en EventBridge los eventos `pullRequestCreated` y `pullRequestSourceBranchUpdated`. Un input transformer pasa el commit de origen como `sourceVersion`, de modo que CodeBuild prueba el código del pull request y no la rama por defecto.

- **A:** Los triggers de CodeCommit no cubren pull requests y solo tienen como destino SNS o Lambda.
- **C:** Los webhooks de CodeBuild son para proveedores como GitHub, GitLab o Bitbucket, no para CodeCommit.
- **D:** Ese evento llega cuando `main` ya ha cambiado, es decir, después del merge.

<https://docs.aws.amazon.com/codecommit/latest/userguide/monitoring-events.html>  
<https://aws.amazon.com/blogs/devops/automated-code-review-on-pull-requests-using-aws-codecommit-and-aws-codebuild/>

## D1A-022: D

El exit code de una tubería es el del último comando, aquí `tee`, que devuelve 0. Con `set -o pipefail` en bash la tubería devuelve el fallo de `npm test`, la fase falla y el pipeline se detiene. El informe solo muestra resultados: no decide el estado del build.

- **A:** Añade un paso manual y no corrige que el build se marque como correcto.
- **B:** Exportar los resultados los conserva, pero no cambia el resultado del build.
- **C:** `on-failure` actúa cuando la fase falla, y aquí la fase termina con éxito.

<https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/test-reporting.html>

## D1A-023: A

Scan on push solo informa; no bloquea el push ni el despliegue. La action `InspectorScan` analiza la imagen y falla cuando el número de vulnerabilidades supera el umbral configurado, así que el stage se detiene antes del despliegue sin escribir código.

- **B:** Enhanced scanning amplía la cobertura, pero ECR no rechaza imágenes por sus hallazgos.
- **C:** Notifica, pero no impide el despliegue.
- **D:** Cumple el objetivo, pero con un script propio que hay que mantener.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-InspectorScan.html>  
<https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html>

## D1A-024: B, D

El test listener dirige tráfico de prueba al task set nuevo mientras producción sigue en el anterior. El hook `AfterAllowTestTraffic` se ejecuta en ese momento; la función prueba la API y comunica `Succeeded` o `Failed` con `PutLifecycleEventHookExecutionStatus`. Con `Failed`, el despliegue falla y se revierte.

- **A:** `ValidateService` solo existe en despliegues a EC2 y on-premises.
- **C:** `AfterAllowTraffic` se ejecuta cuando el tráfico de producción ya llega a la versión nueva.
- **E:** Al terminar la action de CodeDeploy, el tráfico ya se ha movido.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>

## D1A-025: C

Device Farm ejecuta suites de Appium en dispositivos físicos y tiene una action de test nativa en CodePipeline. El device pool define modelos y versiones; si las pruebas fallan, falla la action y la release se detiene.

- **A:** Los emuladores no son dispositivos reales y no reproducen defectos propios de un modelo.
- **B:** Los canaries prueban endpoints web y API, no aplicaciones Android.
- **D:** No se pueden conectar dispositivos físicos propios a instancias de EC2.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-DeviceFarm.html>  
<https://aws.amazon.com/device-farm/faqs/>

## D1A-026: B

`build-fanout` lanza varios builds idénticos y `codebuild-tests-run` reparte los ficheros entre ellos. La estrategia `stability` usa hashing consistente: al añadir ficheros, la asignación existente apenas cambia. Es la recomendada para suites grandes.

- **A:** Obliga a mantener a mano los grupos de pruebas y no garantiza un reparto estable.
- **C:** `equal-distribution` reparte por orden alfabético y puede reasignar ficheros al añadir otros.
- **D:** PARALLEL permite ejecuciones independientes del pipeline; no reparte una suite ni agrega el resultado.

<https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test-splitting.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test-enable.html>

## D1A-027: A

La solución Distributed Load Testing on AWS ejecuta scripts de JMeter en muchas tareas de Fargate, admite varias Regions y se controla por API. Cubre la escala y conserva los scripts sin construir una plataforma propia.

- **B:** Los canaries comprueban disponibilidad y flujos con poca frecuencia; no generan carga de usuarios concurrentes.
- **C:** FIS inyecta fallos; no simula usuarios, y el generador seguiría limitado.
- **D:** Device Farm prueba aplicaciones en dispositivos y no ejecuta JMeter para generar carga.

<https://docs.aws.amazon.com/solutions/latest/distributed-load-testing-on-aws/create-test-scenario.html>  
<https://docs.aws.amazon.com/solutions/latest/distributed-load-testing-on-aws/design-considerations.html>

## D1A-028: B, D

cfn-lint compara la plantilla con el esquema de los recursos y detecta propiedades no válidas. cfn-guard evalúa reglas propias de la empresa escritas como policy as code. Ambos devuelven un exit code distinto de cero al fallar y no crean recursos.

- **A:** Crea recursos y evalúa después del despliegue.
- **C:** Enhanced scanning analiza imágenes de contenedor en ECR, no plantillas.
- **E:** Ejecutar el change set crea o modifica recursos.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-guard.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/best-practices.html>

## D1A-029: D

Una máquina de estados Standard ofrece esperas, ramas paralelas y reintentos declarativos, y puede durar mucho más de 40 minutos. La action de CodePipeline sigue la ejecución y falla si esta falla, con lo que el pipeline se detiene.

- **A:** Lambda tiene un máximo de 15 minutos por invocación y habría que programar la orquestación.
- **B:** Con Express la action termina con éxito en cuanto arranca la ejecución y no espera el resultado, así que un fallo no detendría el pipeline.
- **C:** Se ejecuta fuera del pipeline, que seguiría adelante sin conocer el resultado.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-StepFunctions.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/limits.html>

## D1A-030: A, C, E

El experiment template define el fallo y los targets por tag. La stop condition con una alarma de CloudWatch detiene el experimento en cuanto la tasa de errores supera el umbral. Una action de CodeBuild lo lanza, consulta el estado y traduce `stopped` o `failed` a un exit code distinto de cero, que hace fallar el pipeline.

- **B:** Visual monitoring detecta cambios de aspecto; no inyecta fallos ni mide la tolerancia a la pérdida de instancias.
- **D:** CodePipeline no tiene una action de despliegue de FIS; se integra mediante CodeBuild, Lambda o Step Functions.
- **F:** Un experimento detenido por una stop condition no se puede reanudar.

<https://docs.aws.amazon.com/fis/latest/userguide/what-is.html>  
<https://docs.aws.amazon.com/fis/latest/userguide/stop-conditions.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-valid-providers.html>
