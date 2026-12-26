# Preguntas D2A: respuestas

## D2A-001: C

Sin UpdatePolicy, cambiar el launch template solo afecta a las instancias que se lancen después. AutoScalingRollingUpdate reemplaza las instancias por lotes dentro del mismo grupo y MinInstancesInService mantiene la capacidad mínima. MinInstancesInService vale 0 por defecto, así que hay que declararlo.

- **A:** CreationPolicy solo actúa cuando se crea el recurso, no en los updates.
- **B:** AutoScalingReplacingUpdate crea un segundo Auto Scaling group completo, es decir, el doble de capacidad durante el cambio.
- **D:** Con $Latest el texto del template no cambia, CloudFormation no detecta el update y las instancias en ejecución no se reemplazan.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatepolicy.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-creationpolicy.html>

## D2A-002: A

CreationPolicy mantiene el recurso en CREATE_IN_PROGRESS hasta recibir las señales pedidas. cfn-signal -e $? envía éxito o fallo según el resultado real de la instalación; un fallo o la falta de señales en 15 minutos provoca CREATE_FAILED y el rollback.

- **B:** DependsOn ordena recursos, pero no conoce el estado del software. El timeout del stack tampoco detecta una instalación fallida si el grupo ya se creó.
- **C:** cfn-hup detecta cambios de metadata después del despliegue. No informa a CloudFormation del resultado.
- **D:** El health check hace que Auto Scaling reemplace instancias, pero CloudFormation no espera a que estén sanas para marcar CREATE_COMPLETE.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-creationpolicy.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-signal.html>

## D2A-003: D

DeletionPolicy se aplica al borrar el stack o al quitar el recurso del template, no cuando un update lo reemplaza. UpdateReplacePolicy controla qué pasa con el recurso físico antiguo en un reemplazo; con Snapshot se conserva una copia recuperable.

- **A:** Termination protection solo impide borrar el stack.
- **B:** Cambiar el valor de DeletionPolicy no cambia su alcance: sigue sin aplicarse en reemplazos.
- **C:** DependsOn solo fija el orden de creación y no protege los datos ante un reemplazo.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatereplacepolicy.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-deletionpolicy.html>

## D2A-004: B

En UPDATE_ROLLBACK_FAILED hay que corregir la causa y llamar a ContinueUpdateRollback. Al volver a crear la cola con el mismo nombre, el rollback termina y el stack coincide con la realidad. Omitir el recurso con ResourcesToSkip también desbloquea, pero dejaría el stack inconsistente.

- **A:** No se pueden crear ni ejecutar change sets sobre un stack en UPDATE_ROLLBACK_FAILED.
- **C:** Borrar y recrear el stack saca la base de datos de su control y complica la recuperación sin necesidad.
- **D:** Drift detection solo informa, y un update no está permitido en este estado.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-continueupdaterollback.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html>

## D2A-005: A

Los StackSets con permisos service-managed se integran con Organizations, crean los roles necesarios y admiten OUs como destino. Con automatic deployment, las cuentas nuevas de esas OUs reciben los stacks sin código adicional.

- **B:** Self-managed obliga a crear roles en cada cuenta y a mantener la función Lambda.
- **C:** Service Catalog es a demanda: alguien tendría que lanzar el producto en cada cuenta.
- **D:** El pipeline tendría que modificarse cada vez que se añade una cuenta.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-manage-auto-deployment.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-concepts.html>

## D2A-006: C

En el modelo self-managed, cada cuenta destino necesita AWSCloudFormationStackSetExecutionRole con una relación de confianza hacia la cuenta administradora. El administration role de esa cuenta lo asume para crear los stacks. Tras crearlo, basta con repetir la operación.

- **A:** Trusted access pertenece al modelo service-managed, que no es el que usa este stack set.
- **B:** El administration role se crea en la cuenta administradora, no en las cuentas destino.
- **D:** La tolerancia a fallos solo evita detener la operación; la cuenta seguiría en OUTDATED.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-prereqs-self-managed.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-troubleshooting.html>

## D2A-007: D

Los exports con Fn::ImportValue crean una referencia fuerte: CloudFormation impide borrar o cambiar un output exportado mientras otro stack lo importe. Además, cada stack mantiene su propio ciclo de vida, dentro de la misma cuenta y Region.

- **A:** Los nested stacks atan a todos los equipos a un único ciclo de vida del root stack.
- **B:** Parameter Store comparte el valor, pero no impide cambiar o borrar la subnet que está en uso.
- **C:** Los valores copiados quedan desactualizados, y termination protection no impide cambios en outputs.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/intrinsic-function-reference-importvalue.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-nested-stacks.html>

## D2A-008: B

Con un service role, CloudFormation usa los permisos del role y no los de quien llama. Los desarrolladores solo necesitan permisos de CloudFormation y iam:PassRole sobre ese role, por lo que no pueden llamar directamente a EC2 ni RDS.

- **A:** Las capabilities son una confirmación sobre recursos de IAM; no conceden permisos.
- **C:** La stack policy protege recursos durante updates y su Principal solo admite *; no otorga permisos de API.
- **D:** Un permissions boundary limita permisos, pero no los concede por sí mismo.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-iam-servicerole.html>

## D2A-009: A

Un custom resource debe enviar su respuesta con un PUT a una presigned URL de S3. Desde una subnet sin NAT ni endpoint de S3, la petición no llega y CloudFormation espera hasta el timeout, que por defecto es de 3,600 segundos.

- **B:** En una creación no existe un ID esperado: el proveedor devuelve el que elige.
- **C:** Los custom resources no usan SignalResource; responden a la URL del evento.
- **D:** Los custom resources no usan wait condition handles.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/crpg-ref.html>  
<https://repost.aws/knowledge-center/cloudformation-lambda-resource-delete>

## D2A-010: B

La regla administrada de AWS Config ejecuta drift detection en los stacks y marca NON_COMPLIANT los que tienen drift. EventBridge envía el cambio de cumplimiento a SNS sin código propio.

- **A:** Un change set normal compara templates, no el estado real, por lo que no vería los cambios de consola. Además requiere código.
- **C:** La stack policy solo actúa durante updates del stack y no detecta cambios hechos en la consola.
- **D:** Un cambio manual no modifica el estado del stack, así que no se generaría ningún evento.

<https://docs.aws.amazon.com/config/latest/developerguide/cloudformation-stack-drift-detection-check.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-stack-drift.html>

## D2A-011: C

Resource import incorpora un recurso existente al stack sin recrearlo. Cada recurso importado necesita DeletionPolicy y su identificador (TableName). Después conviene ejecutar drift detection para comprobar que el template refleja la configuración real.

- **A:** Un update normal intenta crear la tabla y falla porque el nombre ya existe.
- **B:** Mover los datos a una tabla nueva implica un corte o una migración, que es justo lo que se quiere evitar.
- **D:** El custom resource solo leería datos; la tabla seguiría fuera de la gestión de CloudFormation.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/import-resources-manually.html>

## D2A-012: D

Los rollback triggers vigilan hasta cinco alarmas durante la operación y durante un tiempo de monitoreo posterior de 0 a 180 minutos. Si la alarma se activa, CloudFormation revierte toda la operación, sin código adicional.

- **A:** Requiere un script propio, y una WaitCondition no se vuelve a evaluar en updates con el mismo handle.
- **B:** CancelUpdateStack solo funciona con el update en curso, no en los 20 minutos posteriores, y exige mantener código.
- **C:** Las stack policies no evalúan el estado de alarmas.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-rollback-triggers.html>

## D2A-013: B

La dynamic reference {{resolve:secretsmanager:...}} hace que CloudFormation lea el secreto durante la operación. En el template y en las APIs solo aparece la referencia, no el valor.

- **A:** NoEcho enmascara el valor, pero la contraseña sigue siendo un parameter del stack que el pipeline debe conocer.
- **C:** Los SSM parameter types leen parámetros String o StringList de Parameter Store, no secretos de Secrets Manager.
- **D:** La macro dejaría la contraseña en claro en el processed template, que se puede leer con GetTemplate.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/dynamic-references.html>

## D2A-014: C

Un Hook se evalúa en el servidor antes de aprovisionar cada recurso. En modo FAIL detiene la operación, venga del pipeline o de un portátil. Los Guard hooks usan reglas declarativas y StackSets lo despliega en toda la organización.

- **A:** Un paso de CI se evita desplegando desde fuera del pipeline.
- **B:** AWS Config es detectivo: actúa después de crear el bucket.
- **D:** Un module facilita la configuración correcta, pero nadie está obligado a usarlo.

<https://docs.aws.amazon.com/cloudformation-cli/latest/hooks-userguide/what-is-cloudformation-hooks.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/modules.html>

## D2A-015: A

cfn-hup consulta periódicamente el metadata del recurso y, al detectar un cambio, ejecuta la acción del hook. Con post.update y cfn-init, la instancia aplica la configuración nueva sin reemplazo. El intervalo por defecto es de 15 minutos.

- **B:** El user data se ejecuta por defecto solo en el primer arranque, y cambiarlo interrumpe o reemplaza la instancia.
- **C:** UpdatePolicy no se aplica a AWS::EC2::Instance ni hace que la instancia relea su metadata.
- **D:** cfn-signal envía el resultado de una operación; no obtiene metadata.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-hup.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-init.html>

## D2A-016: D

En STRICT_FAILURE_TOLERANCE, el modo por defecto, la concurrencia real no supera la tolerancia más uno; con tolerancia 0 es una cuenta a la vez. SOFT_FAILURE_TOLERANCE separa ambos valores y respeta el máximo de 50, a cambio de poder superar la tolerancia de fallos.

- **A:** RegionConcurrencyType controla el paralelismo entre Regions, y aquí solo hay una.
- **B:** Managed execution permite ejecutar varias operaciones compatibles a la vez, no más cuentas en una operación.
- **C:** Subir el máximo no ayuda, porque el límite lo impone la tolerancia en modo estricto.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/concurrency-mode.html>

## D2A-017: B

AWS publica los AMI IDs más recientes en parámetros públicos de Parameter Store en cada Region. Con el tipo AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>, CloudFormation lee el valor vigente en cada operación del stack.

- **A:** El mapping hay que actualizarlo a mano cada vez que sale una AMI.
- **C:** AWS::EC2::Image::Id espera un AMI ID, no el nombre de un parámetro de Systems Manager.
- **D:** Funciona, pero obliga a escribir y mantener código.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-supplied-parameter-types.html>

## D2A-018: C

La stack policy protege recursos concretos durante los updates. Para la excepción se pasa una política temporal en la misma operación (stack-policy-during-update), que no modifica la permanente.

- **A:** Termination protection impide borrar el stack, no que un update reemplace un recurso.
- **B:** DeletionPolicy no evita la operación, y no se aplica en los reemplazos.
- **D:** Un update del root stack se propaga a los nested stacks, por lo que la base de datos seguiría expuesta.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html>

## D2A-019: D

Cada grupo depende del otro porque las reglas están en línea. Al sacarlas a recursos independientes, los dos grupos se crean primero y las reglas después, con lo que desaparece el ciclo.

- **A:** DependsOn añade otra dependencia y no elimina el ciclo.
- **B:** Fn::GetAtt crea la misma dependencia implícita que Ref.
- **C:** Cada nested stack necesitaría un output del otro, así que el ciclo pasaría a estar entre los dos stacks.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html>

## D2A-020: A

CHANGE_SET_REPLACE crea el change set con los cambios previstos, el aprobador lo revisa y CHANGE_SET_EXECUTE aplica ese mismo change set, no uno recalculado.

- **B:** El stack de pruebas puede tener otro estado, así que sus cambios no son los de producción.
- **C:** La diferencia de templates no muestra los reemplazos, y REPLACE_ON_FAILURE puede borrar el stack; AWS lo recomienda solo para pruebas.
- **D:** Drift detection muestra diferencias pasadas, no el efecto del cambio propuesto.

<https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CloudFormation.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-changesets.html>

## D2A-021: A, C

WaitOnResourceSignals hace que CloudFormation espere una señal de éxito por instancia nueva; si falta o es de fallo, el update se revierte. SuspendProcesses detiene durante el update los procesos de Auto Scaling que podrían cambiar la capacidad.

- **B:** Un lote mayor reemplaza más instancias a la vez y agrava el problema.
- **D:** Conservar el launch template no detecta instancias defectuosas.
- **E:** DependsOn ordena la creación, pero no valida la aplicación.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatepolicy.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-signal.html>

## D2A-022: B, D, E

Service-managed requiere activar trusted access con Organizations. La cuenta de seguridad puede administrar los stack sets si se registra como delegated administrator. Como los stack sets service-managed no despliegan en la management account, hace falta un stack aparte.

- **A:** Ese role es del modelo self-managed; en service-managed AWS crea los roles.
- **C:** Los exports no cruzan cuentas y no despliegan recursos.
- **F:** Ningún filtro de cuentas incluye la management account en un stack set service-managed.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-orgs-activate-trusted-access.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stacksets-concepts.html>

## D2A-023: D, E

CloudFormation espera una respuesta en la presigned URL del evento Delete. Como el evento está en los logs, se puede enviar SUCCESS a mano y desbloquear el borrado. La corrección permanente es tratar Delete y capturar las excepciones para responder siempre.

- **A:** No se puede actualizar un stack que se está borrando, y un timeout más largo alarga la espera.
- **B:** Sin la función nadie respondería, y el recurso acabaría en DELETE_FAILED.
- **C:** Las stack policies solo se aplican a updates, no al borrado del stack.

<https://repost.aws/knowledge-center/cloudformation-lambda-resource-delete>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/crpg-ref.html>

## D2A-024: A, C, E

Las conditions deciden si un recurso existe según el entorno, el mapping devuelve los tamaños por entorno y los pseudo parameters evitan fijar cuenta, Region o partición. Los tres juntos permiten un único template portable.

- **B:** Los nombres fijos provocan conflictos con recursos globales como buckets y dificultan los reemplazos.
- **D:** Los exports no cruzan cuentas ni Regions.
- **F:** Conditions no admite Fn::GetAtt, porque se evalúa antes de crear los recursos.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/intrinsic-function-reference.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/intrinsic-function-reference-importvalue.html>

## D2A-025: A, C

Los nested stacks reparten los recursos entre varios templates (el límite es de 500 por template) y conservan una sola operación con rollback conjunto. Un template de load balancer en S3 se reutiliza con parámetros distintos en cada aplicación.

- **B:** S3 aumenta el tamaño permitido del template a 1 MB, no el número de recursos.
- **D:** Los stacks independientes no se despliegan ni revierten como una unidad.
- **E:** Un stack set replica el mismo template en cuentas y Regions; no sirve para componer una aplicación.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-nested-stacks.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-limits.html>

## D2A-026: B, D

Un role con nombre propio exige CAPABILITY_NAMED_IAM, y crear directamente un stack con macros exige CAPABILITY_AUTO_EXPAND. Con un change set se puede ver el template ya procesado por la macro antes de crear nada.

- **A:** El error no es de permisos IAM; falta la confirmación de capabilities.
- **C:** Un custom resource actuaría durante el despliegue, sin posibilidad de revisión previa.
- **E:** NoEcho solo enmascara valores y no tiene relación con las capabilities.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/template-macros.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/control-access-with-iam.html>

## D2A-027: C, E

Un update normal compara templates, no el estado real; sin diferencias no hay cambios. Para corregir el drift se revierte el cambio en el recurso o se usa un change set con el modo REVERT_DRIFT, que sí tiene en cuenta el estado real.

- **A:** Drift detection solo informa; nunca corrige.
- **B:** Un recurso con drift se puede actualizar sin quitarlo del stack.
- **D:** UPDATE_ROLLBACK_FAILED es un estado de error que impide updates, no un mecanismo de restauración.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-stack-drift.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/drift-aware-change-sets.html>

## D2A-028: B, D

cfn-init y cfn-signal llaman al endpoint de CloudFormation; sin ruta a Internet hace falta un interface endpoint. Al conservar los recursos en caso de fallo, la instancia sigue viva y se pueden leer cloud-init-output.log y cfn-init.log.

- **A:** Con CreationPolicy, cfn-signal llama a la API de CloudFormation; no escribe resultados en un bucket propio.
- **C:** Los helper scripts no necesitan CreateStack; el problema es de red.
- **E:** DependsOn ocultaría el fallo, porque ya no se esperaría la señal de la instancia.

<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/cfn-signal.html>  
<https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/stack-failure-options.html>
