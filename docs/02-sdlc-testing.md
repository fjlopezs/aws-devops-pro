# Pruebas automatizadas en pipelines de CI/CD

## 1. Qué cubre y por qué importa

Este capítulo desarrolla el task statement 1.2, "Integrate automated testing into CI/CD pipelines", del dominio 1 (SDLC Automation, 22%).

Conocimientos que pide el exam guide:

- Tipos de pruebas: unit, integration, acceptance, user interface y security scans.
- Uso razonable de cada tipo en las distintas fases del pipeline.

Habilidades que pide:

- Ejecutar builds y pruebas al crear pull requests o al hacer merge (CodeBuild).
- Ejecutar pruebas de carga y estrés, benchmarks de rendimiento y pruebas a escala.
- Medir la salud de la aplicación a partir de exit codes.
- Automatizar unit tests y code coverage.
- Invocar servicios de AWS dentro de un pipeline para probar.

Las preguntas giran en torno a tres decisiones: **dónde** va cada prueba, **qué servicio** la ejecuta y **cómo un resultado negativo detiene el pipeline**. La tercera es la que más falla: un informe en rojo que no cambia el exit code no detiene nada.

## 2. Pirámide de pruebas y stage de cada tipo

```mermaid
flowchart TB
  E["<b>UI / end-to-end</b><br/>lentas, frágiles, pocas"]
  I["<b>Integración / API</b><br/>necesitan un entorno desplegado"]
  U["<b>Unit</b><br/>rápidas, aisladas, muchas"]
  L["<b>Lint, SAST, SCA, secretos</b><br/>en cada commit"]:::key
  L -->|"si pasa"| U -->|"si pasa"| I -->|"si pasa"| E
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

| Prueba | Qué valida | Necesita entorno desplegado | Stage natural | Ejecutor habitual |
|---|---|---|---|---|
| Lint y formato | Estilo y sintaxis | No | Pull request, Build | CodeBuild |
| Unit | Una función aislada, con mocks | No | Pull request, Build | CodeBuild |
| SAST | Vulnerabilidades en el código | No | Pull request, Build | Inspector Code Security, herramienta en CodeBuild |
| SCA | Vulnerabilidades en dependencias | No | Pull request, Build | Inspector, herramienta en CodeBuild |
| Validación de IaC | Sintaxis y políticas de la plantilla | No | Pull request, Build | cfn-lint, cfn-guard, cdk-nag |
| Escaneo de imagen | CVE del sistema y paquetes | No | Tras el build de imagen, antes del deploy | ECR, InspectorScan |
| Component | Un servicio con dependencias simuladas | Contenedores locales | Build | CodeBuild con Docker |
| Integration | Interacción real entre servicios | Sí | Tras desplegar en test | CodeBuild, Lambda, Step Functions |
| Acceptance | Criterios de negocio | Sí | Staging | CodeBuild, aprobación manual |
| UI | Flujos en navegador o móvil | Sí | Staging | Device Farm, Selenium |
| DAST | Vulnerabilidades en la aplicación en ejecución | Sí | Staging | Herramienta en CodeBuild |
| Load y stress | Capacidad y punto de ruptura | Sí, parecido a producción | Staging, antes de release | Distributed Load Testing on AWS |
| Chaos | Resiliencia ante fallos | Sí | Staging; producción con controles | AWS FIS |
| Smoke | Que lo básico responde | Sí | Justo tras cada deploy | Hook de CodeDeploy, Lambda |
| Synthetic monitoring | Experiencia continua | Sí | Producción, permanente | CloudWatch Synthetics |

Principios que deciden preguntas:

- **Fail fast**: lo barato y rápido primero. Si unit tests y pruebas de carga están en el mismo stage, sobra coste.
- **Shift left**: detectar un problema en el pull request cuesta menos que en staging. "As early as possible" significa pull request o build.
- **SAST no necesita la aplicación en marcha; DAST sí.** Un DAST antes de desplegar es una opción incorrecta.
- **Unit tests sin red.** Si necesitan una base de datos, son de integración.
- **Entornos parecidos a producción** para carga, creados con la misma plantilla y destruidos después.

Diferencias que conviene fijar:

| Término | Pregunta que responde |
|---|---|
| Load test | ¿Aguanta la carga esperada? |
| Stress test | ¿Dónde se rompe y cómo se recupera? |
| Soak test | ¿Se degrada con el tiempo, por ejemplo por fugas de memoria? |
| Spike test | ¿Reacciona el auto scaling a un pico súbito? |
| Benchmark | ¿Es más lento que la versión anterior? |
| Smoke test | ¿Arranca y responde? |
| Regression test | ¿Sigue funcionando lo que ya funcionaba? |

## 3. Exit codes: cómo un fallo detiene el pipeline

Todo el mecanismo se apoya en una regla: exit code `0` es éxito y cualquier otro valor es fallo.

```mermaid
flowchart TB
  A["El test runner devuelve 1"] --> B["Falla el comando del buildspec"] --> C["La fase falla (FAILED)"] --> D["El build falla"] --> E["Falla la action de CodePipeline"] --> F["El stage falla:<br/>no hay transición"]:::bad
  F -->|"si está configurado (V2)"| G["onFailure: ROLLBACK o retry"]:::ok
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

| Dónde | Qué cuenta como fallo |
|---|---|
| Comando de CodeBuild | Exit code distinto de 0 |
| Script de hook en CodeDeploy EC2 | Exit code distinto de 0, o superar el timeout |
| Hook Lambda en CodeDeploy | `Failed` en `PutLifecycleEventHookExecutionStatus`, o no responder en 1 hora |
| Lambda invoke en CodePipeline | `PutJobFailureResult`, o no responder |
| Action de Step Functions (Standard) | La ejecución termina en `FAILED`, `TIMED_OUT` o `ABORTED` |
| Health check de contenedor en ECS | El comando devuelve distinto de 0 |

### 3.1 Formas de perder un exit code

```bash
# MAL: el codigo final es el de tee, no el de npm
npm test | tee test.log

# BIEN: con bash, la tuberia devuelve el primer fallo
set -o pipefail
npm test | tee test.log
```

```bash
# MAL: silencia cualquier fallo
pytest || true

# MAL: el ultimo comando del bloque es echo, que devuelve 0
pytest ; echo "done"

# BIEN: guarda el codigo, limpia y lo propaga
pytest --junitxml=reports/junit.xml
rc=$?
./cleanup.sh
exit $rc
```

En un script `.sh` llamado desde el buildspec, usa `set -euo pipefail`. `pipefail` requiere bash: declara `env.shell: bash`.

Síntoma de examen: "tests fail in the logs but the pipeline continues to deploy". Causas por orden: exit code tapado, `on-failure: CONTINUE`, o publicación en `post_build` sin comprobar el resultado.

### 3.2 `finally` y `post_build`

- `finally` se ejecuta aunque fallen los comandos de la fase, y la fase **sigue contando como fallida**. Es el sitio para borrar recursos temporales.
- `post_build` se ejecuta aunque falle `build`. Para actuar según el resultado, consulta `CODEBUILD_BUILD_SUCCEEDING`.

```yaml
  post_build:
    commands:
      - |
        if [ "$CODEBUILD_BUILD_SUCCEEDING" = "1" ]; then
          docker push "$IMAGE_URI"
        else
          echo "Build con fallos: no se publica la imagen"
        fi
```

## 4. Pruebas en pull requests

La meta es validar el cambio **antes** del merge y mostrar el resultado en el propio pull request.

### 4.1 GitHub, GitLab o Bitbucket

Tres opciones válidas:

| Opción | Cuándo |
|---|---|
| Webhook de CodeBuild con eventos `PULL_REQUEST_*` | Solo hay que construir y probar; es lo más simple |
| Pipeline V2 con trigger de pull request | Varias actions, entorno efímero, despliegue de prueba |
| GitHub Actions con OIDC, o runner alojado en CodeBuild | El equipo ya usa GitHub Actions |

Con el webhook, `ReportBuildStatus` publica el estado en el commit, y una branch protection rule de GitHub exige que esté en verde para permitir el merge. CodeBuild por sí solo no bloquea el merge: lo bloquea el proveedor.

En forks hay riesgo: el código del pull request se ejecuta con el service role del proyecto. Medidas: pull request build policy con aprobación por comentario, rol mínimo sin secretos de producción y proyecto separado para pull requests.

### 4.2 CodeCommit

CodeCommit no tiene webhooks de CodeBuild y sus triggers no cubren pull requests. El patrón oficial usa EventBridge:

```mermaid
flowchart TB
  A["Pull request creado o actualizado"] -->|"EventBridge: CodeCommit<br/>Pull Request State Change"| B["CodeBuild<br/>sourceVersion = commit<br/>de la rama origen"]:::key
  B -->|"EventBridge: CodeBuild<br/>Build State Change"| C["Lambda<br/>comenta en el pull request<br/>y/o aprueba"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

```json
{
  "source": ["aws.codecommit"],
  "detail-type": ["CodeCommit Pull Request State Change"],
  "resources": ["arn:aws:codecommit:us-east-1:111122223333:orders"],
  "detail": {
    "event": ["pullRequestCreated", "pullRequestSourceBranchUpdated"],
    "destinationReference": ["refs/heads/main"],
    "pullRequestStatus": ["Open"]
  }
}
```

El input transformer del target pasa el commit a CodeBuild. Sin él, el build usa la rama por defecto y **prueba el código equivocado**:

```json
{
  "InputPathsMap": {
    "commit": "$.detail.sourceCommit",
    "pr": "$.detail.pullRequestId"
  },
  "InputTemplate": "{\"sourceVersion\": \"<commit>\", \"environmentVariablesOverride\": [{\"name\": \"PR_ID\", \"value\": \"<pr>\", \"type\": \"PLAINTEXT\"}]}"
}
```

Para exigir que pasen las pruebas, un approval rule template pide una aprobación cuyo pool contiene el rol de la automatización. Si el build termina bien, ese rol llama a `UpdatePullRequestApprovalState`. Con `pullRequestSourceBranchUpdated` se vuelve a probar cuando hay commits nuevos.

### 4.3 Entornos efímeros

Para probar un pull request contra infraestructura real: un stack de CloudFormation con nombre derivado del pull request, pruebas y borrado al cerrarlo. En un pipeline V2, el trigger con evento `CLOSED` puede arrancar la limpieza. Vigila las cuotas de la cuenta y los recursos con `DeletionPolicy: Retain`, que sobreviven al borrado.

## 5. Informes y cobertura en CodeBuild

### 5.1 Test reports

La sección `reports` del buildspec indica los ficheros de resultados. CodeBuild los procesa y muestra tendencias por report group.

| Tipo | Formatos |
|---|---|
| Test | `JUNITXML` (por defecto), `CUCUMBERJSON`, `NUNITXML`, `NUNIT3XML`, `TESTNGXML`, `VISUALSTUDIOTRX` |
| Coverage | `JACOCOXML`, `SIMPLECOV`, `CLOVERXML`, `COBERTURAXML`, LCOV |

Hechos clave:

- Si se indica un nombre, CodeBuild crea el report group `<proyecto>-<nombre>`. Con un ARN se usa uno existente, lo que permite compartirlo entre proyectos.
- Un informe caduca a los **30 días**. Para conservarlo más, el report group exporta los datos a S3.
- Un informe admite un máximo de 500 casos. Si hay más, se priorizan los fallidos y se trunca el resto.
- Máximo 5 report groups por proyecto.
- Estados: `GENERATING`, `SUCCEEDED`, `FAILED`, `INCOMPLETE`, `DELETING`. `INCOMPLETE` suele significar ruta mal puesta o permisos que faltan.
- Permisos del service role: `codebuild:CreateReportGroup`, `codebuild:CreateReport`, `codebuild:UpdateReport`, `codebuild:BatchPutTestCases` y `codebuild:BatchPutCodeCoverages`.

**El informe muestra; el exit code decide.** Lo que detiene el pipeline es el comando de prueba.

### 5.2 Code coverage

CodeBuild informa de line coverage y branch coverage. Para imponer un mínimo, hazlo en la herramienta, que devuelve un código distinto de cero:

| Herramienta | Umbral |
|---|---|
| Jest | `coverageThreshold` en la configuración |
| pytest-cov | `--cov-fail-under=80` |
| JaCoCo | Goal `check` con reglas |

```yaml
version: 0.2
env:
  shell: bash
phases:
  install:
    runtime-versions:
      python: 3.12
    commands:
      - pip install -r requirements-dev.txt
  build:
    on-failure: ABORT
    commands:
      - pytest tests/unit --junitxml=reports/junit.xml --cov=app --cov-report=xml:reports/coverage.xml --cov-fail-under=80
reports:
  unit:
    files:
      - junit.xml
    base-directory: reports
    file-format: JUNITXML
  coverage:
    files:
      - coverage.xml
    base-directory: reports
    file-format: COBERTURAXML
```

Si la pregunta pide "fail the build when coverage drops below 80% with the least effort", la respuesta es el umbral de la herramienta. Una Lambda que lea el informe con `DescribeCodeCoverages` funciona, pero añade código propio.

### 5.3 Paralelizar suites largas

- **`build-fanout`** con `codebuild-tests-run`: divide los ficheros de prueba entre N builds idénticos.
- Estrategias de sharding: `equal-distribution` reparte por orden alfabético, buena con pocos ficheros; `stability` usa hashing consistente y mantiene la asignación al añadir ficheros, recomendada en suites grandes.
- CodeBuild agrega los informes de cada entorno a nivel de batch.
- **`build-matrix`**: la misma suite en varias versiones de runtime. No reparte, multiplica.

```yaml
version: 0.2
batch:
  fast-fail: false
  build-fanout:
    parallelism: 5
    ignore-failure: false
phases:
  install:
    commands:
      - npm ci
  build:
    commands:
      - |
        codebuild-tests-run \
          --test-command 'npx jest --runInBand --coverage' \
          --files-search "codebuild-glob-search '**/*.test.js'" \
          --sharding-strategy 'stability'
reports:
  unit:
    files:
      - '**/junit.xml'
    file-format: JUNITXML
```

"The suite takes 50 minutes and must finish in 10" apunta a fan-out. Aumentar el cómputo solo ayuda si las pruebas usan varios núcleos.

## 6. Pruebas de integración

Van después de desplegar en un entorno de prueba y antes de promocionar.

Opciones para ejecutarlas:

| Ejecutor | Ventajas | Límites |
|---|---|---|
| CodeBuild | Cualquier runtime, VPC, informes, hasta 36 horas | Arranque en frío |
| Lambda invoke | Rápida y barata para comprobaciones simples | 15 minutos por invocación; hay que notificar el resultado |
| Step Functions | Varios pasos, paralelo, reintentos, esperas largas | Hay que definir la máquina de estados |
| Commands action | Un comando sin crear proyecto | 55 minutos |

Datos de conexión: la action de CloudFormation expone los outputs del stack como variables, así que la action de pruebas recibe la URL sin tener que adivinarla.

```json
{
  "name": "IntegrationTests",
  "actionTypeId": { "category": "Test", "owner": "AWS", "provider": "CodeBuild", "version": "1" },
  "configuration": {
    "ProjectName": "orders-integration",
    "EnvironmentVariables": "[{\"name\":\"API_URL\",\"value\":\"#{DeployTest.ApiUrl}\",\"type\":\"PLAINTEXT\"}]"
  },
  "inputArtifacts": [{ "name": "SourceOutput" }],
  "runOrder": 2
}
```

`DeployTest` es el `namespace` de la action de despliegue. El `runOrder` 2 garantiza que se ejecute después de ella.

Pruebas contra recursos privados: CodeBuild en la VPC, en subnets privadas, con el security group de la base de datos abierto al suyo. Datos de prueba: snapshot anonimizado o datos sintéticos, nunca producción en claro.

## 7. Lambda y Step Functions como acciones de prueba

### 7.1 Lambda

Sirve para smoke tests y validaciones puntuales. La función debe llamar a `PutJobSuccessResult` o `PutJobFailureResult`. Si prueba un endpoint interno, va en la VPC, y entonces necesita NAT o un VPC endpoint de CodePipeline para enviar el resultado. Si no lo tiene, la prueba pasa y la action se queda colgada.

### 7.2 Step Functions

La action `StepFunctions` arranca una máquina de estados y, si es **Standard**, espera el resultado. Con **Express** la action termina con éxito en cuanto arranca la ejecución, aunque esta falle después, así que no sirve como gate.

```json
{
  "name": "SystemTests",
  "actionTypeId": { "category": "Invoke", "owner": "AWS", "provider": "StepFunctions", "version": "1" },
  "configuration": {
    "StateMachineArn": "arn:aws:states:us-east-1:111122223333:stateMachine:system-tests",
    "ExecutionNamePrefix": "orders",
    "InputType": "Literal",
    "Input": "{\"environment\":\"staging\"}"
  },
  "runOrder": 1
}
```

`InputType: FilePath` toma la entrada de un fichero del artefacto. El service role del pipeline necesita `states:StartExecution`, `states:DescribeExecution` y `states:DescribeStateMachine`. Timeout de la action: 7 días.

Elige Step Functions cuando el enunciado mencione varios pasos, ejecución paralela, reintentos, esperas o más de 15 minutos.

## 8. Pruebas de UI y Device Farm

AWS Device Farm ofrece dos productos distintos:

| Producto | Qué prueba | Dónde corre el código de prueba |
|---|---|---|
| Mobile device testing | Apps iOS y Android, o web móvil, en **dispositivos reales** | En Device Farm |
| Desktop browser testing | Web en navegadores de escritorio con Selenium | En tu máquina o en CodeBuild; Device Farm aporta los navegadores |

Para móvil hay una action nativa en CodePipeline:

```json
{
  "name": "MobileUITests",
  "actionTypeId": { "category": "Test", "owner": "AWS", "provider": "DeviceFarm", "version": "1" },
  "configuration": {
    "ProjectId": "EXAMPLE-PROJECT-ID",
    "DevicePoolArn": "arn:aws:devicefarm:us-west-2:111122223333:devicepool:EXAMPLE",
    "AppType": "Android",
    "App": "app-release.apk",
    "TestType": "APPIUM_PYTHON",
    "Test": "tests.zip",
    "TestSpec": "testspec.yml"
  },
  "inputArtifacts": [{ "name": "BuildOutput" }],
  "runOrder": 1
}
```

El **device pool** define en qué dispositivos se ejecuta. Los frameworks incluyen Appium, Android Instrumentation, XCTest y XCTest UI; la prueba integrada de fuzzing no requiere escribir código. Los resultados incluyen vídeo, logs y capturas.

Para escritorio, CodeBuild pide una URL temporal con `create-test-grid-url` y la pasa a Selenium como remote WebDriver. No hay action nativa.

Distinciones de examen:

- "Real devices", "different manufacturers and OS versions": Device Farm.
- "Continuously check the login flow in production": CloudWatch Synthetics.
- "Headless browser tests on each commit", sin requisito de dispositivos: CodeBuild con un navegador headless, más simple.

## 9. CloudWatch Synthetics en el pipeline

Un **canary** es un script (Node.js con Puppeteer o Playwright, Python con Selenium) que se ejecuta según un schedule y publica métricas como `SuccessPercent` y `Duration`, además de capturas, HAR y logs en S3.

Blueprints: heartbeat monitoring, API canary, broken link checker, visual monitoring, canary recorder y GUI workflow builder. **Visual monitoring** compara capturas con una línea base y detecta cambios de aspecto que un test funcional no ve.

Tres maneras de usarlo como gate:

1. **Condition on success en V2**: regla `CloudWatchAlarm` sobre una alarma de `SuccessPercent`, con `WaitTime` y resultado Rollback. Es lo que menos código propio exige.
2. **Alarma en el deployment group de CodeDeploy**: el despliegue se detiene y revierte si la alarma salta durante el cambio de tráfico.
3. **Ejecución bajo demanda**: un canary con `rate(0 minute)` corre una sola vez al arrancarlo. CodeBuild llama a `start-canary` y consulta `get-canary-runs`.

```bash
set -euo pipefail
NAME=orders-checkout-smoke
aws synthetics start-canary --name "$NAME"
STATE=RUNNING
for i in $(seq 1 30); do
  sleep 10
  STATE=$(aws synthetics get-canary-runs --name "$NAME" --max-results 1 \
    --query 'CanaryRuns[0].Status.State' --output text)
  [ "$STATE" != "RUNNING" ] && [ "$STATE" != "None" ] && break
done
[ "$STATE" = "PASSED" ]    # exit code distinto de 0 si no paso
```

Si el canary ya tiene ejecuciones anteriores, compara el ID de la ejecución para no leer un resultado viejo.

Un canary que accede a un endpoint privado va en la VPC. Necesita salida hacia S3 y CloudWatch, por NAT o por VPC endpoints. Para actualizar un canary sin riesgo existe el **dry run**, que prueba la versión nueva antes de aplicarla.

## 10. Pruebas de carga y rendimiento

### 10.1 A escala

Un solo proyecto de CodeBuild con JMeter vale para cargas modestas, pero queda limitado por la CPU y la red de un host. Para carga grande o distribuida, AWS ofrece la solución **Distributed Load Testing on AWS**: ejecuta contenedores en Fargate, admite JMeter, k6, Locust o un endpoint HTTP simple, permite varias Regions y tiene consola y API. No es un servicio, sino una solución que se despliega con CloudFormation.

Desde el pipeline se inicia por API con una action de Step Functions, que arranca la prueba, espera y compara los resultados con los umbrales.

```mermaid
flowchart TB
  A["Deploy en staging"] --> B["Step Functions:<br/>iniciar prueba"] --> W["Wait"] --> Q["Consultar estado"] --> C{"p95 < 300 ms y<br/>errores < 1%"}
  C -->|"sí"| S["Succeed"]:::ok --> AP["Aprobación"] --> P["Producción"]
  C -->|"no"| F["Fail"]:::bad --> X["El stage falla"]
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

### 10.2 Diseñar una prueba útil

- Entorno con la misma configuración de escalado y tipos de instancia que producción. Un entorno reducido no predice nada.
- Métricas a mirar: latencia p95 o p99, tasa de errores, saturación, `Throttles` de Lambda, conexiones de base de datos y eventos de escalado. La media esconde la cola.
- Comprueba las cuotas antes: concurrencia de Lambda, límites de API Gateway, IP libres en la subnet.
- El generador no debe ser el cuello de botella: vigila su CPU y su red.
- Las pruebas de red desde EC2 están sujetas a la Amazon EC2 Testing Policy. Si superan sus límites, hay que solicitarlo con el formulario Simulated Event, con al menos 14 días laborables. Las simulaciones de DDoS tienen una política propia y no son pruebas de carga.
- **Benchmark**: guarda el resultado de cada versión y falla si empeora más de un porcentaje. Un umbral fijo no detecta la degradación gradual.

### 10.3 Producción sin riesgo

Dos técnicas complementan la prueba previa: canary o linear deployment con alarmas, que expone a una parte del tráfico, y feature flags con AppConfig, que se desactivan sin redesplegar.

## 11. Security scans

### 11.1 Qué herramienta en cada punto

| Tipo | Qué analiza | Opciones en AWS | Cuándo |
|---|---|---|---|
| SAST | Código fuente | Amazon Inspector Code Security; herramientas de terceros en CodeBuild | Pull request, build |
| SCA | Dependencias | Amazon Inspector Code Security, InspectorScan, SBOM | Pull request, build |
| Secretos | Credenciales en el repositorio | Herramienta en CodeBuild o pre-commit | Pre-commit, pull request |
| IaC | Plantillas | cfn-lint, cfn-guard, cdk-nag, Inspector Code Security | Pull request, build |
| Imagen | CVE del sistema y paquetes | ECR basic o enhanced scanning, InspectorScan | Tras el build, y continuo |
| DAST | Aplicación en ejecución | Herramienta como OWASP ZAP en CodeBuild | Staging |
| Runtime | Instancias, Lambda, imágenes en uso | Inspector, GuardDuty | Producción |

### 11.2 CodeGuru: estado actual

- **CodeGuru Reviewer** daba recomendaciones sobre Java y Python en pull requests. Desde el 7 de noviembre de 2025 no admite nuevas asociaciones de repositorio; las existentes continúan.
- **CodeGuru Security** hacía SAST y se retiró el 20 de noviembre de 2025.
- Hoy la vía de AWS para SAST, SCA e IaC es **Amazon Inspector Code Security**, que se conecta a GitHub y GitLab y publica hallazgos en los pull requests.

En el examen, "detect hardcoded secrets and code defects in pull requests" con CodeGuru Reviewer como única opción razonable sigue siendo la respuesta esperable en preguntas antiguas. **CodeGuru Profiler** es otra cosa: analiza el rendimiento en ejecución, no vulnerabilidades.

### 11.3 InspectorScan en CodePipeline

La action `InspectorScan` analiza el código fuente o una imagen de ECR y genera un SBOM. Falla si se superan los umbrales por severidad.

```json
{
  "name": "ScanImage",
  "actionTypeId": { "category": "Invoke", "owner": "AWS", "provider": "InspectorScan", "version": "1" },
  "configuration": {
    "InspectorRunMode": "ECRImageScan",
    "ECRRepositoryName": "orders",
    "ImageTag": "#{BuildVars.IMAGE_TAG}",
    "CriticalThreshold": "0",
    "HighThreshold": "0"
  },
  "inputArtifacts": [{ "name": "SourceOutput" }],
  "outputArtifacts": [{ "name": "ScanOutput" }],
  "runOrder": 2
}
```

El service role del pipeline necesita `inspector-scan:ScanSbom`, lectura en ECR y permisos de logs. Expone la variable `HighestScannedSeverity`. Es la opción de menor esfuerzo para "block deployment when the image has critical vulnerabilities" con CodePipeline. Con Jenkins, TeamCity o GitHub Actions hay plugins de Inspector equivalentes.

### 11.4 ECR scanning

| | Basic | Enhanced |
|---|---|---|
| Motor | Escaneo nativo de ECR | Amazon Inspector |
| Cobertura | Paquetes del sistema operativo | Sistema operativo y lenguajes (npm, pip, Maven...) |
| Cuándo | Manual o al hacer push | Al hacer push o **continuo** |
| Consulta | `DescribeImageScanFindings` | Lo mismo, más Inspector, Security Hub y EventBridge |

Dos ideas que se preguntan mucho:

- **El escaneo no bloquea el push ni el pull.** Para impedir el despliegue hay que consultar el resultado en el pipeline y fallar.
- Escanear solo en el push no detecta los CVE publicados después. "Alert when a new vulnerability affects images already in the registry" exige enhanced con escaneo continuo, más EventBridge.

Con basic scanning, un gate en CodeBuild:

```bash
set -euo pipefail
aws ecr wait image-scan-complete --repository-name orders --image-id imageTag="$IMAGE_TAG"
CRITICAL=$(aws ecr describe-image-scan-findings \
  --repository-name orders --image-id imageTag="$IMAGE_TAG" \
  --query 'imageScanFindings.findingSeverityCounts.CRITICAL' --output text)
if [ "$CRITICAL" != "None" ] && [ "$CRITICAL" -gt 0 ]; then
  echo "Vulnerabilidades criticas: $CRITICAL"
  exit 1
fi
```

Con enhanced scanning, Inspector emite `Inspector2 Scan` al terminar el escaneo inicial, con los recuentos por severidad, y `Inspector2 Finding` por cada hallazgo.

### 11.5 Validación de infraestructura como código

| Herramienta | Qué hace | Qué no hace |
|---|---|---|
| `aws cloudformation validate-template` | Sintaxis básica de la plantilla | No comprueba valores ni políticas |
| cfn-lint | Esquema de recursos, propiedades y valores válidos | No impone reglas propias de la empresa por defecto |
| cfn-guard | Policy as code con reglas propias sobre JSON o YAML | No sustituye al linter |
| cdk-nag | Reglas sobre constructs mediante CDK Aspects, durante `cdk synth` | Solo aplicaciones CDK |
| Pruebas unitarias de CDK (`assertions`) | Que la plantilla generada contiene lo esperado | No despliega |
| Change set | Qué recursos cambiarán o se reemplazarán | No garantiza que el despliegue tenga éxito |
| CloudFormation Hooks | Evalúa recursos **al desplegar** y puede bloquear | Actúa tarde: después del pipeline |

```text
# rules/s3.guard
let buckets = Resources.*[ Type == 'AWS::S3::Bucket' ]

rule s3_encrypted when %buckets !empty {
  %buckets.Properties.BucketEncryption exists
    <<Todos los buckets deben declarar cifrado>>
}
```

```yaml
version: 0.2
phases:
  install:
    commands:
      - pip install cfn-lint
  build:
    on-failure: ABORT
    commands:
      - cfn-lint templates/**/*.yaml
      - cfn-guard validate --rules rules/ --data templates/
```

El ejemplo supone que `cfn-guard` ya está en la imagen de build. AWS publica una imagen de contenedor con la herramienta.

Prevención en varias capas: cfn-guard en el pipeline da respuesta rápida al desarrollador; los Guard Hooks de CloudFormation cubren los despliegues que no pasan por el pipeline; AWS Config detecta lo que ya existe. "Prevent non-compliant resources **regardless of how the stack is deployed**" pide Hooks, no un paso en CodeBuild.

## 12. Pruebas de resiliencia con AWS FIS

AWS Fault Injection Service ejecuta experimentos controlados: parar instancias, añadir latencia, simular pérdida de una AZ, estresar CPU o fallar un nodo.

Un **experiment template** contiene:

- **Actions**: qué fallo se inyecta y durante cuánto.
- **Targets**: qué recursos, por ARN, tags o filtros.
- **Stop conditions**: alarmas de CloudWatch que detienen el experimento. Una vez detenido no se puede reanudar.
- **Rol de IAM** que FIS asume.
- Logs, opcionalmente.

No hay una action nativa de FIS en CodePipeline. Se integra con Step Functions, Lambda o CodeBuild:

```bash
set -euo pipefail
ID=$(aws fis start-experiment --experiment-template-id "$TEMPLATE_ID" \
  --query 'experiment.id' --output text)
while true; do
  STATUS=$(aws fis get-experiment --id "$ID" --query 'experiment.state.status' --output text)
  case "$STATUS" in
    completed) break ;;
    stopped|failed|cancelled) echo "Experimento: $STATUS"; exit 1 ;;
    *) sleep 15 ;;
  esac
done
```

`completed` solo indica que el fallo se inyectó, **no** que la aplicación lo soportara. El veredicto sale de la stop condition (si la alarma salta, el estado es `stopped`) o de una comprobación posterior del estado estable.

Orden recomendado: definir el estado estable, formular la hipótesis, probar en staging con carga, y solo entonces en producción con radio de impacto pequeño y stop conditions.

## 13. Pruebas en hooks de CodeDeploy

Son el último punto automático antes de que el tráfico llegue a la versión nueva.

### 13.1 EC2 y on-premises

Orden en un despliegue in-place sin load balancer:

```mermaid
flowchart LR
  subgraph P1["Preparar"]
    direction TB
    A["ApplicationStop"] --> B["DownloadBundle"] --> C["BeforeInstall"]
  end
  subgraph P2["Instalar"]
    direction TB
    D["Install"] --> E["AfterInstall"]
  end
  subgraph P3["Arrancar y validar"]
    direction TB
    F["ApplicationStart"] --> G["ValidateService"]
  end
  P1 --> P2 --> P3
```

Con load balancer se añaden `BeforeBlockTraffic`, `BlockTraffic` y `AfterBlockTraffic` al principio, y `BeforeAllowTraffic`, `AllowTraffic` y `AfterAllowTraffic` al final. No se pueden asociar scripts a `DownloadBundle`, `Install`, `BlockTraffic` ni `AllowTraffic`.

```yaml
version: 0.0
os: linux
files:
  - source: /app
    destination: /opt/orders
hooks:
  ApplicationStart:
    - location: scripts/start.sh
      timeout: 120
      runas: root
  ValidateService:
    - location: scripts/smoke.sh
      timeout: 180
      runas: ec2-user
```

```bash
#!/bin/bash
# scripts/smoke.sh
for i in $(seq 1 20); do
  curl -fsS --max-time 3 http://localhost:8080/health && exit 0
  sleep 5
done
exit 1
```

`curl -f` es importante: sin él, un HTTP 500 devuelve exit code 0. El timeout por script es de 3.600 segundos por defecto, que es también el máximo por evento. `ApplicationStop` ejecuta el script de la **revisión anterior**, por lo que un script defectuoso ya instalado puede hacer fallar el despliegue siguiente.

### 13.2 ECS

| Hook | Uso para pruebas |
|---|---|
| `BeforeInstall` | Antes de crear el task set nuevo |
| `AfterInstall` | Task set creado, sin tráfico |
| `AfterAllowTestTraffic` | **Pruebas contra el test listener**, antes de que lleguen usuarios |
| `BeforeAllowTraffic` | Última validación |
| `AfterAllowTraffic` | Comprobación con tráfico real |

"Validate the new ECS version before any production traffic" es `AfterAllowTestTraffic` con un test listener en otro puerto.

### 13.3 Lambda

Solo dos: `BeforeAllowTraffic` y `AfterAllowTraffic`. En SAM se configuran con `DeploymentPreference`:

```yaml
Resources:
  OrdersFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: app.handler
      Runtime: python3.12
      CodeUri: src/
      AutoPublishAlias: live
      DeploymentPreference:
        Type: Canary10Percent5Minutes
        Alarms:
          - !Ref OrdersErrorsAlarm
        Hooks:
          PreTraffic: !Ref PreTrafficCheck
          PostTraffic: !Ref PostTrafficCheck
```

La función de un hook de ECS o Lambda debe informar del resultado:

```python
import os
import boto3

codedeploy = boto3.client("codedeploy")
lam = boto3.client("lambda")


def handler(event, context):
    status = "Failed"
    try:
        resp = lam.invoke(
            FunctionName=os.environ["NEW_VERSION"],
            Payload=b'{"action":"healthcheck"}',
        )
        if "FunctionError" not in resp:
            status = "Succeeded"
    finally:
        codedeploy.put_lifecycle_event_hook_execution_status(
            deploymentId=event["DeploymentId"],
            lifecycleEventHookExecutionId=event["LifecycleEventHookExecutionId"],
            status=status,
        )
```

Necesita `codedeploy:PutLifecycleEventHookExecutionStatus`. Si no responde en una hora, el despliegue falla. No confundas esta API con `PutJobSuccessResult`, que es de CodePipeline.

## 14. Gates automáticos y aprobaciones

| Gate | Decide | Úsalo cuando |
|---|---|---|
| Exit code de una prueba | La herramienta | El criterio es objetivo |
| Umbral de InspectorScan | Severidad de vulnerabilidades | Seguridad en el pipeline |
| Stage condition con alarma | Métrica durante un tiempo | Vigilar tras desplegar y revertir |
| Hook de CodeDeploy | Script o Lambda | Antes de cambiar el tráfico |
| Alarma en deployment group | Métrica durante el cambio de tráfico | Rollback automático de CodeDeploy |
| Regla `LambdaInvoke` | Lógica propia | Consultar un sistema externo |
| Manual approval | Una persona | Requisito de negocio o normativo |

Una aprobación manual no es una prueba. Si el enunciado pide "without manual intervention", descártala. Si dice "a QA manager must review the test results", combina la action de prueba, la aprobación con la URL del informe y SNS.

Un pipeline completo:

```mermaid
flowchart TB
  S["<b>Source</b>"] --> B["<b>Build</b><br/>lint, unit + coverage, SAST/SCA,<br/>cfn-lint/guard, imagen, InspectorScan"] --> T["<b>Test</b><br/>deploy test, integración (CodeBuild)"] --> G["<b>Staging</b><br/>deploy, UI (Device Farm), carga<br/>(Step Functions), DAST, FIS"] --> A["<b>Approve</b><br/>manual, con enlace a los informes"]:::key --> P["<b>Prod</b><br/>CodeDeploy canary + hooks + alarmas"]
  P -->|"onSuccess: CloudWatchAlarm<br/>sobre canary de Synthetics"| R["ROLLBACK"]:::bad
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

## 15. Tablas de decisión

| Si el escenario dice | Elige | Por qué no la alternativa |
|---|---|---|
| Probar cada pull request de GitHub, mínimo esfuerzo | Webhook de CodeBuild con filtros `PULL_REQUEST_*` | Lambda y API Gateway propios: más piezas |
| Probar cada pull request de CodeCommit | EventBridge hacia CodeBuild | Los triggers del repositorio no ven pull requests |
| Impedir el merge si fallan las pruebas en GitHub | `ReportBuildStatus` y branch protection | CodeBuild solo informa |
| Suite lenta, ficheros independientes | `build-fanout` | `build-matrix` repite la suite entera |
| Probar en varias versiones de runtime | `build-matrix` | `build-fanout` no varía el entorno |
| App móvil en dispositivos reales | Device Farm | Emuladores en CodeBuild: no son reales |
| Vigilar un flujo de usuario 24x7 | CloudWatch Synthetics | Device Farm no monitoriza |
| Cambios visuales no deseados | Visual monitoring de Synthetics | Un heartbeat solo mira disponibilidad |
| Miles de usuarios desde varias Regions | Distributed Load Testing on AWS | Un solo build de CodeBuild se satura |
| Bloquear imágenes con CVE críticos en CodePipeline | InspectorScan con umbral | Scan on push solo informa |
| Detectar CVE nuevos en imágenes ya publicadas | Enhanced scanning continuo y EventBridge | Basic scan on push |
| Reglas propias sobre plantillas antes de desplegar | cfn-guard | cfn-lint mira esquema, no políticas |
| Aplicarlas sea cual sea la vía de despliegue | CloudFormation Hooks | Un paso del pipeline se puede esquivar |
| Orquestar pruebas de 40 minutos con ramas | Step Functions Standard | Una Lambda se queda en 15 minutos |
| Validar ECS antes del tráfico real | `AfterAllowTestTraffic` | `AfterAllowTraffic` llega tarde |
| Comprobar que la aplicación aguanta la pérdida de una AZ | AWS FIS | Una prueba de carga no inyecta fallos |

## 16. Trampas típicas

1. **Creer que un test report fallido detiene el build.** Lo detiene el exit code.
2. **`comando | tee`** sin `pipefail`.
3. **DAST antes de desplegar**, o SAST contra producción.
4. **Informes "guardados para siempre".** Caducan a los 30 días si no se exportan a S3.
5. **Scan on push como barrera.** No impide nada por sí mismo.
6. **Probar el pull request de CodeCommit sin `sourceVersion`.** Se construye la rama por defecto.
7. **Hook de CodeDeploy que devuelve éxito con `return`.** Debe llamar a `PutLifecycleEventHookExecutionStatus`.
8. **Express workflow como gate.** La action no espera el resultado.
9. **FIS `completed` igual a "aplicación resiliente".** Hace falta una alarma o una comprobación.
10. **Prueba de carga contra un entorno reducido** y extrapolar.
11. **`ValidateService` en ECS o Lambda.** Solo existe en EC2 y on-premises.
12. **Aprobación manual cuando piden automatización completa.**
13. **CodeGuru Profiler para vulnerabilidades.** Es de rendimiento.
14. **Desktop browser testing como action nativa.** La action de Device Farm es para aplicaciones y web en dispositivos.

## 17. Troubleshooting

| Síntoma | Causa | Solución |
|---|---|---|
| Pruebas en rojo, pipeline en verde | Exit code tapado por tubería, `\|\| true` o `CONTINUE` | `set -o pipefail`, quitar el silenciador |
| Imagen publicada pese a fallar las pruebas | Push en `post_build` sin condición | `CODEBUILD_BUILD_SUCCEEDING` u `on-failure: ABORT` |
| No aparece el informe o queda `INCOMPLETE` | Ruta o formato mal, faltan permisos `codebuild:*Report*` | Revisar `base-directory`, `file-format` y el rol |
| El informe muestra menos casos de los ejecutados | Límite de 500 casos por informe | Dividir en varios informes |
| Las pruebas de integración no conectan con RDS | CodeBuild fuera de la VPC o security group cerrado | Configurar VPC y regla de entrada |
| En la VPC, fallan las descargas | Sin NAT ni endpoints | Subnet privada con NAT |
| El build de pull request prueba código antiguo | Falta `sourceVersion` en el target | Input transformer con `$.detail.sourceCommit` |
| Despliegue de Lambda parado una hora y fallido | El hook no informa del estado | Llamar a la API y dar el permiso |
| `ValidateService` pasa con la aplicación rota | `curl` sin `-f` | Usar `curl -f` y reintentos con límite |
| Falla `ApplicationStop` en cada despliegue | Script defectuoso de la revisión anterior | Corregir en la instancia, o `--ignore-application-stop-failures` |
| El canary falla solo en la VPC | Sin acceso a S3 o CloudWatch | NAT o VPC endpoints |
| Pruebas intermitentes | Dependencia de orden, datos compartidos o tiempos | Aislar datos; reintentar solo como medida temporal |
| La prueba de carga no pasa de cierto nivel | Generador saturado o cuota alcanzada | Más tareas; revisar cuotas |

## 18. Laboratorio opcional

**Coste**: CodeBuild por minuto y Synthetics por ejecución. Device Farm, FIS y las pruebas de carga cuestan más: no los incluyas si solo quieres practicar lo básico.

1. Crea un repositorio con una función Python, tres unit tests y el buildspec de la sección 5.2.
2. Crea el proyecto de CodeBuild y comprueba los dos informes.
3. Baja la cobertura del 80% y confirma que falla el build.
4. Cambia el comando a `pytest ... | tee out.log`: observa el falso verde. Añade `set -o pipefail`.
5. Mueve un `echo publicado` a `post_build`, rompe un test y comprueba que se ejecuta. Protégelo con `CODEBUILD_BUILD_SUCCEEDING`.
6. Añade cfn-lint sobre una plantilla con una propiedad mal escrita.
7. Crea un canary heartbeat con `rate(0 minute)` y ejecútalo con el script de la sección 9.

Limpieza:

```bash
aws synthetics delete-canary --name orders-checkout-smoke --delete-lambda
aws codebuild delete-project --name lab-tests
aws codebuild list-report-groups
aws codebuild delete-report-group --arn "$REPORT_GROUP_ARN" --delete-reports
```

Borra también el bucket de resultados del canary, los log groups y los roles creados.

## 19. Repaso rápido

- Exit code 0 es éxito; distinto de 0 falla la fase, el build, la action y el stage.
- Unit, SAST y SCA van en pull request o build. Integración, UI, DAST y carga van tras desplegar.
- Reports: 30 días, 500 casos, 5 grupos por proyecto; exportar a S3 para conservar.
- Formato por defecto: `JUNITXML`. Cobertura: JaCoCo, SimpleCov, Clover, Cobertura y LCOV.
- La cobertura mínima se impone en la herramienta de pruebas.
- `build-fanout` reparte; `build-matrix` combina; `build-graph` ordena.
- Pull requests: webhook en GitHub, EventBridge en CodeCommit.
- Lambda en pipeline: `PutJobSuccessResult`. Lambda en hook de CodeDeploy: `PutLifecycleEventHookExecutionStatus`.
- Hooks de Lambda: `BeforeAllowTraffic` y `AfterAllowTraffic`. ECS añade `AfterAllowTestTraffic`. EC2 tiene `ValidateService`.
- Timeout de hooks: 3.600 segundos por evento en EC2; 1 hora en Lambda y ECS.
- Step Functions: Standard como gate, hasta 7 días.
- Device Farm: móviles reales con action nativa; navegadores de escritorio con Selenium desde CodeBuild.
- Synthetics: `SuccessPercent`; `rate(0 minute)` para una sola ejecución.
- ECR basic: sistema operativo. Enhanced: también lenguajes, continuo, con Inspector.
- InspectorScan: umbrales por severidad que hacen fallar la action.
- cfn-lint valida esquema; cfn-guard, políticas; cdk-nag, aplicaciones CDK; Hooks, en el despliegue.
- FIS: stop conditions con alarmas de CloudWatch; un experimento detenido no se reanuda.
- CodeGuru Reviewer sin nuevas asociaciones; CodeGuru Security retirado.

## 20. Fuentes

- https://docs.aws.amazon.com/codebuild/latest/userguide/build-spec-ref.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/build-env-ref-env-vars.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/test-reporting.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/test-report.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/code-coverage-report.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test-enable.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/parallel-test-splitting.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/batch-build-buildspec.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/github-webhook.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/pull-request-build-policy.html
- https://docs.aws.amazon.com/codebuild/latest/userguide/limits.html
- https://aws.amazon.com/blogs/devops/automated-code-review-on-pull-requests-using-aws-codecommit-and-aws-codebuild/
- https://docs.aws.amazon.com/codecommit/latest/userguide/monitoring-events.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-DeviceFarm.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-StepFunctions.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/action-reference-InspectorScan.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/actions-invoke-lambda-function.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/stage-conditions.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/rule-reference-CloudWatchAlarm.html
- https://docs.aws.amazon.com/codepipeline/latest/userguide/limits.html
- https://docs.aws.amazon.com/codedeploy/latest/userguide/reference-appspec-file-structure-hooks.html
- https://docs.aws.amazon.com/devicefarm/latest/testgrid/getting-started.html
- https://aws.amazon.com/device-farm/faqs/
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries_Blueprints.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/performing-safe-canary-upgrades.html
- https://docs.aws.amazon.com/aws-sdk-php/v3/api/api-synthetics-2017-10-11.html
- https://docs.aws.amazon.com/solutions/latest/distributed-load-testing-on-aws/create-test-scenario.html
- https://docs.aws.amazon.com/solutions/latest/distributed-load-testing-on-aws/design-considerations.html
- https://aws.amazon.com/ec2/testing/
- https://repost.aws/knowledge-center/penetration-testing
- https://docs.aws.amazon.com/inspector/latest/user/scanning-cicd.html
- https://docs.aws.amazon.com/inspector/latest/user/eventbridge-integration.html
- https://aws.amazon.com/blogs/security/shifting-vulnerability-detection-left-with-amazon-inspector-code-security-capabilities/
- https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-guard.html
- https://aws.amazon.com/blogs/devops/integrating-aws-cloudformation-guard/
- https://aws.amazon.com/blogs/mt/accelerating-development-with-aws-cdk-plugin-cfnguardvalidator/
- https://docs.aws.amazon.com/fis/latest/userguide/what-is.html
- https://docs.aws.amazon.com/fis/latest/userguide/stop-conditions.html
- https://docs.aws.amazon.com/codeguru/latest/reviewer-ug/codeguru-reviewer-availability-change.html
- https://docs.aws.amazon.com/cli/v1/reference/codeguru-security/index.html
