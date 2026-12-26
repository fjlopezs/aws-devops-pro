# Preguntas D6: respuestas

## D6-001: C

El role tiene todos los permisos en su identity-based policy, así que el bloqueo viene de un techo. Un SCP debe permitir la acción en cada nivel (root, OUs y cuenta); si falta en uno, el resultado es un implicit deny aunque el principal sea administrador. Que funcione en otra OU confirma la causa.

- **A:** Trusted access permite a un servicio operar en la organización; no autoriza llamadas de los principals a DynamoDB.
- **B:** La trust policy solo decide quién asume el role; no limita qué servicios puede llamar la sesión.
- **D:** AdministratorAccess permite todas las acciones sobre todos los recursos, incluido el data plane.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html>

## D6-002: A

El permissions boundary fija el máximo de cada role creado. La condición iam:PermissionsBoundary en CreateRole, AttachRolePolicy y PutRolePolicy obliga a usarlo, y negar su eliminación o edición evita que lo quiten después. Afecta solo a los roles de los equipos, no a los de plataforma.

- **B:** iam:PassedToService aplica a iam:PassRole y restringe el servicio receptor, no los permisos del role creado.
- **C:** Access Analyzer genera y analiza políticas, pero no impide crear un role con más permisos.
- **D:** El SCP limitaría a toda la cuenta, incluidos los roles del equipo de plataforma, y no distingue los roles nuevos.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html>

## D6-003: B

Con un IAM OIDC provider, GitHub presenta un JWT y AWS STS devuelve credenciales temporales por AssumeRoleWithWebIdentity. La condición sobre el claim sub limita el acceso al repositorio y a la rama; aud se fija a sts.amazonaws.com. No queda ninguna credencial larga ni infraestructura que mantener.

- **A:** Elimina las keys, pero obliga a operar instancias y cualquier repositorio de la organización podría usar el role.
- **C:** Siguen siendo credenciales largas, y el workflow necesitaría otras credenciales para leer el secreto.
- **D:** Validar solo aud dejaría asumir el role desde cualquier repositorio; además IAM exige evaluar el claim sub para GitHub.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-idp_oidc.html>

## D6-004: D

Es el problema del confused deputy entre cuentas. El vendor genera un external ID único por cliente y lo envía en cada AssumeRole; la trust policy lo exige con sts:ExternalId. Si otro cliente da el ARN de este role, el vendor enviará el ID de ese otro cliente y la llamada falla.

- **A:** Entrega credenciales largas, y la IP del vendor es la misma para todos sus clientes, así que el problema persiste.
- **B:** aws:SourceAccount protege llamadas hechas por servicios de AWS, no un AssumeRole desde la cuenta de un tercero.
- **C:** El vendor no pertenece a la organización de la empresa: la condición bloquearía su acceso legítimo.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html>

## D6-005: A

Usar las credenciales de un role para asumir otro es role chaining, y STS limita esa sesión a 1 hora sea cual sea la duración máxima del role; pedir más hace fallar la llamada. La solución es volver a asumir el role antes de que caduque, algo que los SDK hacen solos con un provider de tipo assume role.

- **B:** TagSession permite pasar tags de sesión; no afecta a la duración.
- **C:** El límite de 1 hora viene del role chaining y no depende de la duración máxima de ninguno de los dos roles.
- **D:** GetSessionToken no está pensado para sesiones de role, y el límite del encadenamiento seguiría aplicando.

<https://repost.aws/knowledge-center/iam-role-chaining-limit>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_sts-comparison.html>

## D6-006: D

Las peticiones firmadas con access keys largas no incluyen la clave aws:MultiFactorAuthPresent. Con Bool, una clave ausente no coincide y el Deny no aplica. Con BoolIfExists la condición se considera cumplida si la clave falta, y se deniega.

- **A:** Denegaría justo a quienes sí usaron MFA y dejaría pasar al resto.
- **B:** Solo indica si un servicio llama en nombre del principal; las llamadas de la CLI sin MFA seguirían sin denegarse.
- **C:** aws:TokenIssueTime sirve para invalidar sesiones temporales antiguas, no para comprobar MFA.

<https://repost.aws/knowledge-center/mfa-iam-user-aws-cli>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_examples_ec2_require-mfa.html>

## D6-007: B

IAM Identity Center centraliza el acceso a todas las cuentas con permission sets asignados a grupos. SAML autentica y SCIM aprovisiona y desaprovisiona usuarios y grupos desde el IdP, de modo que la baja se propaga sola. No hay que mantener providers ni roles cuenta por cuenta.

- **A:** Funciona para autenticar, pero hay que mantener providers y roles en 60 cuentas y el mapeo en el IdP: más administración.
- **C:** Cognito está pensado para usuarios finales de aplicaciones, no para el acceso de empleados a muchas cuentas.
- **D:** Sin SCIM las altas y bajas dependen de un script propio; no es automático ni de bajo mantenimiento.

<https://docs.aws.amazon.com/singlesignon/latest/userguide/users-groups-provisioning.html>

## D6-008: C

Con alternating users la rotación actualiza un usuario clonado mientras el actual sigue siendo válido, y luego cambia AWSCURRENT. Siempre hay un juego de credenciales utilizable. Requiere un secreto con superuser para crear el clon, y ya existe.

- **A:** Mueve o acota el momento de los fallos, pero no los elimina.
- **B:** AWSPENDING puede no estar aún aplicada ni probada; mitiga después del fallo, no lo evita.
- **D:** La réplica recibe el mismo valor rotado; la ventana en la que la contraseña antigua ya no vale sigue existiendo.

<https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html>

## D6-009: B

El acceso cross-account requiere tres piezas: resource policy, identity-based policy y permiso sobre la KMS key. La key gestionada por AWS aws/secretsmanager no permite uso desde otra cuenta ni editar su key policy; hay que recifrar con una customer managed key que conceda kms:Decrypt al role, y dar ese permiso también en el role.

- **A:** Las key policies de las AWS managed keys no se pueden modificar.
- **C:** La réplica de Secrets Manager es entre Regiones de la misma cuenta, no entre cuentas.
- **D:** El endpoint cambia el camino de red; el fallo es de autorización sobre la key.

<https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html>

## D6-010: C

EKS Pod Identity usa el principal pods.eks.amazonaws.com, idéntico para todos los clusters, y no necesita un OIDC provider por cluster. Añade session tags como kubernetes-namespace, que se usan con aws:PrincipalTag. Los nodos son EC2 Linux, que es el entorno soportado.

- **A:** IRSA necesita confiar en el provider federado concreto; con el root de la cuenta AssumeRoleWithWebIdentity no funciona.
- **B:** Introduce credenciales largas y no aporta tags de namespace a las políticas.
- **D:** Todos los pods del nodo heredarían los permisos; RBAC controla la API de Kubernetes, no la de AWS.

<https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html>  
<https://docs.aws.amazon.com/eks/latest/userguide/pod-id-abac.html>

## D6-011: A

Las credenciales temporales no se pueden borrar. La política que adjunta Revoke active sessions (AWSRevokeOlderSessions) deniega todo a las sesiones con aws:TokenIssueTime anterior a un instante. Las aplicaciones legítimas vuelven a asumir el role y siguen funcionando.

- **B:** El cambio aplica a sesiones nuevas; las robadas durarían hasta su caducidad original.
- **C:** Corta el acceso, pero también interrumpe las aplicaciones y rompe referencias al ID único del role.
- **D:** La trust policy solo afecta a nuevas llamadas AssumeRole; las sesiones ya emitidas siguen siendo válidas.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html>  
<https://docs.aws.amazon.com/guardduty/latest/ug/compromised-creds.html>

## D6-012: D

Con centralized root access, la management account o el delegated administrator de IAM llama a sts:AssumeRoot con la task policy S3UnlockBucketPolicy. Obtiene una sesión de máximo 15 minutos limitada a esa tarea, sin crear credenciales root permanentes.

- **A:** Ese role es un principal más de la cuenta, así que el Deny explícito de la bucket policy también lo bloquea.
- **B:** Un SCP no concede permisos y nunca anula un Deny explícito.
- **C:** Obliga a crear credenciales root completas, con mucho más privilegio y riesgo del necesario.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_root-user.html>  
<https://aws.amazon.com/blogs/security/secure-root-user-access-for-member-accounts-in-aws-organizations/>

## D6-013: B

CheckNoNewAccess usa razonamiento automático para comparar la política nueva con una de referencia y devuelve PASS o FAIL. Se invoca desde la CLI en el pipeline, sin escribir lógica propia de comparación.

- **A:** ValidatePolicy revisa gramática y buenas prácticas de una sola política; no la compara con una referencia.
- **C:** Obliga a enumerar acciones y recursos y a programar la comparación; no analiza todas las posibilidades.
- **D:** Analiza permisos sin usar de identidades ya desplegadas, no una política antes del despliegue.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-custom-policy-checks.html>

## D6-014: C, D

El RCP limita los recursos de las cuentas miembro incluso frente a principals externos; aws:PrincipalOrgID identifica a la organización y la excepción aws:PrincipalIsAWSService mantiene la escritura de los servicios. El external access analyzer con zona de confianza de organización informa de las políticas que ya permiten acceso externo.

- **A:** Busca permisos y credenciales sin usar, no acceso externo a recursos.
- **B:** Los SCPs solo afectan a principals de la organización; no limitan a los externos.
- **E:** Limita al role, pero no impide que un principal externo use una bucket policy ya abierta.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-resources.html>

## D6-015: A, E, F

Identity Center envía el atributo como session tag, la política compara aws:ResourceTag/project con aws:PrincipalTag/project y, como la autorización depende de los tags, hay que impedir que los ingenieros los modifiquen. Un proyecto nuevo solo necesita el atributo y el tag.

- **B:** Es RBAC con ARNs fijos: cada proyecto o instancia nueva exige cambiar políticas.
- **C:** Solo sirve para informes de costes; no interviene en la autorización.
- **D:** aws:RequestTag se refiere a tags enviados en la petición; StartInstances y StopInstances no envían tags.

<https://docs.aws.amazon.com/singlesignon/latest/userguide/configure-abac-policies.html>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_examples_ec2-start-stop-match-tags.html>

## D6-016: A, D

IAM Roles Anywhere cambia un certificado X.509 por credenciales temporales. El trust anchor registra la CA existente y el profile indica qué roles se pueden asumir. La trust policy debe confiar en rolesanywhere.amazonaws.com y condicionar por atributos del certificado; sin esa condición valdría cualquier certificado de la CA.

- **B:** ACM guarda certificados para servicios integrados; no los convierte en credenciales de IAM.
- **C:** Los instance profiles solo se asocian a instancias EC2.
- **E:** Seguiría dependiendo de las access keys del IAM user.

<https://docs.aws.amazon.com/rolesanywhere/latest/userguide/trust-model.html>  
<https://docs.aws.amazon.com/rolesanywhere/latest/userguide/authentication-create-session.html>

## D6-017: C

Firewall Manager aplica una política de WAF a toda la organización, cubre recursos y cuentas nuevos y corrige con automatic remediation. Los first y last rule groups son del administrador, y los equipos añaden reglas propias entre ambos.

- **A:** StackSets cubre cuentas nuevas, pero no asocia la web ACL a ALBs creados después ni corrige cambios manuales.
- **B:** Solo detecta; no asocia la web ACL ni corrige sin construir la remediación aparte.
- **D:** Una web ACL no se comparte por RAM para asociarla a ALBs de otras cuentas.

<https://docs.aws.amazon.com/waf/latest/developerguide/fms-prereq.html>  
<https://docs.aws.amazon.com/waf/latest/developerguide/working-with-policies.html>

## D6-018: A

CloudFront solo usa certificados de ACM de us-east-1, mientras que el ALB los necesita en su propia Región. Con validación DNS, ACM renueva solo mientras el CNAME exista y el certificado esté en uso.

- **B:** CloudFront no puede usar certificados de ACM de eu-west-1.
- **C:** La validación por email exige que alguien apruebe cada renovación.
- **D:** ACM no renueva certificados importados.

<https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html>  
<https://docs.aws.amazon.com/acm/latest/userguide/dns-renewal-validation.html>

## D6-019: D

El cifrado de RDS no se activa en una instancia existente. Copiar el snapshot indicando una KMS key produce una copia cifrada, y la instancia restaurada desde ella queda cifrada; después se redirige la aplicación. La ventana de mantenimiento permite parar las escrituras durante el cambio. Hoy también se puede cifrar con una read replica en la misma Region o con un blue/green deployment, que reducen la parada; ninguna de esas vías aparece entre las opciones.

- **A:** No existe la opción de activar el cifrado modificando una instancia existente.
- **B:** Los parámetros de TLS cifran en tránsito; un parameter group no se asocia a una KMS key.
- **C:** El cifrado por defecto de EBS solo afecta a volúmenes nuevos de EC2 y no cambia el almacenamiento de RDS.

<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.Encryption.html>  
<https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RestoreFromSnapshot.html>

## D6-020: B

Auto Scaling lanza con su service-linked role, que no hereda los permisos del administrador. Con la key en otra cuenta, hay que crear desde la cuenta del Auto Scaling group un grant que nombre a ese role como grantee principal.

- **A:** Los snapshots cifrados con la AWS managed key no se pueden compartir con otra cuenta.
- **C:** El instance profile actúa cuando la instancia ya corre; el fallo ocurre al crear los volúmenes.
- **D:** Los service-linked roles no admiten cambios en sus permisos.

<https://docs.aws.amazon.com/autoscaling/ec2/userguide/key-policy-requirements-EBS-encryption.html>

## D6-021: A

S3 Bucket Keys genera una key intermedia a nivel de bucket y reduce las llamadas de S3 a KMS, con lo que bajan el throttling y el coste. Se activa en la configuración del bucket y sigue usando la customer managed key, sin tocar las aplicaciones.

- **B:** Dejaría de usar la customer managed key, que es un requisito.
- **C:** Repartir entre Regiones complica las escrituras, y el número de llamadas y su coste no bajan.
- **D:** La rotación no influye en el número de operaciones criptográficas.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/serv-side-encryption.html>

## D6-022: C

En compliance mode ninguna identidad, ni siquiera root, puede borrar una versión protegida ni acortar su retención. Una retención por defecto de 7 años la aplica a cada objeto nuevo.

- **A:** Quien tenga s3:BypassGovernanceRetention puede saltarse la retención.
- **B:** La bucket policy se puede cambiar; no garantiza 7 años de inmutabilidad.
- **D:** El root user con MFA podría borrar versiones, así que no es inmutable.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html>  
<https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock-managing.html>

## D6-023: D

Una rate-based rule cuenta peticiones por IP en una ventana y bloquea a la que supera el límite, sin mantener listas. El scope-down statement la restringe a /login. No requiere suscripción.

- **A:** Las IPs cambian constantemente; la lista manual siempre iría por detrás.
- **B:** Implica una suscripción con compromiso, que el presupuesto descarta.
- **C:** Las NACL tienen pocas reglas, afectan a todo el tráfico y no distinguen el path.

<https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based.html>

## D6-024: A

Sin appliance mode, el Transit Gateway puede enviar la ida y la vuelta por AZs distintas. El endpoint del firewall que recibe la respuesta no vio el inicio de la conexión y la descarta. Appliance mode en el attachment de la VPC de inspección mantiene el flujo en la misma AZ.

- **B:** Enviar al motor stateful es lo que ya ocurre; el problema es la asimetría.
- **C:** El orden de reglas no corrige un flujo que llega partido entre dos endpoints.
- **D:** Afecta a resolución de nombres y referencias entre security groups, no a la simetría del routing.

<https://docs.aws.amazon.com/network-firewall/latest/developerguide/vpc-config-tgw-multi-az.html>

## D6-025: C

Route 53 Resolver DNS Firewall filtra las consultas que pasan por el Resolver, con listas gestionadas de dominios maliciosos y reglas avanzadas para DNS tunneling y DGA. Firewall Manager lo despliega en todas las cuentas desde un punto central.

- **A:** Flow logs no contienen nombres de dominio ni capturan el tráfico al DNS de Amazon, y Athena no bloquea.
- **B:** WAF inspecciona HTTP en recursos concretos y no se asocia a un NAT gateway.
- **D:** Los security groups no tienen reglas Deny ni filtran el tráfico al resolver de Amazon.

<https://docs.aws.amazon.com/Route53/latest/APIReference/API_route53resolver_FirewallRule.html>  
<https://docs.aws.amazon.com/waf/latest/developerguide/working-with-policies.html>

## D6-026: B

La rotación automática de keys simétricas con material de KMS admite un período de 90 a 2.560 días. Conserva el key ID y el ARN y guarda el material anterior, así que los objetos antiguos se descifran sin cambios.

- **A:** La réplica comparte el mismo material; promoverla no genera material nuevo.
- **C:** Cambia el ARN, y las aplicaciones que lo usan no se pueden modificar.
- **D:** No se puede importar material en una key con origen AWS_KMS, y sería más trabajo.

<https://docs.aws.amazon.com/kms/latest/developerguide/conditions-kms.html>  
<https://aws.amazon.com/kms/faqs/>

## D6-027: D

Las automation rules solo modifican campos del finding (severidad, workflow, notas). Para actuar hace falta EventBridge: una regla sobre Security Hub Findings - Imported que lance un runbook de Systems Manager Automation con un role en la cuenta afectada.

- **A:** Las custom actions las lanza una persona desde la consola y no se asocian a automation rules.
- **B:** Solo ocultaría el problema: marca el finding como resuelto sin cambiar el bucket.
- **C:** La agregación replica findings; no da a las automation rules capacidad de cambiar recursos.

<https://docs.aws.amazon.com/securityhub/latest/userguide/automation-rules.html>  
<https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-cwe-integration-types.html>

## D6-028: A, C, D

El Deny con aws:SecureTransport false obliga a TLS. El cifrado por defecto con la key indicada cubre a los clientes sin headers. El tercer paso cierra el caso de un cliente que pide explícitamente otro cifrado u otra key, sin afectar a quien no envía headers.

- **B:** Rechazaría a los clientes que no envían headers, y esas subidas deben seguir funcionando.
- **E:** Evita el acceso público, pero no obliga a usar TLS ni una key concreta.
- **F:** SSE-S3 no usa la customer managed key, y Bucket Keys solo aplica a SSE-KMS.

<https://docs.aws.amazon.com/AmazonS3/latest/userguide/serv-side-encryption.html>  
<https://aws.amazon.com/blogs/mt/aws-config-auto-remediation-s3-compliance/>

## D6-029: A, B

Macie descubre datos sensibles en S3; con un delegated administrator y auto-enable cubre cuentas actuales y futuras. Publica sus findings en EventBridge, desde donde una regla lanza la función que mueve el objeto.

- **C:** GuardDuty detecta actividad sospechosa, no clasifica el contenido de los objetos.
- **D:** Macie no aplica acciones, y Lifecycle cambia de clase o expira objetos, no los mueve de bucket.
- **E:** Inspector busca vulnerabilidades en cómputo, imágenes y código, no datos en S3.

<https://docs.aws.amazon.com/macie/latest/user/discovery-asdd-results-s3-findings.html>  
<https://docs.aws.amazon.com/macie/latest/user/discovery-results-repository-s3.html>

## D6-030: C, E

Para descargar de ECR en subnets sin salida hacen falta ecr.api, ecr.dkr y S3 (las capas están en S3), además de logs para CloudWatch. La endpoint policy de S3 con aws:ResourceOrgID limita los destinos a la organización, y debe permitir la lectura del bucket de capas de ECR, que es de AWS.

- **A:** Los gateway endpoints no admiten security groups, y estos no filtran por bucket.
- **B:** Solo S3 y DynamoDB tienen gateway endpoints, y aquí falta el acceso a S3 para las capas.
- **D:** Bloquearía el bucket de AWS con las capas de ECR y las tareas no podrían arrancar.

<https://repost.aws/knowledge-center/ecs-image-pull-error-ecr>  
<https://repost.aws/knowledge-center/ecs-ecr-docker-image-error>

## D6-031: B, E

El SCP deniega crear volúmenes con ec2:Encrypted en false en todas las cuentas de la organización, incluidas las nuevas: es el control preventivo. La regla encrypted-volumes, desplegada como parte de un organization conformance pack que los miembros no pueden modificar, encuentra los volúmenes existentes.

- **A:** Un aggregator solo muestra datos de configuración; no bloquea ni despliega reglas.
- **C:** Depende de cada propietario, algo que el enunciado prohíbe, y no cubre cuentas nuevas.
- **D:** Macie analiza buckets de S3, no volúmenes de EBS.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/conformance-pack-organization-apis.html>  
<https://docs.aws.amazon.com/ebs/latest/userguide/ebs-encryption.html>

## D6-032: D

Un organization trail se aplica a todas las cuentas, incluidas las futuras, y las cuentas miembro no pueden modificarlo, pararlo ni borrarlo. El bucket puede estar en otra cuenta si su política permite la escritura de CloudTrail para ese trail.

- **A:** Un administrador local puede parar o borrar el trail de su cuenta, y hay más piezas que mantener.
- **B:** Event history solo cubre 90 días, y exportarlo exige automatización propia en cada cuenta.
- **C:** Config registra configuración de recursos, no llamadas a la API.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-an-organizational-trail-prepare.html>  
<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-create-and-update-an-organizational-trail-by-using-the-aws-cli.html>

## D6-033: B

Con log file integrity validation CloudTrail entrega cada hora un digest firmado con los hashes de los ficheros y encadenado con el anterior. El comando validate-logs comprueba la cadena y detecta ficheros modificados o borrados.

- **A:** Insights detecta volúmenes anómalos de llamadas, no cambios en los ficheros de log.
- **C:** Esos logs son best effort y no aportan prueba criptográfica de integridad.
- **D:** El cifrado protege la confidencialidad; no demuestra que los ficheros no cambiaron.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html>

## D6-034: C

IAM es un servicio global y sus eventos de CloudTrail llegan a EventBridge en us-east-1. La regla debe existir en esa Región; desde ahí puede notificar o reenviar a un event bus de eu-west-1.

- **A:** Ese estado añade eventos read-only; CreateAccessKey es de escritura y el problema es la Región.
- **B:** CreateAccessKey es un management event y ya se registra; no existen data events de IAM para esto.
- **D:** Insights señala anomalías de volumen y no cambia a qué Región llegan los eventos.

<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html>

## D6-035: A

Los security groups son stateful: si aceptan la entrada, permiten la respuesta. Las NACL son stateless y necesitan una regla de salida para los puertos efímeros. Entrada ACCEPT con salida REJECT es la señal de una NACL que bloquea la respuesta.

- **B:** Dentro de la VPC la ruta local existe siempre, y un fallo de ruta no aparecería como REJECT.
- **C:** El security group es stateful: la respuesta a una conexión aceptada pasa sin regla de salida.
- **D:** El registro de entrada es ACCEPT, así que la regla de entrada funciona.

<https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs-records-examples.html>

## D6-036: D

Las repeticiones de un finding se agrupan y se publican cada 6 horas por defecto. Solo la cuenta administradora puede cambiar la frecuencia a 1 hora o 15 minutos, y el cambio se aplica también a los miembros.

- **A:** Añade una fuente de detección; la frecuencia de publicación de repeticiones no cambia.
- **B:** Las cuentas miembro no pueden modificar esta frecuencia.
- **C:** Archivar findings pierde visibilidad y no es el mecanismo de publicación.

<https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_findings_eventbridge.html>

## D6-037: A

El enhanced scanning usa Amazon Inspector, analiza paquetes del sistema operativo y de lenguajes como Java, y vuelve a evaluar las imágenes cuando se publica un CVE nuevo. Sus findings llegan a EventBridge, que puede notificar.

- **B:** Comprueba la imagen al construirla; no detecta un CVE publicado semanas después.
- **C:** El escaneo basic solo cubre paquetes del sistema operativo, así que no vería la librería Java.
- **D:** Detecta comportamiento malicioso en ejecución, no librerías vulnerables.

<https://aws.amazon.com/inspector/faqs/>  
<https://docs.aws.amazon.com/inspector/latest/user/scanning-cicd.html>

## D6-038: C

Amazon Detective construye un grafo con hasta un año de datos de CloudTrail, VPC Flow Logs y findings de GuardDuty, y permite investigar entidades y findings relacionados sin escribir consultas.

- **A:** Puede responder, pero hay que crear tablas y escribir las consultas.
- **B:** Busca vulnerabilidades de software, no actividad de roles.
- **D:** Agrega findings y estándares; no analiza el historial de actividad de una entidad.

<https://docs.aws.amazon.com/detective/latest/userguide/detective-source-data-about.html>  
<https://docs.aws.amazon.com/detective/latest/userguide/detective-recommendations.html>

## D6-039: B

La regla gestionada cloudformation-stack-drift-detection-check ejecuta drift detection y marca NON_COMPLIANT los stacks con drift. EventBridge recoge el cambio de cumplimiento y avisa por SNS, sin código propio.

- **A:** Detecta volúmenes anómalos de llamadas, no diferencias entre recurso y template.
- **C:** Protegen frente a borrado y actualizaciones del stack; no detectan cambios hechos directamente en los recursos.
- **D:** Un change set compara templates y parámetros, no el estado real modificado a mano.

<https://aws.amazon.com/blogs/mt/implementing-an-alarm-to-automatically-detect-drift-in-aws-cloudformation-stacks/>

## D6-040: B

Security Lake recoge esas fuentes de forma nativa, las normaliza a OCSF en Parquet dentro de S3 de la propia cuenta y ofrece subscribers con data access, que reciben notificación de los objetos nuevos por SQS o HTTPS.

- **A:** Security Hub CSPM maneja findings, no los logs de origen.
- **C:** Detective sirve para investigar; no exporta los logs en un esquema abierto.
- **D:** Exige escribir y mantener el código de transformación.

<https://docs.aws.amazon.com/security-lake/latest/userguide/internal-sources.html>  
<https://docs.aws.amazon.com/security-lake/latest/userguide/subscriber-management.html>

## D6-041: A, D, F

Los snapshots conservan la evidencia y sacar la instancia del Auto Scaling group evita que la termine por fallar el health check. El security group de aislamiento junto con una regla Deny en la NACL corta también las conexiones ya rastreadas. Revocar las sesiones invalida las credenciales que se hayan copiado fuera.

- **B:** Oculta el finding y las repeticiones justo cuando hacen falta.
- **C:** Quitar el instance profile no invalida las credenciales ya emitidas.
- **E:** Destruye la memoria y puede borrar los volúmenes: se pierde la evidencia.

<https://docs.aws.amazon.com/guardduty/latest/ug/compromised-ec2.html>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html>  
<https://aws.amazon.com/blogs/security/what-to-do-when-you-suspect-a-security-event-in-your-aws-account/>

## D6-042: A, C

Desactivar la key la inutiliza al momento, es reversible y conserva su ID para investigar. CloudTrail por access key ID en todas las Regiones muestra qué hizo el atacante, incluidas credenciales nuevas creadas para mantener el acceso.

- **B:** Solo deniega ciertas acciones de alto riesgo, no todas.
- **D:** La key ya fue pública y debe darse por comprometida.
- **E:** La cuarentena reduce el daño y no debe quitarse hasta terminar la remediación; además se tolera la parada.

<https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCompromisedKeyQuarantineV3.html>  
<https://docs.aws.amazon.com/guardduty/latest/ug/compromised-creds.html>

## D6-043: D, E

GetObject es un data event y no se registra por defecto: hay que añadirlo al trail para ese bucket. El requisito de alerta es un conteo por ventana de tiempo, que se resuelve con un metric filter en CloudWatch Logs y una alarma.

- **A:** EventBridge evalúa cada evento por separado; no cuenta ni aplica umbrales.
- **B:** Event history solo contiene management events, y GetObject es un data event.
- **C:** Flow logs solo contiene metadatos de red; no hay campos de objeto ni de principal.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-management-events-with-cloudtrail.html>  
<https://repost.aws/knowledge-center/cloudtrail-data-management-events>  
<https://repost.aws/knowledge-center/cloudwatch-monitor-cloudtrail-events>

## D6-044: D, E

La regla gestionada detecta el acceso público y la remediación automática ejecuta el runbook AWS-DisableS3BucketPublicReadWrite. Desplegarlas en un organization conformance pack las lleva a todas las cuentas, donde los miembros no pueden modificarlas.

- **A:** El aggregator solo reúne datos; no despliega reglas ni remediaciones.
- **B:** Una archive rule archiva findings que coinciden; no bloquea ni corrige.
- **C:** Trusted Advisor recomienda; no modifica recursos.

<https://docs.aws.amazon.com/config/latest/developerguide/conformance-pack-organization-apis.html>  
<https://aws.amazon.com/blogs/mt/aws-config-auto-remediation-s3-compliance/>
