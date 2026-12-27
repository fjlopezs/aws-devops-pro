# Preguntas D2B: respuestas

## D2B-001: B

Para que una acción esté permitida debe haber un `Allow` en **cada** nivel: root, cada OU del camino y la cuenta. Al quitar `FullAWSAccess` de Prod OU y dejar solo un `Deny`, ese nivel no permite nada. Volver a adjuntar `FullAWSAccess` recupera el acceso, y el `Deny` explícito sigue bloqueando `ec2:TerminateInstances`.

- **A:** Un `Allow` en la cuenta no compensa la falta de `Allow` en la OU: tiene que existir en todos los niveles del camino.
- **C:** Los roles ya tienen `AdministratorAccess`. El bloqueo está en la SCP, que ninguna policy de IAM puede superar.
- **D:** Los `Allow` de las SCPs no se heredan hacia abajo como concesión: Prod OU seguiría sin ningún `Allow` y todo continuaría bloqueado.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html>

## D2B-002: D

Las RCPs limitan los permisos máximos sobre los **recursos** de las cuentas miembro y aplican también a principals externos. Un `Deny` con `aws:PrincipalOrgID` crea el perímetro, y la excepción con `aws:PrincipalIsAWSService` mantiene la entrega de logs. No hay que tocar las bucket policies.

- **A:** Una SCP limita a los principals de las cuentas miembro. Los principals externos no están sujetos a tus SCPs.
- **B:** Detecta y corrige después del cambio, por lo que hay una ventana de exposición. No garantiza que nunca se pueda leer.
- **C:** Access Analyzer informa de accesos externos, pero no los bloquea.

<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html>  
<https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html>

## D2B-003: A

Control Tower emite lifecycle events al **completar** una acción. `CreateManagedAccount` con `state: SUCCEEDED` llega a EventBridge en la management account, en la home Region, e incluye el account ID y la OU. La regla puede lanzar Step Functions directamente.

- **B:** `CreateAccountResult` indica que Organizations creó la cuenta, pero Control Tower todavía no ha terminado su baseline.
- **C:** Es polling con código y estado propios, y tampoco sabe si Control Tower ha terminado.
- **D:** Los eventos de cumplimiento de Config no indican el fin del aprovisionamiento ni llegan por defecto a esa cuenta.

<https://docs.aws.amazon.com/controltower/latest/userguide/lifecycle-events.html>

## D2B-004: C

Una tag policy con `enforced_for` rechaza valores no conformes, pero **no obliga a que el tag exista**. Para impedir el lanzamiento se usa una SCP con `Deny` y la condición `Null` sobre `aws:RequestTag/CostCenter`. Las dos se complementan: la SCP exige presencia y la tag policy valida el valor.

- **A:** La tag policy valida claves y valores de los tags que se aplican. No impide crear un recurso sin el tag.
- **B:** `required-tags` detecta recursos sin el tag después de crearlos, pero no impide el lanzamiento.
- **D:** Los cost allocation tags sirven para analizar costes. No controlan la creación de recursos.

<https://repost.aws/knowledge-center/organizations-scp-tag-policies>  
<https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html>

## D2B-005: B

Los StackSets con permisos service-managed y automatic deployment cubren cuentas actuales y futuras de las OUs de destino y, con `RetainStacksOnAccountRemoval` en false, eliminan el stack cuando la cuenta sale. El delegated administrator evita usar la management account.

- **A:** Los permisos self-managed obligan a crear roles en cada cuenta y no incorporan solas las cuentas nuevas.
- **C:** Hay que mantener el pipeline y la lista de cuentas. Además, ese rol confía por defecto en la management account y no existe en cuentas invitadas.
- **D:** RAM no despliega stacks, y depender de cada propietario no garantiza cobertura.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-associate-stackset-with-org.html>  
<https://docs.aws.amazon.com/organizations/latest/userguide/services-that-can-integrate-cloudformation.html>

## D2B-006: D

Un organization conformance pack agrupa reglas y remediaciones en una plantilla, se despliega en todas las cuentas, cubre las nuevas y es inmutable para los miembros. Un delegated administrator de Config lo gestiona sin usar la management account. Los packs no activan el recorder, pero aquí ya está activo.

- **A:** Un aggregator es una vista de solo lectura. No despliega reglas ni remediaciones.
- **B:** Las reglas de Config no se comparten con RAM.
- **C:** Funciona, pero hay que mantener código, roles y programación, y las cuentas miembro podrían modificar las reglas.

<https://docs.aws.amazon.com/config/latest/APIReference/API_PutOrganizationConformancePack.html>  
<https://docs.aws.amazon.com/config/latest/developerguide/configlimits.html>

## D2B-007: A

AFT es el módulo de AWS para aprovisionar cuentas de Control Tower con Terraform y GitOps. Un commit en el repositorio de account requests inicia la creación; después se aplican las personalizaciones globales y las de cuenta desde sus repositorios.

- **B:** CfCT despliega plantillas de CloudFormation y policies. No crea cuentas ni ejecuta módulos de Terraform.
- **C:** AFC admite un único blueprint por cuenta y no ofrece un flujo GitOps con personalizaciones globales y por cuenta.
- **D:** Es orquestación propia. Además, crear la cuenta en Organizations no la enrola por sí solo en Control Tower.

<https://docs.aws.amazon.com/controltower/latest/userguide/aft-overview.html>  
<https://docs.aws.amazon.com/controltower/latest/userguide/aft-post-deployment.html>

## D2B-008: C

GuardDuty es **regional**: el delegated administrator y la configuración organizativa se definen en cada Region. `ALL` habilita las cuentas existentes y las nuevas; `NEW` solo las que se incorporan después.

- **A:** `NEW` no cubre las cuentas existentes, y activar GuardDuty en una Region no protege otra.
- **B:** Protege detectores que ya existen, pero no habilita GuardDuty donde falta.
- **D:** El aggregator solo muestra datos y no ejecuta reglas ni habilita GuardDuty.

<https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_organizations.html>

## D2B-009: B

El external ID resuelve el problema del **confused deputy**: el proveedor asigna un ID único a cada cliente y lo envía en `AssumeRole`. Si otro cliente le facilita el ARN de este rol, el external ID no coincidirá y la petición fallará. Las credenciales del rol son temporales.

- **A:** El proveedor no pertenece a la organización de la empresa, así que la condición le denegaría siempre.
- **C:** Son credenciales de larga duración, prohibidas por la política.
- **D:** Confiar en cualquier principal es demasiado amplio. Como el proveedor usa las mismas IPs para todos sus clientes, tampoco evita el confused deputy.

<https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html>

## D2B-010: D

Firewall Manager aplica policies de WAF en toda la organización, incluye recursos y cuentas nuevos y corrige automáticamente las desviaciones. Sus requisitos son Organizations con all features, un administrador designado y Config habilitado, que aquí ya está.

- **A:** Un web ACL no se puede compartir con AWS RAM ni asociar a recursos de otra cuenta. Además, depende de que cada plantilla lo incluya: no cubre balanceadores creados por otras vías y no restaura una asociación eliminada.
- **B:** Detecta y notifica, pero la corrección sería manual.
- **C:** Exige mantener la lista de balanceadores y no cubre los que se creen después.

<https://docs.aws.amazon.com/waf/latest/developerguide/fms-prereq.html>

## D2B-011: A, D

Registrar la OU enrola todas sus cuentas de una vez y crea los recursos necesarios, sin preparar el rol de ejecución en cada una. Las cuentas con recorder o delivery channel previos fallan salvo que AWS las incluya en la allow list y se adapten sus recursos, un proceso que solo funciona al registrar o re-registrar la OU.

- **B:** Auto-enrollment no admite cuentas con recursos de Config previos.
- **C:** Migrar cargas de trabajo a cuentas nuevas es mucho más esfuerzo y no conserva el historial de Config.
- **E:** Los controles los gestiona Control Tower. Adjuntar sus SCPs a mano no enrola cuentas y puede provocar drift.

<https://docs.aws.amazon.com/controltower/latest/userguide/existing-config-resources.html>  
<https://docs.aws.amazon.com/controltower/latest/userguide/enrollment-prerequisites.html>

## D2B-012: B, E

Una backup policy crea los planes, pero **no** crea la vault ni el rol a los que hace referencia: deben existir en cada cuenta y Region, y un StackSet service-managed los despliega también en las cuentas nuevas. Para delegar hacen falta dos pasos: registrar el delegated administrator de AWS Backup y delegar las policies de Organizations.

- **A:** Una SCP no concede permisos ni crea la vault y el rol que faltan.
- **C:** El plan de cada cuenta necesita una vault local. Crearla solo en la management account no resuelve el fallo.
- **D:** La regla comprueba si las bases de datos están en un plan, pero no realiza backups.

<https://docs.aws.amazon.com/organizations/latest/userguide/services-that-can-integrate-backup.html>

## D2B-013: C, D

Un organization trail registra todas las cuentas, incluidas las que se unan después; los miembros lo ven pero no lo modifican ni lo borran, y no tienen acceso por defecto al bucket. La bucket policy debe permitir a CloudTrail escribir, y `aws:SourceArn` limita la escritura a ese trail.

- **A:** Son trails propiedad de cada cuenta, que sus administradores pueden parar, y añaden recursos en cada una.
- **B:** Requiere configuración por cuenta y no es un registro de auditoría completo e íntegro.
- **E:** Daría a todas las cuentas miembro lectura de los logs centrales, justo lo que se quiere evitar.

<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-trail-organization.html>  
<https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-an-organizational-trail-prepare.html>

## D2B-014: A, C, F

`CreateAccount` es asíncrona y solo se ejecuta desde la management account, por lo que hay que consultar su estado. La cuenta nace en el root y `MoveAccount` la lleva a su OU. Al entrar en ella, el StackSet service-managed con automatic deployment despliega el baseline sin mantener listas de cuentas.

- **B:** `CreateAccount` solo se puede llamar desde la management account. Ser delegated administrator de CloudFormation no da ese permiso.
- **D:** Un aggregator recopila datos, pero no activa Config en las cuentas.
- **E:** Una SCP solo fija el máximo de permisos. No crea roles ni inicia el recorder.

<https://docs.aws.amazon.com/organizations/latest/APIReference/API_CreateAccount.html>  
<https://docs.aws.amazon.com/organizations/latest/userguide/services-that-can-integrate-cloudformation.html>

## D2B-015: C

State Manager mantiene el estado deseado: ejecuta la association a diario, la aplica a los nodos nuevos que coinciden con el tag y registra compliance. `AWS-ConfigureAWSPackage` es un Command document, para el que sí se incorporan los nodos nuevos.

- **A:** Run Command se ejecuta una vez: no alcanza a instancias futuras ni reinstala el agente si se elimina.
- **B:** Cubre los lanzamientos, pero no reinstala el agente ni genera compliance, y añade código que mantener.
- **D:** Cuando el documento es un runbook de Automation, State Manager no incorpora de forma automática los nodos nuevos que coinciden con el target.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/distributor-working-with-packages-deploy.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-state-manager-targets-and-rate-controls.html>

## D2B-016: A

Las sesiones funcionan, así que el agente, los permisos y los interface endpoints son correctos. Patch Manager necesita además Amazon S3, donde se alojan los recursos de parcheo y los repositorios de Amazon Linux. El gateway endpoint de S3 da esa ruta sin salida a internet.

- **B:** El fallo es de acceso a los parches, no a la API de EC2. Systems Manager no necesita tráfico de entrada.
- **C:** Un problema de permisos daría `AccessDenied`, no timeouts, y las sesiones demuestran que el agente funciona.
- **D:** DHMC aporta permisos de IAM. No crea conectividad de red.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-getting-started-privatelink.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-instance-permissions.html>

## D2B-017: D

Las patch policies de Quick Setup definen programación de scan e install, baselines y destinos para toda la organización en una sola configuración, sin patch groups ni maintenance windows, y despliegan en las cuentas nuevas de las OUs elegidas.

- **A:** Una maintenance window solo actúa sobre nodos de su propia cuenta y Region.
- **B:** Obliga a gestionar los tags que el equipo quiere evitar y no define cuándo se escanea o se instala.
- **C:** Requiere mantener código, roles y lista de cuentas, y no cubre los scans diarios.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-policies.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/quick-setup-patch-manager.html>

## D2B-018: B

En una flota sin estado conviene el parcheo inmutable: la golden AMI ya incluye los parches, de modo que cada scale-out lanza instancias correctas. El instance refresh sustituye las existentes de forma gradual y permite volver a la versión anterior si algo falla.

- **A:** Sigue habiendo una ventana en la que las instancias nuevas no tienen parches, y no hay rollback sencillo.
- **C:** Las instancias entran en servicio antes de estar parcheadas o tardan mucho en arrancar, y no hay rollback rápido.
- **D:** Referenciar el parámetro no crea una AMI parcheada, y las instancias en ejecución no se sustituyen sin un instance refresh.

<https://aws.amazon.com/blogs/compute/simplify-ami-discovery-with-amazon-ec2-and-ssm-parameter-store/>  
<https://docs.aws.amazon.com/cli/latest/reference/autoscaling/start-instance-refresh.html>

## D2B-019: C

Un runbook de Automation con `assumeRole` ejecuta las acciones con los permisos del rol, no con los del usuario. El help desk solo necesita permiso para iniciar ese runbook y pasar ese rol. El rol se limita al tag, y cada ejecución queda en el historial y en CloudTrail.

- **A:** Permite ejecutar el documento en todas las instancias, sin respetar el tag. Además, falla si el agente no responde.
- **B:** Cumple la delegación, pero introduce código propio que el enunciado pide evitar.
- **D:** Asumir el rol da al help desk permisos directos de EC2 y no impone un procedimiento único.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-action-executeScript.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-scale-controls.html>

## D2B-020: A

El patrón callback con task token pausa la ejecución hasta que alguien llama a `SendTaskSuccess` o `SendTaskFailure`. Un Standard workflow puede durar un año y no consume cómputo mientras espera. `TimeoutSeconds` hace fallar el paso si no hay respuesta en siete días.

- **B:** Los Express workflows duran como máximo 5 minutos y no admiten `.waitForTaskToken`.
- **C:** SQS no admite el patrón `.sync`, que espera el fin de un trabajo de AWS y no una respuesta humana.
- **D:** Se pagan las invocaciones y transiciones durante la espera, y es más complejo que un callback.

<https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html>  
<https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html>

## D2B-021: D

Distributed Map ejecuta cada lote como una ejecución hija con su propio historial, llega a 10.000 en paralelo y lee el listado de objetos de S3 sin pasar por el límite de payload. Los hijos Express encajan porque la validación es corta e idempotente.

- **A:** El modo inline admite hasta 40 iteraciones simultáneas, y su historial sigue en la ejecución padre.
- **B:** Un Express dura como máximo 5 minutos, y el Map inline seguiría limitado a 40 iteraciones.
- **C:** Todas las ramas comparten el historial de la misma ejecución, así que el límite de 25.000 eventos persiste.

<https://docs.aws.amazon.com/step-functions/latest/dg/state-map.html>  
<https://docs.aws.amazon.com/step-functions/latest/dg/state-map-distributed.html>

## D2B-022: B

EventBridge invoca Lambda de forma asíncrona. Un on-failure destination recibe, tras agotar los reintentos, un registro JSON con el evento original, la respuesta y los detalles del error. Se configura sin tocar el código y permite analizar y reprocesar.

- **A:** La DLQ de la función guarda el evento original y atributos básicos del error, no el registro completo con la respuesta de la función.
- **C:** El destination on-success solo recibe invocaciones correctas.
- **D:** Esa DLQ recoge eventos que EventBridge no pudo **entregar**. Aquí la entrega a Lambda es correcta y falla la ejecución.

<https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html>

## D2B-023: C

Inventory recoge las aplicaciones instaladas en EC2 y en nodos híbridos mediante una association. Un resource data sync por cuenta y Region centraliza los datos en S3 y los mantiene al día, y Athena los consulta con SQL.

- **A:** Inspector informa de vulnerabilidades, no es el inventario general de versiones, y su ámbito no son los servidores on-premises.
- **B:** El aggregator usa advanced queries propias y no es el camino directo. Exige además grabar el inventario de managed instances, con más coste.
- **D:** Habría que mantener scripts por sistema operativo, la programación y el formato de los datos.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-inventory-query.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/inventory-create-resource-data-sync.html>

## D2B-024: A

Un runbook personalizado solo existe en la cuenta que lo creó. Para ejecutarlo en otras cuentas hay que **compartirlo** con ellas y referenciarlo por su ARN. Los roles ya están bien; un problema de roles daría `AccessDenied`, no un documento inexistente.

- **B:** El delegated administrator de Config no tiene relación con encontrar un runbook de Automation.
- **C:** El nombre del rol de ejecución es correcto. Cambiarlo rompería la asunción del rol y no haría visible el documento.
- **D:** `aws:approve` no está soportado en automatizaciones multi-cuenta y no comparte documentos.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-multiple-accounts-regions.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/documents-ssm-sharing.html>

## D2B-025: B, D

Las preferencias de Session Manager permiten enviar el contenido de las sesiones a CloudWatch Logs, donde se fija la retención, y cifrar los datos con una key de KMS. Tanto quien inicia la sesión como el nodo necesitan permisos sobre la key.

- **A:** En sesiones SSH y de port forwarding, Session Manager no puede registrar el contenido, porque va cifrado dentro del túnel.
- **C:** CloudTrail registra llamadas como `StartSession`, pero no los comandos escritos ni su salida.
- **E:** El agente inicia conexiones de salida. No hace falta ningún puerto de entrada.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-logging.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/session-preferences-enable-encryption.html>

## D2B-026: A, E

La remediación de una Config rule es un runbook de Systems Manager Automation, y la automática necesita `AutomationAssumeRole`. Cuando la remediación falla repetidamente, Config crea una remediation exception que bloquea nuevos intentos para ese recurso; hay que borrarla una vez corregida la causa.

- **B:** Las remediaciones de Config usan runbooks de Automation, no funciones Lambda directamente, y el enunciado pide evitar código.
- **C:** `AWS-RunShellScript` actúa sobre managed nodes, no sobre buckets de S3.
- **D:** Recrear el recorder interrumpe la grabación de todos los recursos y no elimina la excepción.

<https://docs.aws.amazon.com/config/latest/APIReference/API_PutRemediationExceptions.html>  
<https://aws.amazon.com/blogs/storage/automate-amazon-s3-versioning-using-aws-config-rules/>

## D2B-027: C, E

Las APIs `Describe*` devuelven resultados paginados: sin paginador solo se procesa la primera página. EventBridge y la invocación asíncrona entregan al menos una vez, así que la función debe ser idempotente; una escritura condicional en DynamoDB con el ID del evento lo consigue. El throttling se trataría aparte, con reintentos y backoff.

- **A:** La memoria no cambia el número de resultados por página que devuelve la API.
- **B:** La concurrencia no cambia la semántica de entrega: sigue siendo at-least-once.
- **D:** Quita los reintentos por error, pero pueden seguir llegando duplicados, y se perderían eventos fallidos.

<https://aws.amazon.com/blogs/compute/implementing-aws-lambda-error-handling-patterns/>  
<https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html>

## D2B-028: B, C, F

La maintenance window limita el horario, y el cutoff de 1 hora impide iniciar tareas en la última hora. `AWS-RunPatchBaselineWithHooks` ejecuta documentos antes de instalar y después del reinicio, lo que permite retirar y devolver el nodo al ALB. La concurrencia del 10% y el umbral de errores controlan el despliegue.

- **A:** La association fija cuándo empieza, pero no un cutoff que impida iniciar tareas en la última hora. State Manager admite un `Duration` (de 1 a 24 horas, solo con `ApplyOnlyAtCronInterval`) que cancela las ejecuciones al agotarse, pero eso no es un cutoff y aquí ni siquiera se configura.
- **D:** Ese documento no tiene hooks para sacar y devolver el nodo al balanceador, y `NoReboot` lo deja no conforme.
- **E:** El retraso de aprobación decide qué parches se aprueban, no cuántos nodos se parchean a la vez.

<https://docs.aws.amazon.com/systems-manager/latest/userguide/maintenance-windows-schedule-options.html>  
<https://docs.aws.amazon.com/systems-manager/latest/userguide/patch-manager-aws-runpatchbaselinewithhooks.html>  
<https://docs.aws.amazon.com/systems-manager/latest/APIReference/API_CreateMaintenanceWindow.html>
