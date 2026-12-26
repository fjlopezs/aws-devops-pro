# Preguntas D1B: respuestas

## D1B-001: C

Los package origin controls deciden si un paquete admite versiones publicadas directamente (publish) y versiones que llegan de upstreams o external connections (upstream). Con publish=ALLOW y upstream=BLOCK, las versiones públicas con el mismo nombre nunca entran en el repositorio, y el resto de paquetes públicos sigue funcionando. Con package groups se puede aplicar a todo el scope.

- **A:** Protege, pero obliga a mantener una lista y una función propia, y los paquetes nuevos tardan en estar disponibles. No es la opción de menor esfuerzo.
- **B:** ReadFromRepository se evalúa sobre el repositorio, no sobre el origen de cada versión, y una política de IAM no sabe si una versión vino de un upstream.
- **D:** Inspector no actúa como filtro de CodeArtifact, y un paquete suplantado puede no tener ningún CVE conocido.

<https://docs.aws.amazon.com/codeartifact/latest/ug/package-origin-controls.html>

## D1B-002: A

Para obtener un token hacen falta dos permisos en la identidad: codeartifact:GetAuthorizationToken y sts:GetServiceBearerToken. El escenario describe correctamente las políticas de domain, repositorio e identidad para CodeArtifact, pero falta el permiso de STS.

- **B:** La acción sts:GetServiceBearerToken no tiene efecto en la domain policy: debe concederse en la identity policy de quien pide el token.
- **C:** CodeArtifact sí emite tokens a principals de otras cuentas si las políticas lo permiten; no hace falta asumir un rol.
- **D:** El token dura 12 horas por defecto, y el fallo se produce al solicitarlo, no al usarlo.

<https://docs.aws.amazon.com/codeartifact/latest/ug/tokens-authentication.html>  
<https://docs.aws.amazon.com/codeartifact/latest/ug/domain-policies.html>

## D1B-003: D

Enhanced scanning usa Amazon Inspector: analiza paquetes del sistema operativo y de los lenguajes, y en modo continuo reevalúa las imágenes cuando aparecen CVE nuevos. Los hallazgos se emiten a EventBridge, desde donde se abren los tickets.

- **A:** Relanzar basic scanning cubriría los CVE nuevos del sistema operativo, pero basic no analiza las librerías de Java ni de Python.
- **B:** Ni la inmutabilidad ni la expiración detectan vulnerabilidades; además se podrían borrar imágenes en uso.
- **C:** La firma acredita origen e integridad, no ausencia de vulnerabilidades.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html>  
<https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning-enhanced.html>

## D1B-004: B, E

En la replicación cross-account, el registro de destino debe autorizar al origen mediante una registry permissions policy con ecr:ReplicateImage y ecr:CreateRepository. Además, la replicación solo actúa sobre lo que se sube después de configurarla: el contenido anterior requiere un nuevo push o el backfill.

- **A:** Permitiría pulls directos, pero no autoriza la replicación, que depende de la registry policy del destino.
- **C:** La replicación de ECR no usa un rol cross-account; el permiso se concede con la registry policy en el destino.
- **D:** ECR crea el repositorio de destino si la registry policy concede ecr:CreateRepository. No es un requisito previo.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/replication.html>

## D1B-005: B

ECR guarda las capas de las imágenes en Amazon S3. Con los endpoints ecr.api y ecr.dkr, la autenticación y el manifiesto funcionan, pero la descarga de capas necesita llegar a S3, que se resuelve con un gateway endpoint asociado a las route tables.

- **A:** En Fargate 1.4.0 el pull no depende del endpoint de ECS, y el síntoma aparece al descargar la imagen.
- **C:** El pull lo hace el task execution role, que ya tiene permisos, y un problema de permisos daría un 403, no un timeout.
- **D:** Las subredes no tienen ruta a internet, por lo que la IP pública no ayudaría, y se incumpliría el requisito de mantenerlas privadas.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html>  
<https://repost.aws/knowledge-center/ecs-pull-container-error>

## D1B-006: A, C, F

Una AMI cifrada solo se comparte si usa una customer managed key. Hacen falta launch permissions, una key policy que autorice a la cuenta consumidora y, como quien lanza es Auto Scaling, un grant para su service-linked role. Que los ingenieros vean la AMI pero el ASG falle con Client.InternalError apunta a los permisos de KMS.

- **B:** Los snapshots de EBS no se exponen en un bucket del cliente, y no hace falta compartirlos por separado para lanzar la AMI.
- **D:** El launch template se crea en la cuenta que lanza; compartirlo no resuelve el acceso a la clave.
- **E:** La clave aws/ebs es propia de cada cuenta y no se puede compartir: con ella la AMI no sería compartible.

<https://repost.aws/knowledge-center/ec2-encrypted-ami-autoscaling-group>  
<https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/sharingamis-explicit.html>

## D1B-007: D

Actualizar un launch template solo afecta a los lanzamientos futuros. Para renovar la flota hay que iniciar un instance refresh, y el evento de cambio de estado de la imagen de Image Builder permite automatizarlo.

- **A:** Las lifecycle policies deprecan, deshabilitan o borran imágenes; no terminan ni sustituyen instancias.
- **B:** Con $Latest o $Default, la versión nueva solo se aplica a los lanzamientos futuros; no sustituye las instancias en ejecución.
- **C:** Patch Manager instala parches en instancias existentes; no aplica una AMI.

<https://docs.aws.amazon.com/imagebuilder/latest/userguide/dist-using-launch-template.html>  
<https://docs.aws.amazon.com/autoscaling/ec2/userguide/asg-instance-refresh.html>

## D1B-008: B

Una code signing configuration con UntrustedArtifactOnDeployment=Enforce rechaza el código sin firma válida de un signing profile permitido. Los layers también deben estar firmados; si no, el despliegue falla.

- **A:** Con Warn, Lambda permite el despliegue y solo registra la métrica. El requisito es que falle.
- **C:** Object Lock evita cambios en ese bucket, pero no impide desplegar otro paquete ni comprueba quién lo produjo.
- **D:** La firma de código de Lambda no se admite en funciones con imagen de contenedor.

<https://docs.aws.amazon.com/lambda/latest/dg/configuration-codesigning.html>  
<https://docs.aws.amazon.com/signer/latest/developerguide/Welcome.html>

## D1B-009: A, D

La clave aws/s3 no admite acceso desde otras cuentas porque su key policy no es editable. Hay que usar una customer managed key, autorizar al rol en la key policy y conceder kms:Decrypt en su identity policy. Los objetos ya existentes deberían volver a cifrarse.

- **B:** La key policy de una clave administrada por AWS no se puede modificar.
- **C:** El versionado no guarda relación con el fallo, que se debe al permiso de descifrado.
- **E:** Con ese ajuste el propietario es la cuenta del bucket, no la de producción, y seguiría faltando el acceso a la clave.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-encryption.html>  
<https://repost.aws/knowledge-center/s3-bucket-access-default-encryption>

## D1B-010: C

Una regla de pull-through cache guarda en ECR las imágenes del registro externo y comprueba si hay cambios como máximo cada 24 horas. Docker Hub exige credenciales en un secreto con el prefijo ecr-pullthroughcache/. Basta cambiar el prefijo de las imágenes.

- **A:** La replicación de ECR funciona entre registros privados de ECR; no admite Docker Hub como origen.
- **B:** Es precisamente un trabajo de sincronización propio que mantener, y seguiría consumiendo la cuota de Docker Hub.
- **D:** La caché local es best effort y por host; los nodos nuevos de EKS seguirían descargando de Docker Hub.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/pull-through-cache.html>

## D1B-011: B

ApplicationStop ejecuta el script de la última revisión desplegada con éxito, no el de la nueva. Corregirlo en la revisión 15 no afecta a este despliegue. Con --ignore-application-stop-failures el despliegue continúa y, a partir de ahí, se usa el script corregido.

- **A:** ApplicationStop se ejecuta antes y con el script de la revisión 14, así que seguiría fallando.
- **C:** Ese ajuste actúa en el evento Install, posterior a ApplicationStop. El despliegue no llega hasta ahí.
- **D:** Redesplegar la 14 también ejecuta su script ApplicationStop defectuoso, y tampoco cambia el que correrá después.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html>

## D1B-012: C

AfterAllowTestTraffic se ejecuta cuando el test listener ya dirige tráfico al task set nuevo y antes de mover producción. La función informa del resultado con PutLifecycleEventHookExecutionStatus; si es Failed, el despliegue falla y se puede revertir.

- **A:** En AfterInstall el task set nuevo existe, pero el test listener aún no le envía tráfico.
- **B:** ValidateService es un hook de EC2/On-Premises. En ECS los hooks son funciones Lambda.
- **D:** AfterAllowTraffic se ejecuta cuando el tráfico de producción ya se ha movido.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-ecs.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>

## D1B-013: A

CodeDeploy expone a los scripts variables como DEPLOYMENT_GROUP_NAME, APPLICATION_NAME o LIFECYCLE_EVENT. Un único script puede ajustar la configuración según el grupo, manteniendo un solo artefacto.

- **B:** Rompe el requisito de promover la misma revisión en todos los entornos.
- **C:** Las deployment configurations definen el ritmo y los hosts sanos mínimos; no pasan parámetros a la aplicación.
- **D:** Todos los scripts listados se ejecutan en todas las instancias, así que harían falta condiciones adicionales en cada uno.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>

## D1B-014: D

El mínimo de hosts sanos en porcentaje se redondea hacia arriba: el 95 % de 10 son 9,5, es decir, 10. Al no poder retirar ninguna instancia sin incumplir el mínimo, el despliegue falla. Un 90 % o HOST_COUNT=9 permitiría ir de una en una.

- **A:** Los porcentajes se redondean hacia arriba, y un mínimo de 9 sobre 10 es válido: despliega una instancia cada vez.
- **B:** FLEET_PERCENT se admite con cualquier selección de instancias EC2/On-Premises.
- **C:** El load balancer es opcional en in-place. La salud de los hosts la determina CodeDeploy según el último despliegue.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/instances-health.html>

## D1B-015: B

Las instancias lanzadas durante un despliegue reciben la última revisión desplegada con éxito, es decir, la anterior. Con UPDATE, que es el valor por defecto, CodeDeploy inicia después un despliegue de seguimiento que las actualiza. El script lo había cambiado a IGNORE.

- **A:** Asociar un ASG a varios deployment groups genera despliegues que compiten entre sí y es una práctica desaconsejada.
- **C:** Impediría escalar durante el despliegue, y el enunciado exige no desactivar el escalado.
- **D:** Acorta la ventana, pero deja la flota sin capacidad y no actualiza las instancias lanzadas durante el despliegue.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-auto-scaling.html>

## D1B-016: A

Rolling with additional batch lanza un lote extra antes de retirar instancias, de modo que se conserva la capacidad completa pagando solo ese lote. Su inconveniente, un rollback lento, no es un problema en este escenario.

- **B:** Mantiene la capacidad, pero llega a duplicar las 20 instancias. Es más caro de lo necesario.
- **C:** No tiene coste extra, pero reduce la capacidad en un lote durante el despliegue.
- **D:** Crea un conjunto completo de instancias nuevas en un ASG temporal, con un coste superior al de un solo lote.

<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.deploy-existing-version.html>  
<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html>

## D1B-017: A, C, E

Cambiar de rama mayor requiere blue/green: un entorno nuevo y un swap de URL. Para que ambos compartan los datos, la base de datos debe estar desacoplada y con deletion policy Retain. El entorno antiguo se conserva hasta que expire el TTL, lo que además permite deshacer el swap.

- **B:** Las managed updates solo aplican versiones minor y patch de la misma rama; no cambian de rama.
- **D:** Immutable sustituye instancias al desplegar una versión, pero no cambia la rama de la plataforma ni crea un entorno al que volver.
- **F:** Provoca downtime, puede perder las escrituras posteriores al snapshot y elimina la vía de vuelta.

<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.CNAMESwap.html>  
<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.managing.db.html>  
<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/environment-platform-update-managed.html>

## D1B-018: B, D

El circuit breaker detecta tareas que no llegan a arrancar o a estar sanas, como en el primer incidente. Las CloudWatch alarms del deployment detectan problemas de la aplicación cuando las tareas están sanas, como en el segundo. Ambos se pueden combinar con rollback.

- **A:** Conserva capacidad durante el despliegue, pero no detecta fallos ni revierte.
- **C:** Solo retrasa la evaluación de los health checks; alargaría la detección.
- **E:** Ajusta el número de tareas a la carga; no interviene en despliegues defectuosos.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html>  
<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-alarm-failure.html>

## D1B-019: C

DeploymentPreference hace que SAM cree los recursos de CodeDeploy y desplace el alias. Canary10Percent10Minutes mueve un 10 %, espera 10 minutos y mueve el resto; si la alarma se activa, CodeDeploy devuelve el tráfico a la versión anterior.

- **A:** Linear añade un 10 % cada 10 minutos: no pasa al 100 % tras el primer intervalo.
- **B:** La reserved concurrency se aplica a la función y limita ejecuciones; no reparte tráfico entre versiones.
- **D:** Funcionaría, pero es código y orquestación propios para algo que SAM ofrece de forma declarativa.

<https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/automating-updates-to-serverless-apps.html>  
<https://docs.aws.amazon.com/lambda/latest/dg/configuring-alias-routing.html>

## D1B-020: B, C

CodeDeploy no usa el valor de retorno del hook: espera una llamada a PutLifecycleEventHookExecutionStatus con el deploymentId y el lifecycleEventHookExecutionId. Sin ella, en una hora da el despliegue por fallido. El rol de la función necesita permiso para esa acción.

- **A:** La función termina en 4 segundos; el timeout no es el problema.
- **D:** Ese es el contrato de los lifecycle hooks nativos de ECS. CodeDeploy no interpreta el valor devuelto.
- **E:** AfterAllowTraffic también espera la notificación, y además validaría cuando el tráfico ya se ha movido.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>

## D1B-021: D

Dentro de un tag group basta con que la instancia tenga cualquiera de los tags. Con varios tag groups, la instancia debe coincidir con al menos un tag de cada uno. Separarlos en dos grupos exige Environment=Production y Role=Web a la vez.

- **A:** Cada grupo seguiría seleccionando instancias de más: todas las de producción y todos los servidores web.
- **B:** KEY_AND_VALUE precisa cada filtro, pero dentro de un mismo grupo los tags se siguen combinando con OR.
- **C:** El orden de los tags dentro de un grupo no tiene efecto en la selección.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/instances-tagging.html>

## D1B-022: A

El rollback de un instance refresh necesita saber exactamente a qué configuración volver. Por eso exige una desired configuration y versiones numeradas del launch template: no admite $Latest, $Default ni AMI resueltas con SSM.

- **B:** Una AMI resuelta desde un parámetro de SSM tampoco es compatible con el rollback del instance refresh.
- **C:** $Default es también un alias móvil; el rollback exige una versión concreta.
- **D:** Controla la capacidad durante la sustitución; no aporta una configuración a la que volver.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-rollback.html>

## D1B-023: B

El mínimo se redondea hacia arriba (75 % de 2 son 1,5, es decir, 2) y el máximo es 2. ECS no puede parar ninguna tarea ni lanzar otra, así que se queda bloqueado. Con un máximo del 200 % lanza dos nuevas antes de retirar las antiguas y nunca baja de dos.

- **A:** Desbloquea el despliegue, pero permite bajar a una tarea y el enunciado exige mantener dos.
- **C:** Marcaría fallos de tareas nuevas, pero aquí no se llega a lanzar ninguna: la causa son los porcentajes.
- **D:** No falta capacidad en Fargate; es la configuración la que impide lanzar tareas.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-ecs.html>

## D1B-024: D

Con una réplica y minAvailable igual a 1, ningún desalojo voluntario cumple el PDB y el drenaje supera los 15 minutos. Con dos o más réplicas, una se puede reubicar mientras la otra atiende, de modo que se respeta el PDB y no hay interrupción.

- **A:** Con force el nodo se drena aunque se incumpla el PDB, por lo que el único pod se interrumpiría.
- **B:** Actualizar más nodos a la vez no permite desalojar un pod que el PDB protege.
- **C:** Permite el desalojo, pero con una sola réplica el servicio se interrumpe.

<https://docs.aws.amazon.com/eks/latest/userguide/managed-node-update-behavior.html>

## D1B-025: C

AppConfig separa el despliegue del código de la activación. Ofrece feature flags, validators, deployment strategies graduales con bake time y rollback automático cuando salta una alarma asociada al environment.

- **A:** Cambia el valor para todos a la vez: no ofrece despliegue gradual ni rollback por alarmas.
- **B:** Requiere un despliegue de código en el momento de la activación, lo que está prohibido.
- **D:** Cambiar una variable de entorno es un despliegue de la función, y afecta a todas las invocaciones de una vez.

<https://docs.aws.amazon.com/appconfig/latest/userguide/deploying-feature-flags.html>  
<https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-creating-deployment-strategy.html>

## D1B-026: A

container_commands se ejecuta después de extraer el código y antes de desplegarlo. Con leader_only: true, Elastic Beanstalk elige una sola instancia para ejecutar el comando, lo que evita migraciones simultáneas.

- **B:** leader_only solo existe en container_commands. Además, commands se ejecuta antes de extraer la aplicación.
- **C:** El hook se ejecuta en todas las instancias, por lo que se repetiría el conflicto.
- **D:** Las instancias nuevas seguirían ejecutando el comando cada una; el problema persiste.

<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/customize-containers-ec2.html>  
<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/platforms-linux-extend.hooks.html>

## D1B-027: B, C, F

Para flotas on-premises sin claves permanentes se registra cada servidor con un IAM session ARN y credenciales temporales de STS renovadas. Se instala el agente, se etiquetan las instancias en CodeDeploy y se seleccionan por tags en un deployment group in-place.

- **A:** El registro con IAM users usa claves de acceso de larga duración, que el equipo de seguridad prohíbe.
- **D:** El agente hace polling saliente; no se necesita ninguna regla de entrada.
- **E:** El blue/green de CodeDeploy no admite instancias on-premises.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/on-premises-instances-register.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/welcome.html>

## D1B-028: D

La alarma y el rollback son dos ajustes distintos. Con la alarma sola, CodeDeploy detiene el despliegue. Al activar el rollback por alarma (DEPLOYMENT_STOP_ON_ALARM), crea un despliegue nuevo con la última revisión correcta.

- **A:** Ese ajuste cubre el caso en que CodeDeploy no puede consultar la alarma; no revierte nada.
- **B:** El trigger notifica la parada, pero no redespliega la revisión anterior.
- **C:** Reduce el número de instancias afectadas, pero no restaura las que ya se actualizaron.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployments-rollback-and-redeploy.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-configure-advanced-options.html>

## D1B-029: A, D, E

Sin internet, el agente necesita los endpoints codedeploy y codedeploy-commands-secure, con enable_auth_policy activado para que funcione con endpoints de VPC. La revisión se descarga de S3, lo que resuelve el gateway endpoint.

- **B:** El agente obtiene los comandos haciendo polling a CodeDeploy, no a través de SNS.
- **C:** La comunicación la inicia el agente en salida; no hacen falta reglas de entrada.
- **F:** Sin salida a internet, las instancias no podrían llegar a GitHub.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/vpc-endpoints.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-agent-configuration.html>

## D1B-030: B

Con WillReplace: true, CloudFormation crea un ASG nuevo y conserva el antiguo hasta terminar. La CreationPolicy indica cuántas señales y cuánto tiempo esperar; si no llegan, borra el grupo nuevo y el original sigue intacto.

- **A:** Sustituye instancias por lotes dentro del mismo grupo y termina las antiguas antes de lanzar las nuevas.
- **C:** Esa policy evita que CloudFormation pise tamaños cambiados por acciones programadas; no sustituye instancias.
- **D:** DeletionPolicy y stack policy protegen recursos; no crean un grupo nuevo ni esperan señales.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatepolicy.html>

## D1B-031: A, C

CodeDeploy con ECS solo admite ECSAllAtOnce cuando el balanceador es un NLB, así que canary exige un ALB. Como 5 % durante 20 minutos no existe entre las configuraciones predefinidas, hay que crear una personalizada de tipo TimeBasedCanary.

- **B:** Desplaza un 10 % y espera 15 minutos; no cumple ni el porcentaje ni el tiempo.
- **D:** El agente solo se usa en EC2/On-Premises. En ECS, CodeDeploy opera sobre task sets y listeners.
- **E:** El test listener sirve para probar antes del cambio; no reparte tráfico de producción.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-configurations.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-steps-ecs.html>

## D1B-032: C

En AllowTraffic, CodeDeploy registra la instancia en el target group y espera a que esté sana. No interviene ningún script, por eso no hay errores en los logs. Si la versión nueva cambió las rutas, es probable que la ruta del health check ya no devuelva el código esperado.

- **A:** Un problema de permisos con S3 fallaría en DownloadBundle, mucho antes, y dejaría rastro en el log.
- **B:** Los eventos con scripts han terminado bien; AllowTraffic no ejecuta scripts del usuario.
- **D:** El deregistration delay influye en BlockTraffic, al retirar la instancia, no al registrarla.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-elastic-load-balancing.html>

## D1B-033: A

El canary de API Gateway se configura en el stage: envía un porcentaje de las peticiones al deployment nuevo, con logs y métricas propios. Desactivarlo devuelve todo el tráfico al deployment actual, sin cambiar la URL.

- **B:** El alias reparte versiones de la función, y lo que cambia aquí es la definición de la API.
- **C:** Obliga a parte de los clientes a cambiar de URL, lo que está prohibido.
- **D:** Añade otra API y el retorno depende de la caché de DNS, así que no es inmediato.

<https://docs.aws.amazon.com/apigateway/latest/developerguide/canary-release.html>

## D1B-034: D

Un pause hook detiene el despliegue hasta una llamada a ContinueServiceDeployment, con un timeout y una acción por defecto. En POST_TEST_TRAFFIC_SHIFT la versión nueva ya recibe el tráfico de prueba y producción aún no se ha movido, que es el momento adecuado para la aprobación.

- **A:** Es viable, pero exige escribir y mantener la función y el registro de aprobaciones.
- **B:** El bake time empieza cuando el tráfico de producción ya se ha movido, por lo que la revisión llegaría tarde.
- **C:** Los pause hooks no se admiten en esa fase, y CONTINUE haría avanzar el despliegue en lugar de revertirlo.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-lifecycle-hooks.html>  
<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/blue-green-deployment-how-it-works.html>

## D1B-035: B, E

La alarma necesita 15 minutos de datos y el canary dura 5, así que no puede activarse a tiempo. Hay que acercar ambos valores: periodos de 1 minuto con menos evaluaciones, y un intervalo de canary más largo que deje margen para detectar y revertir.

- **A:** Con miles de peticiones por minuto no faltan datos; el problema es el tiempo de evaluación.
- **C:** Expondría a todos los usuarios desde el inicio y eliminaría la fase canary.
- **D:** La concurrencia no influye en la rapidez con que se activa la alarma.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-configurations.html>  
<https://docs.aws.amazon.com/codedeploy/latest/userguide/deployment-groups-configure-advanced-options.html>
