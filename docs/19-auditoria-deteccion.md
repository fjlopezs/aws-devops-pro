# 19. Auditoría, detección y respuesta de seguridad

## 1. Qué cubre del exam guide y por qué importa

Task statement **6.3: Implement security monitoring and auditing solutions** (dominio 6, 17 %).

Conocimientos: servicios de auditoría (CloudTrail, AWS Config, VPC Flow Logs, CloudFormation drift detection), servicios para identificar vulnerabilidades y eventos (GuardDuty, Inspector, IAM Access Analyzer, Config) y amenazas comunes (tráfico web inseguro, access keys expuestas, buckets S3 públicos o sin cifrar).

Skills: implementar auditoría robusta, alertar sobre eventos anómalos, configurar el logging de servicios y aplicaciones, y analizar logs, métricas y findings.

La mitad de estas preguntas se resuelve sabiendo **qué servicio responde a qué pregunta**:

```text
 ¿Quién hizo qué llamada API y cuándo?          CloudTrail
 ¿Cómo estaba/está configurado el recurso?      AWS Config
 ¿Qué IP habló con qué IP y puerto?             VPC Flow Logs
 ¿Hay comportamiento malicioso?                 GuardDuty
 ¿Hay software vulnerable?                      Amazon Inspector
 ¿Hay datos sensibles en S3?                    Macie
 ¿Está compartido con alguien externo?          IAM Access Analyzer
 ¿Cómo empezó y hasta dónde llegó?              Amazon Detective
 ¿Cómo voy frente a CIS/PCI? ¿Todo junto?       Security Hub CSPM / Security Hub
 ¿Logs de seguridad normalizados para mi SIEM?  Security Lake
```

## 2. AWS CloudTrail a fondo

### 2.1 Tipos de eventos

| Tipo | Ejemplos | Por defecto en un trail | Coste |
|---|---|---|---|
| **Management events** | `RunInstances`, `CreateRole`, `ConsoleLogin` | Sí | Primera copia en S3 sin cargo; copias extra con cargo |
| **Data events** | S3 `GetObject`, Lambda `Invoke`, DynamoDB `GetItem` | **No** | Por evento |
| **Network activity events** | Llamadas que cruzan un VPC endpoint, incluidas las denegadas por la endpoint policy | No | Por evento |
| **Insights events** | Picos anómalos de volumen o de errores | No | Por evento analizado |

- **Event history**: 90 días de management events por Región, sin crear nada. No incluye data events, no sirve para retención ni consulta entre cuentas.
- "¿Quién descargó este objeto?" necesita **data events** de S3. No se pueden recuperar hacia atrás: si no estaban activos, no hay registro (salvo S3 server access logs).
- Con **advanced event selectors** filtras por `eventName`, `resources.ARN`, `readOnly` y otros. Así registras solo escrituras en un prefijo concreto y controlas el coste.
- **Insights** crea una línea base; tarda hasta 36 horas en dar resultados. Analiza management events y ahora también data events.
- Los eventos de KMS son management events de mucho volumen; se pueden excluir.

```bash
aws cloudtrail put-event-selectors --trail-name org-trail --advanced-event-selectors '[
  {"Name":"Management","FieldSelectors":[{"Field":"eventCategory","Equals":["Management"]}]},
  {"Name":"Borrados y escrituras en el bucket critico","FieldSelectors":[
    {"Field":"eventCategory","Equals":["Data"]},
    {"Field":"resources.type","Equals":["AWS::S3::Object"]},
    {"Field":"readOnly","Equals":["false"]},
    {"Field":"resources.ARN","StartsWith":["arn:aws:s3:::amzn-s3-demo-bucket/"]}]}]'
```

### 2.2 Organization trail

Un trail creado en la management account (o por un **delegated administrator** de CloudTrail) que registra todas las cuentas, **incluidas las que se unan después**.

- Las cuentas miembro lo ven pero **no pueden modificarlo, pararlo ni borrarlo**.
- Requiere all features y trusted access para CloudTrail.
- Hazlo **multi-Region**: cubre Regiones futuras y eventos de servicios globales (IAM, STS global, CloudFront), que se registran en us-east-1.
- El bucket va en la cuenta de **Log Archive**. Los objetos quedan bajo `AWSLogs/<org-id>/<account-id>/CloudTrail/<region>/...`.

Bucket policy para el trail de organización. Observa que el ARN del trail usa el ID de la **management account**, aunque el bucket esté en otra:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AclCheck",
      "Effect": "Allow",
      "Principal": { "Service": "cloudtrail.amazonaws.com" },
      "Action": "s3:GetBucketAcl",
      "Resource": "arn:aws:s3:::amzn-s3-demo-org-trail",
      "Condition": {
        "StringEquals": { "aws:SourceArn": "arn:aws:cloudtrail:us-east-1:111122223333:trail/org-trail" }
      }
    },
    {
      "Sid": "ManagementAccountWrite",
      "Effect": "Allow",
      "Principal": { "Service": "cloudtrail.amazonaws.com" },
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::amzn-s3-demo-org-trail/AWSLogs/111122223333/*",
      "Condition": {
        "StringEquals": {
          "s3:x-amz-acl": "bucket-owner-full-control",
          "aws:SourceArn": "arn:aws:cloudtrail:us-east-1:111122223333:trail/org-trail"
        }
      }
    },
    {
      "Sid": "OrganizationWrite",
      "Effect": "Allow",
      "Principal": { "Service": "cloudtrail.amazonaws.com" },
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::amzn-s3-demo-org-trail/AWSLogs/o-exampleorgid/*",
      "Condition": {
        "StringEquals": {
          "s3:x-amz-acl": "bucket-owner-full-control",
          "aws:SourceArn": "arn:aws:cloudtrail:us-east-1:111122223333:trail/org-trail"
        }
      }
    },
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::amzn-s3-demo-org-trail", "arn:aws:s3:::amzn-s3-demo-org-trail/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

### 2.3 Integridad de los logs

Con **log file integrity validation**:

1. CloudTrail calcula un hash SHA-256 de cada fichero entregado.
2. Cada **hora** entrega un **digest file** con los hashes de los ficheros de esa hora, firmado con una private key (RSA) propia de cada Región.
3. Cada digest incluye la firma del anterior: forman una **cadena**. Borrar o alterar uno se detecta.

```bash
aws cloudtrail update-trail --name org-trail --enable-log-file-validation
aws cloudtrail validate-logs \
  --trail-arn arn:aws:cloudtrail:us-east-1:111122223333:trail/org-trail \
  --start-time 2026-12-01T00:00:00Z --end-time 2026-12-02T00:00:00Z --verbose
```

La validación **detecta** manipulación, **no la impide**. Para impedirla: Object Lock en compliance mode, cuenta separada, bucket policy restrictiva y SCP. Un enunciado "prove that logs have not been modified" pide validation; "prevent deletion" pide Object Lock o MFA Delete.

### 2.4 Cifrado con KMS

SSE-KMS en el trail exige:

- La key en la **misma Región que el bucket**.
- Key policy que permita a `cloudtrail.amazonaws.com` `kms:GenerateDataKey*` y `kms:DescribeKey`, condicionado con `aws:SourceArn` y el encryption context `aws:cloudtrail:arn`.
- `kms:Decrypt` para quien lea, además de permisos S3. Es una separación útil: el equipo que administra el bucket no puede leer los logs.

### 2.5 Protección en capas

| Riesgo | Control |
|---|---|
| Un admin de cuenta para el logging | Organization trail + SCP sobre `cloudtrail:StopLogging`, `DeleteTrail`, `UpdateTrail`, `PutEventSelectors` |
| Borrar los ficheros | Cuenta Log Archive, Object Lock, versioning, MFA Delete |
| Alterar los ficheros | Integrity validation |
| Leer datos sensibles | SSE-KMS con key policy restrictiva |
| Exponer el bucket | Block Public Access, Access Analyzer |
| Que no te enteres | EventBridge y GuardDuty `Stealth:IAMUser/CloudTrailLoggingDisabled` |
| Coste a largo plazo | Lifecycle a S3 Glacier |

Remediación automática si alguien para el trail:

```yaml
Resources:
  TrailStopped:
    Type: AWS::Events::Rule
    Properties:
      EventPattern:
        source: [aws.cloudtrail]
        detail-type: ["AWS API Call via CloudTrail"]
        detail:
          eventSource: [cloudtrail.amazonaws.com]
          eventName: [StopLogging, DeleteTrail, UpdateTrail]
      Targets:
        - Id: restart
          Arn: !GetAtt RestartLoggingFunction.Arn   # llama a StartLogging
        - Id: notify
          Arn: !Ref SecurityTopic
  AllowInvoke:
    Type: AWS::Lambda::Permission
    Properties:
      FunctionName: !Ref RestartLoggingFunction
      Action: lambda:InvokeFunction
      Principal: events.amazonaws.com
      SourceArn: !GetAtt TrailStopped.Arn
```

Existe también la regla de Config `cloudtrail-enabled` (periódica) con remediación. EventBridge es más rápido; Config también cubre el caso "nunca se activó".

### 2.6 Alertas: EventBridge o metric filters

| | EventBridge | CloudWatch Logs + metric filter + alarma |
|---|---|---|
| Latencia | Casi inmediata | Minutos (entrega del trail + período de la alarma) |
| Mejor para | Reaccionar a **un evento** concreto | **Umbrales y conteos** ("más de 5 AccessDenied en 5 minutos") |
| Acción | Lambda, SSM, Step Functions, SNS... | SNS y acciones de alarma, incluida Lambda |
| Contexto en el aviso | El evento completo | Solo que la alarma cambió de estado |
| Requisito | Un trail activo para `AWS API Call via CloudTrail` | Trail que entregue a CloudWatch Logs |

Detalles que cuestan puntos:

- **IAM y otros servicios globales** emiten sus eventos en **us-east-1**. Una regla sobre `CreateAccessKey` en eu-west-1 no se dispara nunca. Crea la regla en us-east-1 (y si hace falta, reenvía a otro bus).
- Las reglas normales **no reciben eventos read-only** (`Get*`, `List*`, `Describe*`). Hay que usar el estado `ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS`.
- Los **data events** de S3 llegan a EventBridge solo si un trail los registra. Para reaccionar a objetos nuevos es más barato activar S3 Event Notifications a EventBridge.

Patrones de metric filter habituales:

```text
# Uso del root user
{ $.userIdentity.type = "Root" && $.userIdentity.invokedBy NOT EXISTS && $.eventType != "AwsServiceEvent" }

# Login de consola sin MFA (con federación puede dar falsos positivos)
{ ($.eventName = "ConsoleLogin") && ($.additionalEventData.MFAUsed != "Yes") && ($.responseElements.ConsoleLogin = "Success") }

# Llamadas denegadas
{ ($.errorCode = "*UnauthorizedOperation") || ($.errorCode = "AccessDenied*") }

# Cambios en security groups
{ ($.eventName = AuthorizeSecurityGroupIngress) || ($.eventName = AuthorizeSecurityGroupEgress) || ($.eventName = RevokeSecurityGroupIngress) || ($.eventName = RevokeSecurityGroupEgress) || ($.eventName = CreateSecurityGroup) || ($.eventName = DeleteSecurityGroup) }
```

EventBridge para un login del root:

```json
{
  "source": ["aws.signin"],
  "detail-type": ["AWS Console Sign In via CloudTrail"],
  "detail": { "userIdentity": { "type": ["Root"] } }
}
```

### 2.7 CloudTrail Lake

Almacén gestionado e inmutable (*event data stores*) con consultas SQL, federación con Athena, dashboards e ingesta de Config y de fuentes externas.

**Estado actual**: CloudTrail Lake **está cerrado a clientes nuevos desde el 31 de mayo de 2026**. Los existentes siguen; una organization event data store cubre también cuentas nuevas. AWS recomienda **CloudWatch** (Logs con ingestión y normalización a OCSF) como alternativa. Los trails, Insights y event history **no** cambian. El examen todavía puede ofrecerlo como respuesta a "consultar con SQL actividad de varias cuentas sin infraestructura". Las alternativas válidas hoy: Athena sobre S3, CloudWatch Logs Insights o Security Lake.

### 2.8 Consultar con Athena

```sql
-- ¿Qué hizo esta access key? Particiona por cuenta, Región y fecha
SELECT eventtime, eventsource, eventname, awsregion, sourceipaddress,
       errorcode, useridentity.arn
FROM cloudtrail_logs
WHERE useridentity.accesskeyid = 'AKIAIOSFODNN7EXAMPLE'
  AND "timestamp" BETWEEN '2026/12/20' AND '2026/12/26'
ORDER BY eventtime;

-- Quién abrió un security group a Internet
SELECT eventtime, useridentity.arn, requestparameters
FROM cloudtrail_logs
WHERE eventname = 'AuthorizeSecurityGroupIngress'
  AND requestparameters LIKE '%0.0.0.0/0%'
  AND "timestamp" >= '2026/12/01';
```

(`timestamp` es la columna de partición de la tabla con partition projection; el nombre depende de tu DDL.)

Con la misma información en Logs Insights:

```text
fields eventTime, eventName, sourceIPAddress, errorCode
| filter userIdentity.accessKeyId = "AKIAIOSFODNN7EXAMPLE"
| stats count(*) as n by eventName, errorCode
| sort n desc
```

## 3. AWS Config para compliance

Config graba **configuration items**: cómo está cada recurso, sus relaciones y su historial. Complementa a CloudTrail: Config dice *qué* cambió y CloudTrail *quién*.

- **Reglas**: managed, custom con Lambda, y custom policy con Guard. Se evalúan por cambio de configuración o de forma periódica.
- **Modos**: *detective* (sobre lo existente) y *proactive* (antes de desplegar, invocado desde un pipeline o hook). Config **por sí solo no bloquea** nada.
- **Remediación**: documento de SSM Automation, manual o automática, con reintentos.
- **Conformance packs**: reglas y remediaciones empaquetadas, desplegables en la organización.
- **Aggregator**: vista multi-cuenta y multi-Región. Solo lectura.
- **Advanced queries**: SQL sobre el estado actual.

```sql
SELECT resourceId, accountId, awsRegion
WHERE resourceType = 'AWS::EC2::Volume' AND configuration.encrypted = false
```

Reglas que aparecen en seguridad:

| Regla | Comprueba |
|---|---|
| `s3-bucket-public-read-prohibited`, `s3-bucket-level-public-access-prohibited` | Buckets públicos |
| `s3-bucket-ssl-requests-only` | Bucket policy que obliga TLS |
| `encrypted-volumes`, `rds-storage-encrypted` | Cifrado |
| `restricted-ssh`, `vpc-sg-open-only-to-authorized-ports` | Puertos abiertos |
| `access-keys-rotated`, `iam-user-mfa-enabled`, `root-account-mfa-enabled` | Identidad |
| `cloudtrail-enabled`, `cloud-trail-log-file-validation-enabled` | Auditoría |
| `vpc-flow-logs-enabled` | Flow logs |
| `ec2-imdsv2-check` | IMDSv2 |
| `acm-certificate-expiration-check` | Certificados |
| `cloudformation-stack-drift-detection-check` | Drift |
| `required-tags`, `approved-amis-by-id` | Gobierno |

Avisar por EventBridge cuando algo pasa a no conforme:

```json
{
  "source": ["aws.config"],
  "detail-type": ["Config Rules Compliance Change"],
  "detail": {
    "messageType": ["ComplianceChangeNotification"],
    "newEvaluationResult": { "complianceType": ["NON_COMPLIANT"] }
  }
}
```

## 4. Drift detection

| Nivel | Herramienta | Detecta |
|---|---|---|
| Stack de CloudFormation | `detect-stack-drift` | Propiedades cambiadas fuera del template (`IN_SYNC`, `DRIFTED`, `NOT_CHECKED`) |
| StackSet | `detect-stack-set-drift` | Lo mismo en todas las instancias |
| Continuo | Config `cloudformation-stack-drift-detection-check` | `NON_COMPLIANT` si `DRIFTED` o si no pudo comprobar |
| Landing zone | Control Tower | SCPs, OUs o cuentas alteradas |
| Estado del SO | State Manager, Patch Manager | Desviación en instancias |

- Drift detection de CloudFormation es **bajo demanda**: por eso se automatiza con la regla de Config o con EventBridge Scheduler.
- Solo compara propiedades **definidas explícitamente** en el template y solo recursos compatibles. No corrige nada: se corrige actualizando el template, volviendo a aplicar, o importando.
- La regla de Config necesita un role (`cloudformationRoleArn`) con permiso para detectar drift y leer los recursos.

## 5. VPC Flow Logs

### 5.1 Qué registran

Metadatos de flujos IP a nivel de VPC, subnet o ENI. **No** el contenido (para eso, VPC Traffic Mirroring).

Registro por defecto (versión 2):

```text
version account-id     interface-id srcaddr    dstaddr   srcport dstport protocol packets bytes start      end        action log-status
2       111122223333   eni-0abc     203.0.113.5 10.0.1.10 51432  22      6        3       180   1766700000 1766700060 REJECT OK
```

`protocol` 6 = TCP, 17 = UDP, 1 = ICMP. `log-status`: `OK`, `NODATA` (sin tráfico) y `SKIPDATA` (se saltaron registros por capacidad interna).

Campos custom que valen la pena:

- `pkt-srcaddr`, `pkt-dstaddr`: IP **original** del paquete, imprescindibles detrás de NAT gateway o Transit Gateway. `srcaddr`/`dstaddr` muestran la IP de la ENI intermedia.
- `flow-direction`, `traffic-path` (por dónde salió; solo en egress), `tcp-flags`, `vpc-id`, `subnet-id`, `instance-id`, `pkt-dst-aws-service`.

### 5.2 Configuración y límites

- **Destinos**: CloudWatch Logs (necesita IAM role), S3 (texto o **Parquet**, con particiones por hora y compatibles con Hive) y Firehose.
- **Aggregation interval**: 10 minutos por defecto o 1 minuto. En instancias Nitro es siempre de 1 minuto o menos.
- **No se puede modificar** un flow log: hay que borrarlo y crearlo de nuevo para añadir campos.
- **No capturan**: tráfico al DNS de Amazon, a IMDS (169.254.169.254), al Time Sync Service, DHCP, activación de licencias de Windows, tráfico a la IP reservada del router por defecto, ni tráfico espejado.
- No son tiempo real: unos 5 minutos a CloudWatch Logs y unos 10 a S3, best effort.

**Interpretar ACCEPT/REJECT**:

| Lo que ves | Causa |
|---|---|
| Entrada `REJECT` | SG o NACL de entrada lo bloquea |
| Entrada `ACCEPT` y salida `REJECT` | La **NACL** bloquea la respuesta (el SG es stateful y no lo haría) |
| Nada | El tráfico no llega: routing, DNS, o el firewall anterior |
| Todo `ACCEPT` y no conecta | Problema en el SO o la aplicación |

### 5.3 Consultas en Athena

```sql
-- Top de orígenes rechazados hacia SSH/RDP
SELECT srcaddr, dstport, count(*) AS intentos
FROM vpc_flow_logs
WHERE action = 'REJECT' AND dstport IN (22, 3389) AND day = '2026/12/25'
GROUP BY srcaddr, dstport
ORDER BY intentos DESC
LIMIT 20;

-- Posible exfiltración: volumen saliente por instancia a IPs públicas
SELECT instance_id, pkt_dstaddr, sum(bytes) / 1e9 AS gb
FROM vpc_flow_logs
WHERE flow_direction = 'egress' AND day = '2026/12/25'
  AND NOT regexp_like(pkt_dstaddr, '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)')
GROUP BY instance_id, pkt_dstaddr
ORDER BY gb DESC
LIMIT 20;
```

Usa **partition projection** por cuenta, Región y día para no mantener particiones ni escanear todo.

Otros logs que se combinan: Resolver query logs (DNS), Transit Gateway Flow Logs, ALB access logs (a S3), CloudFront, WAF, S3 server access logs y audit logs de EKS.

## 6. Amazon GuardDuty

### 6.1 Fuentes y protection plans

Detección gestionada de amenazas. **No necesita agentes ni que habilites flow logs, DNS logs o CloudTrail**: usa copias independientes. No aporta esos logs para que los consultes.

- **Fuentes base**: CloudTrail management events, VPC Flow Logs y DNS query logs (los del Resolver de Amazon; si usas otro DNS, GuardDuty no ve esas consultas).
- **Protection plans** opcionales:

| Plan | Analiza | Detecta |
|---|---|---|
| S3 Protection | Data events de S3 | Exfiltración, borrado anómalo |
| EKS Protection | Audit logs de Kubernetes | Abuso de la API de Kubernetes |
| Runtime Monitoring | Agente en EC2, ECS (incluido Fargate) y EKS | Procesos, reverse shells, cryptomining |
| Malware Protection for EC2 | Snapshots de EBS, sin agente | Malware; por finding o bajo demanda |
| Malware Protection for S3 | Objetos nuevos | Malware; puede etiquetar el objeto |
| RDS Protection | Actividad de login | Fuerza bruta, accesos anómalos |
| Lambda Protection | Actividad de red de funciones | Comunicación con C2, minería |

- **Extended Threat Detection**: activado por defecto y sin coste. Correlaciona señales en una ventana móvil de 24 horas y genera findings de **attack sequence** con severidad Critical (`AttackSequence:IAM/CompromisedCredentials`, `AttackSequence:S3/CompromisedData`...). Mejora cuantos más planes actives.

### 6.2 Findings

Formato: `ThreatPurpose:ResourceType/ThreatFamily.Mechanism!Artifact`.

| Finding | Significado |
|---|---|
| `UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.OutsideAWS` | Credenciales del role de una instancia usadas desde una IP fuera de AWS |
| `UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.InsideAWS` | Usadas desde otra cuenta de AWS |
| `CryptoCurrency:EC2/BitcoinTool.B!DNS` | La instancia consulta dominios de minería |
| `Backdoor:EC2/C&CActivity.B!DNS` | Comunicación con un command and control |
| `Recon:EC2/PortProbeUnprotectedPort` | Un puerto abierto está siendo sondeado |
| `UnauthorizedAccess:EC2/SSHBruteForce` | Fuerza bruta SSH |
| `Stealth:IAMUser/CloudTrailLoggingDisabled` | Alguien paró o borró un trail |
| `Policy:S3/BucketAnonymousAccessGranted` | Un bucket quedó accesible de forma anónima |
| `Policy:IAMUser/RootCredentialUsage` | Uso del root user |

- Retención: **90 días**. Para más, export a S3 (cifrado con KMS, requiere bucket policy y key policy).
- A **EventBridge**: los nuevos, casi en tiempo real (unos 5 minutos). Las **repeticiones** del mismo finding, cada **6 horas** por defecto; el administrador puede bajar a 1 hora o 15 minutos. "Las notificaciones de findings repetidos llegan tarde": este ajuste.
- **Suppression rules**: archivan automáticamente los que coinciden. Los suprimidos **no** van a EventBridge, S3, Security Hub ni Detective, y no participan en attack sequences. Suprimir de más te deja ciego.
- **Trusted IP lists** y **threat lists**: sin findings para IPs de confianza; con findings para las maliciosas.

### 6.3 Multi-cuenta

La management account designa un **delegated administrator por Región**, que habilita GuardDuty para todas las cuentas (`ALL`) o las nuevas (`NEW`), configura planes y ve todos los findings. Los eventos de EventBridge también se agregan en la cuenta administradora: **una sola regla por Región** basta. Las cuentas miembro no pueden deshabilitarlo. Actívalo en **todas** las Regiones habilitadas, uses o no esa Región: es donde un atacante minaría sin que mires.

### 6.4 Respuesta automática

```json
{
  "source": ["aws.guardduty"],
  "detail-type": ["GuardDuty Finding"],
  "detail": {
    "severity": [{ "numeric": [">=", 7] }],
    "resource": { "resourceType": ["Instance"] }
  }
}
```

```mermaid
flowchart LR
  G["GuardDuty"] --> E["EventBridge"] --> S["Step Functions"]:::key
  S --> A["Lambda: snapshot de los<br/>volúmenes y tags forenses"]
  S --> B["Lambda: security group<br/>de cuarentena"]
  S --> C["Lambda: revocar<br/>sesiones del role"]
  S --> D["SNS / ticket<br/>a guardia"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

GuardDuty **detecta, no bloquea**. Cualquier opción que diga que GuardDuty "bloquea la IP" sin una automatización es falsa. Para la acción de red: Lambda que actualiza un IP set de WAF, una NACL o un rule group de Network Firewall.

## 7. Amazon Inspector

### 7.1 Inspector actual

Gestión continua de **vulnerabilidades** (CVEs) y exposición de red.

| Objetivo | Cómo | Rescan |
|---|---|---|
| **EC2, agent-based** | SSM Agent con la instancia gestionada | Al instalar o actualizar paquetes y al publicarse un CVE |
| **EC2, agentless** | Snapshots de EBS (ext3, ext4, xfs) | Cada 24 horas |
| **ECR** | Enhanced scanning: sistema operativo y paquetes de lenguaje | Al hacer push y con cada CVE nuevo, según la duración de rescan (por último uso y por push o pull) |
| **Lambda standard** | Dependencias de la función y layers | Al actualizar y con CVEs nuevos |
| **Lambda code scanning** | Código propio: inyección, secretos | Al actualizar |
| **Code Security** | Repositorios (SAST, SCA, IaC) | En push, PR, programado o a demanda |

- **Hybrid scanning**: con agente donde haya SSM y agentless para el resto. Una instancia "no escaneada" en modo agent-based suele tener un problema de SSM (role, agente o red).
- **Inspector score**: ajusta el CVSS al contexto (por ejemplo, si el puerto es alcanzable).
- **CIS scans**: benchmarks CIS del sistema operativo, a demanda o programados.
- **SBOM**: exportación a S3 en CycloneDX o SPDX.
- **Suppression rules**, findings a EventBridge y Security Hub, delegated administrator con auto-enable.
- **Network reachability** en EC2: puertos accesibles desde Internet, sin enviar tráfico.

**CI/CD**: `inspector-sbomgen` genera el SBOM y la **Inspector Scan API** devuelve las vulnerabilidades **antes** de publicar la imagen. Hay plugins para Jenkins, GitHub Actions, GitLab, TeamCity y una acción de CodePipeline.

```yaml
version: 0.2
env:
  variables: { MAX_CRITICAL: "0" }
phases:
  build:
    commands:
      - docker build -t app:$CODEBUILD_RESOLVED_SOURCE_VERSION .
      - ./inspector-sbomgen container --image app:$CODEBUILD_RESOLVED_SOURCE_VERSION -o sbom.json
      - aws inspector-scan scan-sbom --sbom file://sbom.json --output-format INSPECTOR > scan.json
      - |
        CRIT=$(jq '[.sbom.vulnerabilities[]? | select(.severity=="critical")] | length' scan.json)
        echo "Vulnerabilidades críticas: $CRIT"
        test "$CRIT" -le "$MAX_CRITICAL"    # exit code distinto de cero detiene el pipeline
```

La forma exacta del JSON de salida depende del `output-format`: comprueba los campos con una ejecución real antes de poner el gate (sin verificar en este capítulo).

**ECR basic frente a enhanced**: basic escanea solo paquetes del sistema operativo, al hacer push o manual; enhanced (Inspector) añade paquetes de lenguaje y escaneo continuo. "Detectar CVEs publicados **después** del push" = enhanced con continuous scanning.

**Inspector no parchea.** Eso es Patch Manager: finding, EventBridge, SSM Automation que ejecuta `AWS-RunPatchBaseline`.

### 7.2 Inspector Classic

El exam guide todavía menciona "Amazon Inspector and common assessment templates": es el lenguaje de **Classic**, con *assessment targets*, *assessment templates* (rules packages, duración, SNS) y *assessment runs*, y agente propio. Rules packages: Common Vulnerabilities and Exposures, CIS Benchmarks, Network Reachability y Security Best Practices.

**Estado actual**: Inspector Classic terminó el **20 de mayo de 2026** y está en *full shutdown*. Si una pregunta habla de assessment templates, razona con el modelo antiguo: se programaba con EventBridge y notificaba por SNS. En la práctica todo es el Inspector nuevo: continuo, sin templates y con SSM Agent en lugar del agente propio.

| | Classic | Actual |
|---|---|---|
| Ejecución | Runs programados | Continua |
| Agente | Propio | SSM Agent o agentless |
| Cobertura | Solo EC2 | EC2, ECR, Lambda, código |
| Multi-cuenta | No | Organizations |

## 8. Amazon Detective

Investiga **después** de la detección. Construye un *behavior graph* con hasta **un año** de CloudTrail, VPC Flow Logs y findings de GuardDuty; opcionalmente, audit logs de EKS y findings de Security Hub CSPM. No tienes que habilitar esos logs.

- Responde: ¿esta IP había aparecido antes?, ¿qué más hizo este role?, ¿qué findings están relacionados (*finding groups*)?
- Desde un finding de GuardDuty o Security Hub se pivota a Detective; funciona mejor si la **cuenta administradora es la misma** en los tres.
- GuardDuty era antes un requisito para habilitarlo; la documentación actual lo describe como fuente cuando la cuenta lo tiene activo.
- No corrige ni avisa. "Root cause analysis of a security finding" con mínimo esfuerzo = Detective. Con Athena también se puede, pero construyes tú las consultas.

## 9. Security Hub, ASFF y OCSF

El capítulo de protección de datos y red explica la división **Security Hub CSPM** (el clásico, ASFF) y **Security Hub** (nuevo, OCSF). Aquí interesa el manejo de findings.

**ASFF**: campos que se usan en reglas:

| Campo | Valores | Uso |
|---|---|---|
| `Severity.Label` | `INFORMATIONAL` a `CRITICAL` | Filtrar |
| `Workflow.Status` | `NEW`, `NOTIFIED`, `SUPPRESSED`, `RESOLVED` | Estado de **tu** investigación |
| `RecordState` | `ACTIVE`, `ARCHIVED` | Lo gestiona el proveedor |
| `Compliance.Status` | `PASSED`, `FAILED`, `WARNING`, `NOT_AVAILABLE` | Resultado del control |
| `Compliance.SecurityControlId` | `S3.8`, `IAM.6`... | Identificar el control |
| `ProductName` | GuardDuty, Inspector, Macie... | Origen |

- Findings propios: `BatchImportFindings` (proveedores) y `BatchUpdateFindings` (clientes, para workflow y notas).
- **Cross-Region aggregation**: una Región recibe los findings de las demás; una sola regla de EventBridge ahí los cubre.
- Diferencia clave: **automation rules** cambian campos; **EventBridge** ejecuta acciones; **custom actions** las lanza una persona.

## 10. Amazon Security Lake

Centraliza logs de seguridad en **tu** S3, normalizados a **OCSF** y en Parquet (tablas Iceberg), con catálogo de Glue y Lake Formation.

- **Fuentes nativas**: CloudTrail (management y data events de S3 y Lambda), EKS audit logs, Route 53 Resolver query logs, findings de Security Hub CSPM, VPC Flow Logs y WAF. También fuentes custom en OCSF. No tienes que configurar el logging en cada servicio, salvo CloudTrail management events, que requiere un trail de organización multi-Region.
- **Subscribers**: *data access* (notificación de objetos nuevos por HTTPS o SQS, para un SIEM) y *query access* (Lake Formation, consulta con Athena).
- **Rollup Regions**: consolidan varias Regiones.
- Delegated administrator, normalmente la cuenta de Log Archive.

| Servicio | Guarda | Para |
|---|---|---|
| Security Hub | Findings | Priorizar y actuar |
| Security Lake | **Logs** crudos normalizados, y findings | Analítica, SIEM, retención |
| Detective | Grafo derivado | Investigar |
| CloudWatch Logs | Logs operativos y de seguridad | Alertas y consulta rápida |

## 11. Otros servicios

### 11.1 IAM Access Analyzer

Findings de acceso externo, interno y sin usar (detalle en el capítulo de identidad). En detección, su papel es avisar cuando una resource policy **pasa a permitir** acceso externo, sin que nadie haya accedido todavía.

```json
{
  "source": ["aws.access-analyzer"],
  "detail-type": ["Access Analyzer Finding"],
  "detail": { "status": ["ACTIVE"], "isPublic": [true] }
}
```

### 11.2 AWS Trusted Advisor

Checks de coste, rendimiento, seguridad, tolerancia a fallos, límites y excelencia operativa.

- Con soporte Basic: checks de service limits y un grupo reducido de seguridad (permisos de buckets S3, puertos sin restringir en security groups, uso de IAM, MFA en root, snapshots públicos de EBS y RDS).
- El conjunto completo, la API y EventBridge requieren un plan de soporte superior. Los nombres actuales son **Business Support+**, **Enterprise Support** y **Unified Operations**; el examen puede decir "Business or Enterprise".
- La API de soporte y sus eventos se usan desde **us-east-1**.
- El check de **Exposed Access Keys** busca keys en repositorios públicos.
- No es continuo ni configurable como Config. No es la respuesta para "política propia de cumplimiento".

### 11.3 AWS Audit Manager

Recoge **evidencia** de forma continua y la mapea a frameworks (SOC 2, PCI DSS, HIPAA, GDPR) para generar informes de auditoría.

**Estado actual**: en maintenance, **cerrado a clientes nuevos desde el 30 de abril de 2026**. Quien ya lo usaba sigue en la misma cuenta y Región. AWS sugiere **conformance packs de Config**. En el examen, "automate evidence collection for auditors" sigue siendo Audit Manager. **AWS Artifact** es otra cosa: descarga informes de cumplimiento **de AWS**, no tuyos.

### 11.4 AWS Health

Avisa de incidencias, cambios programados y eventos de seguridad de tu cuenta, incluidos riesgos de credenciales expuestas. Regla de EventBridge con `source: aws.health`.

## 12. Tabla: qué servicio detecta qué

| Situación | Detecta | Corrige o previene |
|---|---|---|
| Access key publicada en GitHub | AWS Health, Trusted Advisor, GuardDuty si se usa | Desactivar key; OIDC y roles |
| Credenciales de instancia usadas desde fuera | GuardDuty | IMDSv2, revocar sesiones |
| Trail desactivado | GuardDuty, EventBridge, Config | SCP, Lambda que reactiva |
| Bucket público | Config, Access Analyzer, Macie, GuardDuty, Security Hub CSPM | Block Public Access + SCP |
| PII en S3 | Macie | Cuarentena automatizada |
| Descargas masivas anómalas de S3 | GuardDuty S3 Protection | Revocar credenciales |
| CVE en una instancia o imagen | Inspector | Patch Manager, reconstruir imagen |
| Vulnerabilidad en el código de Lambda | Inspector code scanning | Corregir código |
| Puerto 22 abierto a todo Internet | Config, Security Hub CSPM, Firewall Manager, Trusted Advisor | Remediación de Config, Firewall Manager |
| Cryptomining | GuardDuty | Aislar la instancia |
| Malware en objetos subidos | GuardDuty Malware Protection for S3 | Bloquear lectura por tag |
| Permisos IAM sin usar | Access Analyzer unused access | Reducir la política |
| Recurso compartido con otra cuenta | Access Analyzer external access | Corregir la resource policy |
| Volumen sin cifrar | Config, Security Hub CSPM | Cifrado por defecto, SCP |
| Cambio manual a un stack | Drift detection, Config | Reaplicar IaC |
| Pico anómalo de llamadas API | CloudTrail Insights, GuardDuty | Según causa |
| Tráfico rechazado a un puerto | VPC Flow Logs | SG/NACL |
| Consultas a dominios maliciosos | GuardDuty, DNS Firewall | DNS Firewall en `BLOCK` |
| SQL injection | Logs de WAF | WAF |
| Certificado a punto de caducar | EventBridge de ACM, Config | Validación DNS |
| Violación de CIS o PCI | Security Hub CSPM, conformance packs | Remediación |

## 13. Amenazas comunes y respuesta paso a paso

### 13.1 Access key expuesta

Cuando AWS encuentra una key de un IAM user expuesta públicamente, puede adjuntar al usuario la política gestionada **`AWSCompromisedKeyQuarantineV3`**, que deniega acciones de alto riesgo, y abrir un caso de soporte. Reduce el daño, **no** termina el incidente. No la quites hasta acabar.

1. **Contener**: *desactivar* la key, no borrarla (es reversible y conserva el ID para investigar). Si una app depende de ella, crea y despliega otra primero, pero con uso malicioso confirmado manda la contención.
2. **Cortar sesiones derivadas**: desactivar la key no invalida las sesiones STS ya emitidas. Adjunta al user un `Deny *` y revoca sesiones en los roles que asumió.
3. **Investigar**: CloudTrail por `accessKeyId` en **todas las Regiones**. Busca `CreateUser`, `CreateAccessKey`, `CreateLoginProfile`, `AttachUserPolicy`, `RunInstances`, `CreateFunction`, cambios en trust policies. Usa Detective si está activo.
4. **Erradicar**: borra lo que creó el atacante (users, keys, roles, instancias, funciones, reglas).
5. **Recuperar**: credenciales nuevas, preferiblemente roles; comprueba el coste.
6. **Prevenir**: OIDC para CI/CD, Identity Center para personas, git-secrets o escaneo de secretos, SCP que niegue `iam:CreateAccessKey`.

```bash
aws iam update-access-key --user-name ci --access-key-id AKIAIOSFODNN7EXAMPLE --status Inactive
aws iam put-user-policy --user-name ci --policy-name DenyAll --policy-document \
 '{"Version":"2012-10-17","Statement":[{"Effect":"Deny","Action":"*","Resource":"*"}]}'
aws cloudtrail lookup-events --region us-east-1 \
  --lookup-attributes AttributeKey=AccessKeyId,AttributeValue=AKIAIOSFODNN7EXAMPLE
```

Automatización: regla de EventBridge sobre AWS Health en la categoría de riesgo, que lanza Step Functions para desactivar la key, resumir CloudTrail y avisar.

```json
{
  "source": ["aws.health"],
  "detail-type": ["AWS Health Event"],
  "detail": {
    "service": ["RISK"],
    "eventTypeCode": ["AWS_RISK_CREDENTIALS_EXPOSED"]
  }
}
```

(El `eventTypeCode` procede de conocimiento previo; no aparecía en las páginas consultadas: sin verificar.)

### 13.2 Bucket público

1. **Contener**: Block Public Access en el bucket (o en la cuenta, si nada debe ser público).
2. **Alcance**: ¿qué había dentro? Macie. ¿Quién lo leyó? CloudTrail data events o server access logs, buscando `userIdentity.accountId = anonymous`.
3. **Causa**: CloudTrail `PutBucketPolicy`, `PutBucketAcl`, `DeleteBucketPublicAccessBlock`.
4. **Corregir**: contenido web legítimo se sirve con CloudFront y OAC, no con bucket público.
5. **Prevenir**: BPA de cuenta + SCP; Config con remediación automática como red de seguridad.

### 13.3 Instancia EC2 comprometida

El orden importa: **preservar evidencia, aislar, investigar**. No la termines primero.

1. **Identificar** con el finding de GuardDuty: instancia, role, IPs.
2. **Evidencia**: snapshots de EBS, metadatos y logs. Si necesitas la **memoria**, captúrala antes de apagar o reiniciar, con SSM Run Command.
3. **Proteger**: termination protection; shutdown behavior `stop`.
4. **Sacarla de servicio**: *detach* del Auto Scaling group (o suspender procesos), o el ASG la terminará al fallar el health check y perderás la evidencia; deregister del target group.
5. **Aislar**: sustituye **todos** los security groups por uno de aislamiento sin acceso general. **Las conexiones ya rastreadas pueden seguir**: añade una regla Deny en la NACL, sabiendo que afecta a toda la subnet y no al tráfico interno de esa subnet.
6. **Credenciales**: quita o restringe el instance profile **y revoca las sesiones** del role con `aws:TokenIssueTime`. Quitar el instance profile no invalida credenciales ya robadas.
7. **Investigar** en una cuenta forense: compartir el snapshot cifrado con una CMK, montar el volumen en modo lectura en una instancia limpia; Detective para el alcance.
8. **Recuperar**: reconstruir desde una AMI limpia y parcheada. Nunca "limpiar" y devolver a producción.

```bash
aws ec2 create-snapshots --instance-specification InstanceId=i-0123456789abcdef0 \
  --tag-specifications 'ResourceType=snapshot,Tags=[{Key=incident,Value=IR-001}]'
aws ec2 modify-instance-attribute --instance-id i-0123456789abcdef0 --disable-api-termination
aws autoscaling detach-instances --instance-ids i-0123456789abcdef0 \
  --auto-scaling-group-name web --no-should-decrement-desired-capacity
aws ec2 modify-instance-attribute --instance-id i-0123456789abcdef0 --groups sg-0isolation
```

### 13.4 Tráfico HTTP inseguro

1. **Detectar**: Config `alb-http-to-https-redirection-check`, controles ELB y CloudFront de Security Hub CSPM, access logs con `type = http`, flow logs en el puerto 80.
2. **Corregir**: ACM; listener 443; listener 80 con redirect 301; en CloudFront, `redirect-to-https`; cabecera HSTS con una response headers policy; security policy con TLS 1.2 o superior.
3. **S3**: `Deny` con `aws:SecureTransport = false`; Config `s3-bucket-ssl-requests-only`.
4. **Prevenir**: cfn-guard, CloudFormation Hooks o controles proactivos que rechacen listeners HTTP sin redirect.

### 13.5 Bucket o volumen sin cifrar

En S3, desde 2023 los objetos nuevos siempre van cifrados; lo que se exige es el tipo (SSE-KMS con cierta key). En EBS: cifrado por defecto en todas las Regiones, Config `encrypted-volumes` para lo existente, y migración por snapshot.

## 14. Arquitectura de alertas centralizada

```mermaid
flowchart TB
  subgraph M["Cuentas miembro (todas las Regiones)"]
    CT["CloudTrail<br/>(org trail)"]
    CF["Config recorder"]
    GD["GuardDuty,<br/>Inspector, Macie,<br/>Access Analyzer"]
    EV["Eventos propios:<br/>EventBridge default bus"]
  end
  LA[("<b>S3 Log Archive</b><br/>Object Lock, KMS")]
  SL[("Security Lake<br/>(OCSF)")]
  subgraph S["Cuenta de seguridad"]
    AG["Config<br/>Aggregator"]
    SH["<b>Security Hub CSPM</b><br/>home Region, agregación"]:::key
    EB["<b>EventBridge</b> (bus central)<br/>reglas por severidad y tipo"]:::key
    AT["Athena sobre<br/>Log Archive"]
    DE["Detective<br/>(misma cuenta<br/>admin)"]
    R1["CRITICAL: SNS, PagerDuty,<br/>Amazon Q en chat"]
    R2["Conocido:<br/>SSM Automation<br/>cross-account"]
    R3["Todo: SQS y ticket"]
  end
  CT --> LA --> AT
  CT --> SL
  CF --> AG
  GD -->|"delegated admin"| SH --> EB
  GD --> DE
  EV -->|"PutEvents"| EB
  EB --> R1
  EB --> R2
  EB --> R3
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

**Bus central de EventBridge**: la resource policy permite `events:PutEvents` a la organización, y cada cuenta tiene una regla cuyo target es ese bus (con un role).

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowOrg",
    "Effect": "Allow",
    "Principal": "*",
    "Action": "events:PutEvents",
    "Resource": "arn:aws:events:us-east-1:111122223333:event-bus/security",
    "Condition": { "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" } }
  }]
}
```

Decisiones de diseño:

- **Delegated administrator, no management account**: mínimo privilegio y los SCP sí aplican.
- **Log Archive separada de Security**: quien investiga no puede borrar evidencia.
- **Despliegue de reglas por cuenta** con StackSets service-managed y auto-deployment, para que las cuentas nuevas queden cubiertas.
- **DLQ** en los targets de EventBridge y Lambda: una alerta perdida es un fallo silencioso.
- **SNS cifrado con CMK**: la key policy debe permitir a `events.amazonaws.com` (o a CloudWatch) `kms:Decrypt` y `kms:GenerateDataKey*`. Con `alias/aws/sns` no se puede editar la política y los mensajes no llegan. Fallo clásico.
- **Agrupar por severidad**: si todo avisa, nadie mira.

## 15. Tablas de decisión

| Si el escenario dice... | Elige | Por qué no la otra |
|---|---|---|
| Registrar API de todas las cuentas, presentes y futuras, sin que se pueda parar | Organization trail + SCP | StackSets de trails: los admins locales pueden borrarlos |
| Probar que los logs no se alteraron | Integrity validation | Object Lock previene, pero no es la prueba criptográfica de CloudTrail |
| Impedir que se borren los logs durante 7 años | Object Lock compliance | Versioning solo no lo impide |
| Quién descargó un objeto | S3 data events | Management events no incluyen `GetObject` |
| Aviso inmediato cuando se crea una access key | EventBridge en us-east-1 | Metric filter: más lento; otra Región: no llega |
| Aviso si hay más de N AccessDenied en 5 minutos | Metric filter + alarma | EventBridge no cuenta |
| Amenazas sin agentes ni gestionar logs | GuardDuty | Athena sobre flow logs: hay que construirlo |
| Vulnerabilidades en imágenes, también las nuevas tras el push | Inspector / ECR enhanced | ECR basic no es continuo |
| Bloquear la imagen antes de publicarla | Inspector en CI con Scan API | El escaneo de ECR ocurre después del push |
| Investigar la causa raíz de un finding | Detective | GuardDuty solo da el finding |
| Enviar logs normalizados a un SIEM externo | Security Lake con data access | Security Hub solo tiene findings |
| Demostrar cumplimiento con PCI | Security Hub CSPM o conformance pack | Trusted Advisor no cubre estándares |
| Cambios en stacks fuera de IaC, de forma continua | Config `cloudformation-stack-drift-detection-check` | Drift manual no es continuo |
| Inspeccionar contenido de paquetes | Traffic Mirroring o Network Firewall | Flow logs no tienen payload |

## 16. Trampas típicas

- **GuardDuty o Security Hub "bloquean" o "corrigen"**: no sin automatización.
- **"Habilita VPC Flow Logs para que GuardDuty funcione"**: innecesario.
- **Event history como archivo**: 90 días, solo management events.
- **Integrity validation evita el borrado**: no, lo detecta.
- **Terminar la instancia comprometida** como primer paso: destruye evidencia.
- **Cambiar la trust policy** para cortar una sesión robada: no la corta.
- **Regla de EventBridge para IAM fuera de us-east-1**: no se dispara.
- **EventBridge y `Describe*`**: no llegan por defecto.
- **Config aggregator para desplegar reglas**: solo lee.
- **Macie en RDS** o **Inspector para malware**: ninguno de los dos.
- **Añadir un campo a un flow log**: hay que recrearlo.
- **Confundir Audit Manager con Artifact**.

## 17. Troubleshooting

| Síntoma | Causa | Solución |
|---|---|---|
| CloudTrail no entrega en el bucket | Bucket policy sin el prefijo o `aws:SourceArn` erróneo; key policy | Corregir; `aws cloudtrail get-trail-status` muestra el último error |
| Cuentas miembro sin logs en un trail de organización | Trusted access deshabilitado o falta la ruta `AWSLogs/o-.../` | Habilitar y corregir la política |
| Regla de EventBridge no salta | Región, evento read-only, sin trail, patrón mal escrito | Probar con `test-event-pattern`; métricas `MatchedEvents` y `FailedInvocations` |
| Regla coincide pero no llega el SNS | Topic policy o CMK sin permiso para `events.amazonaws.com` | Corregir política y key policy |
| Regla de Config en `No results` | El recorder no graba ese tipo o está parado | Revisar recorder y role |
| Remediación automática falla | `AutomationAssumeRole` sin permisos o sin confiar en `ssm.amazonaws.com` | Revisar la ejecución en SSM Automation |
| Inspector: instancia sin escanear | No está gestionada por SSM | Role con `AmazonSSMManagedInstanceCore`, red a SSM, o modo hybrid |
| GuardDuty no ve consultas DNS | DNS propio en lugar del Resolver de Amazon | Reenviar a través del Resolver |
| Flow logs vacíos en CloudWatch | IAM role sin permisos o trust a `vpc-flow-logs.amazonaws.com` | Corregir el role y recrear |
| Flow logs muestran siempre la IP del NAT | Faltan `pkt-srcaddr`/`pkt-dstaddr` | Recrear con formato custom |
| Findings repetidos llegan tarde | Frecuencia de 6 horas | Bajar a 15 minutos en la cuenta administradora |
| Avisos duplicados de Security Hub | Regla sin `detail-type` | Filtrar `Imported` o `Findings Imported V2` |

## 18. Laboratorio opcional

Coste: GuardDuty tiene prueba de 30 días por cuenta y Región; después cobra por volumen. El segundo trail de management events y los data events cobran por evento. Usa una cuenta de pruebas.

```bash
# 1. GuardDuty y un finding de muestra
DET=$(aws guardduty create-detector --enable --finding-publishing-frequency FIFTEEN_MINUTES \
      --query DetectorId --output text)
TOPIC=$(aws sns create-topic --name sec-lab --query TopicArn --output text)
aws sns subscribe --topic-arn $TOPIC --protocol email --notification-endpoint tu-correo@example.com

# 2. Regla para severidad alta
aws events put-rule --name gd-high --event-pattern \
 '{"source":["aws.guardduty"],"detail-type":["GuardDuty Finding"],"detail":{"severity":[{"numeric":[">=",7]}]}}'
aws sns set-topic-attributes --topic-arn $TOPIC --attribute-name Policy --attribute-value \
 "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"events.amazonaws.com\"},\"Action\":\"sns:Publish\",\"Resource\":\"$TOPIC\"}]}"
aws events put-targets --rule gd-high --targets Id=1,Arn=$TOPIC

# 3. Generar el finding de muestra
aws guardduty create-sample-findings --detector-id $DET \
  --finding-types "UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.OutsideAWS"
```

Observa el JSON recibido: localiza `severity`, `resource.accessKeyDetails` y `service.action`. Luego activa la regla de Config `s3-bucket-level-public-access-prohibited` (Config cobra por configuration item y evaluación), abre un bucket **vacío** de prueba y mira el cambio de cumplimiento.

Limpieza:

```bash
aws events remove-targets --rule gd-high --ids 1 && aws events delete-rule --name gd-high
aws sns delete-topic --topic-arn $TOPIC
aws guardduty delete-detector --detector-id $DET
```

No borres el detector si la cuenta ya usaba GuardDuty: perderías sus findings.

## 19. Repaso rápido

- CloudTrail por defecto: solo management events; event history 90 días.
- Organization trail: cubre cuentas nuevas, los miembros no lo modifican, `aws:SourceArn` con la management account.
- Integrity validation: digest cada hora, SHA-256 y firma RSA, `validate-logs`; detecta, no previene.
- CloudTrail Lake: cerrado a clientes nuevos desde el 31 de mayo de 2026. Audit Manager: desde el 30 de abril de 2026.
- Inspector Classic: terminado el 20 de mayo de 2026.
- EventBridge para un evento; metric filter para un conteo. IAM en us-east-1.
- Flow logs: metadatos, inmutables tras crear, `pkt-*` para la IP real, 10 minutos por defecto y 1 en Nitro.
- `ACCEPT` de entrada y `REJECT` de salida = NACL.
- GuardDuty: CloudTrail, flow logs y DNS sin configurar nada; findings 90 días; repeticiones cada 6 horas; suprimidos no salen.
- Extended Threat Detection: por defecto, sin coste, ventana de 24 horas.
- Inspector: SSM Agent continuo o agentless cada 24 horas; ECR enhanced continuo; SBOM CycloneDX/SPDX.
- Detective: hasta un año, investiga. Security Lake: OCSF y Parquet, subscribers de datos o consulta.
- Security Hub CSPM: ASFF, automation rules cambian campos, EventBridge actúa.
- Key expuesta: desactivar, cortar sesiones, investigar todas las Regiones.
- Instancia comprometida: evidencia, detach del ASG, aislar, revocar sesiones, reconstruir.
- Cambiar el security group no corta conexiones rastreadas.

## 20. Fuentes

- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-management-events-with-cloudtrail.html
- https://repost.aws/knowledge-center/cloudtrail-data-management-events
- https://aws.amazon.com/blogs/mt/announcing-aws-cloudtrail-event-aggregation-and-insights-for-data-events/
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-create-and-update-an-organizational-trail-by-using-the-aws-cli.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-an-organizational-trail-prepare.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/create-kms-key-policy-for-cloudtrail.html
- https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-lake-service-availability-change.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-service-event-cloudtrail-management.html
- https://aws.amazon.com/blogs/security/how-to-receive-notifications-when-your-aws-accounts-root-access-keys-are-used/
- https://repost.aws/knowledge-center/cloudwatch-monitor-cloudtrail-events
- https://docs.aws.amazon.com/config/latest/developerguide/conformance-pack-organization-apis.html
- https://docs.aws.amazon.com/config/latest/developerguide/s3-bucket-level-public-access-prohibited.html
- https://aws.amazon.com/blogs/mt/implementing-an-alarm-to-automatically-detect-drift-in-aws-cloudformation-stacks/
- https://docs.aws.amazon.com/vpc/latest/userguide/flow-log-records.html
- https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs-limitations.html
- https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs-records-examples.html
- https://docs.aws.amazon.com/athena/latest/ug/vpc-flow-logs-partition-projection.html
- https://aws.amazon.com/blogs/security/navigating-amazon-guardduty-protection-plans-and-extended-threat-detection/
- https://docs.aws.amazon.com/guardduty/latest/ug/guardduty-extended-threat-detection.html
- https://docs.aws.amazon.com/guardduty/latest/ug/findings_suppression-rule.html
- https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_exportfindings.html
- https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_findings_eventbridge.html
- https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_organizations.html
- https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_finding-types-iam.html
- https://docs.aws.amazon.com/guardduty/latest/ug/compromised-creds.html
- https://docs.aws.amazon.com/guardduty/latest/ug/compromised-ec2.html
- https://aws.amazon.com/inspector/faqs/
- https://docs.aws.amazon.com/inspector/latest/user/scanning-ec2.html
- https://docs.aws.amazon.com/inspector/latest/user/scanning-cicd.html
- https://docs.aws.amazon.com/managedservices/latest/userguide/inspector.html
- https://docs.aws.amazon.com/detective/latest/userguide/detective-source-data-about.html
- https://docs.aws.amazon.com/detective/latest/userguide/detective-recommendations.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-cwe-integration-types.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-v2-cwe-event-types.html
- https://docs.aws.amazon.com/security-lake/latest/userguide/internal-sources.html
- https://docs.aws.amazon.com/security-lake/latest/userguide/subscriber-management.html
- https://docs.aws.amazon.com/audit-manager/latest/userguide/audit-manager-availability-change.html
- https://aws.amazon.com/premiumsupport/faqs/
- https://docs.aws.amazon.com/awssupport/latest/APIReference/API_DescribeTrustedAdvisorChecks.html
- https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCompromisedKeyQuarantineV3.html
- https://aws.amazon.com/blogs/security/what-to-do-when-you-suspect-a-security-event-in-your-aws-account/
- https://docs.aws.amazon.com/general/latest/gr/full_shutdown_services.html
