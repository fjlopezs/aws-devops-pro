# simulacro-1: respuestas

## S1-001: D

Con .waitForTaskToken, el workflow se detiene sin consumir cómputo hasta que alguien llama a SendTaskSuccess o SendTaskFailure con el token; en Standard puede esperar hasta el límite de un año. Retry y Catch se definen por estado y el historial de ejecución muestra el punto exacto del fallo.

- **A:** Un Express Workflow dura como máximo 5 minutos y no admite el patrón callback.
- **B:** Una invocación de Lambda está limitada a 15 minutos y no ofrece visibilidad ni reintentos por paso.
- **C:** El delay máximo de SQS es de 15 minutos, y el estado del proceso habría que rastrearlo aparte.

<https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html>  
<https://aws.amazon.com/blogs/compute/new-express-workflows-for-aws-step-functions/>

## S1-002: A, D, F

La resource policy con aws:PrincipalOrgID autoriza a toda la organización sin listar cuentas. La DLQ, una cola SQS estándar por target, conserva los eventos que agotan los reintentos o fallan por permisos. El archive guarda los eventos y el replay los devuelve al mismo bus.

- **B:** Una SCP no concede permisos; el acceso cross-account lo autoriza la política del bus.
- **C:** CloudTrail audita llamadas a la API; no guarda el contenido de los eventos ni los reinyecta en el bus.
- **E:** Las DLQ de EventBridge deben ser colas SQS estándar.

<https://aws.amazon.com/blogs/compute/simplifying-cross-account-access-with-amazon-eventbridge-resource-policies/>  
<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html>  
<https://aws.amazon.com/blogs/compute/archiving-and-replaying-events-with-amazon-eventbridge/>

## S1-003: D

En hybrid scan mode, Inspector usa SSM Agent en las instancias gestionadas y, en las demás, un método agentless que lee snapshots de EBS cada 24 horas. El delegated administrator configura el modo, que heredan las cuentas miembro, y centraliza los findings.

- **A:** El modo agent-based requiere SSM Agent, así que los appliances quedarían sin analizar.
- **B:** Busca malware en los volúmenes, no vulnerabilidades (CVE) en los paquetes instalados.
- **C:** Patch Manager solo actúa sobre managed nodes con SSM Agent e informa de parches pendientes.

<https://docs.aws.amazon.com/help-panel/inspector/latest/console/scan-mode.html>  
<https://aws.amazon.com/inspector/faqs/>

## S1-004: C

AFT instala un pipeline de Terraform en una AFT management account dedicada. Un git push con el account request inicia el alta a través de Control Tower, con su gobierno incluido, y después aplica las customizations globales y específicas de cada cuenta escritas en Terraform.

- **A:** La solicitud es manual, no un commit, y la ejecución de los módulos por cuenta sería código propio.
- **B:** Crea la cuenta directamente en Organizations; el alta en Control Tower y la orquestación por cuenta tendrían que desarrollarse aparte.
- **D:** CfCT trabaja con plantillas de CloudFormation y políticas: obliga a reescribir los módulos y no gestiona solicitudes de cuentas con Terraform.

<https://docs.aws.amazon.com/controltower/latest/userguide/aft-overview.html>

## S1-005: C

Una session policy se pasa como parámetro de AssumeRole y se genera en el momento. Los permisos efectivos de la sesión son la intersección entre las políticas del rol y la session policy, así que cada job recibe credenciales que solo leen el prefijo de su tenant, con un único rol y sin crear recursos de IAM.

- **A:** El boundary se aplica al rol completo: cualquier job seguiría pudiendo leer los prefijos de todos los tenants de la lista, y además habría que modificarlo en cada alta.
- **B:** El nombre de sesión y los data events dan trazabilidad, pero por sí solos no restringen a qué objetos accede el job.
- **D:** Una session policy solo recorta permisos; no puede conceder lo que la política del rol no permite, así que el job recibiría AccessDenied.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_assumerole.html>  
<https://aws.amazon.com/blogs/security/create-fine-grained-session-permissions-using-iam-managed-policies/>

## S1-006: D

El health check grace period es el tiempo mínimo que Auto Scaling mantiene una instancia nueva antes de terminarla por un health check fallido. Con 60 segundos y un arranque de 6 minutos, cada instancia se marca Unhealthy antes de estar lista. Una alternativa sería un lifecycle hook de lanzamiento.

- **A:** Oculta el síntoma y deja sin sustituir a las instancias que fallen de verdad.
- **B:** Rompe el bucle, pero el grupo dejaría de sustituir instancias cuya aplicación no responde.
- **C:** La aplicación no responde hasta pasados 6 minutos; comprobar más rápido no la hace arrancar antes.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/health-check-grace-period.html>

## S1-007: A

Cuando AWS detecta una clave expuesta en público, genera un evento de AWS Health y puede aplicar una política de cuarentena. EventBridge captura el evento y Step Functions orquesta los pasos con reintentos y manejo de errores: desactivar la clave, consultar CloudTrail y notificar por SNS.

- **B:** El credential report muestra fechas de uso y rotación; no indica que una clave esté expuesta públicamente.
- **C:** Detecta claves y permisos sin uso, no credenciales filtradas en internet.
- **D:** Evalúa la antigüedad de las claves, no si se han publicado; una clave recién creada y expuesta sería conforme.

<https://repost.aws/articles/ARoBXj63rWSt2Ww7XKlVV72g/how-aws-responds-to-exposed-credentials-and-how-you-can-protect-your-account>  
<https://aws.amazon.com/blogs/compute/automate-your-it-operations-using-aws-step-functions-and-amazon-cloudwatch-events/>

## S1-008: C

Con VPC origins, CloudFront llega por una conexión privada a un ALB interno en subnets privadas. El origen deja de tener exposición pública, CloudFront pasa a ser el único punto de entrada y no hay que mantener listas de acceso ni secretos.

- **A:** La prefix list contiene las direcciones de todo CloudFront, así que las distribuciones de otras cuentas seguirían llegando al ALB, que además continúa siendo público.
- **B:** Bloquea las peticiones ajenas, pero el ALB sigue expuesto y el valor del header es un secreto que hay que guardar y rotar.
- **D:** OAC no se aplica a un ALB: está pensado para orígenes como S3 o las Lambda function URLs. Un segundo web ACL filtra ataques, pero no impide el acceso directo.

<https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html>  
<https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/protecting-your-origin-bp1-bp5.html>  
<https://docs.aws.amazon.com/whitepapers/latest/secure-content-delivery-amazon-cloudfront/custom-origin-with-cloudfront.html>

## S1-009: C

CodeBuild entrega como output variables de la acción las variables de entorno exportadas en el buildspec (env/exported-variables). Para poder leerlas, la acción debe tener un namespace; las acciones posteriores usan la sintaxis #{namespace.RELEASE}, tanto en el mensaje de la aprobación manual como en ParameterOverrides de CloudFormation.

- **A:** Las variables de pipeline reciben su valor al iniciar la ejecución (valor por defecto u override); un comando del build no las modifica.
- **B:** Fn::GetParam sirve en los parameter overrides de una acción de CloudFormation, pero no en el mensaje de una aprobación manual.
- **D:** El namespace codepipeline está reservado para variables implícitas como PipelineExecutionId, y definir la variable en el proyecto no exporta el valor calculado.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/reference-variables.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-variables.html>  
<https://docs.aws.amazon.com/codebuild/latest/APIReference/API_ExportedEnvironmentVariable.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/continuous-delivery-codepipeline-parameter-override-functions.html>

## S1-010: B, E, F

En Fargate 1.4.0 o posterior, el tráfico hacia ECR, S3 (capas de la imagen), Logs y Secrets Manager sale por la ENI de la tarea. Sin internet se requieren esos endpoints con el puerto 443 permitido. Además, el task execution role debe autorizar la descarga de la imagen, el envío de logs y la lectura del secreto.

- **A:** La VPC no tiene acceso a internet, así que una IP pública no aporta ruta y contradice el diseño.
- **C:** Cuando el secreto se referencia en la task definition, lo obtiene el agente con el task execution role, no con el task role.
- **D:** Son para instancias de contenedor EC2; las tareas de Fargate no los necesitan para descargar imágenes o secretos.

<https://repost.aws/knowledge-center/ecs-unable-to-pull-secrets>  
<https://docs.aws.amazon.com/AmazonECS/latest/developerguide/resource-initialization-error.html>

## S1-011: A

La regla administrada evalúa los buckets existentes y se vuelve a evaluar con cada cambio de configuración. La remediación automática ejecuta un runbook de Automation (por ejemplo, AWS-ConfigureS3BucketVersioning) con el resource ID como parámetro y necesita un AutomationAssumeRole con permisos sobre S3.

- **B:** No cubre los buckets existentes ni a quien desactive el versionado después, y exige código propio.
- **C:** Impediría también activar el versionado, y no corrige los buckets que ya incumplen.
- **D:** La lista fija no incluye los buckets futuros, y habría hasta 30 días de incumplimiento.

<https://docs.aws.amazon.com/config/latest/developerguide/s3-bucket-versioning-enabled.html>  
<https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-configures3bucketversioning.html>  
<https://aws.amazon.com/blogs/security/how-to-auto-remediate-internet-accessible-ports-with-aws-config-and-aws-system-manager/>

## S1-012: C, D, F

Con tag immutability, un push con un tag existente devuelve ImageTagAlreadyExistsException. Las lifecycle policies caducan imágenes untagged por antigüedad. La replicación de ECR admite cross-Region y cross-account, y la cuenta de destino debe autorizarla con una registry permissions policy.

- **A:** Un pull through cache solo trae una imagen cuando alguien la solicita; no copia todo el repositorio de forma programada.
- **B:** Impediría publicar cualquier imagen nueva, no solo sobrescribir tags existentes.
- **E:** ECR guarda las capas en almacenamiento gestionado por el servicio; no hay un bucket del cliente donde aplicar reglas.

<https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html>  
<https://docs.aws.amazon.com/AmazonECR/latest/userguide/lifecycle_policy_examples.html>  
<https://docs.aws.amazon.com/AmazonECR/latest/userguide/replication.html>

## S1-013: C

Route 53 permite crear un health check cuyo estado depende de una alarma de CloudWatch. Una alarma sobre StatusCheckFailed (o sobre una métrica propia de la aplicación) refleja la salud de la instancia privada y activa el registro secundario en la zona privada.

- **A:** Sin health check asociado devuelve siempre ambas direcciones, y la conmutación dependería de cada cliente.
- **B:** El enrutamiento por latencia no detecta fallos por sí solo; un TTL corto no cambia la respuesta.
- **D:** Los health checkers de Route 53 están fuera de la VPC y no llegan a una IP privada.

<https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-private-hosted-zones.html>

## S1-014: C

Un warm pool guarda instancias ya inicializadas. En estado Stopped se paga por los volúmenes EBS (y direcciones IP asociadas), no por el cómputo. El lifecycle hook mantiene la instancia en Warmed:Pending:Wait hasta terminar la preparación, y al escalar solo hay que arrancarla.

- **A:** La decisión llega antes, pero cada instancia sigue tardando 12 minutos en estar lista.
- **B:** Predictive scaling aprende patrones recurrentes; no anticipa picos provocados por noticias.
- **D:** Cumple el tiempo, pero mantiene en marcha instancias ociosas, algo que la empresa quiere evitar.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/warm-pool-instance-lifecycle.html>  
<https://aws.amazon.com/blogs/compute/scaling-your-applications-faster-with-ec2-auto-scaling-warm-pools/>

## S1-015: B

Un canary de CloudWatch Synthetics ejecuta de forma programada (hasta una vez por minuto) un script que sigue los mismos pasos que un cliente, incluso con un navegador headless, así que detecta fallos del flujo aunque no haya tráfico. Publica métricas como SuccessPercent en el namespace CloudWatchSynthetics, sobre las que se crea la alarma que avisa al equipo.

- **A:** El health check hace una petición simple al target y no ejecuta el JavaScript de la página; la respuesta seguiría siendo 200.
- **C:** RUM recoge datos de sesiones de usuarios reales: sin visitantes durante la noche no hay datos que activen la alarma.
- **D:** El servidor respondió siempre 200, así que no hubo errores 5XX que detectar.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries_metrics.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-RUM.html>

## S1-016: A

Los package origin controls se definen por paquete y repositorio. Con Publish en Allow y Upstream en Block, las versiones nuevas del paquete interno solo pueden publicarse directamente y nunca ingerirse del registro público, lo que corta la dependency substitution. Los paquetes públicos siguen disponibles.

- **B:** Controla quién publica en el repositorio, pero no impide que entren versiones del registro público a través del upstream.
- **C:** Fijar versiones ayuda, pero el riesgo reaparece en cada actualización de dependencias y depende de la disciplina de cada proyecto.
- **D:** Evita el ataque, pero elimina el acceso directo a los paquetes públicos y añade trabajo manual a todos los equipos.

<https://aws.amazon.com/blogs/devops/tighten-your-package-security-with-codeartifact-package-origin-control-toolkit/>  
<https://docs.aws.amazon.com/help-panel/codecatalyst/latest/helppanel/PackageEdit.html>

## S1-017: B

En un acceso cross-account la política del recurso debe autorizarlo. La repository policy necesita dos statements con BatchGetImage y GetDownloadUrlForLayer: uno para la cuenta que crea la función y otro para lambda.amazonaws.com condicionado a los ARN de función. El segundo permite a Lambda volver a descargar la imagen cuando la función ha estado inactiva.

- **A:** Lambda no usa el execution role para descargar la imagen, y una política de identidad no basta en un acceso cross-account.
- **C:** La descarga de la imagen la hace el servicio Lambda, no la función desde la VPC. El problema es de permisos, no de red.
- **D:** La trust policy de un service-linked role no se puede editar y Lambda no asume ese rol para obtener imágenes.

<https://docs.aws.amazon.com/lambda/latest/dg/images-create.html>  
<https://aws.amazon.com/blogs/compute/introducing-cross-account-amazon-ecr-access-for-aws-lambda/>

## S1-018: C

Los servicios globales como IAM y Route 53 se atienden desde un endpoint cuya Región suele ser us-east-1, así que el Deny por aws:RequestedRegion los bloquea. El patrón documentado usa Effect Deny con NotAction: los servicios globales quedan exentos y todo lo demás se deniega fuera de las Regiones aprobadas.

- **A:** El mismo statement bloquearía IAM y Route 53 igual que antes, y habría que asociarlo a cada rol de cada cuenta.
- **B:** Un Deny explícito siempre prevalece sobre un Allow, y una SCP con Allow no anula a otra que deniega.
- **D:** Restaura IAM y Route 53, pero también permite cualquier servicio regional en us-east-1, que no es una Región aprobada.

<https://aws.amazon.com/blogs/mt/identity-guide-preventive-controls-with-aws-identity-scps/>  
<https://docs.aws.amazon.com/controltower/latest/controlreference/primary-region-deny-policy.html>  
<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html>

## S1-019: C

Los metric streams envían las métricas de forma continua a Firehose, que entrega a S3 o a proveedores externos, en JSON u OpenTelemetry. Con IncludeFilters solo se transmiten los namespaces elegidos. El Firehose stream debe estar en la misma cuenta y Región que el metric stream.

- **A:** Mantiene el modelo de polling, con más componentes, más latencia y el mismo límite de la API.
- **B:** CloudWatch no publica en EventBridge un evento por cada datapoint, solo los cambios de estado de las alarmas.
- **D:** Los subscription filters actúan sobre log groups, no sobre namespaces de métricas.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cloudwatch-metricstream.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-metric-streams-setup-datalake.html>

## S1-020: A

Los endpoints de Network Firewall son stateful y zonales: si la ida y la vuelta pasan por AZ distintas, el endpoint que no vio el inicio descarta el flujo. Appliance mode hace que Transit Gateway mantenga la misma AZ durante toda la vida del flujo. Las listas de dominios y las reglas Suricata son stateful rule groups.

- **B:** AWS WAF protege aplicaciones web entrantes (ALB, CloudFront, API Gateway); no se asocia a NAT gateways.
- **C:** Las reglas stateless no admiten listas de dominios ni firmas Suricata, y DNS support no corrige la asimetría de rutas.
- **D:** Los NACL no entienden dominios ni firmas IPS, y las IP de los dominios cambian.

<https://docs.aws.amazon.com/network-firewall/latest/developerguide/vpc-config-tgw-multi-az.html>  
<https://repost.aws/knowledge-center/network-firewall-troubleshoot-rule-issue>  
<https://docs.aws.amazon.com/reference-architecture-diagrams/latest/network-firewall-inspection-models/nwfw-north-south.html>

## S1-021: B, D, F

Cada requisito tiene su mecanismo: el change set indica Replacement antes de ejecutar; la stack policy deniega las acciones Update:Replace y Update:Delete sobre ese LogicalResourceId; y DeletionPolicy junto con UpdateReplacePolicy en Snapshot cubren el borrado y el reemplazo. DeletionPolicy por sí sola no cubre el reemplazo.

- **A:** Solo impide borrar el stack completo; no evita que un update reemplace la base de datos ni crea snapshots.
- **C:** Conserva los recursos ya aprovisionados si falla una operación, pero un reemplazo que termina bien sigue borrando la base de datos anterior.
- **E:** El drift compara el estado real con la plantilla actual; no predice qué reemplazará la siguiente actualización.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html>  
<https://repost.aws/knowledge-center/cloudformation-recover-stack-resource>

## S1-022: B, E, F

Firewall Manager requiere Organizations con all features, una cuenta administradora y AWS Config en cada cuenta, que le permite detectar recursos nuevos. La política de WAF crea y asocia los web ACL y, con automatic remediation, corrige los recursos no conformes.

- **A:** Depende de cada equipo: no es automático ni impide que un balanceador quede sin protección.
- **C:** Shield Advanced protege contra DDoS; no distribuye reglas de WAF comunes a todas las cuentas.
- **D:** Un web ACL no es un recurso que se pueda compartir con RAM; se asocia a recursos de su cuenta y Región.

<https://aws.amazon.com/blogs/security/centrally-manage-aws-waf-api-v2-and-aws-managed-rules-at-scale-with-firewall-manager/>  
<https://aws.amazon.com/blogs/security/use-aws-firewall-manager-to-deploy-protection-at-scale-in-aws-organizations/>

## S1-023: B

Immutable lanza un conjunto completo de instancias nuevas en un Auto Scaling group separado, junto a las antiguas. Si no superan los health checks, Beanstalk las termina y las originales quedan intactas. Todo ocurre detrás del mismo load balancer, sin cambios de DNS.

- **A:** Mantiene la capacidad, pero después del lote adicional despliega sobre las instancias existentes; un fallo a medias deja versiones mezcladas.
- **C:** Reduce la capacidad en el lote que se actualiza y modifica las instancias existentes.
- **D:** Cumple con instancias nuevas, pero el swap de URL es un cambio de CNAME y los clientes que cachean DNS seguirían en el entorno antiguo.

<https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html>  
<https://aws.amazon.com/blogs/dotnet/seamless-production-deployment-with-elastic-beanstalk/>

## S1-024: A

Con la organizational view activada, la management account o un delegated administrator recibe en EventBridge un único feed con los eventos de Health de toda la organización. Una regla en la cuenta de operaciones los envía al sistema de tickets.

- **B:** Puede funcionar, pero hay que mantener reglas, roles y políticas en 120 cuentas cuando la vista organizativa ofrece un único feed.
- **C:** Introduce polling, roles en todas las cuentas y hasta una hora de retraso.
- **D:** Trusted Advisor da recomendaciones; no publica los mantenimientos programados de AWS Health.

<https://docs.aws.amazon.com/health/latest/ug/aggregating-health-events.html>  
<https://docs.aws.amazon.com/wellarchitected/latest/framework/fnd03-bp03.html>

## S1-025: B

Los Hooks se invocan justo antes de que CloudFormation cree, actualice o borre recursos. En modo FAIL detienen la operación si no cumple; en WARN solo avisan. Un Guard Hook reutiliza las reglas ya escritas y se activa en todas las cuentas mediante StackSets, sea cual sea el origen del despliegue.

- **A:** Config evalúa los recursos una vez creados: es un control de detección y corrección, no preventivo.
- **C:** Las SCP evalúan condition keys de la petición a la API, no plantillas; la mayoría de esas propiedades no tiene una condition key equivalente.
- **D:** Quien despliegue desde la consola o la CLI se salta el pipeline, así que no se cubre cualquier método.

<https://docs.aws.amazon.com/cloudformation-cli/latest/hooks-userguide/hooks-concepts.html>  
<https://aws.amazon.com/blogs/devops/moeve-controlling-resource-deployment-at-scale-with-aws-cloudformation-guard-hooks/>

## S1-026: C

Los eventos PULL_REQUEST_CREATED, PULL_REQUEST_UPDATED y PULL_REQUEST_REOPENED con BASE_REF ^refs/heads/main$ lanzan el build para cada cambio dirigido a main. CodeBuild informa del estado del commit y una regla de protección de rama en GitHub lo convierte en requisito para fusionar.

- **A:** Un PUSH a main ocurre cuando el cambio ya se ha fusionado, demasiado tarde para bloquear el merge.
- **B:** El pipeline corre después del merge, y el rollback de una etapa redespliega una revisión anterior: no revierte commits en GitHub.
- **D:** No se ejecuta en cada cambio propuesto ni aporta un estado que GitHub pueda exigir antes del merge.

<https://docs.aws.amazon.com/codebuild/latest/userguide/github-webhook-events-sdk.html>

## S1-027: A

Con custom networking, el VPC CNI crea las ENI de los pods en la subred indicada en ENIConfig, que puede pertenecer a un CIDR secundario. AWS recomienda el rango 100.64.0.0/10 por no colisionar normalmente con redes corporativas. Los nodos existentes no cambian, por lo que hay que reemplazarlos.

- **B:** Prefix delegation asigna bloques /28 de la misma subred; aumenta la densidad por nodo, pero no crea direcciones en una subred agotada.
- **C:** Los pods ya están asignados a un nodo; más nodos consumirían aún más direcciones de las mismas subredes.
- **D:** El límite no es el número de ENI o IP por instancia, sino las direcciones libres de la subred.

<https://docs.aws.amazon.com/eks/latest/best-practices/custom-networking.html>  
<https://repost.aws/knowledge-center/eks-resolve-cluster-ip-address-issues>  
<https://aws.amazon.com/blogs/containers/automating-custom-networking-to-solve-ipv4-exhaustion-in-amazon-eks/>

## S1-028: A

Con reserved concurrency, el event source mapping sigue leyendo mensajes que la función rechaza por throttling; cada intento suma recepciones hasta agotar maxReceiveCount. Maximum concurrency limita cuántas instancias invoca el propio event source, así que los mensajes esperan en la cola. La reserved concurrency debe ser igual o mayor que esa suma.

- **B:** La provisioned concurrency reduce cold starts, pero no es un límite: sin reserved concurrency la función podría escalar mucho más y saturar la base de datos.
- **C:** Genera más invocaciones y mensajes que reaparecen antes, lo que empeora el throttling.
- **D:** Los mensajes llegarían a la DLQ tras el primer throttling: agrava justo el síntoma que se quiere evitar.

<https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html>  
<https://repost.aws/knowledge-center/lambda-sqs-scaling>

## S1-029: D

Image Builder cubre el ciclo completo: receta con componentes de build y test, programación y distribution settings. Con targetAccountIds copia la AMI a las cuentas y, con launchTemplateConfigurations, crea una versión nueva de la launch template con el nuevo AMI ID y, por defecto, la marca como default. En otra cuenta usa el rol EC2ImageBuilderDistributionCrossAccountRole.

- **A:** Es viable, pero todo (build, pruebas, copia y actualización de plantillas) es código propio que Image Builder ya resuelve con configuración.
- **B:** Compartir launch permissions no copia la AMI a cada cuenta y Región, y las launch templates seguirían apuntando al ID antiguo.
- **C:** Parchea servidores en ejecución (modelo mutable); no prueba, distribuye ni actualiza las launch templates de otras cuentas.

<https://docs.aws.amazon.com/imagebuilder/latest/userguide/dist-using-launch-template.html>  
<https://repost.aws/knowledge-center/image-builder-resolve-tags>

## S1-030: C

Los attributes for access control se pasan como session tags al federar y se evalúan con aws:PrincipalTag. Una única política compara el tag de la instancia con el del principal; si alguien cambia de centro de coste, basta con actualizar el atributo en el IdP. Es ABAC.

- **A:** La pertenencia a grupos no está disponible como condition key de IAM, así que la política no puede compararla con un tag.
- **B:** Todos los ingenieros comparten el mismo rol por cuenta y permission set: un tag en el rol sería igual para todos.
- **D:** aws:RequestTag evalúa los tags enviados en la petición, como al crear recursos; StartInstances no envía tags.

<https://docs.aws.amazon.com/singlesignon/latest/userguide/configure-abac-policies.html>  
<https://aws.amazon.com/blogs/security/access-control-with-iam-identity-center-session-tags/>

## S1-031: B

El buildspec permite referenciar un secreto con secret-id:json-key:version-stage; si no se indica versión, CodeBuild obtiene AWSCURRENT en cada build, por lo que la rotación es transparente. Secrets Manager cifra con KMS y rota de forma programada, y CodeBuild enmascara el valor en los logs.

- **A:** Las variables de pipeline no son un almacén de secretos: el valor es visible y la rotación sería manual.
- **C:** Parameter Store no tiene rotación nativa: habría que escribir y operar la función de rotación completa, con más carga operativa.
- **D:** Cada rotación exige un commit nuevo, no hay rotación automática y el valor exportado a mano puede acabar en los logs.

<https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html>  
<https://aws.amazon.com/blogs/devops/enforcing-zero-trust-dependency-policies-in-aws-codebuild-with-jfrog-curation/>

## S1-032: B

SSM Inventory recopila aplicaciones, versiones y otros metadatos de los managed nodes, incluidos los on-premises. Resource data sync centraliza los datos de varias cuentas y Regiones en un bucket S3 y la integración con Athena (vía AWS Glue) permite consultarlos con SQL.

- **A:** Requiere escribir comandos por sistema operativo y dar formato a la salida; Inventory ya recopila esos datos estructurados.
- **C:** Los findings solo mencionan paquetes con vulnerabilidades conocidas, no el inventario completo.
- **D:** Los logs reflejan cambios recientes, no todo lo instalado, y Logs Insights no equivale a un inventario por nodo.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-inventory-query.html>  
<https://aws.amazon.com/blogs/mt/centrally-track-microsoft-sql-server-licenses-aws-organizations-aws-license-manager-and-aws-systems-manager/>

## S1-033: D

CloudWatch Logs debe poder usar la clave, por lo que su service principal regional tiene que figurar en la key policy. El encryption context contiene el ARN del log group, y condicionar kms:EncryptionContext:aws:logs:arn a ese ARN limita la clave a ese único log group.

- **A:** El agente no cifra los datos del log group; el servicio seguiría sin permiso sobre la clave.
- **B:** Quien cifra es el servicio CloudWatch Logs, no solo el rol que escribe, y S3 no interviene en el log group.
- **C:** CloudWatch Logs solo admite claves simétricas.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/encrypt-log-data-kms.html>  
<https://repost.aws/knowledge-center/cloudwatch-encrypt-log-data>

## S1-034: A

CloudTrail entrega las llamadas a la API a EventBridge en pocos minutos y el evento incluye userIdentity y requestParameters. La función Lambda comprueba puerto y CIDR, llama a RevokeSecurityGroupIngress y notifica la identidad. Es el patrón de respuesta a eventos cuando importa quién hizo el cambio.

- **B:** Bloquea los cambios en todos los puertos, y se pide no afectar al resto.
- **C:** Puede tardar hasta 24 horas, y el resultado de Config identifica el recurso, no a quien hizo el cambio.
- **D:** Solo detecta el problema cuando ya hay tráfico SSH, y los flow logs no contienen la identidad que cambió la regla.

<https://repost.aws/knowledge-center/monitor-security-group-changes-ec2>

## S1-035: B

Los StackSets con permisos service-managed se integran con Organizations: crean los roles necesarios, admiten OUs como destino y, con automatic deployment, despliegan en las cuentas que se incorporan. Un delegated administrator puede operar el StackSet sin usar la management account.

- **A:** Son 120 acciones que mantener a mano, y las cuentas nuevas no reciben nada hasta que alguien edite el pipeline.
- **C:** Depende de que cada propietario lance el producto; no es automático ni garantiza la cobertura.
- **D:** Los permisos self-managed exigen crear los roles de ejecución en cada cuenta y programar la incorporación de cuentas nuevas.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-associate-stackset-with-org.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-manage-auto-deployment.html>

## S1-036: A, D

Por defecto MaximumRetryAttempts es -1: el lote fallido se reintenta hasta que caduca. BisectBatchOnFunctionError divide el lote hasta aislar el registro erróneo y, con reintentos finitos, Lambda lo descarta y sigue. El on-failure destination recibe la información de lo descartado (metadatos en SQS o SNS; en S3, también el contenido).

- **B:** Los registros con la misma partition key siguen bloqueados tras el lote que falla, y los reintentos continúan siendo ilimitados.
- **C:** -1 significa sin límite de antigüedad, que es el valor por defecto y la causa del bloqueo.
- **E:** Un lote mayor contiene más registros válidos afectados por el mismo error.

<https://docs.aws.amazon.com/lambda/latest/dg/services-kinesis-parameters.html>  
<https://aws.amazon.com/blogs/database/gracefully-handle-failed-aws-lambda-events-from-amazon-dynamodb-streams/>

## S1-037: A, B

La documentación recomienda dividir los mensajes visibles entre las instancias InService (backlog per instance) y usar como objetivo el backlog aceptable. Para no perder trabajo, el worker llama a SetInstanceProtection al empezar un job largo y la retira al terminar.

- **C:** El número absoluto de mensajes no tiene en cuenta cuántas instancias hay, así que no cambia de forma proporcional a la capacidad, como necesita target tracking.
- **D:** Reduce la frecuencia, pero cuando haya scale-in se pueden seguir terminando instancias ocupadas.
- **E:** El grace period retrasa las sustituciones por health check en instancias nuevas; no afecta al scale-in.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html>  
<https://aws.amazon.com/blogs/aws/new-instance-protection-for-auto-scaling/>

## S1-038: C, E, F

Al compartir el portfolio con la OU, productos y constraints se mantienen sincronizados. La launch constraint hace que Service Catalog asuma un rol en lugar de usar las credenciales del usuario; si se indica el nombre, cada cuenta usa su propio rol con ese nombre, que debe existir tanto en la cuenta central como en las de destino.

- **A:** Sin launch constraint, CloudFormation usaría los permisos del desarrollador, que no tiene acceso a los servicios subyacentes.
- **B:** Da a los desarrolladores permisos directos sobre los servicios, lo contrario de lo que se pide.
- **D:** El rol por ARN pertenece a la cuenta central; se necesita un rol local en la cuenta donde el desarrollador lanza el producto.

<https://docs.aws.amazon.com/servicecatalog/latest/adminguide/constraints-launch.html>  
<https://docs.aws.amazon.com/servicecatalog/latest/adminguide/catalogs_portfolios_sharing_how-to-share.html>

## S1-039: C

ApplicationStop, BeforeBlockTraffic y AfterBlockTraffic usan la AppSpec y los scripts del último despliegue correcto, no los de la revisión nueva. Por eso corregir el script no sirve. ignoreApplicationStopFailures permite continuar con DownloadBundle; una vez que el despliegue termine bien, la versión corregida pasa a ser la de referencia.

- **A:** Esa opción decide qué hacer si un archivo ya existe en destino durante Install; el fallo ocurre antes, en ApplicationStop.
- **B:** Cambia cuántas instancias se despliegan a la vez, pero el script antiguo seguiría fallando en todas.
- **D:** ApplicationStop se seguiría ejecutando con la AppSpec del último despliegue correcto, que contiene el script defectuoso.

<https://aws.amazon.com/codedeploy/faqs/>  
<https://docs.aws.amazon.com/sdk-for-kotlin/api/latest/codedeploy/aws.sdk.kotlin.services.codedeploy.model/-deployment-info/-builder/ignore-application-stop-failures.html>

## S1-040: C, E, F

El organization trail se crea para toda la organización, incluye las cuentas nuevas y los miembros no pueden modificarlo. Object Lock en compliance mode impide borrar o sobrescribir, incluso al root user. La log file validation genera digest files firmados que permiten verificar la integridad con validate-logs.

- **A:** En governance mode, un usuario con s3:BypassGovernanceRetention puede borrar los objetos.
- **B:** Registra accesos al bucket con entrega best effort; no demuestra criptográficamente que un archivo no se modificó.
- **D:** El administrador de cada cuenta podría detener o borrar su propio trail.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-an-organizational-trail-prepare.html>  
<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-trail-organization.html>  
<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html>  
<https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html>

## S1-041: A

Las stage conditions permiten evaluar reglas cuando la etapa ya ha terminado con éxito. La regla CloudWatchAlarm con wait time vigila la alarma durante el periodo indicado y, si entra en ALARM, el resultado Rollback devuelve la etapa a la última ejecución correcta. El rollback automático por onFailure no sirve porque la acción de despliegue no falla.

- **B:** En modo PARALLEL no está disponible el stage rollback, y ejecutar en paralelo no revierte nada por sí mismo.
- **C:** Sigue dependiendo de una persona, y rechazar la aprobación detiene la ejecución pero no restaura la versión anterior.
- **D:** Ese ajuste solo actúa si la etapa falla. En el escenario el despliegue termina bien y la regresión aparece después.

<https://aws.amazon.com/blogs/devops/enhance-release-control-with-aws-codepipeline-stage-level-conditions/>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-conditions.html>  
<https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html>

## S1-042: A, C, E

La copia cross-account exige activarla en la management account, una política en el vault de destino y una customer managed key compartida (las claves administradas por AWS no se comparten). Vault Lock en compliance mode, pasado el periodo de gracia, es inmutable para cualquier usuario y para AWS.

- **B:** La key policy de una AWS managed key no se puede modificar ni compartir, así que la copia cross-account fallaría.
- **D:** En governance mode un usuario con permisos IAM suficientes puede retirar el bloqueo.
- **F:** Deja expresamente fuera al root user, que podría borrar las copias, y además la SCP se puede modificar.

<https://docs.aws.amazon.com/aws-backup/latest/devguide/create-cross-account-backup.html>  
<https://docs.aws.amazon.com/aws-backup/latest/devguide/vault-lock.html>

## S1-043: D

PutOrganizationConformancePack puede llamarse desde la management account o desde un delegated administrator y despliega reglas y remediaciones en las cuentas miembro. El aggregator de organización reúne la configuración y el cumplimiento de todas las cuentas y Regiones sin autorizaciones individuales.

- **A:** Obliga a gestionar autorizaciones cuenta a cuenta y un script propio; con un aggregator de organización no hacen falta autorizaciones.
- **B:** CloudTrail registra llamadas a la API, no el estado de configuración ni el cumplimiento de los recursos.
- **C:** Un conformance pack no se comparte mediante RAM; evalúa solo la cuenta donde se despliega.

<https://docs.aws.amazon.com/config/latest/APIReference/API_PutOrganizationConformancePack.html>  
<https://aws.amazon.com/blogs/mt/org-aggregator-delegated-admin/>

## S1-044: D

Con partition projection, Athena calcula las particiones y sus ubicaciones a partir de la configuración de la tabla, así que no hay que registrarlas ni ejecutar crawlers. Filtrar por esas columnas limita la lectura a los prefijos S3 correspondientes.

- **A:** Reduce los datos leídos, pero requiere la tarea diaria de carga de particiones que se quiere evitar.
- **B:** Event history solo cubre 90 días de management events, por cuenta y Región.
- **C:** LIMIT y un filtro sobre una columna que no es partición no evitan leer todos los objetos.

<https://repost.aws/knowledge-center/athena-cloudtrail-data-timeout>  
<https://repost.aws/knowledge-center/athena-query-cloudtrail-logs-support>

## S1-045: C

El instance refresh admite checkpoints, hasta 10 alarmas de CloudWatch y auto rollback. El rollback requiere indicar una desired configuration y que el grupo use una versión numerada de la launch template; con $Latest o $Default no hay una versión anterior fija a la que volver.

- **A:** Sin auto rollback, la alarma hace fallar el refresh, pero las instancias ya sustituidas se quedan con la AMI nueva.
- **B:** Sustituye instancias por antigüedad, sin checkpoints, sin alarma y sin rollback.
- **D:** El rollback no está disponible si el grupo usa $Latest o $Default, ni si no se especifica una desired configuration.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-rollback.html>

## S1-046: A, D

Un NAT gateway es redundante solo dentro de su AZ, de ahí uno por AZ con su propia tabla de rutas. El Multi-AZ DB cluster tiene un writer y dos readers en tres AZ: los readers sirven lecturas y son destino del failover, que suele completarse en menos de 35 segundos.

- **B:** La réplica es asíncrona y su promoción es manual; no logra un failover automático en menos de 35 segundos.
- **C:** Sigue siendo un único punto de fallo en una sola AZ y añade mantenimiento.
- **E:** En un despliegue Multi-AZ DB instance el standby no atiende lecturas, y el failover suele tardar más (60-120 segundos).

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html>  
<https://docs.aws.amazon.com/awssupport/latest/user/fault-tolerance-checks.html>

## S1-047: D

La diferencia clave es que warm standby puede atender tráfico de inmediato a capacidad reducida y solo requiere escalar, mientras que pilot light necesita acciones previas. Aurora Global Database replica de forma asíncrona con un retraso típico muy bajo, compatible con un RPO de 1 minuto.

- **A:** Cumple RTO y RPO, pero su coste es precisamente el que la empresa quiere evitar.
- **B:** Restaurar datos y crear la infraestructura suele llevar horas, y el RPO depende de la frecuencia de los backups.
- **C:** Protege los datos, pero no puede atender peticiones hasta desplegar y arrancar servidores, así que no permite pruebas continuas.

<https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html>  
<https://aws.amazon.com/blogs/architecture/disaster-recovery-dr-architecture-on-aws-part-iii-pilot-light-and-warm-standby/>

## S1-048: C, E, F

El agente sondea codedeploy-commands-secure y descarga la revisión desde S3. Sin internet hacen falta los endpoints de interfaz codedeploy y codedeploy-commands-secure, acceso privado a S3 y, según la documentación, enable_auth_policy: true con los permisos codedeploy-commands-secure en el instance profile.

- **A:** Esa política es para el service role de CodeDeploy (Auto Scaling, ELB, tags), no para que el agente consulte comandos.
- **B:** Da salida a internet por IPv6, algo que la política prohíbe.
- **D:** El agente inicia las conexiones hacia el servicio; CodeDeploy no abre conexiones entrantes a la instancia.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/vpc-endpoints.html>  
<https://aws.amazon.com/codedeploy/faqs/>

## S1-049: B, C

El auto-approval delay de cada baseline define cuántos días tras la publicación se aprueba un parche, y el patch group determina qué baseline usa cada nodo. La maintenance window limita cuándo se ejecuta la instalación. Estado actual: AWS recomienda patch policies de Quick Setup y los patch groups ya no se ofrecen en la consola para cuentas y Regiones que no los usaban antes del 22 de diciembre de 2022, pero siguen siendo materia de examen.

- **A:** Scan solo informa del cumplimiento, no instala, y una asociación cada 30 minutos ignora la ventana del domingo.
- **D:** Exige mantener a mano la lista de parches aprobados y aplicaría esa lista también a producción.
- **E:** No existe un evento nativo por cada parche publicado, y además instalaría fuera de la ventana permitida.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-patch-groups.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-aws-runpatchbaseline.html>  
<https://aws.amazon.com/blogs/mt/patching-your-windows-ec2-instances-using-aws-systems-manager-patch-manager/>

## S1-050: B

Con EMF la función escribe un log JSON y CloudWatch extrae las métricas de forma asíncrona, sin llamadas a la API. Las propiedades que no son dimensiones quedan en el evento de log y se consultan con Logs Insights, lo que permite investigar por customer ID sin generar métricas de alta cardinalidad.

- **A:** Quita la latencia, pero añade componentes y también crea una métrica por cliente.
- **C:** Cada valor distinto de una dimensión crea una métrica custom: con millones de clientes el coste se dispara, y se pide lo contrario.
- **D:** Lambda Insights ofrece métricas del runtime (CPU, memoria, red), no métricas de negocio.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Embedded_Metric_Format.html>  
<https://repost.aws/knowledge-center/cloudwatch-push-custom-metrics>

## S1-051: D, E, F

El acceso cross-account a los artefactos exige tres piezas: una customer managed key compartida (la clave aws/s3 no puede compartirse), una bucket policy que admita a la cuenta de producción y un rol en producción que el service role del pipeline pueda asumir. Falta cualquiera de ellas y la acción falla con AccessDenied. Se mantiene un único pipeline en la cuenta de herramientas.

- **A:** Una SCP nunca concede permisos; solo fija el máximo disponible para los principals de la cuenta.
- **B:** La key policy de una AWS managed key no se puede modificar ni compartir con otra cuenta, por eso hace falta una customer managed key.
- **C:** Introduce credenciales de larga duración y CodePipeline no usa access keys para acciones cross-account: usa el rol indicado en roleArn.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html>  
<https://repost.aws/knowledge-center/codepipeline-artifacts-s3>

## S1-052: A

La memoria solo es visible desde el sistema operativo, por lo que se necesita el CloudWatch agent. Con append_dimensions y aggregation_dimensions sobre AutoScalingGroupName se obtiene un valor medio del grupo, que se usa como customized metric en target tracking.

- **B:** Las instancias cambian constantemente y la política actúa sobre el grupo: hace falta una métrica agregada del grupo.
- **C:** Las métricas predefinidas de EC2 Auto Scaling cubren CPU, red y peticiones del ALB, pero no memoria.
- **D:** AWS/EC2 no incluye métricas de memoria; el detailed monitoring solo aumenta la frecuencia de las existentes.

<https://aws.amazon.com/blogs/mt/create-amazon-ec2-auto-scaling-policy-memory-utilization-metric-linux/>

## S1-053: B

build-fanout crea tantos builds como indique parallelism y codebuild-tests-run reparte los archivos de test entre ellos según la sharding strategy (por ejemplo, equal-distribution). No hay que mantener listas y, con fast-fail en false, cada build publica su propio informe.

- **A:** Los cuatro proyectos ejecutarían la suite completa: se multiplica el coste y no baja el tiempo, salvo que se reparta a mano.
- **C:** La suite se ejecuta de forma secuencial; más CPU y caché reducen poco el tiempo y no reparten los tests.
- **D:** build-list obliga a mantener a mano el reparto de carpetas, y fast-fail: true detiene el lote al primer fallo, con lo que se pierden resultados.

<https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test-enable.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/batch-build.html>

## S1-054: A

Según la guía de troubleshooting, un fallo en AllowTraffic sin errores en los logs suele deberse a health checks mal configurados en el load balancer. CodeDeploy espera a que los targets estén healthy; como la ruta de estado cambió, nunca lo consiguen y el evento agota el tiempo.

- **B:** El registro en el target group lo hace CodeDeploy con su service role, no la instancia, y un problema de permisos aparecería como error.
- **C:** Los eventos anteriores terminaron bien en esas instancias, lo que demuestra que el agente funciona.
- **D:** AllowTraffic está reservado para CodeDeploy; no se le pueden asociar scripts.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/troubleshooting-deployments.html>

## S1-055: A, D, E

El SDK envía los segmentos por UDP 2000 al daemon, que en Fargate se ejecuta como sidecar y publica en X-Ray con las credenciales del task role. Las annotations están indexadas para filter expressions; los metadata no. Estado actual: los SDK y el daemon de X-Ray están en modo mantenimiento desde el 25 de febrero de 2026 y AWS recomienda migrar a OpenTelemetry.

- **B:** En Fargate no hay acceso al host ni user data.
- **C:** El execution role lo usa el agente de ECS para descargar imágenes y enviar logs; los contenedores, incluido el daemon, usan el task role.
- **F:** Los metadata se guardan en la traza, pero no se indexan, así que no sirven en filter expressions.

<https://repost.aws/knowledge-center/x-ray-missing-traces>  
<https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-python-segment.html>  
<https://aws.amazon.com/blogs/modernizing-with-aws/net-observability-cloudwatch-aws-x-ray-part3-distributed-trace/>

## S1-056: A, E

El test listener enruta tráfico de prueba al replacement task set sin afectar al listener de producción. El hook AfterAllowTestTraffic se ejecuta cuando ese tráfico ya está activo y antes de mover el de producción; si la función Lambda informa Failed, el despliegue falla y los clientes siguen en el task set original.

- **B:** BeforeInstall se ejecuta antes de crear el replacement task set, así que todavía no hay nada que probar. Además, el resultado se comunica con la API, no con un exit code.
- **C:** ValidateService es un hook de despliegues EC2/on-premises. En ECS los hooks son funciones Lambda.
- **D:** Un canary envía el 10 % del tráfico real de clientes a la versión nueva, y el requisito es validar antes de que llegue ningún cliente.

<https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html>  
<https://repost.aws/knowledge-center/codedeploy-deployment-timeout-errors>

## S1-057: B

continue-update-rollback retoma el rollback y, con --resources-to-skip, marca como completado el recurso que no puede restaurarse, de modo que el stack llega a UPDATE_ROLLBACK_COMPLETE. Después hay que alinear la plantilla y la realidad, porque CloudFormation asume que el recurso omitido existe.

- **A:** En UPDATE_ROLLBACK_FAILED no se puede actualizar el stack; primero hay que completar el rollback.
- **C:** La detección de drift solo informa de diferencias; no modifica ni recrea recursos.
- **D:** Borrar el stack elimina los recursos que atienden producción y provoca una interrupción.

<https://repost.aws/knowledge-center/cloudformation-update-rollback-failed>  
<https://aws.amazon.com/blogs/devops/continue-rolling-back-an-update-for-aws-cloudformation-stacks-in-the-update_rollback_failed-state/>

## S1-058: D

Las notificaciones de S3 no admiten prefijos solapados para el mismo tipo de evento, y logs/ se solapa con logs/app/. Al activar EventBridge, el bucket envía todos los eventos y cada regla filtra de forma independiente, incluso por detail.object.size con comparación numérica.

- **A:** Inventory genera informes diarios o semanales: no reacciona a la creación de cada objeto.
- **B:** S3 no filtra por tamaño, y cambiar el tipo de evento o el sufijo dejaría fuera objetos que los equipos necesitan.
- **C:** Funciona, pero es justamente código de filtrado propio.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-filtering.html>  
<https://repost.aws/knowledge-center/eventbridge-rule-monitors-s3>

## S1-059: B

La estrategia de usuarios alternos mantiene dos usuarios y cambia la contraseña del que no está en uso, de modo que las credenciales anteriores siguen siendo válidas tras la rotación. Como la mayoría de usuarios no puede clonarse a sí mismo, la función necesita credenciales de superuser en otro secreto.

- **A:** Tras cambiar la contraseña del único usuario, la versión anterior ya no es válida en la base de datos.
- **C:** Debilita la política de rotación, y reiniciar también interrumpe el servicio.
- **D:** Reduce el número de errores, pero no elimina el intervalo en el que la contraseña anterior deja de ser válida.

<https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html>  
<https://docs.aws.amazon.com/secretsmanager/latest/userguide/tutorials_rotation-alternating.html>

## S1-060: C

Macie identifica datos sensibles en S3. Con Organizations, la cuenta administradora gestiona todas las cuentas miembro; el automated sensitive data discovery analiza muestras de los buckets de forma continua e incorpora los nuevos. Los findings llegan a EventBridge en la cuenta administradora.

- **A:** S3 Protection analiza eventos de acceso para detectar amenazas; no inspecciona el contenido de los objetos.
- **B:** Config evalúa la configuración del bucket (cifrado, acceso público), no los datos que contiene.
- **D:** Inspector busca vulnerabilidades de software en EC2, ECR y Lambda, no datos personales en S3.

<https://aws.amazon.com/macie/features/>  
<https://docs.aws.amazon.com/macie/latest/APIReference/automated-discovery-configuration.html>  
<https://aws.amazon.com/blogs/security/building-sensitive-data-remediation-workflows-in-multi-account-aws-environments/>

## S1-061: D

El modo por defecto, SUPERSEDED, deja que una ejecución más reciente adelante a otra anterior. QUEUED procesa las ejecuciones una a una en el orden en que se encolan y requiere un pipeline V2, justo lo que pide la auditoría.

- **A:** Mientras la transición está deshabilitada, en modo SUPERSEDED las ejecuciones nuevas siguen reemplazando a las que esperan.
- **B:** Las ejecuciones corren a la vez y de forma independiente, así que no se garantiza que lleguen a producción en orden.
- **C:** En SUPERSEDED una ejecución más reciente puede seguir adelantando a otra; la aprobación no cambia el modo de ejecución.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html>

## S1-062: C

El external access analyzer con la organización como zone of trust solo informa del acceso concedido a principals externos. El unused access analyzer vigila roles, claves, contraseñas y permisos sin uso durante el periodo configurado. Son dos analizadores distintos y pueden gestionarse desde el delegated administrator.

- **A:** Con la cuenta como zone of trust, lo compartido con otras cuentas de la organización generaría findings.
- **B:** GuardDuty detecta actividad sospechosa; no analiza políticas de recursos ni inactividad de roles.
- **D:** Detective ayuda a investigar la causa de un finding; no genera findings de acceso externo o sin uso.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-findings.html>  
<https://aws.amazon.com/blogs/security/iam-access-analyzer-simplifies-inspection-of-unused-access-in-your-organization/>

## S1-063: B

El switchover (antes llamado managed planned failover) sincroniza el secundario con el primario antes de cambiar los roles, por lo que el RPO es 0 y se conserva la topología. Está pensado para operaciones controladas con todos los clusters sanos, y se repite en sentido inverso para volver.

- **A:** El failover es para cortes no planificados y su RPO es distinto de cero, según el retraso de replicación.
- **C:** Se pierden los cambios posteriores al snapshot y no hay replicación hacia la Región original.
- **D:** Rompe la topología: después habría que recrear la replicación y volver a sincronizar.

<https://docs.aws.amazon.com/r53recovery/latest/dg/aurora-global-database-block.html>  
<https://aws.amazon.com/blogs/database/managed-planned-failovers-with-amazon-aurora-global-database/>

## S1-064: B

ECS cluster auto scaling ajusta el Auto Scaling group según lo que necesitan las tareas, incluidas las que están en espera de capacidad. Managed termination protection impide que se terminen instancias con tareas; requiere managed scaling y scale-in protection activada en el Auto Scaling group.

- **A:** Mejora algo, pero la reserva no refleja las tareas que no se pueden colocar, y el drenaje requiere una función propia.
- **C:** Añade un componente que mantener y no evita que el scale-in elija una instancia con tareas.
- **D:** Reimplementa con código propio lo que hace ECS cluster auto scaling.

<https://repost.aws/knowledge-center/ecs-retain-instances-running-tasks-auto-scaling>  
<https://repost.aws/knowledge-center/ecs-service-not-steady-state>

## S1-065: D

AppConfig separa la configuración del código: los validators (JSON Schema o Lambda) rechazan valores incorrectos, la deployment strategy reparte el cambio en el tiempo y las alarmas asociadas al environment provocan el rollback durante el despliegue y el bake time.

- **A:** Parameter Store no valida contra un esquema propio ni ofrece despliegue gradual o reversión por alarma.
- **B:** Habría que desarrollar la validación, el despliegue progresivo y la reversión; además, el cambio malo ya se habría leído.
- **C:** Cada cambio de flag se convierte en un despliegue de aplicación, que es justo lo que se quiere evitar.

<https://aws.amazon.com/blogs/mt/best-practices-for-validating-aws-appconfig-feature-flags-and-configuration-data/>  
<https://docs.aws.amazon.com/sdk-for-python/v4/reference/clients/appconfig/operations/create_deployment_strategy/>

## S1-066: B, C

La anomaly detection entrena un modelo con los patrones horarios, diarios y semanales y crea una banda de valores esperados. La composite alarm evalúa el estado de otras alarmas con una expresión booleana; si las alarmas subyacentes no tienen acciones, el equipo recibe una sola notificación.

- **A:** Aumenta las alarmas falsas y no agrupa las notificaciones.
- **D:** Se avisaría antes, pero se seguirían recibiendo 15 notificaciones por incidente.
- **E:** No detecta una caída anómala en horas punta, porque el valor seguiría por encima del mínimo histórico.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Create_Anomaly_Detection_Alarm.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-combining.html>

## S1-067: A

Con un origin group, si el origen primario devuelve uno de los códigos configurados o no responde, CloudFront repite la petición al secundario. Solo se aplica a GET, HEAD y OPTIONS, que es el caso. S3 Cross-Region Replication mantiene la copia.

- **B:** Los usuarios dejarían de pasar por CloudFront y el cambio dependería de health checks y de la caché de DNS.
- **C:** Modificar la distribución lleva tiempo y es código propio; el origin group lo resuelve en cada petición.
- **D:** Un TTL alto no garantiza que el objeto esté en caché, y los que falten seguirían dando 503.

<https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorOriginGroups.html>  
<https://aws.amazon.com/blogs/networking-and-content-delivery/improve-web-application-availability-with-cloudfront-and-route53-hybrid-origin-failover/>

## S1-068: D

ACM renueva automáticamente los certificados que emite si están en uso y el registro CNAME de validación sigue en DNS. Los importados no se renuevan solos: únicamente se pueden vigilar. Para CloudFront el certificado debe estar en us-east-1.

- **A:** Avisa a tiempo, pero la renovación sigue siendo manual; ACM no renueva certificados importados.
- **B:** La managed renewal no está disponible para certificados importados, ni la puede iniciar una alarma.
- **C:** CloudFront solo admite certificados de ACM que estén en us-east-1.

<https://aws.amazon.com/blogs/security/how-to-monitor-expirations-of-imported-certificates-in-aws-certificate-manager-acm/>  
<https://docs.aws.amazon.com/acm/latest/userguide/supported-events.html>  
<https://repost.aws/knowledge-center/migrate-ssl-cert-us-east>

## S1-069: D

Default Host Management Configuration permite que Systems Manager gestione instancias EC2 sin instance profile. Requiere IMDSv2 y SSM Agent 3.2.582.0 o posterior, ambos presentes en el escenario, y se activa por cuenta y Región (o para toda la organización con Quick Setup). Las instancias nuevas quedan cubiertas sin más acciones.

- **A:** Es viable, pero requiere mantener regla, función y permisos, y puede interferir con perfiles que se añadan después.
- **B:** Las hybrid activations son para servidores fuera de EC2; habría que registrar cada instancia una a una.
- **C:** State Manager actúa sobre managed nodes; una instancia que no está gestionada no puede recibir la asociación.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/fleet-manager-default-host-management-configuration.html>  
<https://aws.amazon.com/blogs/mt/enable-management-of-your-amazon-ec2-instances-in-aws-systems-manager-using-default-host-management-configuration/>

## S1-070: B, C, F

Se necesita una pila completa por Región (endpoints regionales con el mismo custom domain), un enrutamiento que combine latencia y salud (Route 53 latency con health checks) y una capa de datos activa-activa. Las global tables de DynamoDB aceptan lecturas y escrituras en cualquier réplica y, en el modo MREC por defecto, replican normalmente en menos de un segundo.

- **A:** Un endpoint edge-optimized mejora la conexión del cliente, pero la API sigue en una sola Región, que es el punto único de fallo.
- **D:** DAX es una caché dentro de la VPC de su Región, no un mecanismo de replicación ni de escritura multi-Región.
- **E:** El simple routing no tiene en cuenta latencia ni estado de salud, así que seguiría enviando usuarios a la Región caída.

<https://repost.aws/knowledge-center/api-gateway-deploy-multiple-regions>  
<https://docs.aws.amazon.com/apigateway/latest/developerguide/dns-failover.html>  
<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html>

## S1-071: A

Con AutoPublishAlias, SAM publica una versión y actualiza el alias; con DeploymentPreference crea los recursos de CodeDeploy que desplazan el tráfico. Canary10Percent10Minutes envía el 10 % durante 10 minutos y luego el resto, y si una alarma de la lista entra en ALARM se revierte automáticamente. La invocación debe usar el alias.

- **B:** Reproduce a mano lo que CodeDeploy hace por SAM: hay que programar el cambio de pesos, la espera y el rollback.
- **C:** La promoción y la reversión dependerían de un script propio; el canary de API Gateway no revierte solo ante una alarma.
- **D:** Duplica la infraestructura, depende de la caché de DNS y el paso del 10 % al 100 % tendría que automatizarse aparte.

<https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/automating-updates-to-serverless-apps.html>

## S1-072: A, B

Una data protection policy a nivel de cuenta se aplica a los log groups actuales y futuros, y enmascara los datos en todos los puntos de salida: Logs Insights, metric filters y subscription filters. Solo quien tiene logs:Unmask puede ver el valor original. El enmascaramiento actúa en la ingesta: los eventos anteriores a la política no quedan enmascarados y hay que tratarlos aparte.

- **C:** Exige mantener código y deja los valores originales visibles en el log group de origen.
- **D:** Macie analiza objetos de Amazon S3, no log groups, y no modifica los datos que encuentra.
- **E:** Impediría que los desarrolladores busquen en los logs, algo que deben seguir haciendo.

<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html>  
<https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/cloudwatch-logs-data-protection-policies.html>  
<https://docs.aws.amazon.com/macie/latest/user/what-is-macie.html>

## S1-073: A, D

Quien puede pasar un rol a un servicio obtiene, en la práctica, los permisos de ese rol. El elemento Resource de iam:PassRole limita qué roles se pueden pasar (arn:aws:iam::111122223333:role/app/*) y la condition key iam:PassedToService limita a qué servicios. Juntos permiten seguir usando los roles de aplicación, solo con EC2 y Lambda.

- **B:** El ingeniero no llama a AssumeRole: es el servicio EC2 quien asume el rol, por lo que ese deny no interviene.
- **C:** La documentación de IAM advierte que controlar iam:PassRole con etiquetas del rol y ResourceTag no da resultados fiables.
- **E:** PassRole es un permiso, no una llamada a la API, y CloudTrail no genera eventos PassRole; además sería una reacción posterior, no una prevención.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html>  
<https://aws.amazon.com/blogs/security/how-to-use-the-passrole-permission-with-iam-roles/>  
<https://repost.aws/knowledge-center/iam-passrole-error>

## S1-074: B

El bootstrap de cada cuenta y Región de destino crea los roles que usa la CDK. --trust permite que la cuenta de herramientas los asuma y --cloudformation-execution-policies define los permisos del rol de ejecución de CloudFormation, que en las guías suele ser AdministratorAccess y conviene restringir en producción.

- **A:** Introduce credenciales de larga duración cuando el bootstrap ya crea roles que se asumen con credenciales temporales.
- **C:** La confianza está al revés: es la cuenta de destino la que debe confiar en la cuenta que despliega.
- **D:** --trust-for-lookup solo permite leer información del entorno durante el synth; no autoriza despliegues.

<https://aws.amazon.com/blogs/developer/cdk-pipelines-continuous-delivery-for-aws-cdk-applications/>  
<https://repost.aws/knowledge-center/cdk-cross-account-parameters>

## S1-075: A

Por defecto, si falla la fase build CodeBuild sigue ejecutando post_build, por eso la imagen se sube aunque el build acabe como fallido. on-failure: ABORT detiene el build en esa fase. Otra opción válida sería comprobar CODEBUILD_BUILD_SUCCEEDING (0 si el build está fallando) antes del docker push.

- **B:** CONTINUE pasa a la fase siguiente, es decir, mantiene justamente el comportamiento que se quiere evitar.
- **C:** El bloque finally se ejecuta aunque fallen los commands; un fallo ahí marca la fase como fallida, pero no impide que corra post_build.
- **D:** Los report groups muestran resultados; no controlan las transiciones entre fases del build.

<https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/view-build-details-phases.html>  
<https://docs.aws.amazon.com/codebuild/latest/userguide/build-env-ref-env-vars.html>
