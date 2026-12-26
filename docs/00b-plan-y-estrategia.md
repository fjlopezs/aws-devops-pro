# Plan de estudio y estrategia de examen

## Cómo usar este material

1. Lee el capítulo completo una vez, sin memorizar.
2. Haz los laboratorios de lo que no uses en tu trabajo diario. Leer sobre CodeDeploy no equivale a ver fallar un `ApplicationStop`.
3. Responde las preguntas del dominio en la página de práctica. Lee la explicación de **todas** las opciones, también cuando aciertes.
4. Apunta cada fallo en una de estas categorías: no conocía el dato, confundí dos servicios, o leí mal el enunciado. Cada una se arregla de forma distinta.
5. Repite con el filtro "Solo falladas" unos días después.
6. Guarda los simulacros para el final. Un simulacro repetido mide memoria, no preparación. Algunos conceptos centrales aparecen también en los bancos de práctica con otro escenario, sobre todo en el Simulacro 1. Por eso la referencia para decidir la reserva es el Simulacro 2.

## Dónde poner el esfuerzo si vienes de Terraform, EKS, GitHub Actions y Datadog

El examen pregunta por las herramientas nativas de AWS. La experiencia con equivalentes ayuda con los conceptos, pero no con los detalles que distinguen una respuesta de otra.

| Lo que ya usas | Lo que pregunta el examen | Detalles a dominar |
|---|---|---|
| GitHub Actions | CodePipeline, CodeBuild, CodeDeploy | Fases de buildspec, hooks de appspec, pipelines cross-account con KMS |
| Terraform | CloudFormation, StackSets, SAM, CDK | Helper scripts, UpdatePolicy, estados de rollback, custom resources |
| Terraform Cloud o módulos | Service Catalog, Control Tower | Launch constraints, Account Factory, tipos de controls |
| Datadog | CloudWatch, X-Ray | Metric filters, sintaxis de patterns, datapoints to alarm, sampling |
| Kubernetes | ECS y Beanstalk, además de EKS | Capacity providers, circuit breaker, políticas de deployment |
| Ansible o scripts | Systems Manager | State Manager, Patch Manager, Automation |

## Plan de 8 semanas (8-10 horas por semana)

| Semana | Capítulos | Práctica |
|---|---|---|
| 1 | Guía del examen; pipelines CI/CD; testing | Laboratorio: pipeline con CodeBuild y aprobación manual |
| 2 | Artefactos; estrategias de despliegue | Laboratorio: CodeDeploy en EC2 con un hook que falle. Preguntas del dominio 1 |
| 3 | CloudFormation; SAM, CDK, Service Catalog y AppConfig | Laboratorio: `cfn-init`, `cfn-signal` y una custom resource |
| 4 | Multi-cuenta y gobierno; Systems Manager y automatización | Preguntas del dominio 2 |
| 5 | Alta disponibilidad; escalabilidad; disaster recovery | Laboratorio: ASG con lifecycle hook. Preguntas del dominio 3 |
| 6 | Monitoreo y logging; eventos y arquitecturas | Laboratorio: metric filter, alarma y EventBridge. Preguntas del dominio 4 |
| 7 | Remediación; troubleshooting; IAM; protección de datos; auditoría | Preguntas de los dominios 5 y 6 |
| 8 | Repaso de las secciones "Trampas" y "Repaso rápido" | Simulacro 1, repaso de fallos, Simulacro 2 |

Con más experiencia o más horas se puede comprimir a 4-5 semanas. No recortes los simulacros ni el repaso de fallos.

## Cuándo reservar

Reserva cuando se cumplan las tres condiciones:

- 80% o más en el Simulacro 2, hecho de una sentada y sin consultar nada.
- Ningún dominio por debajo del 70%.
- 80% o más en el **Official Practice Exam** de AWS Skill Builder.

La tercera importa mucho. Las preguntas de este material son originales y están basadas en la documentación, pero no están calibradas por AWS. El examen oficial de práctica es la mejor medida externa disponible.

## Cómo leer una pregunta

1. Lee primero la **última frase**. Ahí está lo que se pide: "MOST operationally efficient", "LEAST amount of downtime", "Choose two".
2. Subraya mentalmente las restricciones: número de cuentas, Regions, RTO y RPO, si se puede cambiar el código, si los servidores son inmutables.
3. Descarta lo que **no funciona** técnicamente. Suelen caer dos opciones.
4. Entre las que funcionan, aplica el calificador de la última frase.

| Expresión | Suele apuntar a |
|---|---|
| LEAST operational overhead | Servicio gestionado o integración nativa antes que Lambda propia |
| MOST cost-effective | Evitar capacidad duplicada; Spot, serverless, lifecycle policies |
| Near real time | Subscription filters, Firehose, EventBridge; no exportaciones programadas |
| Across all accounts, including future accounts | Organizations con auto-enable, StackSets service-managed con auto-deployment |
| Immediately roll back | Blue/green o cambio de alias, no redeploy |
| Without downtime y capacidad completa | Immutable, blue/green o rolling with additional batch |
| Prevent | SCP, control preventivo o proactivo, permissions boundary |
| Detect | Config, GuardDuty, control detectivo |
| Audit trail / who did it | CloudTrail |
| Configuration history | AWS Config |

Son heurísticas para desempatar. Si una restricción del enunciado las contradice, manda la restricción.

## Gestión del tiempo

- Objetivo: primera vuelta completa en 140 minutos y 40 para las marcadas.
- Si a los 3 minutos sigues dudando, elige la mejor, márcala y avanza.
- Nunca dejes una en blanco.
- En multiple response, evalúa cada opción por separado como verdadera o falsa. Después comprueba que el conjunto resuelve el escenario.
- Si cambias una respuesta al revisar, que sea porque encontraste una restricción que habías pasado por alto.

## Idioma

El examen no se ofrece en español. Por eso las preguntas de este material están en inglés y las explicaciones en español. Si el inglés no es tu lengua materna, consulta en tu cuenta de AWS Certification si puedes pedir la adaptación de tiempo adicional. Hay que solicitarla antes de reservar el examen (sin verificar: revisa las condiciones actuales).

## Recursos oficiales complementarios

- AWS Skill Builder: Exam Prep Plan, Official Practice Question Set y Official Practice Exam de DOP-C02.
- Documentación de cada servicio, enlazada en la sección de fuentes de cada capítulo.

Evita los exam dumps: incumplen el acuerdo de certificación, pueden costarte la credencial y suelen traer respuestas erróneas.
