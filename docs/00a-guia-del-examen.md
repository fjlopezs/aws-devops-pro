# Guía del examen DOP-C02

Datos tomados de la guía oficial y de la página de la certificación, consultadas el 2026-12-26.

## Versión vigente

El examen vigente es **DOP-C02**. En la fecha de consulta, la documentación de AWS lo listaba como versión actual y no encontré un sucesor anunciado. Confírmalo en la página oficial justo antes de reservar: AWS suele avisar de los cambios de versión con antelación.

## Ficha

| Dato | Valor |
|---|---|
| Preguntas | 75: 65 puntúan y 10 no, sin identificar |
| Duración | 180 minutos (2 min 24 s por pregunta) |
| Formato | Multiple choice (1 de 4) y multiple response (2 o más de 5 o más) |
| Aprobado | 750 en una escala de 100 a 1000 |
| Puntuación | Compensatoria: no hace falta aprobar cada dominio, solo el total |
| Penalización por fallar | Ninguna. Una pregunta en blanco cuenta como incorrecta |
| Precio | 300 USD, con 50% de descuento si ya tienes una certificación de AWS activa |
| Modalidad | Centro Pearson VUE u online con supervisión |
| Idiomas | Inglés, japonés, coreano y chino simplificado. **No hay versión en español** |
| Validez | 3 años |

La nota es escalada, así que 750 no equivale exactamente a un 75% de aciertos. Como margen de seguridad, apunta a 80-85% en preguntas que no hayas visto antes.

## Dominios y pesos

| Dominio | Peso | Preguntas aproximadas de 75 |
|---|---|---|
| 1. SDLC Automation | 22% | 16-17 |
| 2. Configuration Management and IaC | 17% | 13 |
| 3. Resilient Cloud Solutions | 15% | 11 |
| 4. Monitoring and Logging | 15% | 11 |
| 5. Incident and Event Response | 14% | 10-11 |
| 6. Security and Compliance | 17% | 13 |

## Task statements

**Dominio 1**

- 1.1 Implement CI/CD pipelines
- 1.2 Integrate automated testing into CI/CD pipelines
- 1.3 Build and manage artifacts
- 1.4 Implement deployment strategies for instance, container, and serverless environments

**Dominio 2**

- 2.1 Define cloud infrastructure and reusable components to provision and manage systems throughout their lifecycle
- 2.2 Deploy automation to create, onboard, and secure AWS accounts in a multi-account or multi-Region environment
- 2.3 Design and build automated solutions for complex tasks and large-scale environments

**Dominio 3**

- 3.1 Implement highly available solutions to meet resilience and business requirements
- 3.2 Implement solutions that are scalable to meet business requirements
- 3.3 Implement automated recovery processes to meet RTO and RPO requirements

**Dominio 4**

- 4.1 Configure the collection, aggregation, and storage of logs and metrics
- 4.2 Audit, monitor, and analyze logs and metrics to detect issues
- 4.3 Automate monitoring and event management of complex environments

**Dominio 5**

- 5.1 Manage event sources to process, notify, and take action in response to events
- 5.2 Implement configuration changes in response to events
- 5.3 Troubleshoot system and application failures

**Dominio 6**

- 6.1 Implement techniques for identity and access management at scale
- 6.2 Apply automation for security controls and data protection
- 6.3 Implement security monitoring and auditing solutions

## Qué queda fuera

La guía excluye expresamente: networking avanzado (algoritmos de enrutamiento, técnicas de failover de red), recomendaciones de seguridad de nivel profundo a desarrolladores, diseño y optimización de bases de datos, y desarrollo de aplicaciones full-stack.

## Servicios en alcance

| Categoría | Servicios |
|---|---|
| Analytics | Athena, EMR, Data Firehose, Kinesis Data Streams, OpenSearch Service, Quick Sight |
| Application Integration | AppFlow, EventBridge |
| Compute | App Runner, EC2, EC2 Auto Scaling, EC2 Image Builder, Elastic Beanstalk, Serverless Application Repository |
| Containers | App2Container, Copilot, ECR, ECS, EKS, EKS Distro, Fargate, ROSA |
| Database | Aurora, Aurora Serverless v2, DMS, DocumentDB, DynamoDB, ElastiCache, MemoryDB, RDS, Redshift |
| Developer Tools | CLI, CDK, CloudShell, CodeArtifact, CodeBuild, CodeDeploy, CodeGuru, CodePipeline, CodeStar, FIS, SDKs, X-Ray |
| Management and Governance | AWS Auto Scaling, CloudFormation, CloudTrail, CloudWatch, CloudWatch Logs, Compute Optimizer, Config, Control Tower, Health, License Manager, Managed Grafana, Managed Prometheus, OpsWorks, Organizations, Proton, Resilience Hub, Service Catalog, Systems Manager, Trusted Advisor |
| Networking | API Gateway, Client VPN, CloudFront, ELB, PrivateLink, Route 53, Site-to-Site VPN, Transit Gateway, VPC |
| Security | ACM, CloudHSM, Cognito, Detective, Directory Service, GuardDuty, IAM Identity Center, IAM, Inspector, KMS, Macie, Network Firewall, RAM, Secrets Manager, Security Hub, STS, Shield, WAF |
| Serverless | Lambda, SAM, SNS, SQS, Step Functions |
| Storage | AWS Backup, EBS, Elastic Disaster Recovery, EFS, FSx (Lustre, ONTAP, OpenZFS, Windows), S3, S3 Glacier, Storage Gateway |

La lista oficial no es exhaustiva. CodeCommit no aparece en ella, aunque puede salir en enunciados sobre pipelines.

## Fuentes

- <https://docs.aws.amazon.com/aws-certification/latest/devops-engineer-professional-02/devops-engineer-professional-02.html>
- <https://docs.aws.amazon.com/aws-certification/latest/devops-engineer-professional-02/dop-02-in-scope-services.html>
- <https://aws.amazon.com/certification/certified-devops-engineer-professional/>
