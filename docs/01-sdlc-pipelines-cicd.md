# Pipelines de CI/CD: CodePipeline, CodeBuild y repositorios

## 1. Qué cubre y por qué importa

Este capítulo desarrolla el task statement 1.1, "Implement CI/CD pipelines", del dominio 1 (SDLC Automation, 22% del examen, el de mayor peso).

Conocimientos que pide el exam guide:

- Conceptos, fases y modelos del SDLC.
- Patrones de despliegue de pipelines en entornos de una y de varias cuentas.

Habilidades que pide:

- Configurar repositorios de código, imágenes y artefactos.
- Usar control de versiones para integrar pipelines con los entornos de aplicación.
- Configurar procesos de build (CodeBuild).
- Gestionar secretos de build y despliegue (Secrets Manager, Parameter Store).
- Elegir estrategias de despliegue (CodeDeploy). Aquí se trata solo la conexión con el pipeline; el detalle está en el capítulo de estrategias de despliegue.

Las preguntas de esta parte casi nunca piden una definición. Describen un pipeline que falla o que hay que diseñar y te dan cuatro soluciones que "funcionan"; la correcta es la que cumple todas las restricciones con menos piezas propias. Para acertar hay que conocer quién asume qué rol, qué clave cifra los artefactos, qué evento arranca el pipeline y qué pasa cuando algo falla.

### Mapa mental del flujo

```mermaid
flowchart TB
  DEV["Desarrollador"] -->|"git push / pull request"| REPO["Repositorio<br/>CodeCommit, GitHub, GitLab,<br/>Bitbucket, S3 o ECR"]
  REPO -->|"EventBridge (CodeCommit, S3, ECR)<br/>o webhook (CodeConnections)"| CP["<b>CodePipeline</b><br/>stages, actions,<br/>aprobaciones, rollback"]:::key
  CP --> CB["<b>CodeBuild</b><br/>compila, prueba, empaqueta,<br/>publica en ECR / CodeArtifact"]
  CP <-->|"artefactos (ZIP)"| S3[("S3<br/>cifrado con KMS")]
  CB --> DEP["<b>Deploy</b><br/>CloudFormation, CodeDeploy, ECS,<br/>EKS, Lambda, S3, Beanstalk"]
  DEP --> CW["<b>CloudWatch / EventBridge</b><br/>alarmas, notificaciones, rollback"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

CodePipeline no compila ni despliega: mueve revisiones y artefactos entre proveedores. CodeBuild ejecuta comandos. CodeDeploy reparte la revisión y controla el tráfico. Cuando una pregunta mezcla responsabilidades ("configura CodePipeline para ejecutar unit tests"), busca la opción que añade una action con el proveedor adecuado.

## 2. Conceptos de SDLC

### 2.1 Fases

| Fase | Qué se hace | Servicios habituales |
|---|---|---|
| Plan | Requisitos, historias, criterios de aceptación | Herramienta externa |
| Code | Escribir código, revisar, integrar | CodeCommit, GitHub, GitLab, Bitbucket |
| Build | Compilar, unit tests, análisis estático, empaquetar | CodeBuild, CodeArtifact, ECR |
| Test | Integración, UI, carga, seguridad | CodeBuild, Device Farm, Step Functions, Synthetics |
| Release | Aprobar y versionar | CodePipeline, manual approval |
| Deploy | Llevar la versión al entorno | CodeDeploy, CloudFormation, ECS, EKS |
| Operate / Monitor | Observar y responder | CloudWatch, X-Ray, Systems Manager |

### 2.2 CI, continuous delivery y continuous deployment

| Término | Qué se automatiza | Qué queda manual |
|---|---|---|
| Continuous integration | Cada merge a la rama compartida dispara build y tests | Todo lo posterior |
| Continuous delivery | Lo anterior más despliegue a entornos previos; cada versión queda lista para producción | La decisión de ir a producción |
| Continuous deployment | Toda la cadena, producción incluida | Nada; los gates son automáticos |

Pista de examen: "business must approve before production" significa continuous delivery, con una manual approval action. "Every change that passes tests is released without human intervention" significa continuous deployment y descarta cualquier opción con aprobación manual.

Principio que aparece en muchas respuestas correctas: **build once, deploy many**. Se construye un único artefacto inmutable y ese mismo artefacto pasa por dev, staging y producción. Lo que cambia por entorno es la configuración (parámetros de CloudFormation, Parameter Store, AppConfig), no el binario. Recompilar por entorno invalida las pruebas anteriores, porque producción recibe algo que nadie probó.

### 2.3 Estrategias de branching

| Estrategia | Cómo funciona | Cuándo encaja | Coste |
|---|---|---|---|
| Trunk-based | Todos integran en `main` a diario; ramas de horas; feature flags para lo incompleto | CI/CD de alta frecuencia | Exige buenos tests y flags (AppConfig) |
| GitHub Flow | `main` siempre desplegable; rama corta y pull request | Equipos web, un solo entorno de producción | Requiere tests en cada PR |
| GitFlow | `develop`, `feature/*`, `release/*`, `hotfix/*`, `main` | Releases programadas, varias versiones soportadas | Ramas largas, merges difíciles |
| Rama por entorno | `dev`, `staging`, `prod` disparan pipelines distintos | Equipos pequeños o legado | Las ramas divergen; rompe build once |

El examen suele valorar que se integre pronto y en cambios pequeños. Si el problema es "merge conflicts frequent, long-lived branches", la respuesta va hacia trunk-based con feature flags. Si dice "test each feature branch in isolation", piensa en un pipeline V2 en modo `PARALLEL` con triggers por rama, o en entornos efímeros por rama.

### 2.4 Patrones de pipeline según cuentas

| Patrón | Descripción | Ventaja | Inconveniente |
|---|---|---|---|
| Todo en una cuenta | Pipeline y entornos juntos | Simple | Sin aislamiento de producción |
| Cuenta de tooling central | Pipeline en una cuenta compartida; despliega en dev, staging y prod asumiendo roles | Un único punto de control y auditoría | Necesita roles cross-account, CMK y bucket policy |
| Pipeline por cuenta | Cada cuenta tiene el suyo y consume el artefacto publicado | Aislamiento máximo | Duplicación, promoción más difícil |

El patrón de referencia en AWS, y el que más aparece, es la cuenta de tooling central. La sección 4 lo detalla.

## 3. AWS CodePipeline a fondo

### 3.1 Componentes

- **Pipeline**: define nombre, service role, artifact store, stages, tipo y modo de ejecución. Cada `UpdatePipeline` incrementa `version`.
- **Stage**: unidad lógica (Source, Build, Staging, Prod). Un stage procesa una sola ejecución a la vez en modo `SUPERSEDED` y `QUEUED`; mientras la procesa está bloqueado.
- **Action**: tarea dentro del stage. `runOrder` decide el orden: mismo número, en paralelo; números crecientes, en serie.
- **Transition**: enlace de entrada a un stage. Se puede deshabilitar para retener ejecuciones.
- **Pipeline execution**: conjunto de cambios que recorre el pipeline, con un `pipelineExecutionId`.
- **Artifact**: ZIP que una action produce y otra consume, guardado en el artifact store.

Reglas de estructura que se convierten en preguntas:

- Mínimo dos stages.
- El primer stage solo contiene source actions, y las source actions solo pueden estar en el primer stage.
- Al menos un stage debe tener una action que no sea source.
- Los nombres de stage son únicos. El nombre del pipeline no se puede cambiar: se exporta con `get-pipeline` y se crea otro.
- Se usa `artifactStore` (una Region) o `artifactStores` (varias), nunca los dos.

### 3.2 V1 frente a V2

| Característica | V1 | V2 |
|---|---|---|
| Variables a nivel de action | Sí | Sí |
| Variables a nivel de pipeline | No | Sí |
| Triggers con filtros (branch, tag, file path, pull request) | No | Sí |
| Modos `QUEUED` y `PARALLEL` | No | Sí |
| Rollback de stage | No | Sí |
| Stage conditions (entry, on success, on failure) | No | Sí |
| Retry automático de stage | No | Sí |
| Source revision overrides | No | Sí |
| Commands action | No | Sí |

También son solo V2 las actions `ECRBuildAndPublish`, EC2 deploy y EKS deploy.

El modelo de precio difiere: V1 se cobra por pipeline activo y V2 por tiempo de ejecución de actions. AWS publica un script para estimar el coste de migrar. Consecuencia práctica: un pipeline muy usado y con actions largas puede salir más caro en V2; uno que apenas corre, más barato.

Pista: cualquier enunciado con "only when files under `services/orders/` change", "start on Git tags", "roll back the stage automatically" o "pass a parameter when starting the pipeline" apunta a V2.

### 3.3 Actions y proveedores

| Categoría | Proveedores destacados | Artefactos de entrada / salida |
|---|---|---|
| Source | S3, CodeCommit, ECR, `CodeStarSourceConnection` (GitHub, GitLab, Bitbucket) | 0 / 1 |
| Build | CodeBuild, `ECRBuildAndPublish` (V2), Jenkins (custom) | CodeBuild: 1 a 5 / 0 a 5 |
| Test | CodeBuild, Device Farm, Jenkins, terceros | Device Farm: 1 / 0 |
| Deploy | CloudFormation, CodeDeploy, ECS, `CodeDeployToECS`, EKS (V2), EC2 (V2), S3, Elastic Beanstalk, AppConfig, Service Catalog, OpsWorks | CloudFormation: 0 a 10 / 0 a 1; CodeDeploy: 1 / 0 |
| Approval | Manual | 0 / 0 |
| Invoke | Lambda, Step Functions, InspectorScan, otro pipeline de CodePipeline | Lambda: 0 a 5 / 0 a 5 |
| Compute | `Commands` (V2) | 1 a 10 / 0 a 1 |

`Owner` admite tres valores: `AWS`, `ThirdParty` y `Custom`.

Detalles que distinguen opciones:

- **Commands** ejecuta comandos de shell sin crear un proyecto de CodeBuild. Usa cómputo de CodeBuild gestionado por CodePipeline, factura como CodeBuild, cuenta para el límite de builds concurrentes, tiene un timeout de 55 minutos y solo admite comandos de una línea. Los permisos salen del **service role del pipeline**, no de un rol de CodeBuild. Admite VPC y variables de Secrets Manager.
- **CodeDeployToECS** hace blue/green y necesita `taskdef.json` y `appspec.yaml`, con `imageDetail.json` para sustituir la imagen. La action **ECS** estándar hace rolling y necesita `imagedefinitions.json`. Confundir ambos ficheros es una trampa clásica.
- **CloudFormation** puede crear o actualizar un stack, crear un change set, ejecutarlo o borrar el stack. El patrón seguro es `CHANGE_SET_REPLACE`, aprobación manual y `CHANGE_SET_EXECUTE`.
- **OpsWorks** sigue en la lista de proveedores, pero OpsWorks Stacks llegó a fin de vida. No lo elijas para un diseño nuevo.

### 3.4 Cómo arranca un pipeline

| Origen | Detección recomendada | Notas |
|---|---|---|
| CodeCommit | EventBridge rule (`referenceCreated`, `referenceUpdated`) | La consola la crea; con CLI o CloudFormation la creas tú |
| S3 | EventBridge con eventos del bucket activados, o EventBridge sobre CloudTrail data events | El bucket fuente debe tener versioning |
| ECR | EventBridge | Dispara por push de una imagen con el tag configurado |
| GitHub, GitLab, Bitbucket | Conexión de CodeConnections | No hay que montar webhooks |
| Programado | EventBridge con schedule | Destino: el pipeline |
| Manual / API | `StartPipelineExecution` | Admite variables y source overrides |

`PollForSourceChanges` (polling) está desaconsejado: tiene un límite fijo de 300 pipelines por Region y **se desactiva en pipelines inactivos más de 30 días**. Síntoma típico: "el pipeline dejó de arrancar tras semanas sin uso". Solución: migrar a detección por eventos. Al crear con CloudFormation un source de CodeCommit con EventBridge hay que poner `PollForSourceChanges: false`; si no, cada commit genera dos ejecuciones.

La regla de EventBridge necesita un rol con `codepipeline:StartPipelineExecution`. Si la regla existe, el evento coincide y el pipeline no arranca, revisa ese rol.

Event pattern para CodeCommit:

```json
{
  "source": ["aws.codecommit"],
  "detail-type": ["CodeCommit Repository State Change"],
  "resources": ["arn:aws:codecommit:us-east-1:111122223333:orders"],
  "detail": {
    "event": ["referenceCreated", "referenceUpdated"],
    "referenceType": ["branch"],
    "referenceName": ["main"]
  }
}
```

### 3.5 Triggers y filtros (V2)

Los triggers se definen en el pipeline y solo funcionan con source actions de tipo `CodeStarSourceConnection`. Con CodeCommit el filtrado se hace en EventBridge.

- **Push**: filtra por branch, file path o tag. La ejecución usa el commit de la rama destino.
- **Pull request**: filtra por eventos (`OPEN`, `UPDATED`, `CLOSED`), rama destino y file path. La ejecución usa el commit de la rama origen.
- Entre filtros distintos se aplica OR; dentro de un filtro, AND. Si include y exclude coinciden, gana exclude.
- Los patrones son glob: `services/orders/**`, `release/**`.
- Con triggers definidos, `BranchName` de la action deja de decidir el arranque automático, pero sigue siendo la rama por defecto al arrancar a mano.

```json
"triggers": [
  {
    "providerType": "CodeStarSourceConnection",
    "gitConfiguration": {
      "sourceActionName": "AppSource",
      "push": [
        {
          "branches": { "includes": ["main"] },
          "filePaths": {
            "includes": ["services/orders/**"],
            "excludes": ["**/README.md"]
          }
        }
      ],
      "pullRequest": [
        {
          "events": ["OPEN", "UPDATED"],
          "branches": { "includes": ["main"] }
        }
      ]
    }
  }
]
```

Caso típico: monorepo con varios microservicios. Respuesta de menor esfuerzo: un pipeline V2 por servicio con filtro de `filePaths`. El distractor habitual es una Lambda que analiza el diff y llama a `StartPipelineExecution`; funciona, pero es código propio que mantener. Esa Lambda sí tiene sentido con CodeCommit, porque el evento no incluye las rutas cambiadas.

### 3.6 Variables

Hay tres orígenes:

| Namespace | Ejemplo | Origen |
|---|---|---|
| `codepipeline` | `#{codepipeline.PipelineExecutionId}` | Implícitas |
| `variables` | `#{variables.TARGET_ENV}` | A nivel de pipeline (V2), con valor al arrancar |
| El que asignes a la action | `#{SourceVariables.CommitId}` | Salida de una action |

Reglas:

- Para referenciar la salida de una action hay que darle un `namespace`, único en el pipeline.
- Una variable de pipeline sin `defaultValue` es obligatoria: arrancar sin ella falla con error de validación.
- No se pueden usar variables de pipeline en source actions.
- CodeBuild expone como variables lo que el buildspec lista en `exported-variables`. Lambda expone lo que envía en `outputVariables` de `PutJobSuccessResult`. CloudFormation expone los outputs del stack.
- Las variables se muestran en texto plano. No pases secretos por ellas.

```json
{
  "name": "Build",
  "namespace": "BuildVars",
  "actionTypeId": { "category": "Build", "owner": "AWS", "provider": "CodeBuild", "version": "1" },
  "configuration": {
    "ProjectName": "orders-build",
    "EnvironmentVariables": "[{\"name\":\"COMMIT_ID\",\"value\":\"#{SourceVariables.CommitId}\",\"type\":\"PLAINTEXT\"}]"
  },
  "inputArtifacts": [{ "name": "SourceOutput" }],
  "outputArtifacts": [{ "name": "BuildOutput" }],
  "runOrder": 1
}
```

Después, una aprobación manual puede mostrar `Deploy #{BuildVars.IMAGE_TAG} from commit #{SourceVariables.CommitId}`.

### 3.7 Modos de ejecución

| Modo | Comportamiento | Cuándo |
|---|---|---|
| `SUPERSEDED` (por defecto) | Una ejecución más nueva adelanta a la que espera entre stages; la antigua queda `SUPERSEDED` | Solo importa desplegar lo último |
| `QUEUED` (V2) | Las ejecuciones esperan en orden y ninguna se salta | Auditoría, migraciones de base de datos, cada release debe desplegarse |
| `PARALLEL` (V2) | Ejecuciones independientes, sin colas ni bloqueo | Ramas de feature con destinos distintos |

Matices:

- El adelantamiento solo ocurre **entre** stages, nunca dentro de uno.
- En `QUEUED` y `PARALLEL` hay un máximo de 50 ejecuciones concurrentes por pipeline.
- En `PARALLEL` **no hay rollback de stage** ni condiciones con resultado `ROLLBACK`.
- En `PARALLEL` con source CodeCommit o S3, la action clona el HEAD o el último objeto en el momento de arrancar, que puede no ser el que disparó la ejecución. Se corrige pasando la revisión con un source override desde el input transformer de EventBridge.
- Cambiar de modo cancela las ejecuciones en curso que no eran `PARALLEL`.

Enunciado revelador: "some commits never reached production even though the pipeline succeeded". Es `SUPERSEDED` funcionando como está diseñado; la solución es `QUEUED`.

### 3.8 Artifacts, artifact store y KMS

Cada action descarga sus artefactos de entrada del bucket y sube los de salida. El bucket debe estar en la Region del pipeline. La consola crea uno por Region con cifrado SSE-KMS usando la clave gestionada `aws/s3`; con CLI o CloudFormation debes configurar bucket y cifrado tú mismo. Solo se admiten claves KMS **simétricas**.

La clave `aws/s3` basta mientras todo ocurre en una cuenta. Su key policy no se puede editar, así que otra cuenta nunca podrá descifrar. Por eso el paso a cross-account obliga a una **customer managed key**.

Límites de tamaño de artefacto que se usan como trampa:

| Caso | Máximo |
|---|---|
| Source en S3 | 7 GB |
| Source en CodeCommit o GitHub | 1 GB |
| Despliegue con Elastic Beanstalk | 512 MB |
| Despliegue con CloudFormation | 256 MB |
| `CodeDeployToECS` | 3 MB |

El último explica un fallo común: se pasa todo el código fuente como entrada de `CodeDeployToECS`. Solución: generar en CodeBuild un artefacto secundario que contenga solo `taskdef.json`, `appspec.yaml` e `imageDetail.json`.

Con conexiones hay dos formatos de salida del source:

- `CODE_ZIP` (por defecto): copia sin historial de Git.
- `CODEBUILD_CLONE_REF`: referencia para que CodeBuild haga un clone completo, necesaria si el build usa `git describe`, tags o submódulos. Solo la pueden consumir actions de CodeBuild, y el service role de CodeBuild necesita `codestar-connections:UseConnection` o `codeconnections:UseConnection` según el prefijo del ARN.

### 3.9 Aprobación manual

- El pipeline se detiene hasta aprobar o rechazar. Rechazo y expiración equivalen a un fallo.
- Timeout por defecto: 7 días. Se puede ajustar por action entre 5 minutos y 86.400 minutos (60 días).
- Puede publicar en un topic SNS de la **misma Region** que el pipeline, con URL de revisión y comentarios. El service role necesita `sns:Publish`.
- Quien aprueba necesita `codepipeline:PutApprovalResult`; la managed policy `AWSCodePipelineApproverAccess` lo incluye junto con permisos de lectura.
- Un stage con una aprobación pendiente está bloqueado.

Permiso de mínimo privilegio para que un grupo apruebe solo una action:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "codepipeline:GetPipeline",
        "codepipeline:GetPipelineState",
        "codepipeline:GetPipelineExecution"
      ],
      "Resource": "arn:aws:codepipeline:us-east-1:111122223333:orders"
    },
    {
      "Effect": "Allow",
      "Action": "codepipeline:PutApprovalResult",
      "Resource": "arn:aws:codepipeline:us-east-1:111122223333:orders/Prod/ApproveRelease"
    }
  ]
}
```

El ARN tiene la forma `pipeline/stage/action`. Una aprobación se puede automatizar: SNS invoca una Lambda que consulta un sistema de tickets y llama a `PutApprovalResult` con el token recibido.

### 3.10 Retry, stop y rollback

**Retry de stage**

- Manual, desde consola o `retry-stage-execution`, con modo `FAILED_ACTIONS` o `ALL_ACTIONS`.
- Automático en V2, con un único reintento por fallo. No se combina con condiciones on failure en el mismo stage.
- No se puede si cambió la estructura del pipeline desde el fallo.
- Un reintento usa los artefactos de esa ejecución. Si el arreglo es un commit nuevo, no reintentes: el push crea otra ejecución.

**Stop**

- *Stop and wait*: deja terminar las actions en curso. Es la opción recomendada.
- *Stop and abandon*: las abandona. El proveedor sigue trabajando: un stack de CloudFormation puede seguir actualizándose tras "parar" el pipeline.

**Rollback de stage (V2)**

- Crea una ejecución nueva de tipo rollback que vuelve a ejecutar el stage con las revisiones, artefactos y variables de una ejecución anterior con éxito.
- No se puede aplicar al source stage.
- La ejecución destino debe pertenecer a la **versión de estructura actual** del pipeline. Editar el pipeline deja sin destino al rollback hasta que haya un nuevo éxito.
- El destino no puede ser a su vez un rollback.
- No existe en modo `PARALLEL`.

Diferencia útil: el rollback de stage repite el despliegue con el artefacto anterior. El rollback automático de CodeDeploy crea un deployment nuevo de la última revisión buena y lo dispara un fallo o una alarma del deployment group. El de CloudFormation devuelve el stack a su estado previo. Pueden coexistir.

### 3.11 Stage conditions (V2)

Una condición contiene reglas y un resultado.

| Tipo | Se evalúa | Resultados documentados |
|---|---|---|
| Entry (`beforeEntry`) | Antes de entrar en el stage | Fail, Skip |
| On success | Cuando el stage termina bien | Rollback, Fail |
| On failure | Cuando el stage falla | Rollback; además, Retry como configuración de reintento |

Reglas gestionadas: `CloudWatchAlarm`, `LambdaInvoke`, `DeploymentWindow` (expresión cron), `VariableCheck` y `Commands`. Una condición admite de 1 a 5 reglas; si falla una, falla la condición. El resultado `Skip` solo admite `LambdaInvoke` y `VariableCheck`.

Usos de examen:

- **No desplegar si producción ya está en alarma**: entry condition con `CloudWatchAlarm` y resultado Fail.
- **Vigilar 60 minutos tras el despliegue y revertir**: on success con `CloudWatchAlarm`, `WaitTime` 60 y resultado Rollback.
- **Desplegar solo en ventana de mantenimiento**: `DeploymentWindow`.
- **Saltar un stage según una variable**: entry con `VariableCheck` y Skip.

```json
"onSuccess": {
  "conditions": [
    {
      "result": "ROLLBACK",
      "rules": [
        {
          "name": "WatchErrors",
          "ruleTypeId": { "category": "Rule", "owner": "AWS", "provider": "CloudWatchAlarm", "version": "1" },
          "configuration": { "AlarmName": "orders-prod-5xx", "WaitTime": "60" },
          "region": "us-east-1"
        }
      ]
    }
  ]
}
```

El service role del pipeline necesita `cloudwatch:DescribeAlarms`. Antes de esta función, lo mismo se hacía con una Lambda que consultaba alarmas; esa opción sigue apareciendo como distractor o como respuesta en preguntas antiguas.

### 3.12 Lambda invoke action

CodePipeline invoca la función de forma asíncrona y espera un aviso explícito:

- `codepipeline:PutJobSuccessResult` para éxito, con `outputVariables` opcional.
- `codepipeline:PutJobFailureResult` para fallo.

Si la función termina sin llamar a ninguna de las dos, la action queda en curso hasta el timeout. Devolver un valor o lanzar una excepción **no** basta. El rol que necesita esos permisos es el **execution role de la Lambda**; el del pipeline necesita `lambda:InvokeFunction`.

Tiempos: si no hay respuesta en 20 minutos, la action expira. Si la función contesta "en progreso" con un `continuationToken`, el contador se reinicia, hasta un máximo de 24 horas. Así se vigilan tareas de más de 15 minutos sin chocar con el límite de Lambda.

```python
import json
import boto3

cp = boto3.client("codepipeline")
cfn = boto3.client("cloudformation")


def handler(event, context):
    job = event["CodePipeline.job"]          # no registrar el evento: lleva credenciales temporales
    job_id = job["id"]
    try:
        params = json.loads(
            job["data"]["actionConfiguration"]["configuration"]["UserParameters"]
        )
        stack = cfn.describe_stacks(StackName=params["stack"])["Stacks"][0]
        status = stack["StackStatus"]

        if status.endswith("_IN_PROGRESS"):
            # CodePipeline volvera a invocar la funcion mas tarde
            cp.put_job_success_result(
                jobId=job_id,
                continuationToken=json.dumps({"stack": params["stack"]}),
            )
        elif status in ("CREATE_COMPLETE", "UPDATE_COMPLETE"):
            cp.put_job_success_result(
                jobId=job_id, outputVariables={"StackStatus": status}
            )
        else:
            raise RuntimeError(f"Stack in state {status}")
    except Exception as exc:
        cp.put_job_failure_result(
            jobId=job_id,
            failureDetails={"type": "JobFailed", "message": str(exc)[:500]},
        )
```

En una action de Lambda cross-Region, el resultado se envía a la Region **donde está la función**, no a la del pipeline.

### 3.13 Custom actions

Sirven para integrar un sistema que no tiene proveedor, por ejemplo una herramienta on-premises.

1. Se registra el tipo con `create-custom-action-type` (Build, Deploy, Test o Invoke).
2. Se añade la action con `owner: Custom`.
3. Un **job worker** propio hace polling con `PollForJobs`, confirma con `AcknowledgeJob` y responde con `PutJobSuccessResult` o `PutJobFailureResult`.

El worker inicia la conexión, así que sirve para sistemas sin entrada desde internet: solo necesita salir por HTTPS al endpoint de CodePipeline. Timeout de 24 horas. No admite cross-Region. Si el enunciado dice "on-premises build server behind a firewall, no inbound connectivity", una custom action con job worker es la respuesta natural. Si el sistema expone una API accesible, una Lambda invoke cuesta menos.

### 3.14 Eventos y notificaciones

CodePipeline emite tres `detail-type`, con entrega al menos una vez:

- `CodePipeline Pipeline Execution State Change`: `STARTED`, `SUCCEEDED`, `FAILED`, `SUPERSEDED`, `STOPPING`, `STOPPED`, `RESUMED`, `CANCELED`.
- `CodePipeline Stage Execution State Change`.
- `CodePipeline Action Execution State Change`: incluye `ABANDONED`. Una aprobación rechazada aparece como `FAILED`.

```json
{
  "source": ["aws.codepipeline"],
  "detail-type": ["CodePipeline Action Execution State Change"],
  "detail": {
    "pipeline": ["orders"],
    "state": ["FAILED"],
    "type": { "category": ["Approval"] }
  }
}
```

Dos vías para avisar:

- **EventBridge**: filtrado fino, transformación, cualquier destino, entrega a otra cuenta.
- **Notification rules** de Developer Tools: configuración mínima hacia SNS o chat (Slack, Microsoft Teams) a través de Amazon Q Developer in chat applications, antes AWS Chatbot.

"Notify Slack with the least operational overhead" apunta a la segunda. "Trigger remediation" o "only failures in the approval stage" apunta a la primera. Si SNS no recibe nada, revisa que la topic policy permita `events.amazonaws.com` o `codestar-notifications.amazonaws.com`.

## 4. Pipelines cross-account y cross-Region

### 4.1 Las piezas en cross-account

Escenario: la cuenta A (tooling, `111122223333`) tiene el pipeline; la cuenta B (producción, `444455556666`) tiene los recursos.

```mermaid
flowchart TB
  subgraph A["Cuenta A (tooling)"]
    CP["CodePipeline<br/>service role"]
    S3[("S3 artifact bucket<br/>bucket policy: permite a B")]
    KMS["KMS CMK<br/>key policy: permite a B"]
  end
  subgraph B["Cuenta B (producción)"]
    AR["Action role<br/>(CrossAccountRole)"]:::key
    CFN["CloudFormation execution role<br/>o CodeDeploy + instance profile"]
    AR -->|"iam:PassRole"| CFN
  end
  CP -->|"AssumeRole"| AR
  AR -->|"Get / Put"| S3
  CFN -->|"Decrypt"| KMS
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Cinco cosas tienen que estar bien, y el examen quita una para que la encuentres:

1. **Customer managed KMS key** en la cuenta A, en la Region del pipeline, configurada en `artifactStore.encryptionKey` por **key ID o ARN**. El alias solo se reconoce en la cuenta que creó la clave, y un key ID suelto se busca en la cuenta del rol asumido; usa siempre el ARN.
2. **Key policy** que permita a la cuenta B (mejor, a sus roles concretos) `kms:Decrypt`, `kms:DescribeKey`, `kms:Encrypt`, `kms:ReEncrypt*` y `kms:GenerateDataKey*`.
3. **Bucket policy** del artifact bucket que permita a B leer y, si la action produce salida, escribir.
4. **Rol en B** con trust policy hacia el service role de A y permisos sobre los recursos de B, el bucket de A y la clave de A.
5. **Permiso `sts:AssumeRole`** en el service role de A, y el ARN del rol en `roleArn` de la action.

El acceso cross-account exige permiso en ambos lados: identity policy en B y resource policy en A. Que solo uno de los dos exista es el origen de la mayoría de `AccessDenied`.

Key policy (fragmento):

```json
{
  "Sid": "AllowPipelineAndTargetAccount",
  "Effect": "Allow",
  "Principal": {
    "AWS": [
      "arn:aws:iam::111122223333:role/CodePipelineServiceRole",
      "arn:aws:iam::444455556666:role/CrossAccountDeployRole"
    ]
  },
  "Action": ["kms:Decrypt", "kms:DescribeKey", "kms:Encrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*"],
  "Resource": "*"
}
```

Bucket policy (fragmento):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ArtifactObjects",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::444455556666:role/CrossAccountDeployRole" },
      "Action": ["s3:GetObject*", "s3:PutObject", "s3:PutObjectAcl"],
      "Resource": "arn:aws:s3:::tooling-artifacts-us-east-1/*"
    },
    {
      "Sid": "ArtifactBucket",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::444455556666:role/CrossAccountDeployRole" },
      "Action": ["s3:ListBucket", "s3:GetBucketLocation"],
      "Resource": "arn:aws:s3:::tooling-artifacts-us-east-1"
    }
  ]
}
```

Trust policy del rol en B:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:role/CodePipelineServiceRole" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Action de CloudFormation cross-account:

```json
{
  "name": "DeployProd",
  "roleArn": "arn:aws:iam::444455556666:role/CrossAccountDeployRole",
  "actionTypeId": { "category": "Deploy", "owner": "AWS", "provider": "CloudFormation", "version": "1" },
  "configuration": {
    "ActionMode": "CREATE_UPDATE",
    "StackName": "orders-prod",
    "Capabilities": "CAPABILITY_NAMED_IAM",
    "TemplatePath": "BuildOutput::packaged.yaml",
    "RoleArn": "arn:aws:iam::444455556666:role/CloudFormationExecutionRole"
  },
  "inputArtifacts": [{ "name": "BuildOutput" }],
  "runOrder": 1
}
```

### 4.2 Los dos roles de la action de CloudFormation

| Campo | Quién lo usa | Para qué | ¿Necesita el bucket? |
|---|---|---|---|
| `roleArn` (nivel de action) | CodePipeline lo asume | Llamar a la API de CloudFormation y generar la URL firmada de la plantilla | Sí, bucket y KMS |
| `RoleArn` (dentro de `configuration`) | CloudFormation lo asume | Crear los recursos del stack | No para leer la plantilla: recibe una URL firmada de S3 |

Ambos deben estar en la **misma cuenta**. El rol de la action necesita `iam:PassRole` sobre el de ejecución, porque entrega ese rol a un servicio. El error `is not authorized to perform: iam:PassRole` señala al rol que hace la llamada, no al que se pasa.

Buenas prácticas para `iam:PassRole`: ARN concreto en `Resource` y condición `iam:PassedToService`. Un `PassRole` con `Resource: "*"` permite escalar privilegios.

### 4.3 Restricciones cross-account

- Un artefacto no puede ir de B a C si ninguna es la cuenta del pipeline.
- Las actions de Jenkins no admiten cross-account.
- La consola de CodePipeline no permite configurar todo; se usa CLI, CloudFormation o CDK. En CDK, `crossAccountKeys: true` crea la CMK, y el support stack crea los roles.
- Con CodeDeploy a EC2, no basta con el rol cross-account: el **instance profile** de las instancias en B también necesita `s3:Get*` sobre el bucket y `kms:Decrypt`, porque el agente descarga la revisión.

### 4.4 Source en otra cuenta

Con CodeCommit en la cuenta de desarrollo y el pipeline en tooling:

1. La source action lleva `roleArn` de un rol en la cuenta del repositorio, con permisos de CodeCommit, del bucket y de la CMK de tooling.
2. El evento nace en la cuenta del repositorio. Allí, una regla de EventBridge lo envía al event bus de tooling.
3. El event bus de tooling tiene una resource policy que permite `events:PutEvents` a la cuenta origen.
4. En tooling, otra regla con ese patrón arranca el pipeline.

Con GitHub, GitLab o Bitbucket no hace falta nada de esto: la conexión vive en la cuenta del pipeline, o se comparte desde otra cuenta con AWS RAM.

### 4.5 Cross-Region

- Se usa `artifactStores` con **un bucket por Region** en la que haya actions, además del de la Region del pipeline. Los buckets y claves están en la **cuenta del pipeline**.
- CodePipeline copia los artefactos de entrada entre Regions. No hace falta S3 Cross-Region Replication, y proponerla es un distractor habitual.
- KMS es regional: cada bucket usa una clave de su Region.
- Cada action lleva el campo `region`.
- No admiten cross-Region las source actions, las de terceros ni las custom.

```json
"artifactStores": {
  "us-east-1": {
    "type": "S3",
    "location": "tooling-artifacts-us-east-1",
    "encryptionKey": { "type": "KMS", "id": "arn:aws:kms:us-east-1:111122223333:key/1111aaaa-22bb-33cc-44dd-5555eeee6666" }
  },
  "eu-west-1": {
    "type": "S3",
    "location": "tooling-artifacts-eu-west-1",
    "encryptionKey": { "type": "KMS", "id": "arn:aws:kms:eu-west-1:111122223333:key/7777ffff-88aa-99bb-00cc-1111dddd2222" }
  }
}
```

Para desplegar la misma plantilla en muchas cuentas y Regions, compara dos opciones: actions de CloudFormation por cuenta (orden, aprobación y pruebas entre entornos) o StackSets (muchas cuentas con la misma configuración base). Para aplicaciones suele encajar la primera; para baselines de gobierno, la segunda.

## 5. AWS CodeBuild a fondo

### 5.1 Modelo de ejecución

Cada build arranca en un entorno nuevo y aislado, ejecuta el buildspec y se destruye. No hay estado entre builds salvo caché, artefactos o recursos externos. Un proyecto define source, entorno (imagen, cómputo, variables), service role, buildspec, artefactos, logs, caché y VPC.

Fases en orden:

```mermaid
flowchart LR
  subgraph P1["Preparación"]
    direction TB
    A1["SUBMITTED"] --> A2["QUEUED"] --> A3["PROVISIONING"] --> A4["DOWNLOAD_SOURCE"]
  end
  subgraph P2["Fases del buildspec"]
    direction TB
    B1["INSTALL"] --> B2["PRE_BUILD"] --> B3["BUILD"] --> B4["POST_BUILD"]
  end
  subgraph P3["Cierre"]
    direction TB
    C1["UPLOAD_ARTIFACTS"] --> C2["FINALIZING"] --> C3["COMPLETED"]
  end
  P1 --> P2 --> P3
```

Los secretos de `parameter-store` y `secrets-manager` se resuelven antes de los comandos. Por eso un permiso que falta sobre un parámetro se manifiesta como fallo en `DOWNLOAD_SOURCE`, lo que despista a muchos.

### 5.2 Qué pasa cuando falla una fase

Un comando que devuelve un exit code distinto de cero hace fallar su fase. El resto de `commands` de esa fase se omite y se ejecuta su bloque `finally`.

| Falla en | Comportamiento por defecto |
|---|---|
| `install` | No se ejecutan `pre_build`, `build` ni `post_build` |
| `pre_build` | No se ejecutan `build` ni `post_build` |
| `build` | **`post_build` sí se ejecuta** |
| `post_build` | El build termina como fallido |

La guía de usuario muestra estas transiciones en un diagrama que no se pudo leer como texto en esta revisión, así que las filas de `install` y `pre_build` quedan (sin verificar); puedes comprobarlas en el laboratorio. La documentación añade que `UPLOAD_ARTIFACTS` se intenta siempre, aunque falle `BUILD`.

La tercera fila es la trampa más rentable de CodeBuild: si los tests fallan en `build` y `docker push` está en `post_build`, **la imagen rota se publica igualmente**, aunque el build quede en rojo. Soluciones:

- Comprobar `CODEBUILD_BUILD_SUCCEEDING` (vale `1` o `0`) antes de publicar.
- Poner `on-failure: ABORT` en la fase `build`.
- Mover los tests a `pre_build`.

`on-failure` admite `ABORT`, `CONTINUE`, `RETRY`, `RETRY-count`, `RETRY-regex` y `RETRY-count-regex`. No se admite en cómputo Lambda ni en reserved capacity. Con `CONTINUE` se pasa a la fase siguiente pese al fallo, por lo que no conviene en fases de prueba.

### 5.3 Buildspec completo comentado

```yaml
version: 0.2                      # con 0.1 cada comando corre en un shell distinto

env:
  shell: bash
  variables:                      # texto plano: nunca secretos
    IMAGE_REPO: orders
  parameter-store:                # requiere ssm:GetParameters
    SONAR_URL: /cicd/orders/sonar-url
  secrets-manager:                # secret-id:json-key:version-stage:version-id
    DB_PASSWORD: "cicd/orders/db:password"
  exported-variables:             # disponibles en CodePipeline
    - IMAGE_TAG
  git-credential-helper: yes

phases:
  install:
    runtime-versions:
      nodejs: 20
    commands:
      - npm ci
  pre_build:
    commands:
      - export IMAGE_TAG=$(echo "$CODEBUILD_RESOLVED_SOURCE_VERSION" | cut -c1-8)
      - export REGISTRY="$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"
      - aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY"
      - npm run lint
  build:
    on-failure: ABORT             # evita que post_build publique tras un fallo
    commands:
      - npm test -- --ci --coverage
      - docker build -t "$REGISTRY/$IMAGE_REPO:$IMAGE_TAG" .
    finally:
      - echo "Se ejecuta aunque fallen los tests"
  post_build:
    commands:
      - docker push "$REGISTRY/$IMAGE_REPO:$IMAGE_TAG"
      - printf '[{"name":"orders","imageUri":"%s"}]' "$REGISTRY/$IMAGE_REPO:$IMAGE_TAG" > imagedefinitions.json

reports:
  unit-tests:                     # crea el report group <proyecto>-unit-tests
    files:
      - junit.xml
    base-directory: reports
    file-format: JUNITXML
  coverage:
    files:
      - cobertura-coverage.xml
    base-directory: coverage
    file-format: COBERTURAXML

artifacts:
  files:                          # obligatorio aunque solo uses secundarios
    - imagedefinitions.json
  secondary-artifacts:
    InfraTemplates:               # debe coincidir con el output artifact del pipeline
      base-directory: infra
      files:
        - '**/*'

cache:
  key: npm-$(codebuild-hash-files package-lock.json)
  fallback-keys:
    - npm-
  paths:
    - '/root/.npm/**/*'
```

`AWS_ACCOUNT_ID` no es una variable predefinida de CodeBuild; defínela en el proyecto u obtenla con `aws sts get-caller-identity`.

Detalles que se preguntan:

- **Ubicación**: `buildspec.yml` en la raíz. Se puede usar otra ruta, un ARN de S3 en la misma Region o un buildspec inline. Solo uno por proyecto.
- **Precedencia de variables**: `StartBuild` gana al proyecto, y el proyecto gana al buildspec.
- **`CODEBUILD_`** es un prefijo reservado.
- **`exported-variables`** no puede exportar secretos ni variables que empiecen por `AWS_`. El valor queda fijado al terminar `post_build`.
- **Enmascarado**: los logs ocultan los valores exactos de Parameter Store y Secrets Manager. Si un comando los transforma, por ejemplo a Base64, el resultado se ve en claro.
- **`run-as`** cambia el usuario; por defecto es root.
- **`artifacts.name`** solo se usa si el proyecto tiene activado el semantic versioning (`overrideArtifactName`).

### 5.4 Artefactos y sources múltiples

- Entre source primario y secundarios, cada uno queda en `CODEBUILD_SRC_DIR` o `CODEBUILD_SRC_DIR_<id>`.
- En CodePipeline, con varios artefactos de entrada es obligatorio `PrimarySource`: CodeBuild busca ahí el buildspec.
- Con varios artefactos de salida, los identificadores de `secondary-artifacts` deben coincidir con los nombres de los output artifacts de la action.
- Los artefactos se cifran con la clave del proyecto. Dentro de un pipeline se usa la del artifact store.

### 5.5 Caché

| Tipo | Dónde | Bueno para | Limitaciones |
|---|---|---|---|
| S3 | Bucket, compartido entre hosts | Dependencias pequeñas o medianas, builds esporádicos | Tiempo de red; requiere permisos de S3 |
| Local: source | Host de build | Repositorios Git grandes | Best effort; el host puede cambiar |
| Local: Docker layer | Host de build | Imágenes grandes | Solo Linux, exige privileged mode |
| Local: custom | Host de build | Directorios del buildspec | Solo directorios, no ficheros |

La caché local **no se admite en builds con VPC** ni con `BUILD_GENERAL1_2XLARGE`. "Builds run several times per hour, large Docker layers" sugiere caché local de capas. "Builds once a day" descarta la local. "Runs in a VPC" obliga a S3 o a tirar de ECR con `--cache-from`.

Con `key`, cada caché de S3 es inmutable una vez creada; cambiar el lockfile genera otra. Se comparte entre proyectos con el mismo `cacheNamespace`, clave, rutas y bucket.

### 5.6 Docker y privileged mode

Para ejecutar `docker build` dentro de CodeBuild hay que activar **privileged mode**. Síntoma si falta: `Cannot connect to the Docker daemon`. Privileged da acceso a los dispositivos del host, así que actívalo solo en proyectos que lo necesiten.

Permisos de ECR para el service role: `ecr:GetAuthorizationToken` sobre `*`, más `ecr:BatchCheckLayerAvailability`, `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload` y `ecr:PutImage` sobre el repositorio. Para un ECR de otra cuenta, además, la repository policy de esa cuenta.

Si el error es `toomanyrequests` al tirar de Docker Hub, las opciones son autenticarse con credenciales en Secrets Manager o traer la imagen base desde ECR, incluida la pull through cache.

### 5.7 CodeBuild en una VPC

Se indica VPC, subnets y security groups. Sirve para pruebas contra RDS privado, repositorios internos o para salir con una IP fija.

- Elige **subnets privadas con NAT gateway**. CodeBuild no asigna IP pública a sus interfaces, así que una subnet pública con internet gateway **no da salida a internet**. Es la causa clásica de timeouts al bajar dependencias tras mover el build a una VPC.
- Alternativa sin internet: VPC endpoints para S3, ECR, CloudWatch Logs, Secrets Manager, CodeBuild y los demás servicios que uses.
- El service role necesita permisos de red: `ec2:CreateNetworkInterface`, `ec2:DescribeNetworkInterfaces`, `ec2:DeleteNetworkInterface`, `ec2:DescribeSubnets`, `ec2:DescribeSecurityGroups`, `ec2:DescribeVpcs`, `ec2:DescribeDhcpOptions` y `ec2:CreateNetworkInterfacePermission`.
- Máximo 16 subnets y 5 security groups. La documentación indica que no se admiten shared VPCs.
- El security group de la base de datos debe permitir la entrada desde el de CodeBuild.
- `QUEUED: INSUFFICIENT_SUBNET` significa que la subnet no tiene IP libres.

### 5.8 Cómputo y fleets

| Modo | Cuándo | Límites |
|---|---|---|
| EC2 on-demand | Caso general | Arranque en frío |
| Lambda | Builds cortos, arranque rápido, escala sin cola | 15 minutos; sin Docker, root, VPC, caché ni privileged; escritura solo en `/tmp` |
| Lambda MicroVM | Arranque rápido con soporte de Docker, hasta 8 horas | Función reciente; poco probable en el examen |
| Reserved capacity fleet | Volumen constante, sin arranque en frío, macOS, AMI propia, tipos concretos | Se paga mientras esté aprovisionada; los datos cacheados son visibles para otros proyectos de la cuenta |

macOS solo existe en reserved capacity. Timeout del build: de 5 minutos a 36 horas (2.160 minutos). La espera en cola se limita aparte, con un máximo de 8 horas. El número de builds concurrentes es una cuota por tipo de cómputo que empieza baja en cuentas nuevas; si los builds se quedan en `QUEUED`, pide un aumento.

### 5.9 Batch builds

Lanza varios builds coordinados desde un buildspec.

| Tipo | Qué hace |
|---|---|
| `build-list` | Tareas independientes en paralelo |
| `build-matrix` | Todas las combinaciones de buildspec, imagen, cómputo y variables |
| `build-graph` | Tareas con dependencias (`depend-on`) |
| `build-fanout` | Divide una suite de tests en N shards |

```yaml
version: 0.2
batch:
  fast-fail: true
  build-graph:
    - identifier: unit
      buildspec: ci/unit.yml
    - identifier: image_amd64
      buildspec: ci/image.yml
      depend-on: [unit]
      env:
        type: LINUX_CONTAINER
        privileged-mode: true
    - identifier: image_arm64
      buildspec: ci/image.yml
      depend-on: [unit]
      env:
        type: ARM_CONTAINER
        image: aws/codebuild/amazonlinux2-aarch64-standard:3.0
        privileged-mode: true
    - identifier: manifest
      buildspec: ci/manifest.yml
      depend-on: [image_amd64, image_arm64]
```

Necesita un **batch service role** distinto del rol de build, con `StartBuild`, `StopBuild` y `RetryBuild`. En CodePipeline se activa con `BatchEnabled: true`, y `CombineArtifacts: true` une las salidas. El service role del pipeline necesita `codebuild:StartBuildBatch` y `codebuild:BatchGetBuildBatches`. "Build for x86 and ARM and publish one multi-arch image" es el caso de `build-graph`.

### 5.10 Service role, webhooks y runners

El service role es la identidad del build. Permisos base: CloudWatch Logs, bucket de artefactos, KMS, informes (`codebuild:CreateReportGroup`, `CreateReport`, `UpdateReport`, `BatchPutTestCases`, `BatchPutCodeCoverages`) y lo que el buildspec use. No metas access keys en variables: el rol ya aporta credenciales temporales. Para actuar en otra cuenta, `aws sts assume-role`.

Quien pueda modificar el buildspec puede ejecutar código con ese rol. De ahí las medidas para repositorios públicos o con forks: buildspec en S3 o inline, rol mínimo y la **pull request build policy**, que construye automáticamente los pull requests de colaboradores de confianza y exige que uno de ellos comente `/codebuild_run(SHA)` para los demás. Está activada por defecto en proyectos nuevos.

CodeBuild funciona sin CodePipeline mediante **webhooks** de GitHub, GitLab o Bitbucket. Los filter groups se combinan con OR y los filtros de cada grupo con AND. Eventos: `PUSH`, `PULL_REQUEST_CREATED`, `PULL_REQUEST_UPDATED`, `PULL_REQUEST_REOPENED`, `PULL_REQUEST_MERGED`, `RELEASED` y otros. Filtros con regex RE2: `HEAD_REF`, `BASE_REF`, `FILE_PATH`, `ACTOR_ACCOUNT_ID`, `COMMIT_MESSAGE`. `FILE_PATH` solo mira los primeros 100 ficheros cambiados.

```yaml
Resources:
  PrProject:
    Type: AWS::CodeBuild::Project
    Properties:
      Name: orders-pr
      ServiceRole: !GetAtt BuildRole.Arn
      Source:
        Type: GITHUB
        Location: https://github.com/example-org/orders.git
        ReportBuildStatus: true
        BuildSpec: ci/pr.yml
      Artifacts:
        Type: NO_ARTIFACTS
      Environment:
        Type: LINUX_CONTAINER
        ComputeType: BUILD_GENERAL1_SMALL
        Image: aws/codebuild/amazonlinux-x86_64-standard:5.0
      Triggers:
        Webhook: true
        FilterGroups:
          - - Type: EVENT
              Pattern: PULL_REQUEST_CREATED,PULL_REQUEST_UPDATED,PULL_REQUEST_REOPENED
            - Type: BASE_REF
              Pattern: ^refs/heads/main$
```

CodeBuild también puede actuar como **self-hosted runner de GitHub Actions** con el evento `WORKFLOW_JOB_QUEUED`. Encaja en "keep the existing GitHub Actions workflows, but jobs must reach private resources in the VPC and use IAM roles, without managing runner instances".

## 6. Repositorios de código

### 6.1 CodeCommit

**Estado actual.** Su situación cambió dos veces. El 25 de julio de 2024 se cerró a clientes nuevos. En noviembre de 2025 AWS anunció su vuelta a disponibilidad general y admite clientes nuevos otra vez; el historial de la guía de usuario fecha el cambio el 25 de noviembre de 2025. Varias páginas de AWS, entre ellas artículos de re:Post, todavía dicen que está cerrado: están desactualizadas. Para el examen, trátalo como una opción válida.

Características: Git gestionado, cifrado en reposo con KMS, control de acceso con IAM, registro en CloudTrail y VPC endpoints.

Autenticación:

| Método | Para quién |
|---|---|
| `git-remote-codecommit` | Roles, federación, cross-account. Recomendado con credenciales temporales |
| Git credentials HTTPS | IAM users; usuario y contraseña estáticos |
| Claves SSH | IAM users con clave pública registrada |
| Credential helper de AWS CLI | HTTPS con credenciales de AWS CLI |

**Proteger ramas.** CodeCommit no tiene un botón de "branch protection": se hace con IAM y la condition key `codecommit:References`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Deny",
      "Action": [
        "codecommit:GitPush",
        "codecommit:DeleteBranch",
        "codecommit:PutFile",
        "codecommit:DeleteFile",
        "codecommit:MergeBranchesByFastForward",
        "codecommit:MergeBranchesBySquash",
        "codecommit:MergeBranchesByThreeWay",
        "codecommit:MergePullRequestByFastForward",
        "codecommit:MergePullRequestBySquash",
        "codecommit:MergePullRequestByThreeWay"
      ],
      "Resource": "arn:aws:codecommit:us-east-1:111122223333:orders",
      "Condition": {
        "StringEqualsIfExists": { "codecommit:References": ["refs/heads/main"] },
        "Null": { "codecommit:References": "false" }
      }
    }
  ]
}
```

La condición `Null` es imprescindible en un `Deny` con `GitPush`: en parte del protocolo Git la referencia aún no se conoce, y sin ella se bloquearían pushes a otras ramas. Es un `Deny` porque los desarrolladores suelen tener `AWSCodeCommitPowerUser`, que permite el push.

**Approval rules.** Una regla en un pull request fija cuántas aprobaciones hacen falta y, opcionalmente, un approval pool. Un **approval rule template** la aplica automáticamente a los pull requests de uno o varios repositorios de la Region, con filtro por rama destino. El pool admite comodines (`CodeCommitReview/*`) y roles de servicios como CodeBuild, lo que permite que un build apruebe si pasan los tests. No admite aprobaciones cross-account. Con `codecommit:OverridePullRequestApprovalRules` se pueden saltar; restringe ese permiso.

"Require two approvals on pull requests to main across 50 repositories" se resuelve con approval rule template más IAM que impida el push directo. Solo el template no basta: sin la política de IAM, cualquiera puede hacer push a `main` sin pull request.

**Triggers, eventos y notificaciones**

| Mecanismo | Destinos | Para qué |
|---|---|---|
| Repository triggers | SNS, Lambda (misma Region), hasta 10 por repositorio | Push, creación o borrado de ramas y tags |
| EventBridge | Cualquier destino | Todo lo anterior, más pull requests, comentarios y aprobaciones |
| Notification rules | SNS y chat | Avisos a personas |

Los triggers **no** cubren eventos de pull request. Para probar un pull request de CodeCommit hace falta EventBridge.

**Acceso cross-account.** CodeCommit no tiene resource policy de repositorio. La cuenta dueña crea un rol, la otra cuenta concede `sts:AssumeRole` y el desarrollador clona con un perfil que asume el rol:

```bash
git clone codecommit::us-east-1://CrossAccountRepoRole@orders
```

**Cross-Region.** No hay replicación nativa. El patrón es una regla de EventBridge por push que lanza CodeBuild con `git push --mirror` al repositorio de la otra Region.

**Migrar hacia CodeCommit**: `git clone --mirror` y `git push --mirror`.

### 6.2 CodeConnections con GitHub, GitLab y Bitbucket

AWS CodeConnections, antes CodeStar Connections (renombrado el 29 de marzo de 2024), enlaza una cuenta de AWS con un proveedor Git. El proveedor de la action sigue llamándose `CodeStarSourceConnection`, y conviven los prefijos de IAM `codestar-connections` y `codeconnections`: el prefijo de la política debe coincidir con el del ARN del recurso.

- Admite GitHub, GitHub Enterprise Server, GitLab.com, GitLab self-managed y Bitbucket **Cloud**. Bitbucket Server no.
- Los productos autoalojados requieren además un recurso **host**, que puede ir por VPC.
- Una conexión creada con CLI, SDK o CloudFormation queda en `PENDING`. Hay que completarla **en la consola** para que pase a `AVAILABLE`. Es el fallo típico de "we deployed the pipeline with CloudFormation and the source stage fails".
- El service role necesita `codeconnections:UseConnection`. Se puede acotar con la condition key `codeconnections:FullRepositoryId`.
- Se comparten entre cuentas con AWS RAM, solo las de prefijo `codeconnections`.
- Sustituye a la action GitHub versión 1, basada en OAuth. Si una opción propone guardar un personal access token y otra una conexión, gana la conexión.

### 6.3 GitHub Actions con OIDC hacia AWS

El objetivo es que un workflow obtenga credenciales temporales sin guardar access keys.

```mermaid
sequenceDiagram
  participant GH as Job de GitHub Actions
  participant ID as GitHub OIDC provider
  participant STS as AWS STS
  participant AWS as Servicios de AWS
  GH->>ID: (1) Pide un JWT
  ID-->>GH: JWT firmado
  GH->>STS: (2) AssumeRoleWithWebIdentity + JWT
  Note over STS: (3) Valida firma, aud y sub<br/>contra la trust policy
  STS-->>GH: (4) Credenciales temporales
  GH->>AWS: Llamadas a AWS
```

1. En IAM se crea un OIDC identity provider con URL `https://token.actions.githubusercontent.com` y audience `sts.amazonaws.com`.
2. Se crea un rol cuya trust policy limita `aud` y `sub`.
3. El workflow pide `id-token: write` y asume el rol.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:example-org/orders:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

```yaml
name: deploy
on:
  push:
    branches: [main]
permissions:
  id-token: write     # sin esto GitHub no emite el JWT
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4   # en produccion, fijar por SHA
        with:
          role-to-assume: arn:aws:iam::111122223333:role/GitHubDeployOrders
          aws-region: us-east-1
      - run: aws cloudformation deploy --stack-name orders --template-file infra/app.yaml
```

- Si el job usa un GitHub environment, el `sub` cambia a `repo:example-org/orders:environment:prod`. Un job que funcionaba y da `Not authorized to perform sts:AssumeRoleWithWebIdentity` al añadir `environment:` es este caso.
- Un `sub` como `repo:example-org/*` permite que cualquier repositorio de la organización asuma el rol. IAM rechaza un `sub` ausente o formado solo por comodines.
- **Estado actual**: los repositorios de GitHub.com creados, renombrados o transferidos desde el 15 de julio de 2026 emiten un subject inmutable con IDs numéricos: `repo:octocat@123456/my-repo@456789:ref:refs/heads/main`. Una trust policy con el formato clásico no coincide y `AssumeRoleWithWebIdentity` falla. Los repositorios anteriores conservan el formato clásico hasta que se activa el nuevo. El examen probablemente siga usando el clásico.
- Para varias cuentas: un provider y un rol por cuenta, o un rol central que encadena `sts:AssumeRole`.

## 7. Secretos en build y despliegue

| Criterio | Secrets Manager | Parameter Store |
|---|---|---|
| Rotación automática | Sí, gestionada o con Lambda | No nativa |
| Cross-account | Resource policy más CMK | Solo parámetros advanced, con AWS RAM |
| Replicación multi-Region | Sí | No |
| Tamaño | Hasta 64 KB | 4 KB standard, 8 KB advanced |
| Coste | Por secreto y llamadas | Standard sin cargo adicional |
| Cifrado | Siempre con KMS | Solo `SecureString` |
| Uso típico | Credenciales de base de datos, API keys que rotan | Configuración, flags, IDs de AMI, secretos sin rotación |

Regla: "rotate automatically" lleva a Secrets Manager. "Most cost-effective", sin rotación, lleva a Parameter Store `SecureString`.

Permisos del service role de CodeBuild:

- Parameter Store: `ssm:GetParameters`, en plural. Con `SecureString` cifrado con CMK, además `kms:Decrypt`. El rol autogenerado solo cubre nombres que empiezan por `/CodeBuild/`.
- Secrets Manager: `secretsmanager:GetSecretValue` y `kms:Decrypt` si hay CMK.

Secreto de otra cuenta, cuatro requisitos: el secreto cifrado con **CMK** (la clave `aws/secretsmanager` no se puede compartir), resource policy en el secreto, key policy con `kms:Decrypt` e identity policy en el rol consumidor. En el buildspec se referencia por ARN completo.

Dónde **no** van los secretos: variables `PLAINTEXT` de CodeBuild (visibles en consola y API), variables de CodePipeline, `UserParameters`, repositorio, artefactos o capas de la imagen. En CloudFormation se usan dynamic references:

```yaml
MasterUserPassword: '{{resolve:secretsmanager:cicd/orders/db:SecretString:password}}'
```

Un secreto necesario en **runtime** no debe pasar por el pipeline: la aplicación lo lee con su propio rol (task role de ECS, execution role de Lambda, instance profile). Así la rotación no exige redesplegar.

## 8. Estado actual de otros servicios del exam guide

| Servicio | Qué era | Estado comprobado | Qué puede salir |
|---|---|---|---|
| CodeStar | Plantillas de proyecto y panel unificado | Consola y creación de proyectos retiradas el 31 de julio de 2024; los recursos creados siguen funcionando | Distractor. No confundir con CodeStar Connections, vigente como CodeConnections |
| CodeGuru Reviewer | Revisión automática de código Java y Python en pull requests | Desde el 7 de noviembre de 2025 no admite nuevas asociaciones de repositorio | "Automated code quality recommendations on pull requests" |
| CodeGuru Security | SAST | Retirado el 20 de noviembre de 2025 | Hoy: Amazon Inspector Code Security |
| CodeGuru Profiler | Perfilado de CPU en ejecución | No verificado en esta revisión (sin verificar) | "Find the most expensive lines of code in production" |
| Proton | Plantillas de infraestructura y servicio para equipos de plataforma | Soporte finalizado el 7 de octubre de 2026; la infraestructura desplegada permanece | "Self-service templates with managed pipelines" |
| Copilot CLI | CLI para ECS, Fargate y App Runner | Fin de soporte el 12 de junio de 2026; sigue como código abierto | Alternativas: ECS Express Mode y CDK |
| CodeCatalyst | Entorno integrado de desarrollo | Cerrado a clientes nuevos desde el 7 de noviembre de 2025 | Poco probable |
| OpsWorks Stacks | Chef gestionado | Fin de vida el 26 de mayo de 2024 | Alternativa: Systems Manager |
| Amazon Q Developer | Asistente y revisión de código | Sin altas nuevas desde el 15 de mayo de 2026; fin de los plugins el 30 de abril de 2027. AWS dirige a Kiro | No figura en la lista de servicios del exam guide |

El examen puede ir por detrás. Si una pregunta ofrece CodeGuru Reviewer para detectar problemas de código en pull requests y ninguna otra opción lo cumple, márcalo aunque hoy no lo elegirías.

## 9. Tablas de decisión

| Si el escenario dice | Elige | Por qué no la alternativa |
|---|---|---|
| Monorepo, solo desplegar el servicio cambiado, GitHub | Pipeline V2 con `filePaths` | Lambda que analiza el diff: más código |
| Todas las versiones deben llegar a producción, en orden | `QUEUED` | `SUPERSEDED` descarta intermedias |
| Probar muchas ramas de feature a la vez | `PARALLEL` | `QUEUED` las serializa |
| Volver atrás si sube el error en la hora posterior | On success con `CloudWatchAlarm` y Rollback | Aprobación manual: no es automática |
| No desplegar los fines de semana | `DeploymentWindow` | Deshabilitar transiciones a mano |
| Ejecutar un comando simple sin gestionar un proyecto | Commands action | CodeBuild: un recurso más |
| Desplegar en otra cuenta | CMK, bucket policy, rol cross-account | Clave `aws/s3`: no se puede compartir |
| Desplegar en otra Region | `artifactStores` y `region` en la action | S3 CRR: CodePipeline ya copia |
| Tarea de más de 15 minutos con lógica y ramas | Step Functions invoke | Lambda única: límite de 15 minutos |
| Sistema on-premises sin entrada desde internet | Custom action con job worker | Lambda no lo alcanza sin red privada |
| Build contra RDS privado | CodeBuild en VPC, subnet privada | Hacer pública la base de datos |
| Imagen multi-arquitectura | Batch `build-graph` | Dos pipelines que coordinar |
| Builds de iOS o macOS | Reserved capacity fleet | On-demand no ofrece macOS |
| GitHub Actions sin claves guardadas | OIDC y rol con `sub` acotado | IAM user con access keys rotadas |
| Credencial que rota cada 30 días | Secrets Manager | Parameter Store no rota |
| Dos aprobaciones en `main` en muchos repositorios de CodeCommit | Approval rule template e IAM `Deny` | Regla por pull request: manual |

## 10. Trampas típicas

1. **`post_build` se ejecuta aunque falle `build`.** El push de la imagen debe comprobar `CODEBUILD_BUILD_SUCCEEDING` o usar `on-failure: ABORT`.
2. **La clave `aws/s3` en cross-account.** Nunca funciona. La respuesta incluye una CMK.
3. **Arreglar solo la bucket policy.** Con objetos cifrados por KMS también hace falta la key policy.
4. **Subnet pública para CodeBuild.** No obtiene IP pública. Hace falta NAT.
5. **Lambda que "termina bien" pero deja la action colgada.** Falta `PutJobSuccessResult`.
6. **Polling y EventBridge a la vez.** Ejecuciones duplicadas.
7. **Triggers de V2 con CodeCommit.** No existen; se filtra en EventBridge.
8. **Triggers de repositorio de CodeCommit para pull requests.** No los cubren.
9. **Approval rule template como única protección.** El push directo sigue permitido.
10. **Rollback de stage en `PARALLEL`** o tras editar el pipeline. No disponible.
11. **`imagedefinitions.json` frente a `imageDetail.json`.** El primero es para ECS rolling, el segundo para `CodeDeployToECS`.
12. **Conexión creada por CloudFormation.** Queda en `PENDING` hasta completarla en la consola.
13. **Reconstruir en cada entorno.** Rompe el principio de artefacto único.
14. **Guardar secretos en variables de entorno "porque el build es privado".** Son visibles con `BatchGetProjects` y `BatchGetBuilds`.
15. **Dar al rol de build permisos de batch.** Permitiría que un build lance otros.

## 11. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| Source stage falla con conexión nueva | Conexión `PENDING` o falta `UseConnection` | Completarla en la consola; revisar el service role y el prefijo del ARN |
| El pipeline ya no arranca con los commits | Polling desactivado tras 30 días de inactividad, o regla de EventBridge ausente | Migrar a eventos |
| La regla coincide pero el pipeline no arranca | El rol de la regla no tiene `codepipeline:StartPipelineExecution` | Corregir el rol del target |
| Cada commit crea dos ejecuciones | `PollForSourceChanges` no está en `false` | Ponerlo en `false` |
| `AccessDenied` de S3 en la cuenta destino | Falta bucket policy, identity policy o KMS | Revisar los tres; un fallo de KMS suele verse como `AccessDenied` en `GetObject` |
| `not authorized to perform: iam:PassRole` | El rol llamante no puede entregar el rol de ejecución | Añadir `iam:PassRole` al rol de la action |
| `CodeDeployToECS` supera el tamaño | Artefacto mayor de 3 MB | Artefacto secundario con solo los ficheros necesarios |
| CodeBuild falla en `DOWNLOAD_SOURCE` con `Parameter does not exist` | Falta `ssm:GetParameters`, o nombre fuera de `/CodeBuild/` con rol autogenerado | Ampliar la política |
| `Cannot connect to the Docker daemon` | Privileged mode desactivado | Activarlo |
| Timeout descargando paquetes en VPC | Subnet pública o sin NAT | Subnet privada con NAT, o VPC endpoints |
| `BUILD_CONTAINER_UNABLE_TO_PULL_IMAGE` | Permisos de ECR, imagen grande para el disco, límite de Docker Hub | Según el mensaje: repository policy, cómputo mayor o ECR |
| Un comando no ve la variable del anterior | Buildspec `version: 0.1` | Usar `0.2` |
| La action de Lambda queda en progreso | No se llama a la API de resultado, o Lambda en VPC sin salida al endpoint | Añadir la llamada; NAT o VPC endpoint |
| Builds en `QUEUED` mucho rato | Cuota de builds concurrentes | Pedir aumento, fleet o cómputo Lambda |
| El estado del build no aparece en GitHub | `ReportBuildStatus` desactivado o usuario sin escritura | Activarlo y revisar permisos |

Orden de diagnóstico: `get-pipeline-state` para localizar la action, `list-action-executions` para el error, los logs de CodeBuild para el comando y CloudTrail para ver qué identidad recibió el `AccessDenied`.

## 12. Laboratorio opcional

**Coste**: bajo, pero no nulo. CodeBuild cobra por minuto, una CMK cobra por mes y S3 por almacenamiento. Borra todo al terminar.

Objetivo: pipeline V2 con source S3, build con tests, aprobación y despliegue de un stack.

1. Crea un bucket de source con versioning y activa sus eventos hacia EventBridge.
2. Prepara `app.zip` con `buildspec.yml` y `template.yaml` (por ejemplo, un topic SNS).
3. Crea el proyecto de CodeBuild con un service role mínimo.
4. Crea el pipeline: Source (S3, `PollForSourceChanges: false`), Build, Approval y Deploy con CloudFormation (`CHANGE_SET_REPLACE` y `CHANGE_SET_EXECUTE`).
5. Crea la regla de EventBridge con un rol que permita `codepipeline:StartPipelineExecution`.
6. Provoca fallos y observa: un test que devuelve 1 con un `echo` en `post_build`, quitar `iam:PassRole`, quitar el permiso sobre un parámetro.
7. Pon el pipeline en `QUEUED`, sube tres versiones seguidas y compara con `SUPERSEDED`.
8. Lanza un rollback del stage Deploy: `aws codepipeline rollback-stage`.

Limpieza:

```bash
aws cloudformation delete-stack --stack-name lab-app
aws codepipeline delete-pipeline --name lab-pipeline
aws codebuild delete-project --name lab-build
aws events remove-targets --rule lab-source --ids 1
aws events delete-rule --name lab-source
aws s3 rb s3://lab-artifacts-111122223333 --force   # con versioning, borra antes todas las versiones
```

## 13. Repaso rápido

- Source actions solo en el primer stage; mínimo dos stages.
- V2: triggers, variables de pipeline, `QUEUED`, `PARALLEL`, rollback, conditions, retry automático, Commands.
- Aprobación manual: 7 días por defecto, de 5 minutos a 60 días. Permiso `PutApprovalResult`.
- Lambda invoke: `PutJobSuccessResult` o `PutJobFailureResult`; 20 minutos sin respuesta, 24 horas en total con `continuationToken`.
- Timeouts de action: CloudFormation 3 días, CodeDeploy 5 días, CodeBuild 36 horas, Step Functions 7 días, Commands 55 minutos.
- Polling: máximo 300 pipelines, se desactiva a los 30 días de inactividad.
- 50 ejecuciones concurrentes en `QUEUED` y `PARALLEL`.
- Rollback de stage: no en source, no en `PARALLEL`, no entre versiones de estructura, no hacia otro rollback.
- Cross-account: CMK, key policy, bucket policy, rol con trust, `AssumeRole`. Para CloudFormation y similares, `PassRole`.
- El rol de ejecución de CloudFormation no necesita acceso al bucket para la plantilla; el rol de la action sí.
- Cross-Region: un bucket y una clave por Region, en la cuenta del pipeline. No para source ni custom.
- Artefactos: 256 MB CloudFormation, 512 MB Beanstalk, 3 MB `CodeDeployToECS`.
- CodeBuild: `post_build` corre si falla `build`; no corre si falla `install` o `pre_build`.
- Precedencia de variables: `StartBuild`, proyecto, buildspec.
- Caché local incompatible con VPC. Docker necesita privileged. VPC necesita NAT.
- Cómputo Lambda en CodeBuild: 15 minutos, sin Docker, VPC ni caché.
- CodeCommit: proteger ramas con `codecommit:References`; pull requests por EventBridge; 10 triggers por repositorio.
- CodeConnections: `PENDING` hasta completar en consola; Bitbucket Server no admitido.
- OIDC de GitHub: `aud` = `sts.amazonaws.com`, `sub` acotado, `id-token: write`.
- Secrets Manager rota; Parameter Store no. 4 KB standard, 8 KB advanced.

## 14. Fuentes

- https://docs.aws.amazon.com/codepipeline/latest/userguide/pipeline-types-planning.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/limits.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works-conditions.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-conditions.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-rollback.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-retry.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/execution-modes.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/pipeline-requirements.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-filter.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/reference-variables.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-valid-providers.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/reference-action-artifacts.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/change-detection-methods.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/detect-state-changes-cloudwatch-events.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-invoke-lambda-function.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-Lambda.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-Commands.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CodeBuild.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CloudFormation.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-CodestarConnectionSource.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-create-custom-action.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/approvals-iam-permissions.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-create-cross-region.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/S3-artifact-encryption.html
- https://repost.aws/knowledge-center/codepipeline-codecommit-repository
- https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/view-build-details-phases.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/build-env-ref-env-vars.html
- https://aws.amazon.com/blogs/devops/enforcing-zero-trust-dependency-policies-in-aws-codebuild-with-jfrog-curation/
- https://docs.aws.amazon.com/codebuild/latest/userguide/batch-build.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/caching-local.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/caching-s3.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/vpc-support.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/lambda.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/fleets.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/limits.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/github-webhook.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/pull-request-build-policy.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/action-runner-overview.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/troubleshooting.html
- https://docs.aws.amazon.com/codecommit/latest/userguide/history.html
- https://aws.amazon.com/blogs/devops/aws-codecommit-returns-to-general-availability/
- https://docs.aws.amazon.com/codecommit/latest/userguide/how-to-conditional-branch.html
- https://docs.aws.amazon.com/codecommit/latest/userguide/approval-rule-templates.html
- https://docs.aws.amazon.com/codecommit/latest/userguide/how-to-create-pull-request-approval-rule.html
- https://docs.aws.amazon.com/codecommit/latest/userguide/how-to-notify.html
- https://docs.aws.amazon.com/codecommit/latest/userguide/monitoring-events.html
- https://docs.aws.amazon.com/codecommit/latest/userguide/cross-account.html
- https://docs.aws.amazon.com/dtconsole/latest/userguide/rename.html
- https://docs.aws.amazon.com/dtconsole/latest/userguide/connections-share.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-codeconnections-connection.html
- https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-idp_oidc.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html
- https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_examples_cross.html
- https://docs.aws.amazon.com/codeguru/latest/reviewer-ug/codeguru-reviewer-availability-change.html
- https://docs.aws.amazon.com/cli/v1/reference/codeguru-security/index.html
- https://aws.amazon.com/proton/
- https://aws.amazon.com/blogs/containers/announcing-the-end-of-support-for-the-aws-copilot-cli/
- https://aws.amazon.com/about-aws/whats-new/2025/10/aws-service-availability/
- https://aws.amazon.com/blogs/mt/seamlessly-off-board-from-aws-opsworks-stacks-by-detaching-resources/
- https://aws.amazon.com/blogs/devops/amazon-q-developer-end-of-support-announcement/
- https://aws.amazon.com/es/codestar/features/
- https://docs.github.com/en/actions/reference/security/oidc
- https://github.blog/changelog/2026-04-23-immutable-subject-claims-for-github-actions-oidc-tokens
