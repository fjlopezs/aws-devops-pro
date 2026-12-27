# simulacro-2: respuestas

## S2-001: B

Con el embedded metric format (EMF) la función escribe JSON en el log, sin llamadas síncronas a la API, y CloudWatch extrae las métricas de forma asíncrona. Solo los campos declarados como dimensiones generan métricas; el resto, como la customer ID, quedan como propiedades consultables con Logs Insights. Así se separan las alarmas, de baja cardinalidad, del diagnóstico, de alta cardinalidad.

- **A:** Evita la llamada síncrona, pero la customer ID como dimensión vuelve a crear decenas de miles de métricas.
- **C:** Cada combinación de dimensiones es una métrica facturable, así que la customer ID como dimensión reproduce el mismo coste.
- **D:** El metadata de X-Ray no se indexa para filter expressions; para eso están las annotations. Además, trazar todas las peticiones añade coste y no crea las métricas pedidas.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Embedded_Metric_Format.html>  
<https://repost.aws/knowledge-center/optimize-cloudwatch-custom-metrics>  
<https://docs.aws.amazon.com/xray/latest/devguide/xray-api-segmentdocuments.html>

## S2-002: D

State Manager mantiene el estado deseado: la association aplica el documento según la programación y registra su compliance. Al usar tags como target con un documento Command, los nodos nuevos que lleven el tag reciben la configuración de inmediato y después según la programación. Los servidores on-premises pasan a ser managed nodes mediante una hybrid activation. En los Auto Scaling groups el tag se propaga a las instancias.

- **A:** La aplicación inmediata y automática a los nodos nuevos por tag vale para documentos Command o Policy, no para associations que usan runbooks de Automation.
- **B:** La imagen solo fija el estado inicial, y la regla informa sin corregir el archivo dentro de los 30 minutos.
- **C:** La lista de IDs no incluye los servidores nuevos ni los que lanza Auto Scaling, y Run Command no aporta el estado de compliance de una association.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-state-manager-targets-and-rate-controls.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/hybrid-activation-managed-nodes.html>

## S2-003: C, D

El pico es predecible, así que una scheduled action prepara provisioned concurrency antes de las 09:00 y la retira después, sin pagarla todo el día. RDS Proxy mantiene un pool de conexiones y las comparte entre muchas invocaciones, con lo que el número de conexiones a Aurora deja de crecer con la concurrencia de Lambda.

- **A:** La provisioned concurrency se aplica a una versión o a un alias, no a $LATEST. Además, target tracking reacciona tarde ante un salto de 50 veces en un minuto.
- **B:** La reserved concurrency garantiza y limita la concurrencia, pero no mantiene entornos inicializados, por lo que no evita cold starts.
- **E:** Cada conexión consume memoria de la instancia. Elevar el límite sin más capacidad puede degradar la base de datos, y no se reutilizan conexiones.

<https://docs.aws.amazon.com/lambda/latest/dg/provisioned-concurrency.html>  
<https://docs.aws.amazon.com/autoscaling/application/userguide/services-that-can-integrate-lambda.html>  
<https://aws.amazon.com/blogs/compute/using-amazon-rds-proxy-with-aws-lambda/>

## S2-004: B

Redrive reanuda una ejecución Standard fallida, abortada o expirada desde el estado que no terminó, con la misma entrada y conservando los resultados de los estados correctos. Está disponible durante 14 días desde el final de la ejecución. Usa la misma definición que el intento original; por eso sirve cuando la causa es externa, como un permiso, y no cuando hay que corregir la definición.

- **A:** El tipo no se puede cambiar en una state machine existente, los Express duran 5 minutos como máximo y se repetiría todo.
- **C:** No hace falta cambiar nada, y el redrive usa la definición original de la ejecución, por lo que el Retry nuevo no se aplicaría.
- **D:** Una ejecución nueva empieza por el primer estado y repetiría 7 horas de trabajo. Además, el nombre de una ejecución Standard ya cerrada no se puede reutilizar durante 90 días.

<https://docs.aws.amazon.com/step-functions/latest/dg/redrive-executions.html>  
<https://aws.amazon.com/blogs/compute/introducing-aws-step-functions-redrive-a-new-way-to-restart-workflows/>

## S2-005: D

El acceso cross-account a un secreto exige permiso en tres sitios: la resource policy del secreto, la key policy de una customer managed key y la IAM policy del role que llama. En el buildspec, env/secrets-manager admite el nombre solo si el secreto está en la misma cuenta; si está en otra, hay que indicar el ARN. Al no fijar version-stage, CodeBuild obtiene AWSCURRENT, es decir, el valor vigente tras cada rotación.

- **A:** Secrets Manager comparte secretos entre cuentas mediante resource policies, no mediante AWS RAM. Además, por nombre solo se resuelven secretos de la propia cuenta.
- **B:** La AWS managed key aws/secretsmanager no puede autorizar a principals de otra cuenta, y un secreto de otra cuenta se referencia con el ARN completo, no con el nombre.
- **C:** Crea 25 copias del secreto, algo que el requisito prohíbe, y abre una ventana en la que la copia está desactualizada tras cada rotación.

<https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html>  
<https://aws.amazon.com/blogs/security/announcing-ascp-integration-with-pod-identity-enhanced-security-for-secrets-management-in-amazon-eks/>

## S2-006: B, E

Los custom domains Regional pueden repetirse en varias Regions con el mismo nombre, cada uno con su certificado de ACM en esa Region. Route 53 resuelve por latencia hacia el nombre regional de cada uno. Para conmutar cuando fallan las dependencias hace falta un health check propio, por ejemplo contra una ruta que haga un deep ping o basado en una alarma de CloudWatch, porque Evaluate Target Health solo refleja la disponibilidad del servicio.

- **A:** Un custom domain edge-optimized usa una distribución de CloudFront hacia una sola Region y no permite activo-activo con Route 53.
- **C:** Evaluate Target Health solo detecta que API Gateway no está disponible en la Region, no que fallen las dependencias del backend.
- **D:** API Gateway no es un tipo de endpoint admitido por Global Accelerator, que acepta ALB, NLB, instancias EC2 y direcciones Elastic IP.

<https://docs.aws.amazon.com/apigateway/latest/developerguide/dns-failover.html>  
<https://aws.amazon.com/blogs/compute/building-a-multi-region-serverless-application-with-amazon-api-gateway-and-aws-lambda/>  
<https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoints.html>

## S2-007: C

El campo Credentials de un estado Task permite que Step Functions asuma un role de otra cuenta en esa llamada, y el ARN puede venir de la entrada de cada iteración. Las integraciones con el AWS SDK llaman a Amazon EC2 sin código, y Distributed Map ejecuta cada cuenta como una child execution con su propio historial y sus reintentos. Limitación: las integraciones de SDK entre Regions no están disponibles, por lo que el workflow debe ejecutarse en la Region de los recursos.

- **A:** Multiplica por 400 los recursos que hay que mantener y reparte los resultados entre cuentas, sin visibilidad central.
- **B:** Los volúmenes de EBS no admiten resource-based policies. El acceso entre cuentas debe hacerse asumiendo un role en la cuenta destino.
- **D:** Una sola invocación está limitada a 15 minutos, no da visibilidad por cuenta y exige programar reintentos y paralelismo.

<https://docs.aws.amazon.com/step-functions/latest/dg/concepts-access-cross-acct-resources.html>  
<https://aws.amazon.com/blogs/compute/introducing-cross-account-access-capabilities-for-aws-step-functions/>

## S2-008: B

Las resource control policies (RCP) fijan el máximo de permisos sobre los recursos de las cuentas miembro, sea quien sea el que llama, y por eso cubren a principals externos. El patrón es un Deny con StringNotEqualsIfExists sobre aws:PrincipalOrgID y BoolIfExists aws:PrincipalIsAWSService en false para no romper los servicios. Ni las RCP ni las SCP afectan a la cuenta de administración, así que allí hay que controlar los buckets de otra forma.

- **A:** Las SCP solo limitan a los principals de las cuentas miembro. Un principal externo al que una bucket policy da acceso no está sujeto a la SCP de la empresa.
- **C:** Detecta los accesos externos y avisa, pero no los impide.
- **D:** Block Public Access bloquea el acceso público, pero no un acceso concedido a cuentas externas concretas, que no se considera público.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html>  
<https://aws.amazon.com/blogs/security/establishing-a-data-perimeter-on-aws-allow-only-trusted-identities-to-access-company-data/>

## S2-009: A, E

Los organization conformance packs despliegan reglas y remediaciones en todas las cuentas miembro desde la cuenta de administración o un delegated administrator (servicio config-multiaccountsetup.amazonaws.com). Los miembros no pueden modificarlos y las cuentas nuevas los reciben automáticamente. La remediación ejecuta un documento de SSM Automation en la cuenta del recurso, y el role que asume debe existir allí; por eso se despliega con StackSets.

- **B:** Con permisos self-managed las cuentas nuevas no se incorporan solas, y los administradores de cada cuenta podrían modificar la regla.
- **C:** El logging se configura con una llamada posterior (PutBucketLogging), no en CreateBucket, y una SCP no detecta ni corrige buckets existentes.
- **D:** Un aggregator solo ofrece una vista de lectura de la configuración y la compliance; no despliega reglas ni ejecuta remediaciones.

<https://docs.aws.amazon.com/config/latest/developerguide/conformance-pack-organization-apis.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/remediation.html>  
<https://aws.amazon.com/config/faqs/>

## S2-010: A

El lifecycle hook autoscaling:EC2_INSTANCE_TERMINATING deja la instancia en Terminating:Wait durante el heartbeat timeout (una hora por defecto). EventBridge recibe el evento y lanza el runbook, que recoge los datos y llama a CompleteLifecycleAction para que la terminación continúe sin esperar al timeout. Si el hook expira o se abandona, por defecto la instancia termina igualmente.

- **B:** Ese evento se emite cuando la instancia ya ha terminado, así que no queda nada de donde recoger los datos.
- **C:** El user data se ejecuta en el arranque. El grace period solo retrasa los health checks tras el lanzamiento, y el apagado no espera 10 minutos.
- **D:** La scale-in protection no evita la sustitución de instancias que fallan el health check, que es el caso principal.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks.html>

## S2-011: D

Las claves multi-Region relacionadas comparten el key ID y el material, así que un dato cifrado en una Region se descifra en la otra con la réplica local, sin volver a cifrar ni hacer llamadas entre Regions. Es el patrón recomendado para cifrado en el cliente con DynamoDB global tables. Cada clave se administra por separado: key policy, alias, grants y estado. Una clave de una sola Region no se puede convertir después en multi-Region.

- **A:** Un alias igual no hace que las claves compartan material: lo cifrado con la clave de us-east-1 no se puede descifrar con la de ap-southeast-1.
- **B:** Cada descifrado en ap-southeast-1 sería una llamada a KMS en us-east-1, y dejaría de funcionar si esa Region no está disponible.
- **C:** El cifrado en reposo de la tabla no protege los campos frente a quien puede leerla, que es lo que aporta el cifrado del lado del cliente.

<https://docs.aws.amazon.com/kms/latest/developerguide/multi-region-keys-overview.html>  
<https://aws.amazon.com/blogs/security/encrypt-global-data-client-side-with-aws-kms-multi-region-keys/>

## S2-012: A, B

El modern bootstrap crea en cada entorno los roles de deploy, publishing y CloudFormation execution. La opción --trust indica qué cuentas pueden asumirlos, reemplaza la lista anterior y obliga a indicar --cloudformation-execution-policies, que es donde se sustituye AdministratorAccess por una policy acotada. Por otra parte, los despliegues entre cuentas con CodePipeline requieren artefactos cifrados con una customer managed key, que es lo que activa crossAccountKeys.

- **C:** Al actualizar el bootstrap hay que indicar todas las cuentas de confianza. Las que no se incluyen se eliminan, así que la cuenta sandbox perdería el acceso.
- **D:** La confianza va en sentido contrario: son las cuentas destino las que deben confiar en la cuenta que despliega.
- **E:** CodePipeline exige una customer managed key para compartir artefactos entre cuentas; con el valor por defecto el despliegue cross-account no funciona.

<https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping-customizing.html>  
<https://aws.amazon.com/blogs/developer/cdk-pipelines-continuous-delivery-for-aws-cdk-applications/>

## S2-013: B

El enhanced scanning de ECR usa Amazon Inspector, analiza paquetes del sistema operativo y de lenguajes de programación, y en modo continuo vuelve a evaluar las imágenes cuando se publica un CVE nuevo. Con un delegated administrator se activa en todas las cuentas y en las que se incorporen. Inspector emite cada hallazgo a EventBridge, lo que permite avisar o remediar. Detalle: al activarlo por primera vez solo reconoce imágenes subidas en los últimos 7 días (antes, 14); las más antiguas hay que volver a subirlas. Estado actual: la re-scan duration por defecto es de 7 días para activaciones desde el 15 de octubre de 2026 (antes, 14); una imagen se sigue analizando mientras esté en uso o se haya subido dentro de ese plazo.

- **A:** El basic scanning cubre paquetes del sistema operativo, no de lenguajes, y el resultado refleja lo que se sabía en el momento del push.
- **C:** Runtime Monitoring detecta comportamiento malicioso en ejecución, no la presencia de CVE en los paquetes de una imagen.
- **D:** Comprueba la configuración del repositorio, no las vulnerabilidades de las imágenes.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning-enhanced.html>  
<https://aws.amazon.com/blogs/containers/container-scanning-updates-in-amazon-ecr-private-registries-using-amazon-inspector/>  
<https://docs.aws.amazon.com/inspector/latest/user/scanning_resources_configure_duration_setting_ecr.html>

## S2-014: C, D

Desde la platform version 1.4.0, Fargate necesita ecr.api (autenticación), ecr.dkr (registro) y el gateway endpoint de S3 (capas). Si la tarea usa secretos y awslogs, también secretsmanager y logs, porque todo el tráfico sale por la ENI de la tarea. Los security groups de los interface endpoints deben admitir el puerto 443 desde las tareas. El timeout distingue un fallo de red de uno de permisos, que daría AccessDenied.

- **A:** Los permisos ya son correctos y corresponden al execution role, no al task role. Un i/o timeout indica un problema de red, no de autorización.
- **B:** El gateway endpoint de S3 es el que ECR necesita para descargar las capas y ya funciona; la URI de la imagen no se cambia.
- **E:** Una IP pública no sirve de nada en subnets sin ruta a un internet gateway.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html>  
<https://repost.aws/knowledge-center/ecs-unable-to-pull-secrets>  
<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/resource-initialization-error.html>

## S2-015: D

CloudTrail guarda los objetos con una ruta que incluye la cuenta, la Region y la fecha, de modo que particionar por esos valores hace que Athena lea solo los prefijos necesarios. Con partition projection los valores y las ubicaciones se calculan a partir de las propiedades de la tabla, sin crawlers ni ALTER TABLE ADD PARTITION. Para las cuentas puede usarse el tipo injected, que toma el valor de la cláusula WHERE.

- **A:** El límite cancela las consultas grandes en vez de hacerlas eficientes, y LIMIT no reduce de forma fiable los datos leídos.
- **B:** Un filtro sobre columnas que no son particiones se aplica después de leer los archivos, así que Athena sigue escaneando todo el bucket.
- **C:** Reduce los datos leídos, pero hay que operar y pagar el crawler, los datos del día no aparecen hasta la siguiente ejecución y el catálogo acumula muchísimas particiones.

<https://repost.aws/knowledge-center/athena-cloudtrail-data-timeout>  
<https://aws.amazon.com/blogs/mt/optimize-querying-aws-cloudtrail-logs-with-partitioning-in-amazon-athena/>  
<https://docs.aws.amazon.com/athena/latest/ug/cloudtrail-logs.html>

## S2-016: D

El muestreo de X-Ray es parent-based: decide el servicio raíz, y los demás heredan la decisión. Por eso las reglas deben cubrir el frontend, con una regla para /checkout al 100% y otra para /health al 1%. Las reglas definidas en el servicio se cambian sin redesplegar y X-Ray reparte el reservoir entre todas las instancias. Las reglas se evalúan por orden ascendente de prioridad.

- **A:** La decisión de muestreo la toma el primer servicio de la traza, y los servicios posteriores la respetan. Las reglas de payments y orders no llegarían a aplicarse.
- **B:** Los groups filtran trazas ya registradas y generan métricas; no controlan qué peticiones se muestrean.
- **C:** Con reglas locales cada cambio requiere un despliegue nuevo, y cada tarea aplica su propio reservoir, lo que altera el porcentaje global.

<https://docs.aws.amazon.com/xray/latest/devguide/xray-console-sampling.html>  
<https://docs.aws.amazon.com/xray/latest/devguide/xray-concepts.html>

## S2-017: C, E

Por defecto MaximumRetryAttempts y MaximumRecordAgeInSeconds valen -1 (infinito), así que un registro defectuoso bloquea el shard hasta que caduca. Limitar los reintentos y dividir el lote en dos tras cada error aísla el registro malo y deja procesar los válidos. El on-failure destination de la event source mapping guarda los metadatos del lote descartado (shard, números de secuencia), que permiten leer los registros mientras sigan en el stream.

- **A:** Más shards reparten las claves nuevas, pero no desbloquean el shard afectado, y ampliar la retención alarga el tiempo de bloqueo.
- **B:** La DLQ de la función solo se usa en invocaciones asíncronas; una event source mapping de Kinesis invoca de forma síncrona.
- **D:** Aumenta la concurrencia por shard, pero las claves de partición del lote bloqueado seguirían paradas, con reintentos indefinidos.

<https://docs.aws.amazon.com/lambda/latest/dg/services-kinesis-parameters.html>  
<https://aws.amazon.com/blogs/compute/new-aws-lambda-controls-for-stream-processing-and-asynchronous-invocations/>

## S2-018: B

Una pipeline usa artifactStore o artifactStores, nunca ambos. Cuando hay acciones cross-Region hay que usar artifactStores, con una entrada para la Region de la pipeline y otra para cada Region con acciones. Las claves KMS son regionales, de modo que cada entrada referencia una clave de su Region. CodePipeline copia entonces los artefactos al store de cada Region.

- **A:** El artifact store se define con buckets por Region; un Multi-Region Access Point no sustituye el mapa por Region que exigen las acciones cross-Region.
- **C:** CodePipeline no utiliza réplicas creadas por S3. Con acciones cross-Region es obligatorio usar ArtifactStores, y es el propio servicio quien copia los artefactos.
- **D:** Cada acción cross-Region necesita un bucket en su propia Region. Una clave multi-Region no convierte el bucket de us-east-1 en un store regional.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-codepipeline-pipeline-artifactstoremap.html>  
<https://aws.amazon.com/blogs/devops/using-aws-codepipeline-to-perform-multi-region-deployments/>

## S2-019: B, D

Un permission set puede referenciar una customer managed policy solo por nombre y ruta. Al asignarlo, IAM Identity Center crea el role en la cuenta y le adjunta la policy local que coincide, cuyo contenido puede variar entre cuentas. Por eso la policy debe existir antes de la asignación. StackSets con automatic deployment la crea también en las cuentas nuevas de la OU, con los ARN propios de cada una.

- **A:** IAM Identity Center no crea ni copia customer managed policies: si la policy no existe en la cuenta, la asignación falla.
- **C:** Los roles AWSReservedSSO están protegidos y no se pueden modificar desde la cuenta; los cambios se hacen en el permission set.
- **E:** Una SCP limita a todos los principals de la cuenta, no solo a DataOps, y no concede permisos. Es un uso incorrecto y muy difícil de mantener.

<https://docs.aws.amazon.com/singlesignon/latest/userguide/howtocmp.html>  
<https://aws.amazon.com/blogs/security/how-to-use-customer-managed-policies-in-aws-single-sign-on-for-advanced-use-cases/>  
<https://repost.aws/knowledge-center/identity-center-aws-reserved-sso>

## S2-020: A, D

Hay dos desajustes entre Kubernetes y el ALB. Al arrancar, un pod Ready puede no estar aún healthy en el target group mientras Kubernetes ya elimina el antiguo; la pod readiness gate hace que Ready dependa del estado del target. Al terminar, el pod sale antes de que el ALB deje de enviarle tráfico; un preStop con espera y un terminationGracePeriodSeconds suficiente permiten drenar las conexiones.

- **B:** Añade un salto y no coordina el ciclo de vida del pod con el balanceador: un pod que sale al recibir SIGTERM seguiría cortando peticiones.
- **C:** Corta antes las conexiones en curso y no elimina el tiempo de propagación de la baja, por lo que puede aumentar los errores.
- **E:** Acelera la retirada de pods que aún reciben tráfico y reduce la capacidad durante el cambio, lo que empeora el síntoma.

<https://docs.aws.amazon.com/eks/latest/best-practices/load-balancing.html>  
<https://aws.amazon.com/blogs/containers/how-to-rapidly-scale-your-application-with-alb-on-eks-without-losing-traffic/>

## S2-021: D

Con la organizational view activada, la cuenta de administración o un delegated administrator recibe en EventBridge un único feed con los eventos de AWS Health de todas las cuentas. Una sola regla con source aws.health lanza la función que crea los tickets. El delegated administrator evita trabajar en la cuenta de administración, y las cuentas nuevas quedan incluidas.

- **A:** Es polling con código y roles propios, y la Health API requiere un plan de soporte que la admita en cada cuenta.
- **B:** Trusted Advisor evalúa buenas prácticas de coste, seguridad y rendimiento; no comunica retiradas de instancias ni mantenimientos programados.
- **C:** Funciona, pero exige mantener reglas en cientos de combinaciones de cuenta y Region, y la vista organizativa lo hace de forma nativa.

<https://docs.aws.amazon.com/health/latest/ug/aggregating-health-events.html>  
<https://docs.aws.amazon.com/health/latest/ug/aggregate-events.html>

## S2-022: C

build-fanout crea N builds idénticos y codebuild-tests-run reparte entre ellos los archivos encontrados con el patrón de búsqueda, según la sharding strategy. Los archivos nuevos entran solos, cada entorno sigue ejecutando en serie y, con 5 shards o más, 80 minutos bajan a unos 16 más el arranque. Los reportes se generan por separado para cada build del fanout.

- **A:** Un build-matrix multiplica builds por los valores declarados, así que habría que mantener la lista de directorios, algo que el equipo no quiere.
- **B:** Los tests deben ejecutarse en serie dentro de un entorno porque comparten puertos locales, por lo que los workers paralelos entrarían en conflicto.
- **D:** Un build-list es una enumeración explícita: cada archivo nuevo obligaría a actualizar la lista y a reequilibrarla.

<https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test-enable.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/batch-build.html>

## S2-023: A

Es la definición de warm standby: una copia funcional a escala reducida que atiende peticiones desde el primer momento y solo necesita escalar. La diferencia con pilot light es que este no puede procesar nada sin acciones previas. Aurora Global Database aporta un RPO habitual de segundos. Al estar siempre encendido, el entorno admite pruebas sintéticas continuas.

- **B:** Es pilot light: los datos están replicados, pero la Region no atiende peticiones hasta arrancar las tareas, así que no responde de inmediato ni admite transacciones diarias.
- **C:** Es backup and restore: el RPO sería de hasta una hora o más, y crear la infraestructura y restaurar la base de datos impide responder de inmediato.
- **D:** Cumple el RTO, pero mantiene plena capacidad en las dos Regions, y el coste debe ser menor que eso.

<https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html>  
<https://aws.amazon.com/blogs/architecture/disaster-recovery-dr-architecture-on-aws-part-iii-pilot-light-and-warm-standby/>

## S2-024: C

La replicación cross-account de ECR necesita una regla de replicación en el registry de origen y una registry permissions policy en el registry destino. Esta debe permitir ecr:ReplicateImage y, si los repositorios no existen, ecr:CreateRepository; sin él habría que crearlos a mano con el mismo nombre. Los fallos aparecen en CloudTrail, que es lo que describe el enunciado.

- **A:** Una creation template define ajustes de los repositorios que ECR crea; no autoriza a otra cuenta a replicar. Además, la replicación usa ecr:ReplicateImage, no PutImage.
- **B:** Eso sirve para hacer pull entre cuentas. Los repositorios de origen no necesitan ninguna policy para la replicación.
- **D:** La registry permissions policy se necesita en la cuenta destino, que es la que recibe las imágenes, no en la de origen.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry-permissions-create-replication.html>  
<https://docs.aws.amazon.com/AmazonECR/latest/userguide/replication.html>

## S2-025: D

aws:SourceOrgID compara la organización del recurso que origina una llamada hecha por un service principal. Evita el cross-service confused deputy sin enumerar cuentas, y las que entran o salen de la organización quedan cubiertas sin editar la policy. aws:SourceOrgPaths hace lo mismo por OU. En cambio, aws:PrincipalOrgID se usa cuando quien llama es un role o usuario IAM de la organización.

- **A:** Quien llama es un service principal de AWS, que no pertenece a la organización. aws:PrincipalOrgID no identifica el origen y la entrega se denegaría.
- **B:** Es el problema del confused deputy: cualquier cliente podría configurar sus flow logs para que el mismo servicio escriba en este bucket.
- **C:** Con un comodín en la cuenta, la condición la cumplen los recursos de cualquier cliente, así que no limita el origen a la organización.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html>  
<https://aws.amazon.com/blogs/security/use-scalable-controls-for-aws-services-accessing-your-resources/>  
<https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/configure-vpc-flow-logs-for-centralization-across-aws-accounts.html>

## S2-026: C

Un proyecto de CodeBuild de tipo runner recibe por webhook los eventos WORKFLOW_JOB_QUEUED y arranca un runner efímero para cada job de GitHub Actions. En el workflow solo cambia runs-on, con la etiqueta codebuild-<proyecto>-<run_id>-<run_attempt>. Al configurar la VPC en el proyecto, el job llega a los recursos privados. Se paga por el tiempo de build y no hay servidores que mantener. Por defecto el buildspec del proyecto se ignora.

- **A:** Da acceso a la VPC, pero hay que mantener la AMI, el escalado y la limpieza entre jobs, justo lo que se quiere evitar.
- **B:** Expone la base de datos a internet, algo prohibido, y esos rangos los comparten todos los clientes de GitHub.
- **D:** Funciona a nivel de red, pero obliga a reescribir los jobs en otro sistema y a mantener dos definiciones de CI.

<https://docs.aws.amazon.com/codebuild/latest/userguide/action-runner.html>  
<https://aws.amazon.com/blogs/devops/aws-codebuild-managed-self-hosted-github-action-runners/>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/vpc-support.html>

## S2-027: B

La failure tolerance es el número de cuentas por Region que pueden fallar antes de que StackSets detenga la operación en esa Region y no siga con las siguientes. Con STRICT_FAILURE_TOLERANCE (por defecto) la concurrencia queda limitada a tolerancia más uno; con SOFT_FAILURE_TOLERANCE se mantiene en el máximo configurado. El orden secuencial garantiza que la Region canary termine antes.

- **A:** Con Regions en paralelo la actualización empieza en todas a la vez, y la Region canary deja de servir como prueba previa.
- **C:** Permite 50 cuentas a la vez al principio, pero tolera hasta 50 fallos y reduce la concurrencia a medida que se producen.
- **D:** En modo estricto la concurrencia real empieza en el menor valor entre 50 y la tolerancia más uno, es decir, 11, y baja con cada fallo.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/concurrency-mode.html>  
<https://docs.aws.amazon.com/aws-sdk-php/v3/api/api-cloudformation-2010-05-15.html>

## S2-028: C

CloudWatch cross-account observability se construye con Observability Access Manager: un sink en la cuenta de monitorización, uno por Region, cuya policy puede autorizar a toda la organización, y un link en cada cuenta de origen. Desde la cuenta central se consultan métricas, log groups y trazas como si fueran locales, sin exportarlas. Matiz: las métricas y los logs se comparten sin coste adicional, mientras que las trazas de X-Ray sí se copian a la cuenta de monitorización (la primera copia es gratuita). El alcance es una Region, que es la situación del enunciado.

- **A:** Los dashboards cross-account muestran widgets, pero no permiten buscar logs ni seguir trazas de todas las cuentas como un conjunto; hay que ir cambiando de cuenta.
- **B:** Es una pipeline de exportación que hay que construir y operar, algo que el enunciado excluye, y deja fuera las trazas de X-Ray.
- **D:** Exige mantener unas 180 fuentes de datos y sus roles, y cada cuenta nueva necesita configuración adicional.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Unified-Cross-Account.html>  
<https://aws.amazon.com/blogs/containers/implement-centralized-observability-for-multi-account-amazon-eks/>  
<https://docs.aws.amazon.com/xray/latest/devguide/xray-console-crossaccount.html>

## S2-029: A, C, F

El patrón cross-account de CodePipeline tiene tres piezas. La clave: los artefactos deben cifrarse con una customer managed key compartible con la cuenta destino. El bucket: su policy debe permitir a la cuenta destino leer los artefactos. El role: la acción asume un role de la cuenta destino (roleArn) que confía en la cuenta tools y que, mediante iam:PassRole, entrega a CloudFormation el role de ejecución de esa misma cuenta. Si falta una de las tres, la acción falla con AccessDenied.

- **B:** Un bucket S3 de uso general no se comparte con AWS RAM; el acceso entre cuentas se concede con la bucket policy.
- **D:** Son credenciales de larga duración, prohibidas por el enunciado, y la acción de CloudFormation usa un role mediante roleArn, no access keys.
- **E:** La key policy de una AWS managed key no se puede modificar, así que no hay forma de conceder uso a otra cuenta. Por eso el patrón cross-account exige una customer managed key.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html>  
<https://repost.aws/knowledge-center/codepipeline-deploy-cloudformation>

## S2-030: C

Un metric stream entrega de forma continua y con baja latencia todas las métricas, o las filtradas, a Data Firehose, que las envía a un endpoint HTTP de terceros o a S3. Las métricas nuevas que cumplen el filtro se incluyen solas. Creado en la cuenta de monitorización con la opción IncludeLinkedAccountsMetrics, un único stream cubre todas las cuentas enlazadas.

- **A:** Sigue siendo polling contra la misma API, con sus cuotas, y añade código que hay que mantener.
- **B:** El stream de Firehose debe estar en la misma cuenta y Region que el metric stream, así que esta configuración no es válida. Además multiplica los recursos.
- **D:** Los subscription filters procesan eventos de log, no métricas de CloudWatch.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Metric-Streams.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-metric-streams-setup-datalake.html>  
<https://docs.aws.amazon.com/sdk-for-ruby/v3/api/Aws/CloudWatch/Types/PutMetricStreamInput.html>

## S2-031: A

AWS SAM integra CodeDeploy: AutoPublishAlias publica una versión y mueve el alias; DeploymentPreference con Type Canary10Percent5Minutes reparte el tráfico; Alarms provoca el rollback automático; y Hooks.PreTraffic ejecuta la validación antes de mover tráfico. SAM crea la aplicación y el deployment group de CodeDeploy. La API debe invocar la función a través del alias.

- **B:** El canary del stage reparte tráfico entre deployments de la API, pero no promociona solo a los 5 minutos ni ejecuta un smoke test previo.
- **C:** Reproduce a mano lo que CodeDeploy ya hace a través de DeploymentPreference, con más código y más puntos de fallo.
- **D:** AllAtOnce envía el 100% del tráfico de golpe y PostTraffic se ejecuta después del cambio, no antes.

<https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/automating-updates-to-serverless-apps.html>

## S2-032: B, E, F

La alta disponibilidad y la replicación no sustituyen a los backups: un error lógico se replica igual que un dato válido. DynamoDB PITR restaura a cualquier segundo de los últimos 1 a 35 días, siempre en una tabla nueva. Las copias automáticas de Aurora son continuas y admiten hasta 35 días, con restauración en un cluster nuevo. S3 Versioning conserva las versiones sobrescritas o borradas, y NoncurrentVersionExpiration limita su coste. El runbook debe incluir cómo redirigir la aplicación a los recursos restaurados.

- **A:** Todas las réplicas reciben las mismas escrituras, también las erróneas. La replicación protege de la caída de una Region, no del daño lógico.
- **C:** La ventana máxima de backtrack es de 72 horas, menos que los 6 días que se tardó en detectar el fallo y que los 14 exigidos.
- **D:** Permite perder hasta un día de cambios, y la copia siguiente propaga los borrados y las sobrescrituras erróneas.

<https://aws.amazon.com/blogs/database/announcing-configurable-point-in-time-recovery-periods-for-amazon-dynamodb/>  
<https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraMySQL.Managing.Backtrack.html>  
<https://aws.amazon.com/rds/aurora/features/>  
<https://aws.amazon.com/blogs/storage/optimize-storage-costs-with-new-amazon-s3-lifecycle-filters-and-actions/>

## S2-033: B

Con targetAccountIds, Image Builder copia la AMI a cada cuenta destino, que pasa a ser propietaria de su copia. Con launchTemplateConfigurations crea una versión nueva del launch template con el ID de la AMI y, por defecto, la marca como default. Para ambas acciones asume EC2ImageBuilderDistributionCrossAccountRole en la cuenta destino. Un instance refresh posterior aplica la versión a la flota.

- **A:** Es viable, pero implica desarrollar y mantener una función por cuenta para algo que la distribución de Image Builder hace de forma nativa.
- **C:** Multiplica los builds por 60, puede generar imágenes distintas entre cuentas y aumenta mucho el mantenimiento.
- **D:** El launch permission solo comparte la AMI, no crea una copia propia. Además, organizationArns no satisface el requisito para actualizar launch templates de otras cuentas.

<https://docs.aws.amazon.com/imagebuilder/latest/userguide/dist-using-launch-template.html>  
<https://docs.aws.amazon.com/imagebuilder/latest/userguide/cross-account-dist.html>

## S2-034: A

El source identity se fija al asumir el primer role, no se puede cambiar durante la sesión y persiste en el role chaining. CloudTrail lo registra en las acciones de la sesión. Las trust policies de todos los roles de la cadena deben permitir sts:SetSourceIdentity, y pueden exigirlo con la condición sts:SourceIdentity. Limitación: no se puede hacer switch role en la consola hacia un role que exige source identity; hay que usar la CLI o la API.

- **B:** El session name se elige de nuevo en cada AssumeRole, así que el usuario puede poner otro valor al pasar al segundo role.
- **C:** Los session tags sirven para autorizar y aparecen en los eventos de asunción del role, no en cada evento posterior de la sesión.
- **D:** El external ID protege del confused deputy con terceros. Lo escribe quien llama y no identifica al usuario en los eventos posteriores.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_monitor.html>  
<https://aws.amazon.com/blogs/security/how-to-use-trust-policies-with-iam-roles/>  
<https://aws.amazon.com/blogs/security/how-to-relate-iam-role-activity-to-corporate-identity/>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_session-tags.html>

## S2-035: A, C

El riesgo es ejecutar código no confiable con un role privilegiado. La pull request build policy (requiresCommentApproval con FORK_PULL_REQUESTS o ALL_PULL_REQUESTS) impide que un build de un fork arranque sin la aprobación de alguien de confianza. Separar proyectos y roles limita el daño aunque se apruebe un cambio malicioso. Juntas aplican control de ejecución y mínimo privilegio.

- **B:** Un patrón sin anclar (^ y $) coincide también con IDs que contienen esos números, y además dejaría sin probar los pull requests externos.
- **D:** Evita guardarlos en claro en el proyecto, pero el código del pull request se ejecuta con esas variables y con el mismo role, así que puede leerlas y exfiltrarlas.
- **E:** Elimina la validación de pull requests externos, que es un requisito, y ejecuta el código después de haberlo integrado.

<https://docs.aws.amazon.com/codebuild/latest/userguide/pull-request-build-policy.html>  
<https://aws.amazon.com/blogs/security/implementing-defense-security-for-aws-codebuild-pipelines/>  
<https://aws.amazon.com/security/security-bulletins/2026-002-AWS/>

## S2-036: D, E

El patrón hub-and-spoke de EventBridge tiene dos partes: el receptor autoriza en la resource policy de su bus, y el emisor crea una regla cuyo target es el ARN de ese bus. Cuando el permiso se concede a la organización, la regla del emisor necesita un role de IAM con events:PutEvents. StackSets puede desplegar la regla y el role en todas las cuentas. Las reglas centrales reciben después los eventos con la cuenta de origen en el campo account.

- **A:** Permitir cualquier principal deja enviar mensajes a cuentas externas, y sin un bus central no hay un único conjunto de reglas.
- **B:** Un archive se reproduce hacia el bus de origen, no hacia el bus de otra cuenta, y no es casi en tiempo real.
- **C:** Un patrón filtra eventos que ya han llegado al bus; no trae eventos de otras cuentas.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cross-account.html>  
<https://aws.amazon.com/blogs/compute/introducing-cross-account-targets-for-amazon-eventbridge-event-buses/>

## S2-037: D

Con multi-Region strong consistency (MRSC) una escritura solo se confirma cuando se ha replicado de forma síncrona en al menos otra Region, lo que da RPO cero, y las lecturas strongly consistent devuelven siempre la última versión en cualquier réplica. Exige exactamente tres Regions: tres réplicas, o dos réplicas y un witness, que no sirve lecturas ni escrituras. No admite las API de transacciones, y se configura a partir de una tabla vacía.

- **A:** DAX es una caché regional para reducir latencia. No aporta consistencia entre Regions ni un RPO de cero.
- **B:** Con consistencia eventual la replicación es asíncrona: se pueden perder escrituras recientes, y una lectura fuerte solo refleja las escrituras de su propia Region.
- **C:** Es otra replicación asíncrona, además con código propio y sin resolución de conflictos; puede perder escrituras confirmadas.

<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.html>  
<https://aws.amazon.com/blogs/aws/build-the-highest-resilience-apps-with-multi-region-strong-consistency-in-amazon-dynamodb-global-tables/>

## S2-038: B, C

EKS Pod Identity no usa OIDC providers: el agente entrega credenciales según la asociación entre service account y role. Para acceder a otra cuenta, la asociación acepta un target role, y el servicio encadena las dos asunciones sin código en la aplicación. Se necesitan permisos en ambos lados: el role de la plataforma debe poder llamar a sts:AssumeRole, y el target role debe confiar en él, a ser posible con condiciones por external ID o session tags.

- **A:** Los permisos del nodo son comunes a todos sus pods, sin límite por service account, y al bloquear el IMDS los pods tampoco los obtendrían.
- **D:** El Pod Identity role debe estar en la cuenta del cluster por el requisito de iam:PassRole; el role de otra cuenta se indica como target role.
- **E:** Es el patrón de IRSA entre cuentas: obliga a mantener un OIDC provider por cluster en las cuentas de datos, algo que se quiere evitar.

<https://docs.aws.amazon.com/eks/latest/userguide/pod-id-assign-target-role.html>  
<https://aws.amazon.com/blogs/containers/amazon-eks-pod-identity-streamlines-cross-account-access/>

## S2-039: B

Las instancias que se lanzan durante un despliegue reciben la última revisión desplegada con éxito, es decir, la antigua. Por defecto, CodeDeploy inicia a continuación un follow-on deployment que las actualiza. Si siguen desactualizadas durante días es porque ese comportamiento está desactivado en el deployment group (outdated instances strategy en IGNORE en lugar de UPDATE).

- **A:** La configuración regula cuántos hosts deben seguir sanos en el despliegue, no qué revisión reciben los que se lanzan mientras está en curso.
- **C:** Sin el hook, las instancias lanzadas después del despliegue tampoco recibirían la aplicación, y el enunciado dice que sí tienen la revisión nueva.
- **D:** Esas instancias sí recibieron una revisión (la anterior), luego el agente funciona. Sin agente no tendrían ninguna.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/integrations-aws-auto-scaling.html>

## S2-040: B

Los CloudFormation Hooks se ejecutan dentro del propio servicio antes de crear, actualizar o eliminar recursos, por lo que aplican igual a CDK, SAM, consola o CLI. Un Guard Hook lee las reglas de S3. En modo FAIL detiene la operación y en WARN solo avisa, útil para medir el impacto antes de bloquear. StackSets lo lleva a todas las cuentas.

- **A:** Las reglas proactivas de AWS Config evalúan la configuración cuando se solicita, pero no impiden el despliegue de recursos no conformes.
- **C:** Un usuario que lance un stack desde la consola o una pipeline sin ese paso se salta el control, y el requisito cubre cualquier origen.
- **D:** Las SCP evalúan acciones y condition keys, no todas las propiedades del template. Muchas reglas de Guard no se pueden expresar así.

<https://docs.aws.amazon.com/cloudformation-cli/latest/hooks-userguide/hooks-concepts.html>  
<https://aws.amazon.com/blogs/devops/introducing-a-managed-hook-for-guard/>  
<https://docs.aws.amazon.com/config/latest/developerguide/evaluating-your-resources.html>

## S2-041: C

Con alternating users hay dos usuarios de base de datos y cada rotación actualiza el que no está en uso. Las credenciales anteriores siguen siendo válidas mientras la nueva versión se propaga, lo que elimina la ventana de error. Requiere un segundo secreto con un usuario administrador. En la replicación, Secrets Manager solo rota el secreto primario y propaga el valor nuevo a las réplicas, que conservan el mismo nombre en cada Region.

- **A:** El fallo en cada rotación continúa, y la copia de la otra Region puede quedar hasta una hora desfasada.
- **B:** Una caché más larga empeora el problema, porque la aplicación seguiría usando la contraseña antigua mucho después de rotarla.
- **D:** Son dos secretos independientes sobre los mismos usuarios de la base de datos: la rotación de uno invalida las credenciales guardadas en el otro.

<https://docs.aws.amazon.com/secretsmanager/latest/userguide/tutorials_rotation-alternating.html>  
<https://docs.aws.amazon.com/secretsmanager/latest/userguide/replicate-secrets.html>

## S2-042: D

Las composite alarms admiten un ActionsSuppressor: mientras el suppressor está en ALARM, la composite sigue evaluándose pero no ejecuta acciones. WaitPeriod cubre el retraso con que el suppressor entra en ALARM, y ExtensionPeriod, el que tarda la composite en volver a OK. Si el pipeline falla y deja de publicar la métrica, tratar los datos ausentes como not breaching devuelve el suppressor a OK y las notificaciones se reanudan solas.

- **A:** Si la pipeline falla a mitad, la última acción no se ejecuta y las notificaciones quedan desactivadas.
- **B:** Retrasa también la detección de incidentes reales fuera de los despliegues y no garantiza que un despliegue largo quede cubierto.
- **C:** Es un cambio temporal del estado: la siguiente evaluación lo devuelve al valor real, y no suprime las acciones durante el despliegue.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-suppression.html>  
<https://repost.aws/knowledge-center/cloudwatch-combine-metrics-alarms>

## S2-043: B

En un despliegue ECS con CodeDeploy el orden es BeforeInstall, Install, AfterInstall, AllowTestTraffic, AfterAllowTestTraffic, BeforeAllowTraffic, AllowTraffic, AfterAllowTraffic. AfterAllowTestTraffic es el momento en que el test listener ya sirve el replacement task set y producción aún no. La función debe llamar a PutLifecycleEventHookExecutionStatus con Succeeded o Failed; si no responde, el hook expira y el despliegue falla. Estado actual: ECS también ofrece blue/green nativo, cuyo hook equivalente es POST_TEST_TRAFFIC_SHIFT.

- **A:** AfterInstall se ejecuta cuando el replacement task set existe, pero antes de que el test listener le envíe tráfico, así que las pruebas por ese listener no llegarían a la versión nueva.
- **C:** AfterAllowTraffic ocurre después de enviar tráfico de producción a la versión nueva, por lo que los usuarios ya habrían sido afectados.
- **D:** Ese stage empieza cuando el despliegue ya ha terminado y el tráfico de producción ya se ha movido.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>  
<https://repost.aws/knowledge-center/codedeploy-deployment-timeout-errors>  
<https://aws.amazon.com/blogs/containers/migrating-from-aws-codedeploy-to-amazon-ecs-for-blue-green-deployments/>

## S2-044: A

Control Tower crea su propio recorder y delivery channel, y choca con los que ya existen. Si no se pueden borrar, el procedimiento documentado es: pedir a AWS Support que incluya las cuentas en la allow list, crear el role de Config, modificar los recursos existentes para que apunten a los destinos de Control Tower, crear los que falten en las demás Regions gobernadas y registrar (o volver a registrar) la OU. Es importante no intentar antes la inscripción: si falla, hay que desaprovisionar la cuenta de Control Tower antes de pedir la allow list.

- **B:** Mover las cuentas provoca governance drift, que además impide añadirlas a la allow list. La SCP no influye, y no resuelve el conflicto con el recorder existente.
- **C:** La inscripción automática al mover cuentas no admite cuentas con recursos de AWS Config existentes.
- **D:** Sin la inclusión previa en la allow list, la inscripción falla por los recursos de Config existentes, y Control Tower no los adopta.

<https://docs.aws.amazon.com/controltower/latest/userguide/existing-config-resources.html>  
<https://docs.aws.amazon.com/controltower/latest/userguide/awscontroltowerexecution.html>

## S2-045: D

CodeBuild marca una fase como fallida cuando un comando devuelve un exit code distinto de cero; casi todas las herramientas de test pueden devolverlo si la cobertura no llega al mínimo. La sección reports del buildspec admite test reports (por ejemplo JUnit XML) y code coverage reports (JaCoCo, Clover, Cobertura, SimpleCov y LCOV), con tendencias visibles en la consola.

- **A:** Introduce una revisión humana, no muestra tendencias en la consola y obliga a abrir archivos, en contra de lo pedido.
- **B:** Requiere código propio y es asíncrono: la pipeline puede avanzar antes de que la alarma se active. Tampoco ofrece el detalle de los tests.
- **C:** Los report groups muestran resultados y tendencias, pero no tienen un umbral de cobertura que haga fallar el build. El corte lo decide el exit code de los comandos.

<https://docs.aws.amazon.com/codebuild/latest/userguide/code-coverage-report.html>  
<https://aws.amazon.com/blogs/devops/test-reports-with-aws-codebuild/>

## S2-046: B, E

Systems Manager Automation admite ejecuciones en varias cuentas y Regions. La cuenta central usa AWS-SystemsManager-AutomationAdministrationRole, que asume AWS-SystemsManager-AutomationExecutionRole en cada cuenta destino. Las TargetLocations aceptan cuentas u OUs y Regions, con TargetLocationMaxConcurrency y TargetLocationMaxErrors para controlar el alcance y detener la operación.

- **A:** Reparte la ejecución entre cuentas sin control central de concurrencia ni de errores, y obliga a mantener muchas copias.
- **C:** Run Command actúa sobre managed nodes de la propia cuenta y Region, y ejecuta comandos en el sistema operativo, no cambios en security groups.
- **D:** Resource data sync centraliza datos de inventario y compliance en S3; no permite ejecutar acciones en otras cuentas.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-multiple-accounts-regions.html>

## S2-047: B

AFT ofrece un modelo GitOps sobre Control Tower: un repositorio de account requests dispara Account Factory, por lo que la cuenta nace inscrita. Después una pipeline aplica las global customizations a todas las cuentas y las account customizations al grupo indicado, por ejemplo PRODUCTION. Requiere un landing zone existente y una cuenta de administración de AFT separada de la de Control Tower.

- **A:** El alta sigue siendo manual en Service Catalog y nada ejecuta los módulos de Terraform: el pull request solo sería documentación.
- **C:** CfCT aplica templates de CloudFormation y SCPs a cuentas y OUs a partir de un manifest; no recibe solicitudes de cuenta ni aplica módulos de Terraform.
- **D:** Las cuentas creadas directamente con Organizations no pasan por Account Factory, así que no quedan inscritas en Control Tower, y la orquestación habría que construirla.

<https://docs.aws.amazon.com/controltower/latest/userguide/aft-overview.html>  
<https://aws.amazon.com/blogs/mt/deploy-and-customize-aws-accounts-using-account-factory-for-terraform-in-aws-control-tower/>  
<https://docs.aws.amazon.com/controltower/latest/userguide/cfct-overview.html>

## S2-048: B

El VPC CNI asigna a cada pod una IP de la VPC. Cuando las subnets se agotan y no se puede ampliar el rango corporativo, la práctica habitual es añadir un CIDR secundario no enrutable, como 100.64.0.0/10, y usar custom networking: el ENIConfig indica de qué subnet y security groups salen las IP de los pods, mientras los nodos siguen en sus subnets. Los nodos existentes deben reemplazarse para adoptar la configuración. IPv6 sería la alternativa a largo plazo, con un cluster nuevo.

- **A:** Los nodos aún tienen capacidad de pods. El límite está en las direcciones libres de la subnet, no en las ENIs por nodo.
- **C:** Prefix delegation aumenta la densidad por nodo asignando bloques /28 contiguos, pero los toma de las mismas subnets, que están agotadas y fragmentadas.
- **D:** Reservar más direcciones por adelantado agota antes las subnets y empeora el problema.

<https://docs.aws.amazon.com/eks/latest/best-practices/ip-opt.html>  
<https://aws.amazon.com/blogs/containers/automating-custom-networking-to-solve-ipv4-exhaustion-in-amazon-eks/>  
<https://docs.aws.amazon.com/eks/latest/best-practices/prefix-mode-linux.html>

## S2-049: A, D

Con Security Hub CSPM, el delegated administrator define desde la home Region policies que activan estándares y controles por OU o para toda la organización, y los hallazgos de las Regions enlazadas se agregan allí. Macie automated sensitive data discovery muestrea objetos de forma continua en los buckets de la organización y asigna una puntuación de sensibilidad, sin crear jobs; se habilita por Region. Estado actual: AWS considera legacy la central configuration y recomienda las declarative policies de Organizations para Security Hub CSPM; el concepto que se examina es el mismo.

- **B:** GuardDuty S3 Protection detecta actividad sospechosa sobre S3; no clasifica el contenido ni indica qué buckets tienen datos personales.
- **C:** Config ve la configuración y los tags, no el contenido de los objetos; dependería de que alguien etiquetara bien cada bucket.
- **E:** Los permisos self-managed no cubren solos las cuentas nuevas, y el copiado con código propio duplica la agregación nativa.

<https://docs.aws.amazon.com/securityhub/latest/userguide/central-configuration-intro.html>  
<https://docs.aws.amazon.com/securityhub/latest/userguide/orgs-policies-and-central-config.html>  
<https://docs.aws.amazon.com/macie/latest/user/discovery-asdd-account-configure.html>

## S2-050: D, E

Es el patrón estándar de region deny: Effect Deny con NotAction para excluir los servicios globales, cuyo endpoint reside fuera de las Regions permitidas (normalmente en us-east-1), y StringNotEquals sobre aws:RequestedRegion. Las excepciones de principals se expresan en el mismo statement con ArnNotLike y aws:PrincipalArn. Las condiciones de un statement se combinan con AND, por lo que el Deny solo aplica si se cumplen todas.

- **A:** Arreglaría los servicios globales, pero también permitiría crear recursos regionales en us-east-1, algo que el enunciado prohíbe.
- **B:** El orden no importa: el permiso efectivo es la intersección con la SCP, y un Deny de la SCP no se supera con una policy de identidad.
- **C:** Un Deny explícito prevalece siempre sobre cualquier Allow, así que el statement adicional no tendría efecto.

<https://docs.aws.amazon.com/controltower/latest/controlreference/primary-region-deny-policy.html>  
<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html>  
<https://aws.amazon.com/blogs/mt/identity-guide-preventive-controls-with-aws-identity-scps/>

## S2-051: C

Los failover controls de un Multi-Region Access Point permiten marcar cada Region como activa o pasiva y cambiarlas cuando lo decida el operador; el tráfico se redirige en unos 2 minutos. AWS recomienda replicación bidireccional y replica modification sync, para que lo escrito durante la conmutación (objetos y metadatos) vuelva al bucket original antes del failback.

- **A:** S3 enruta por el nombre del bucket en el Host, así que un registro propio no puede alternar entre dos buckets de nombre distinto; además falta la replicación inversa.
- **B:** El origin failover solo aplica a GET, HEAD y OPTIONS, de modo que las escrituras no conmutarían, y no lo decide un operador.
- **D:** Con dos Regions activas el tráfico va a la más cercana, sin control de los operadores. Con replicación en un sentido, lo escrito en eu-west-1 no vuelve a us-east-1.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingFailover.html>  
<https://aws.amazon.com/blogs/aws/new-failover-controls-for-amazon-s3-multi-region-access-points/>  
<https://aws.amazon.com/blogs/networking-and-content-delivery/improve-web-application-availability-with-cloudfront-and-route53-hybrid-origin-failover/>

## S2-052: C

Stack refactoring mueve recursos entre stacks y permite renombrar logical IDs conservando las propiedades y los datos. CloudFormation valida los templates, muestra las acciones previstas y después ejecuta. No admite cambiar la configuración de los recursos en la misma operación. La alternativa clásica, DeletionPolicy: Retain seguido de un resource import, también sirve, pero necesita más pasos.

- **A:** Al crear el stack nuevo, CloudFormation intentaría crear recursos con nombres que ya existen y fallaría. Habría que usar una operación de import, con más pasos.
- **B:** Una actualización normal no mueve recursos: crearía otros nuevos en el nested stack y eliminaría los originales.
- **D:** Fn::ImportValue solo lee valores; no transfiere la propiedad. Al quitar los recursos del template original, CloudFormation los eliminaría.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stack-refactoring.html>  
<https://aws.amazon.com/blogs/devops/introducing-aws-cloudformation-stack-refactoring/>

## S2-053: D

Es un ataque de dependency substitution (dependency confusion): el gestor de paquetes elige la versión más alta entre la interna y la pública. Los package origin controls actúan por paquete y repositorio. Con Upstream en Block no entran versiones nuevas de ese paquete desde upstreams o external connections, y con Publish en Allow el equipo sigue publicando. El resto de paquetes no cambia.

- **A:** Cerraría la entrada maliciosa, pero también impediría instalar los demás paquetes de PyPI, que es un requisito.
- **B:** La versión maliciosa no se publicó en CodeArtifact, sino que se ingirió desde PyPI por el upstream. Denegar publish no afecta a esa vía.
- **C:** Es justo al revés: impediría publicar versiones internas y seguiría admitiendo las de PyPI.

<https://docs.aws.amazon.com/codeartifact/latest/ug/package-origin-controls.html>  
<https://aws.amazon.com/blogs/devops/tighten-your-package-security-with-codeartifact-package-origin-control-toolkit/>

## S2-054: A

SUPERSEDED (el modo por defecto) permite que una ejecución nueva adelante a una antigua. QUEUED procesa las ejecuciones una a una en el orden de llegada y requiere una pipeline V2. PARALLEL las ejecuta a la vez y no admite stage rollback. Solo QUEUED cumple orden, despliegue individual y rollback.

- **B:** Deshabilitar la transición hace que las ejecuciones esperen, y en SUPERSEDED la nueva reemplaza a la que espera: el problema persiste y añade trabajo manual.
- **C:** En PARALLEL las ejecuciones son independientes y no garantizan el orden. Además, el stage rollback no está disponible en ese modo.
- **D:** En SUPERSEDED una ejecución más reciente puede adelantar a otra que espera entre stages; mover la aprobación solo cambia el lugar donde ocurre.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/execution-modes.html>

## S2-055: C

La métrica adecuada es el backlog per task: mensajes visibles entre tareas en ejecución. El objetivo se calcula como latencia aceptable entre tiempo por mensaje: 300 s / 2 s = 150 mensajes por tarea. Como el valor baja en proporción al añadir tareas, sirve para target tracking. Application Auto Scaling admite metric math, así que no hace falta publicar una métrica propia; RunningTaskCount requiere Container Insights.

- **A:** La longitud de la cola no cambia en proporción al número de tareas. Un objetivo fijo de 150 mensajes totales sobredimensiona el servicio e ignora la capacidad actual.
- **B:** La CPU se mantiene en torno al 20% haya o no backlog, así que no refleja la carga pendiente.
- **D:** Actúa cuando el objetivo ya se ha incumplido y suma una sola tarea, sin relación con el tamaño del backlog.

<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-queue.html>  
<https://aws.amazon.com/blogs/containers/amazon-elastic-container-service-ecs-auto-scaling-using-custom-metrics/>

## S2-056: A

Las patch policies de Quick Setup se definen una sola vez para toda la organización o para OUs concretas, en varias cuentas y Regions, con programaciones distintas para Scan y para Install, y con selección de baselines propias por sistema operativo. Las cuentas que se incorporan a las OUs seleccionadas quedan cubiertas. Es la opción que evita configurar cada par cuenta-Region.

- **B:** Host Management solo hace un escaneo diario a una hora fija; no instala parches ni permite definir otra programación.
- **C:** Una association solo alcanza managed nodes de su propia cuenta y Region; no puede apuntar por tags a instancias de otras cuentas.
- **D:** Funciona, pero cada maintenance window está limitada a un par cuenta-Region, así que hay que mantener unas 300 configuraciones y otras tantas copias de baselines.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-policies.html>  
<https://aws.amazon.com/blogs/mt/centrally-deploy-patching-operations-across-your-aws-organization-using-systems-manager-quick-setup/>

## S2-057: A

Karpenter elige el tipo de instancia a partir de los requests de los pods pendientes, sin node groups fijos, y con más tipos permitidos hay más capacidad Spot y menos interrupciones. Al configurar la cola SQS de interrupciones, acordona y drena el nodo cuando llega el aviso de 2 minutos y lanza el sustituto. La consolidación (WhenEmptyOrUnderutilized) elimina o reemplaza nodos infrautilizados.

- **B:** Obliga a mantener muchos node groups y el autoscaler elige entre plantillas fijas, así que el ajuste al tamaño de los pods sigue siendo limitado.
- **C:** La CPU del nodo no refleja los pods pendientes ni sus requests, y compite con el autoscaler de Kubernetes. Tampoco consolida pods.
- **D:** Las capacity provider strategies y Fargate Spot son de Amazon ECS. Un Fargate profile de EKS no ofrece capacidad Spot.

<https://aws.amazon.com/blogs/compute/applying-spot-to-spot-consolidation-best-practices-with-karpenter/>  
<https://aws.amazon.com/blogs/containers/using-amazon-ec2-spot-instances-with-karpenter/>

## S2-058: D

La key policy por defecto solo habilita a la cuenta. Hay que añadir un statement para el principal logs.<region>.amazonaws.com con Encrypt, Decrypt, ReEncrypt*, GenerateDataKey* y Describe*. La condición sobre kms:EncryptionContext:aws:logs:arn, con ArnEquals para un log group o ArnLike para todos los de la cuenta, limita el uso. Solo se cifran con la clave los datos ingeridos después de la asociación, y si la clave se deshabilita esos datos dejan de poder leerse.

- **A:** CloudWatch Logs solo admite claves KMS simétricas.
- **B:** La key policy por defecto delega en IAM los permisos de la cuenta, pero no autoriza al service principal de CloudWatch Logs, que es lo que falta.
- **C:** Quien cifra y descifra es el servicio CloudWatch Logs, no los roles que escriben los logs; sin permiso para el service principal la asociación falla igual.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/encrypt-log-data-kms.html>

## S2-059: A

Las ENIs que CodeBuild crea en la VPC solo tienen IP privada. En una subnet pública, el internet gateway no puede traducir una dirección privada sin IP pública asociada, y las conexiones a internet expiran. La documentación indica usar subnets privadas con salida por un NAT gateway situado en una subnet pública. El acceso a la base de datos se mantiene mediante su security group.

- **B:** Los security groups son stateful: la respuesta al tráfico saliente ya se admite. El problema es de enrutamiento.
- **C:** No hay ruta de salida válida para una interfaz sin IP pública, así que esperar más no cambia nada.
- **D:** CodeBuild no permite asignar Elastic IP a las interfaces que crea, y estas no reciben IP pública automática.

<https://docs.aws.amazon.com/codebuild/latest/userguide/vpc-support.html>  
<https://aws.amazon.com/blogs/devops/access-resources-in-a-vpc-from-aws-codebuild-builds/>

## S2-060: A, B

Un domain agrupa repositorios de varias cuentas y almacena cada asset una sola vez. La domain policy con aws:PrincipalOrgID cubre automáticamente las cuentas nuevas. La external connection se define en un único repositorio y los demás lo usan como upstream, de modo que todo lo público pasa por un único punto que se puede auditar o cerrar.

- **C:** El acceso entre cuentas en CodeArtifact se concede con domain policies y repository policies, no con AWS RAM.
- **D:** Los paquetes públicos entrarían por muchos puntos, no por uno controlado.
- **E:** Un upstream debe pertenecer al mismo domain, y varios domains impiden la deduplicación de assets.

<https://docs.aws.amazon.com/codeartifact/latest/ug/domain-policies.html>  
<https://docs.aws.amazon.com/codeartifact/latest/ug/repos-upstream.html>

## S2-061: B, C, F

El organization trail registra todas las cuentas, y los miembros no pueden desactivarlo ni modificarlo. La integrity validation genera archivos digest firmados que permiten comprobar si un log se modificó o se borró. En compliance mode de Object Lock ningún usuario, tampoco root, puede eliminar la versión bloqueada ni acortar la retención. Para avisar en minutos, el trail se envía también a CloudWatch Logs con un metric filter sobre userIdentity.type Root.

- **A:** No cubre todas las Regions, los administradores de cada cuenta podrían modificar su trail, y el cifrado no demuestra que un archivo no se haya alterado.
- **D:** Una consulta nocturna avisa con hasta un día de retraso, no en minutos.
- **E:** En governance mode quien tenga s3:BypassGovernanceRetention puede borrar objetos, y el requisito incluye también a root.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-trail-organization.html>  
<https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html>  
<https://docs.aws.amazon.com/controltower/latest/controlreference/mandatory-controls.html>

## S2-062: C

El switchover (antes managed planned failover) sincroniza el secundario antes de cambiar los papeles, por lo que el RPO es 0, y conserva la topología con la replicación invertida. Es la opción para rotaciones regulares con ambos clusters sanos. El global writer endpoint se actualiza solo para apuntar al nuevo primario; la aplicación solo debe reconectar. El managed failover queda para desastres, con un RPO de segundos.

- **A:** Las prioridades de failover actúan dentro de un cluster regional, no entre Regions, y el endpoint del cluster no sigue al nuevo primario.
- **B:** Separar el cluster rompe la topología de replicación, puede perder datos y obliga a gestionar un registro DNS propio.
- **D:** El failover es para interrupciones no planificadas: no espera a sincronizar la réplica, así que su RPO no es cero.

<https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html>  
<https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-connecting.html>

## S2-063: D

continue-update-rollback reintenta la reversión, y con ResourcesToSkip CloudFormation marca como completos los recursos indicados sin intentar restaurarlos. En nested stacks se ejecuta desde el root stack y los recursos se nombran NestedStack.LogicalId. Después el stack queda en UPDATE_ROLLBACK_COMPLETE, pero el template y la realidad difieren en lo omitido, así que hay que recrear o corregir el security group antes de la próxima actualización.

- **A:** El rollback de los nested stacks se debe reanudar desde el root stack, con el formato NombreNestedStack.LogicalId.
- **B:** Un stack en UPDATE_ROLLBACK_FAILED no admite actualizaciones; antes hay que llevarlo a UPDATE_ROLLBACK_COMPLETE.
- **C:** La opción de conservar recursos solo se aplica a stacks en DELETE_FAILED, y recrear el stack afecta a producción sin necesidad.

<https://repost.aws/knowledge-center/cloudformation-update-rollback-failed>  
<https://aws.amazon.com/blogs/devops/continue-rolling-back-an-update-for-aws-cloudformation-stacks-in-the-update_rollback_failed-state/>  
<https://docs.aws.amazon.com/sdk-for-python/v4/reference/clients/cloudformation/operations/delete_stack/>

## S2-064: A

Amazon Managed Service for Prometheus es compatible con PromQL y admite archivos de reglas y configuración de alert manager, con Amazon SNS como destino. Los managed collectors son scrapers sin agente, gestionados por AWS, que descubren y leen los endpoints del cluster de EKS mediante ENIs y escriben en el workspace. Amazon Managed Grafana reutiliza los dashboards PromQL.

- **B:** OpenSearch no ejecuta PromQL ni reglas de Prometheus, y Fluent Bit es otro agente que hay que mantener.
- **C:** Obliga a reescribir reglas, rutas y dashboards, y a operar un agente en los clusters, en contra de lo pedido.
- **D:** Mejora la durabilidad, pero la empresa seguiría operando los servidores Prometheus en 12 clusters.

<https://docs.aws.amazon.com/prometheus/latest/userguide/AMP-collector.html>  
<https://docs.aws.amazon.com/eks/latest/userguide/prometheus.html>

## S2-065: C

La Scenario Library de AWS FIS incluye AZ Availability: Power Interruption, que combina parada de cómputo, bloqueo de lanzamientos, pérdida de conectividad en las subnets, failover de los clusters de RDS o Aurora y EBS sin respuesta. Un experimento multi-account se orquesta desde una cuenta que asume un role en cada cuenta destino. Las stop conditions son alarmas de CloudWatch y pueden basarse en alarmas cross-account.

- **A:** Solo prueba el failover de una base de datos en una cuenta; no afecta al cómputo ni a la red de las otras dos.
- **B:** Un zonal shift aparta el tráfico de una zona; sirve para recuperarse, no para simular la caída de cómputo, red y base de datos.
- **D:** Hay que escribir y coordinar runbooks en tres cuentas, no reproduce la pérdida de red ni la falta de capacidad, y la parada no es automática.

<https://docs.aws.amazon.com/fis/latest/userguide/az-availability-scenario.html>  
<https://docs.aws.amazon.com/fis/latest/userguide/multi-account-prerequisites.html>  
<https://aws.amazon.com/blogs/mt/bootstrap-your-chaos-engineering-journey-with-aws-fault-injection-service-scenarios-library/>

## S2-066: C

AWS AppConfig está pensado para esto. Los feature flags se validan con un esquema antes de desplegarse. La deployment strategy define el crecimiento (lineal o exponencial), la duración y el bake time. Los monitores del environment son alarmas de CloudWatch que provocan el rollback automático. El agente, disponible como extensión de Lambda y como sidecar en ECS, obtiene y cachea la configuración.

- **A:** Parameter Store no reparte cambios de forma gradual ni revierte por alarma; habría que programar toda esa lógica.
- **B:** Es posible, pero obliga a desarrollar la validación, el reparto gradual, la distribución y el rollback.
- **D:** Cada cambio de flag se convierte en un despliegue de versión, y los product managers no podrían hacerlo sin pasar por el proceso de despliegue.

<https://aws.amazon.com/blogs/mt/best-practices-for-validating-aws-appconfig-feature-flags-and-configuration-data/>  
<https://docs.aws.amazon.com/sdk-for-cpp/latest/api/aws-cpp-sdk-appconfig/html/class_aws_1_1_app_config_1_1_model_1_1_create_deployment_strategy_request.html>

## S2-067: A

Los routing controls de Amazon Application Recovery Controller (ARC) son interruptores asociados a health checks de Route 53. Su estado se cambia contra el data plane del cluster, con endpoints en cinco Regions, y el runbook debe probarlos en secuencia y guardar de antemano los ARN y las URL. Las safety rules (assertion o gating) impiden estados peligrosos, como apagar todas las celdas.

- **B:** Ajustar los traffic dials también es una operación de control plane, y no hay safety rules que eviten dejar ambas en cero.
- **C:** Invertir un health check es una llamada al control plane de Route 53, y no hay ninguna protección que impida apagar las dos Regions.
- **D:** Cambiar pesos con ChangeResourceRecordSets depende del control plane de Route 53, que se gestiona desde us-east-1, y una policy no valida el estado global.

<https://docs.aws.amazon.com/r53recovery/latest/dg/routing-control.html>  
<https://aws.amazon.com/blogs/networking-and-content-delivery/building-highly-resilient-applications-using-amazon-route-53-application-recovery-controller-part-1-single-region-stack/>

## S2-068: C, E

Con all-at-once, los health checks del ALB sobre el replacement task set empiezan cuando el tráfico ya se ha movido, así que un código defectuoso llega a todos los usuarios. Con canary o linear los checks se ejecutan durante Install, antes de AllowTraffic, y un fallo detiene el despliegue. Además, el rollback automático por alarma del deployment group devuelve el tráfico a la versión anterior sin intervención humana.

- **A:** El deployment circuit breaker solo funciona con el deployment controller ECS, no con servicios que usan CODE_DEPLOY.
- **B:** Ese parámetro regula los rolling updates del scheduler de ECS; en blue/green con CodeDeploy se crea un task set completo aparte.
- **D:** Solo retrasa la reacción ante tareas no sanas. La versión contenía un fallo y seguiría recibiendo todo el tráfico.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-ecs.html>  
<https://aws.amazon.com/blogs/containers/automate-rollbacks-for-amazon-ecs-rolling-deployments-with-cloudwatch-alarms/>  
<https://docs.aws.amazon.com/sdk-for-python/v4/reference/clients/ecs/structures/DeploymentConfiguration/>

## S2-069: A, D

Al compartir el portfolio con Organizations se mantiene una única copia, y principal name sharing asocia el acceso por nombre de role en todas las cuentas. La launch constraint hace que Service Catalog asuma un role para crear los recursos, de modo que el desarrollador solo necesita permisos de Service Catalog. Con el nombre de role local, cada cuenta usa su propio role; ese role debe existir en la cuenta que creó la constraint y en la que lanza el producto.

- **B:** Con un ARN de la cuenta central la restricción no es independiente de la cuenta; los recursos deben crearse con un role de la cuenta del desarrollador.
- **C:** Crea 70 copias que hay que mantener sincronizadas, cuando se pide una sola.
- **E:** PowerUserAccess da permisos directos sobre los recursos, algo que el enunciado prohíbe. Una template constraint limita parámetros, no permisos.

<https://docs.aws.amazon.com/servicecatalog/latest/adminguide/constraints-launch.html>  
<https://aws.amazon.com/blogs/mt/simplifying-self-service-with-aws-service-catalog-principal-name-sharing/>  
<https://aws.amazon.com/blogs/mt/simplify-sharing-your-aws-service-catalog-portfolios-in-an-aws-organizations-setup/>

## S2-070: B

Las custom policy checks de IAM Access Analyzer usan razonamiento automatizado. CheckNoNewAccess determina si la policy candidata permite algo que la de referencia no permite, y devuelve PASS o FAIL. CheckAccessNotGranted comprueba que no se concedan acciones o recursos concretos, y CheckNoPublicAccess, que una resource policy no sea pública. Al ejecutarse en el build, el control es preventivo.

- **A:** Analiza permisos no utilizados de roles que ya existen; no evalúa una policy que aún no se ha desplegado.
- **C:** Solo prueba las acciones, los recursos y el contexto que se enumeren, así que puede dejar pasar accesos no previstos y obliga a mantener la lista.
- **D:** ValidatePolicy revisa la gramática y las buenas prácticas de una policy; no la compara con una referencia propia.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-custom-policy-checks.html>  
<https://aws.amazon.com/blogs/security/how-to-implement-iam-policy-checks-with-visual-studio-code-and-iam-access-analyzer/>  
<https://docs.aws.amazon.com/access-analyzer/latest/APIReference/Welcome.html>

## S2-071: A

IaC generator escanea los recursos de la Region que CloudFormation no gestiona, propone los relacionados y genera el template con sus propiedades actuales. Después se importan a un stack sin recrearlos, o se migran a una app de CDK. El escaneo caduca a los 30 días. Antes de importar hay que revisar las propiedades write-only, como las contraseñas, que el generador no puede leer, y comprobar que los tipos de recurso estén soportados.

- **B:** Un configuration snapshot no es un template de CloudFormation. Además, crear un stack normal intentaría crear recursos nuevos.
- **C:** Esos métodos solo crean referencias de lectura a recursos externos: el stack no pasa a gestionarlos.
- **D:** Drift detection solo compara los recursos que ya pertenecen al stack con su template; no descubre recursos ajenos.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/generate-IaC.html>  
<https://repost.aws/knowledge-center/cfn-best-practices-for-importing-resources>  
<https://repost.aws/knowledge-center/cloudformation-provision-resources>

## S2-072: A

AWS Private CA admite una CA subordinada cuyo certificado firma una raíz externa, por lo que los clientes que confían en la raíz corporativa aceptan sus certificados. AWS RAM comparte la CA con la organización, OUs o cuentas. Cada equipo solicita el certificado desde ACM en su propia cuenta, donde queda la clave privada, y ACM lo renueva. Los certificados emitidos directamente con la API IssueCertificate no tienen managed renewal.

- **B:** Una CA pública debe validar el dominio en el DNS público, así que no sirve una zona privada. Además, no encadenaría con la raíz corporativa.
- **C:** ACM no renueva los certificados importados; hay que volver a emitirlos e importarlos.
- **D:** Multiplica por 60 el coste y la gestión, y ninguna de esas raíces es la que los clientes ya reconocen.

<https://aws.amazon.com/blogs/security/how-to-use-aws-ram-to-share-your-acm-private-ca-cross-account/>  
<https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture/application.html>  
<https://repost.aws/knowledge-center/acm-dns-certificate-renewal>  
<https://docs.aws.amazon.com/ram/latest/userguide/shareable.html>  
<https://docs.aws.amazon.com/privateca/latest/userguide/PCACertInstall.html>

## S2-073: A, B

Para enviar logs a otra cuenta, el receptor crea un destination lógico de CloudWatch Logs que envuelve el stream y cuya access policy puede autorizar a la organización. El log group y el destination deben estar en la misma Region, aunque el stream puede estar en otra, y por eso hay un destination por Region. Con una account-level subscription filter policy, todos los log groups, incluidos los futuros, quedan cubiertos.

- **C:** Los export tasks son procesos por lotes; no ofrecen entrega casi en tiempo real.
- **D:** Entre cuentas el subscription filter debe apuntar a un destination de CloudWatch Logs. Además, los log groups nuevos quedarían fuera hasta crear su filtro.
- **E:** El destination debe estar en la misma Region que los log groups de origen, así que uno en us-east-1 no sirve a las otras dos. Además habría que actualizar la lista de cuentas.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CrossAccountSubscriptions-Kinesis-Account.html>  
<https://aws.amazon.com/blogs/publicsector/solving-federal-log-retention-requirements-with-aws-account-level-subscription-filters/>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CreateSubscriptionFilterFirehose-Account.html>

## S2-074: B

Con partial batch response la función captura los errores y devuelve batchItemFailures con los identificadores de los mensajes fallidos; solo esos vuelven a ser visibles y los demás se eliminan. Tras superar maxReceiveCount, la redrive policy de la cola de origen envía el mensaje malformado a la DLQ. Como la entrega de SQS standard es at-least-once, sigue siendo recomendable que la llamada al proveedor sea idempotente.

- **A:** Un visibility timeout mayor solo retrasa el reintento del lote completo. La DLQ de la función se aplica a invocaciones asíncronas, no a las que vienen de SQS.
- **C:** Si la función lanza una excepción, todo el lote cuenta como fallido aunque la opción esté activada. Además, los destinations de la función son para invocaciones asíncronas.
- **D:** Aísla los errores, pero multiplica por 10 las invocaciones y reduce el rendimiento por invocación, que debía mantenerse.

<https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html>  
<https://repost.aws/knowledge-center/lambda-sqs-report-batch-item-failures>

## S2-075: A

VPC Block Public Access en modo ingress-only bloquea el tráfico entrante de internet en todas las VPC de la cuenta y la Region, sin importar rutas ni security groups, y mantiene la salida por NAT gateways y egress-only internet gateways. La declarative policy de Organizations lo impone en las cuentas actuales y futuras de la OU, y con exclusions_allowed en disabled nadie puede crear excepciones. El account status report permite evaluar el impacto antes de aplicarla.

- **B:** No afecta a los internet gateways que ya existen, y las VPC nuevas no podrían tener el que necesita un NAT gateway público.
- **C:** Corrige después de que la regla exista y no cubre reglas con rangos públicos concretos, así que quedan vías de exposición.
- **D:** Las network ACL son stateless: ese bloqueo cortaría el tráfico de retorno de los NAT gateways. Además, los administradores podrían cambiarlas.

<https://docs.aws.amazon.com/vpc/latest/userguide/security-vpc-bpa.html>  
<https://aws.amazon.com/blogs/networking-and-content-delivery/deploy-vpc-block-public-access-across-aws-organizations/>  
<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_declarative_policies.html>
