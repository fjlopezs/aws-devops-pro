# Cambios de configuración y remediación automática (task 5.2)

## 1. Qué cubre del exam guide y por qué importa

**Domain 5: Incident and Event Response (14%)**. Task statement 5.2: implementar cambios de configuración en respuesta a eventos.

- Conocimientos: gestión de flotas (AWS Systems Manager, Amazon EC2 Auto Scaling) y gestión de configuración (AWS Config).
- Skills: aplicar cambios de configuración a los sistemas, modificar la infraestructura en respuesta a eventos o incidentes y remediar un estado no deseado.

Casi todas las preguntas siguen el esquema **detectar, decidir, actuar, verificar**, y piden la opción con menos trabajo operativo que cumpla las restricciones:

| Detectar | Decidir / enrutar | Actuar | Verificar |
|---|---|---|---|
| AWS Config (estado) | Remediation action | SSM Automation | Config reevalúa |
| CloudTrail (llamada) | EventBridge rule | Lambda / Automation | Evento, métrica |
| CloudWatch (métrica) | Alarm action | EC2, ASG, Lambda, OpsItem | Alarma en OK |
| Health / GuardDuty | EventBridge rule | Step Functions, Automation | OpsItem cerrado |
| State Manager (horario) | Association | Command / Automation | Association compliance |

```mermaid
flowchart LR
  A["Detectar"] --> B["Decidir /<br/>enrutar"] --> C["Actuar"] --> D["Verificar"]
  D -.->|"si no se corrigió"| B
```

Primera decisión de cualquier escenario: **¿evento o estado?**

- Si hay que reaccionar **a una acción** en segundos o saber quién la hizo: EventBridge sobre CloudTrail.
- Si hay que garantizar que **todos los recursos, también los que ya existían,** cumplen: AWS Config.
- Si hay que **impedir** la acción: SCP, IAM, CloudFormation Hooks o Block Public Access. Ni Config ni EventBridge previenen.

## 2. AWS Config a fondo

### 2.1 Componentes

| Componente | Qué es | Detalle de examen |
|---|---|---|
| **Configuration recorder** | Registra cambios de los tipos de recurso elegidos | Uno gestionado por el cliente por cuenta y Region. Si está parado, las reglas dan resultados obsoletos |
| **Configuration item (CI)** | Foto de un recurso: atributos, relaciones, tags y eventos | Base de la línea de tiempo |
| **Delivery channel** | Entrega a S3 (obligatorio) y a SNS (opcional) | La bucket policy debe permitir `config.amazonaws.com`, también si es de otra cuenta |
| **Rule** | Evalúa el cumplimiento | `COMPLIANT`, `NON_COMPLIANT`, `NOT_APPLICABLE`, `ERROR` |
| **Remediation configuration** | Asocia una regla con un documento de SSM Automation | Manual o automática |
| **Conformance pack** | Paquete de reglas y remediaciones | Desplegable en toda la organización |
| **Aggregator** | Vista de varias cuentas y Regions | **Solo lectura** |

Config es **regional**. Los recursos globales de IAM se registran en una sola Region para evitar duplicados y coste.

Modos de grabación: **continuous** (cada cambio) y **daily** (un CI al día si hubo cambios). Daily es más barato, pero no sirve para remediar rápido. AWS Firewall Manager exige continuous.

El recorder usa la service-linked role `AWSServiceRoleForConfig` o un role propio.

```bash
aws configservice put-configuration-recorder \
  --configuration-recorder name=default,roleARN=arn:aws:iam::111122223333:role/aws-service-role/config.amazonaws.com/AWSServiceRoleForConfig \
  --recording-group allSupported=true,includeGlobalResourceTypes=false
aws configservice put-delivery-channel \
  --delivery-channel '{"name":"default","s3BucketName":"config-111122223333","configSnapshotDeliveryProperties":{"deliveryFrequency":"TwentyFour_Hours"}}'
aws configservice start-configuration-recorder --configuration-recorder-name default
```

El orden importa: no puedes arrancar el recorder sin delivery channel.

### 2.2 Tipos de regla

| Tipo | `Owner` | Cuándo |
|---|---|---|
| Managed | `AWS` | Siempre que exista una. Menor esfuerzo |
| Custom con Guard | `CUSTOM_POLICY` | Comprobar propiedades del CI sin escribir ni mantener una Lambda |
| Custom con Lambda | `CUSTOM_LAMBDA` | Lógica compleja, llamadas a otras API, datos externos |

**Trigger types**: por cambio de configuración, periódico (1, 3, 6, 12 o 24 horas) o ambos. El de cambio se acota por tipo de recurso, por ID o por tag.

**Evaluation modes**:

- **Detective**: evalúa recursos ya desplegados.
- **Proactive**: evalúa las propiedades de un recurso **antes** de crearlo, por ejemplo desde un pipeline con `StartResourceEvaluation`. No bloquea por sí misma ni remedia: tu pipeline debe leer el resultado y decidir. Solo una parte de las reglas y tipos lo admite.

Reglas gestionadas que conviene reconocer:

| Regla | Identificador | Qué comprueba |
|---|---|---|
| `restricted-ssh` | `INCOMING_SSH_DISABLED` | SG sin SSH abierto al mundo |
| `restricted-common-ports` | `RESTRICTED_INCOMING_TRAFFIC` | Otros puertos |
| `s3-bucket-public-read-prohibited` | `S3_BUCKET_PUBLIC_READ_PROHIBITED` | Lectura pública |
| `s3-bucket-level-public-access-prohibited` | `S3_BUCKET_LEVEL_PUBLIC_ACCESS_PROHIBITED` | Block Public Access del bucket |
| `required-tags` | `REQUIRED_TAGS` | Hasta 6 tags obligatorios |
| `encrypted-volumes` | `ENCRYPTED_VOLUMES` | EBS **adjuntos** cifrados |
| `ec2-ebs-encryption-by-default` | `EC2_EBS_ENCRYPTION_BY_DEFAULT` | Ajuste de la cuenta y Region |
| `cloudtrail-enabled` | `CLOUD_TRAIL_ENABLED` | Hay trail (periódica) |
| `access-keys-rotated` | `ACCESS_KEYS_ROTATED` | Edad de las claves (periódica) |
| `approved-amis-by-id`, `approved-amis-by-tag` | `APPROVED_AMIS_BY_ID`, `APPROVED_AMIS_BY_TAG` | AMI permitidas |
| `ec2-managedinstance-association-compliance-status-check` | `EC2_MANAGEDINSTANCE_ASSOCIATION_COMPLIANCE_STATUS_CHECK` | State Manager |
| `cloudformation-stack-drift-detection-check` | `CLOUDFORMATION_STACK_DRIFT_DETECTION_CHECK` | Drift de stacks |

### 2.3 Regla propia con Guard

```yaml
ImdsV2Rule:
  Type: AWS::Config::ConfigRule
  Properties:
    ConfigRuleName: ec2-imdsv2-guard
    Scope:
      ComplianceResourceTypes: ["AWS::EC2::Instance"]
    Source:
      Owner: CUSTOM_POLICY
      SourceDetails:
        - EventSource: aws.config
          MessageType: ConfigurationItemChangeNotification
      CustomPolicyDetails:
        PolicyRuntime: guard-2.x.x
        EnableDebugLogDelivery: false
        PolicyText: |
          rule imdsv2_required when resourceType == "AWS::EC2::Instance" {
            configuration.metadataOptions.httpTokens == "required"
          }
```

Guard aquí evalúa el **configuration item**, no una plantilla de CloudFormation: las rutas empiezan por `configuration.` y usan los nombres del CI.

### 2.4 Regla propia con Lambda

```python
import json, boto3

config = boto3.client("config")

def handler(event, context):
    invoking = json.loads(event["invokingEvent"])
    item = invoking.get("configurationItem")
    if item is None:                       # p. ej. notificación de CI sobredimensionado
        return

    if event.get("eventLeftScope") or item["configurationItemStatus"] in (
        "ResourceDeleted", "ResourceDeletedNotRecorded"):
        compliance = "NOT_APPLICABLE"
    else:
        monitoring = (item["configuration"].get("monitoring") or {}).get("state")
        compliance = "COMPLIANT" if monitoring == "enabled" else "NON_COMPLIANT"

    config.put_evaluations(
        Evaluations=[{
            "ComplianceResourceType": item["resourceType"],
            "ComplianceResourceId": item["resourceId"],
            "ComplianceType": compliance,
            "OrderingTimestamp": item["configurationItemCaptureTime"],
        }],
        ResultToken=event["resultToken"],
    )
```

Hacen falta dos permisos: una resource-based policy en la función para `config.amazonaws.com`, y `config:PutEvaluations` en el execution role.

### 2.5 Remediación

Una acción de remediación ejecuta un documento de **SSM Automation**. No puede invocar una Lambda directamente, pero el runbook sí puede (`aws:invokeLambdaFunction`).

| Propiedad | Valor |
|---|---|
| `Automatic` | `false` (manual) o `true` |
| `MaximumAutomaticAttempts` | 1 a 25; por defecto 5 |
| `RetryAttemptSeconds` | Por defecto 60 |
| `Parameters` | `StaticValue` o `ResourceValue: RESOURCE_ID`, que inyecta el ID del recurso |
| `ExecutionControls.SsmControls` | `ConcurrentExecutionRatePercentage` y `ErrorPercentage` |

Si se agotan los intentos, Config marca el recurso con una *remediation exception* y deja de intentarlo.

**Roles.** La remediación automática exige `AutomationAssumeRole`: un role con trust a `ssm.amazonaws.com` y permisos para las API del runbook. Quien configura la remediación necesita `iam:PassRole` sobre ese role. Es la causa más común de "la regla marca NON_COMPLIANT pero no se corrige nada".

```yaml
RestrictedSshRule:
  Type: AWS::Config::ConfigRule
  Properties:
    ConfigRuleName: restricted-ssh
    Scope:
      ComplianceResourceTypes: ["AWS::EC2::SecurityGroup"]
    Source:
      Owner: AWS
      SourceIdentifier: INCOMING_SSH_DISABLED

RemediationRole:
  Type: AWS::IAM::Role
  Properties:
    AssumeRolePolicyDocument:
      Version: "2012-10-17"
      Statement:
        - Effect: Allow
          Principal: { Service: ssm.amazonaws.com }
          Action: sts:AssumeRole
          Condition:
            StringEquals: { "aws:SourceAccount": !Ref "AWS::AccountId" }
    Policies:
      - PolicyName: close-ssh
        PolicyDocument:
          Version: "2012-10-17"
          Statement:
            - Effect: Allow
              Action:
                - ec2:DescribeSecurityGroups
                - ec2:RevokeSecurityGroupIngress
              Resource: "*"

RestrictedSshRemediation:
  Type: AWS::Config::RemediationConfiguration
  Properties:
    ConfigRuleName: !Ref RestrictedSshRule
    TargetType: SSM_DOCUMENT
    TargetId: AWS-DisablePublicAccessForSecurityGroup
    Automatic: true
    MaximumAutomaticAttempts: 5
    RetryAttemptSeconds: 60
    ExecutionControls:
      SsmControls:
        ConcurrentExecutionRatePercentage: 10
        ErrorPercentage: 10
    Parameters:
      GroupId:
        ResourceValue: { Value: RESOURCE_ID }
      AutomationAssumeRole:
        StaticValue: { Values: [!GetAtt RemediationRole.Arn] }
```

Limitaciones:

- La remediación llega tras la evaluación: hay una ventana de exposición. Si el requisito es de segundos, combina Config con EventBridge.
- Config trabaja con la última foto. Puede actuar sobre un recurso que alguien ya corrigió, así que el runbook debe ser idempotente.
- No se puede asociar remediación a reglas creadas por otros servicios (*service-linked rules*, como las de Security Hub).
- Una remediación que cambia un recurso de CloudFormation o Terraform crea **drift**. Corrige también el código, o el siguiente despliegue reabre el problema.

Diagnóstico:

```bash
aws configservice describe-remediation-execution-status --config-rule-name restricted-ssh
aws ssm get-automation-execution --automation-execution-id EXAMPLE-execution-id
aws configservice start-config-rules-evaluation --config-rule-names restricted-ssh
```

### 2.6 Conformance packs

Un pack es una plantilla YAML con reglas y remediaciones que se despliega y se borra como una unidad. Sus reglas no se editan por separado. AWS publica plantillas de ejemplo (CIS, PCI DSS, HIPAA, etc.). Ofrece *compliance score*.

```yaml
Parameters:
  RemediationRoleArn:
    Type: String
Resources:
  S3PublicAccess:
    Type: AWS::Config::ConfigRule
    Properties:
      ConfigRuleName: s3-bucket-level-bpa
      Source:
        Owner: AWS
        SourceIdentifier: S3_BUCKET_LEVEL_PUBLIC_ACCESS_PROHIBITED
  S3PublicAccessFix:
    Type: AWS::Config::RemediationConfiguration
    Properties:
      ConfigRuleName: s3-bucket-level-bpa
      TargetType: SSM_DOCUMENT
      TargetId: AWSConfigRemediation-ConfigureS3BucketPublicAccessBlock
      Automatic: true
      MaximumAutomaticAttempts: 3
      RetryAttemptSeconds: 60
      Parameters:
        BucketName:
          ResourceValue: { Value: RESOURCE_ID }
        AutomationAssumeRole:
          StaticValue:
            Values: [{ Ref: RemediationRoleArn }]
```

Para la organización:

```bash
aws configservice put-organization-conformance-pack \
  --organization-conformance-pack-name baseline \
  --template-s3-uri s3://awsconfigconforms-baseline-111122223333/pack.yaml \
  --delivery-s3-bucket awsconfigconforms-baseline-111122223333 \
  --excluded-accounts 444455556666
```

El role de remediación debe existir en **cada** cuenta miembro: se despliega antes con StackSets, con el mismo nombre en todas.

### 2.7 Multi-cuenta

| Necesidad | Solución |
|---|---|
| Activar el recorder en todas las cuentas y Regions | Systems Manager Quick Setup, StackSets o Control Tower |
| Desplegar reglas en la organización | `PutOrganizationConfigRule` u organization conformance pack |
| No usar la management account | Delegated administrator para `config-multiaccountsetup.amazonaws.com` |
| Ver el cumplimiento agregado | Aggregator; con la organización como fuente no hace falta autorización por cuenta. Administrador delegado para `config.amazonaws.com` |
| Consultar con SQL | Advanced queries, también sobre el aggregator |

Las **organization rules no admiten una acción de remediación asociada**. Para remediar en toda la organización usa un organization conformance pack, que sí incluye remediaciones, o despliega con StackSets una regla de EventBridge sobre `Config Rules Compliance Change` que lance Automation en cada cuenta.

Las reglas de organización **no activan el recorder** en los miembros: si falta, el despliegue falla en esas cuentas. Las cuentas miembro no pueden modificar ni borrar las reglas desplegadas por la organización.

Límites: 1.000 reglas por Region y cuenta, 50 conformance packs por cuenta, 130 reglas por pack y 50 aggregators.

### 2.8 Eventos de Config

Config emite a EventBridge cuando cambia el cumplimiento:

```json
{
  "source": ["aws.config"],
  "detail-type": ["Config Rules Compliance Change"],
  "detail": {
    "messageType": ["ComplianceChangeNotification"],
    "configRuleName": ["restricted-ssh"],
    "newEvaluationResult": { "complianceType": ["NON_COMPLIANT"] }
  }
}
```

Se usa para notificar solo una regla concreta (el SNS del delivery channel envía **todo**) o para lanzar algo que no sea un runbook.

## 3. Mecanismos de acción

### 3.1 EventBridge a Automation, Run Command o Lambda

| Acción | Elige | Motivo |
|---|---|---|
| Llamadas a API de AWS en varios pasos, con aprobación o ramas | **SSM Automation** | Sin servidor, auditable, runbooks hechos |
| Comando **dentro** del sistema operativo | **Run Command** | Usa el SSM Agent |
| Lógica propia corta | **Lambda** | Flexible, hasta 15 minutos |
| Proceso con estado, varios servicios y compensación | **Step Functions** | Orquestación |
| Crear un registro para operadores | **OpsItem** | Seguimiento |

Regla que ejecuta un runbook con parámetros del evento:

```yaml
RetirementRule:
  Type: AWS::Events::Rule
  Properties:
    EventPattern:
      source: [aws.health]
      detail-type: ["AWS Health Event"]
      detail:
        service: [EC2]
        eventTypeCode: [AWS_EC2_PERSISTENT_INSTANCE_RETIREMENT_SCHEDULED]
    Targets:
      - Id: restart
        Arn: !Sub "arn:${AWS::Partition}:ssm:${AWS::Region}:${AWS::AccountId}:automation-definition/AWS-RestartEC2Instance:$DEFAULT"
        RoleArn: !GetAtt EventsToSsmRole.Arn
        InputTransformer:
          InputPathsMap: { instances: "$.resources" }
          InputTemplate: '{"InstanceId": <instances>}'
```

El role `EventsToSsmRole` confía en `events.amazonaws.com` y necesita `ssm:StartAutomationExecution` (y `iam:PassRole` si pasa un `AutomationAssumeRole`).

Run Command a instancias por tag:

```yaml
Targets:
  - Id: restart-agent
    Arn: !Sub "arn:${AWS::Partition}:ssm:${AWS::Region}::document/AWS-RunShellScript"
    RoleArn: !GetAtt EventsToSsmRole.Arn
    Input: '{"commands":["systemctl restart myapp"]}'
    RunCommandParameters:
      RunCommandTargets:
        - Key: "tag:App"
          Values: ["myapp"]
```

### 3.2 Runbooks de Automation

Acciones que más aparecen: `aws:executeAwsApi`, `aws:assertAwsResourceProperty`, `aws:waitForAwsResourceProperty`, `aws:executeScript` (Python o PowerShell), `aws:runCommand`, `aws:invokeLambdaFunction`, `aws:approve`, `aws:branch`, `aws:sleep`, `aws:changeInstanceState`.

Control de flujo: `onFailure: Abort | Continue | step:nombre`, `isCritical`, `nextStep`, `isEnd`.

**Permisos.** Sin `assumeRole`, el runbook corre con los permisos de quien lo lanza. Con él, usa los del role: así un operador con permisos mínimos ejecuta acciones privilegiadas y acotadas (*delegated administration*).

**Multi-cuenta.** Desde una cuenta central con `TargetLocations`: `AWS-SystemsManager-AutomationAdministrationRole` en la central y `AWS-SystemsManager-AutomationExecutionRole` en cada destino, desplegados con StackSets.

```bash
aws ssm start-automation-execution \
  --document-name AWS-DisablePublicAccessForSecurityGroup \
  --parameters '{"GroupId":["sg-0123456789abcdef0"],"AutomationAssumeRole":["arn:aws:iam::111122223333:role/remediation"]}'
```

### 3.3 State Manager

Mantiene un estado deseado de forma **recurrente**. Una *association* une un documento (Command o Automation), unos targets (tags, resource groups, IDs o todas) y un schedule.

- Se ejecuta al crearla, salvo que marques `ApplyOnlyAtCronInterval`, y luego según `rate` o `cron`. Intervalo mínimo: 30 minutos.
- Se aplica a los nodos nuevos que cumplen el target al registrarse. Por eso resuelve "las instancias que lance el ASG deben tener el agente X".
- Controles: `MaxConcurrency`, `MaxErrors`, `ComplianceSeverity`.
- Resultado en Systems Manager Compliance.

```yaml
CloudWatchAgentAssociation:
  Type: AWS::SSM::Association
  Properties:
    Name: AWS-ConfigureAWSPackage
    Targets:
      - Key: tag:Environment
        Values: [production]
    Parameters:
      action: [Install]
      name: [AmazonCloudWatchAgent]
    ScheduleExpression: rate(1 day)
    MaxConcurrency: "10%"
    MaxErrors: "5%"
    ComplianceSeverity: HIGH
```

Comparación: **Run Command** es una ejecución puntual, **State Manager** corrige la deriva dentro del sistema operativo, **Config** evalúa la configuración de recursos de AWS y **Patch Manager** aplica parches con baselines.

### 3.4 Alarmas de CloudWatch a acciones

| Acción | Uso | Notas |
|---|---|---|
| EC2 **recover** | `StatusCheckFailed_System` | Mueve a otro host y conserva ID, IP privada, EIP y EBS |
| EC2 **reboot** | `StatusCheckFailed_Instance` | Fallo del sistema operativo |
| EC2 **stop/terminate** | Instancias ociosas | Terminate no es apropiado para algo con estado |
| Auto Scaling policy | Capacidad | |
| **Lambda** | Lógica propia | Directa, con resource policy para `lambda.alarms.cloudwatch.amazonaws.com` |
| **SNS** | Avisos | |
| **OpsItem** en OpsCenter | Registro de operaciones | Severidad y categoría en el ARN |

```bash
aws cloudwatch put-metric-alarm --alarm-name recover-i-0abc \
  --namespace AWS/EC2 --metric-name StatusCheckFailed_System \
  --dimensions Name=InstanceId,Value=i-0123456789abcdef0 \
  --statistic Maximum --period 60 --evaluation-periods 2 --threshold 1 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --alarm-actions arn:aws:automate:us-east-1:ec2:recover
```

EC2 también trae **simplified automatic recovery** activada por defecto en tipos compatibles, sin alarma. Para una sola instancia sin estado, un ASG con min, max y desired en 1 es otra forma de autorreparación, aunque sustituye la instancia en lugar de recuperarla.

Para lanzar un runbook desde una alarma: regla de EventBridge con `source: aws.cloudwatch` y `detail-type: CloudWatch Alarm State Change`.

```json
{
  "source": ["aws.cloudwatch"],
  "detail-type": ["CloudWatch Alarm State Change"],
  "detail": {
    "alarmName": [{ "prefix": "prod-disk-" }],
    "state": { "value": ["ALARM"] }
  }
}
```

## 4. Patrones de auto-remediación completos

### 4.1 Security group abierto al mundo

**Con Config** (cubre lo existente): la plantilla de la sección 2.5.

**Con EventBridge** (segundos, y sabe quién): regla sobre `AuthorizeSecurityGroupIngress` y `ModifySecurityGroupRules` y una Lambda:

```python
import boto3

ec2 = boto3.client("ec2")
ADMIN_PORTS = (22, 3389)

def exposes_admin_port(rule):
    if rule["IsEgress"]:
        return False
    if rule.get("CidrIpv4") != "0.0.0.0/0" and rule.get("CidrIpv6") != "::/0":
        return False
    if rule["IpProtocol"] == "-1":            # todo el tráfico
        return True
    if rule["IpProtocol"] != "tcp":
        return False
    return any(rule["FromPort"] <= p <= rule["ToPort"] for p in ADMIN_PORTS)

def group_ids(detail):
    params = detail.get("requestParameters") or {}
    if "groupId" in params:
        return [params["groupId"]]
    nested = params.get("ModifySecurityGroupRulesRequest", {})
    return [nested["GroupId"]] if "GroupId" in nested else []

def handler(event, context):
    for gid in group_ids(event["detail"]):
        # Se lee el estado real: es idempotente y no depende del formato del evento
        pages = ec2.get_paginator("describe_security_group_rules").paginate(
            Filters=[{"Name": "group-id", "Values": [gid]}])
        bad = [r["SecurityGroupRuleId"] for p in pages
               for r in p["SecurityGroupRules"] if exposes_admin_port(r)]
        if bad:
            ec2.revoke_security_group_ingress(GroupId=gid, SecurityGroupRuleIds=bad)
            print({"group": gid, "revoked": bad, "actor": event["detail"]["userIdentity"].get("arn")})
```

La forma exacta de `requestParameters` en `ModifySecurityGroupRules` conviene comprobarla con un evento real (sin verificar).

No hay bucle, porque la Lambda genera `RevokeSecurityGroupIngress` y la regla no lo escucha.

**Prevención**: SCP, Firewall Manager (security group policies con auto-remediación en toda la organización) o VPC Block Public Access.

### 4.2 Bucket S3 público

Orden de preferencia:

1. **Prevenir**: Block Public Access a nivel de cuenta y SCP que deniegue `s3:PutAccountPublicAccessBlock`.
2. **Detectar y corregir**: `s3-bucket-level-public-access-prohibited` con `AWSConfigRemediation-ConfigureS3BucketPublicAccessBlock` (sección 2.6).
3. **Detectar acceso externo**, no solo público: IAM Access Analyzer.

Permisos del role: `s3:GetBucketPublicAccessBlock` y `s3:PutBucketPublicAccessBlock`. Prevé excepciones para buckets públicos a propósito, por ejemplo acotando la regla por tag.

### 4.3 Tags obligatorios

- **Prevenir**: SCP con `aws:RequestTag/CostCenter` nulo como condición de Deny para acciones de creación que admiten tags. Las **tag policies** clásicas normalizan claves y valores, pero no obligan a poner el tag. Desde finales de 2025 admiten `report_required_tag_for`, con el que CloudFormation, Terraform o Pulumi pueden validar que el tag exista **si se configura esa validación en la herramienta de IaC**. Para bloquear cualquier vía, también consola y CLI, sigue haciendo falta la SCP.
- **Detectar**: `required-tags`.
- **Corregir**: un runbook propio. AWS ofrece un runbook para tags (`AWS-SetRequiredTags`, sin verificar en la documentación consultada).

```yaml
schemaVersion: "0.3"
description: Añade un tag por defecto a una instancia EC2
assumeRole: "{{ AutomationAssumeRole }}"
parameters:
  InstanceId: { type: String }
  AutomationAssumeRole: { type: String }
mainSteps:
  - name: AddTag
    action: aws:executeAwsApi
    inputs:
      Service: ec2
      Api: CreateTags
      Resources: ["{{ InstanceId }}"]
      Tags:
        - Key: CostCenter
          Value: UNASSIGNED
  - name: Verify
    action: aws:assertAwsResourceProperty
    inputs:
      Service: ec2
      Api: DescribeTags
      Filters:
        - Name: resource-id
          Values: ["{{ InstanceId }}"]
        - Name: key
          Values: [CostCenter]
      PropertySelector: "$.Tags[0].Value"
      DesiredValues: [UNASSIGNED]
    isEnd: true
```

Un valor de relleno deja la regla en verde sin resolver el dueño real. Mejor derivarlo del creador (`userIdentity` de CloudTrail) o abrir un OpsItem.

### 4.4 Volumen EBS sin cifrar

Un volumen **no se cifra en el sitio**. Pasos:

```text
1. create-snapshot del volumen
2. copy-snapshot --encrypted --kms-key-id ...
3. create-volume desde la copia, en la misma AZ
4. parar la instancia, detach del viejo, attach del nuevo con el mismo device name
5. arrancar, verificar y retirar el viejo tras un periodo de gracia
```

Exige parada, así que **no** es buena candidata a remediación automática en producción: usa remediación manual o `aws:approve`. La prevención correcta es activar **EBS encryption by default** en cada cuenta y Region; afecta solo a volúmenes nuevos.

```bash
aws ec2 enable-ebs-encryption-by-default --region us-east-1
```

Con RDS ocurre lo mismo: snapshot, copia cifrada, restauración y cambio de endpoint.

### 4.5 Instancia comprometida

Objetivo: **contener sin destruir evidencia**. No se termina ni se para de entrada, porque se pierde la memoria.

```mermaid
flowchart TB
  A["GuardDuty finding"] --> B["EventBridge"] --> S1
  subgraph S["Step Functions o Automation"]
    S1["Etiquetar (IncidentId) y activar<br/>termination protection"] --> S2["Sacar del ASG y del balanceador<br/>standby o detach, deregister"] --> S3["Capturar memoria y datos volátiles<br/>si procede (Run Command)"] --> S4["Aislar con un SG sin reglas"]:::key --> S5["Revocar las sesiones<br/>del instance role"] --> S6["Snapshot de los volúmenes y<br/>copia a una cuenta forense"] --> S7["Notificar y abrir OpsItem"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Detalles que preguntan:

- **Las conexiones ya establecidas y rastreadas** no se cortan al cambiar el SG. Primero se pasa por un SG que permite todo (0.0.0.0/0 en ambos sentidos), con el que las conexiones dejan de rastrearse, y luego por el de aislamiento. `AWSSupport-ContainEC2Instance` hace esa transición en dos pasos. Una NACL corta también, pero afecta a toda la subnet.
- El runbook admite `DryRun`, guarda la configuración original en S3 y permite revertir con `Release`.
- Las credenciales del instance role siguen siendo válidas fuera de la instancia hasta que caducan. Se revocan con una policy de Deny con condición `aws:TokenIssueTime`. Afecta a todas las instancias que comparten el role hasta que renueven credenciales.
- Un snapshot cifrado con la AWS managed key no se puede compartir entre cuentas: cópialo con una customer managed key.
- Si el runbook tiene que ejecutar comandos en la instancia, hazlo **antes** de aislarla o deja salida a los endpoints de SSM.

### 4.6 Clave de acceso de IAM expuesta

```json
{
  "source": ["aws.health"],
  "detail-type": ["AWS Health Event"],
  "detail": {
    "service": ["RISK"],
    "eventTypeCategory": ["issue"],
    "eventTypeCode": ["AWS_RISK_CREDENTIALS_EXPOSED"]
  }
}
```

La regla va en **us-east-1**. Orden de respuesta:

1. **Desactivar** la clave (`Inactive`), mejor que borrarla: es reversible y conserva la referencia. Si hay uso legítimo, crear y desplegar la nueva antes, salvo abuso confirmado.
2. Invalidar sesiones temporales derivadas: desactivar la clave no anula los tokens ya emitidos por STS. Se añade un Deny con `aws:TokenIssueTime`.
3. Revisar CloudTrail por `accessKeyId`, en todas las Regions, y buscar usuarios, roles, instancias y funciones nuevos.
4. No retirar `AWSCompromisedKeyQuarantineV2` o `V3` hasta terminar.
5. Sustituir la clave por roles (IAM Identity Center, OIDC para CI).

```python
import boto3

iam = boto3.client("iam")

def handler(event, context):
    key_id = event["accessKeyId"]
    user = iam.get_access_key_last_used(AccessKeyId=key_id)["UserName"]
    iam.update_access_key(UserName=user, AccessKeyId=key_id, Status="Inactive")
    return {"user": user, "accessKeyId": key_id, "status": "Inactive"}
```

`AWSSupport-ContainIAMPrincipal` es la versión gestionada para usuarios y roles, con `Restore`.

### 4.7 CloudTrail desactivado

```json
{
  "source": ["aws.cloudtrail"],
  "detail-type": ["AWS API Call via CloudTrail"],
  "detail": {
    "eventSource": ["cloudtrail.amazonaws.com"],
    "eventName": ["StopLogging", "DeleteTrail", "UpdateTrail", "PutEventSelectors"]
  }
}
```

```python
import boto3

ct = boto3.client("cloudtrail")

def handler(event, context):
    detail = event["detail"]
    if detail.get("errorCode"):
        return                                    # la llamada no tuvo efecto
    if detail["eventName"] == "StopLogging":
        ct.start_logging(Name=detail["requestParameters"]["name"])
```

- La remediación solo reactiva: `start-logging` sobre el trail existente. `AWS-EnableCloudTrail` **crea un trail nuevo**, útil cuando no hay ninguno, pero no para reactivar el parado.
- La prevención correcta es una **SCP** que deniegue `cloudtrail:StopLogging` y `cloudtrail:DeleteTrail`, y un **organization trail**, que las cuentas miembro no pueden modificar.
- `cloudtrail-enabled` es periódica: detecta con retraso. Para reacción inmediata, EventBridge.

### 4.8 Resumen de patrones

| Problema | Detectar | Corregir | Prevenir |
|---|---|---|---|
| SG abierto | `restricted-ssh` / EventBridge | `AWS-DisablePublicAccessForSecurityGroup` | Firewall Manager, SCP |
| S3 público | `s3-bucket-level-public-access-prohibited` | `AWSConfigRemediation-ConfigureS3BucketPublicAccessBlock` | BPA de cuenta |
| Tags | `required-tags` | Runbook propio | SCP con `aws:RequestTag` |
| EBS sin cifrar | `encrypted-volumes` | Snapshot, copia, reemplazo | Cifrado por defecto |
| Instancia comprometida | GuardDuty | `AWSSupport-ContainEC2Instance` | IMDSv2, parches, mínimo privilegio |
| Clave expuesta | Health `RISK` | Desactivar, revocar sesiones | Roles y OIDC |
| CloudTrail parado | EventBridge | `StartLogging` | SCP, organization trail |

## 5. Auto Scaling: actuar sobre la flota

### 5.1 Lifecycle hooks para recoger logs

```mermaid
flowchart LR
  subgraph O["Scale out"]
    direction TB
    A["Pending"] --> B["Pending:Wait"]:::key -->|"hook"| C["Pending:Proceed"] --> D["InService"]:::ok
  end
  subgraph I["Scale in"]
    direction TB
    F["Terminating"] --> G["Terminating:Wait"]:::key -->|"hook"| H["Terminating:Proceed"] --> J["Terminated"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
```

- Heartbeat por defecto: 3.600 s. Se prolonga con `record-lifecycle-action-heartbeat`, hasta un máximo de 48 horas o 100 veces el heartbeat, lo que sea menor.
- `DefaultResult`: `CONTINUE` o `ABANDON`. En lanzamiento, `ABANDON` termina la instancia y el ASG lanza otra. En terminación, ambos terminan; `ABANDON` omite los hooks restantes.
- Eventos: `EC2 Instance-launch Lifecycle Action` y `EC2 Instance-terminate Lifecycle Action`.

Patrón "guardar logs antes de terminar":

```yaml
TerminateHook:
  Type: AWS::AutoScaling::LifecycleHook
  Properties:
    AutoScalingGroupName: !Ref WebAsg
    LifecycleHookName: collect-logs
    LifecycleTransition: autoscaling:EC2_INSTANCE_TERMINATING
    HeartbeatTimeout: 300
    DefaultResult: CONTINUE

TerminateRule:
  Type: AWS::Events::Rule
  Properties:
    EventPattern:
      source: [aws.autoscaling]
      detail-type: ["EC2 Instance-terminate Lifecycle Action"]
      detail:
        AutoScalingGroupName: [!Ref WebAsg]
        LifecycleHookName: [collect-logs]
    Targets:
      - Id: runbook
        Arn: !Sub "arn:${AWS::Partition}:ssm:${AWS::Region}:${AWS::AccountId}:automation-definition/${CollectLogsRunbook}:$DEFAULT"
        RoleArn: !GetAtt EventsToSsmRole.Arn
        InputTransformer:
          InputPathsMap:
            instance: "$.detail.EC2InstanceId"
            asg: "$.detail.AutoScalingGroupName"
            hook: "$.detail.LifecycleHookName"
          InputTemplate: '{"InstanceId":[<instance>],"ASGName":[<asg>],"HookName":[<hook>]}'
```

```yaml
# Contenido del runbook (documento de Automation)
schemaVersion: "0.3"
assumeRole: arn:aws:iam::111122223333:role/collect-logs-automation
parameters:
  InstanceId: { type: String }
  ASGName: { type: String }
  HookName: { type: String }
mainSteps:
  - name: CopyLogs
    action: aws:runCommand
    timeoutSeconds: 240
    onFailure: step:CompleteHook        # no bloquear la terminación si falla la copia
    inputs:
      DocumentName: AWS-RunShellScript
      InstanceIds: ["{{ InstanceId }}"]
      Parameters:
        commands:
          - tar czf /tmp/logs.tgz /var/log/myapp
          - aws s3 cp /tmp/logs.tgz "s3://asg-logs-111122223333/{{ InstanceId }}/logs.tgz"
    nextStep: CompleteHook
  - name: CompleteHook
    action: aws:executeAwsApi
    inputs:
      Service: autoscaling
      Api: CompleteLifecycleAction
      AutoScalingGroupName: "{{ ASGName }}"
      LifecycleHookName: "{{ HookName }}"
      InstanceId: "{{ InstanceId }}"
      LifecycleActionResult: CONTINUE
    isEnd: true
```

La instancia necesita permiso `s3:PutObject` en su instance profile. Los hooks de terminación son *best effort*: no detienen una interrupción de Spot (2 minutos de aviso) ni se aplican a un borrado forzado del grupo. Por eso, para logs importantes, lo robusto es **enviarlos de forma continua** con el CloudWatch agent. Si el escenario lo permite, esa es la respuesta más simple; si dice "logs que solo se generan al apagar" o "la instancia desaparece antes de poder analizarla", es el hook.

Otras herramientas: **standby** (sacar temporalmente para diagnosticar), **scale-in protection** y **suspend processes** (`Terminate`, `ReplaceUnhealthy`) para que el grupo no elimine la evidencia.

### 5.2 Instance refresh: actualizar la AMI

Sustituye instancias por lotes con la nueva versión del launch template.

| Preferencia | Efecto |
|---|---|
| `MinHealthyPercentage` | Capacidad mínima durante el proceso; 90 por defecto si el grupo no tiene instance maintenance policy |
| `MaxHealthyPercentage` | Hasta 200; con mínimo 100 lanza antes de terminar |
| `InstanceWarmup` | Tiempo antes de contar una instancia como sana |
| `CheckpointPercentages`, `CheckpointDelay` | Pausas para validar |
| `BakeTime` | Espera final antes de darlo por bueno |
| `SkipMatching` | No reemplaza las que ya tienen la configuración |
| `AlarmSpecification` | Falla si salta una alarma |
| `AutoRollback` | Vuelve a la configuración anterior; por defecto `false` |

```bash
aws autoscaling start-instance-refresh --auto-scaling-group-name web-asg \
  --desired-configuration '{"LaunchTemplate":{"LaunchTemplateName":"web","Version":"12"}}' \
  --preferences '{
    "MinHealthyPercentage": 100, "MaxHealthyPercentage": 110,
    "InstanceWarmup": 120, "SkipMatching": true,
    "CheckpointPercentages": [20, 100], "CheckpointDelay": 600,
    "AlarmSpecification": {"Alarms": ["web-5xx"]}, "AutoRollback": true
  }'
```

`AutoRollback` no funciona si el launch template usa `$Latest` o `$Default`, si el AMI se resuelve con un parámetro de SSM o si no se especifica desired configuration. Es una pregunta segura: "se activó el rollback y no hizo nada".

Cambiar el launch template **no** toca las instancias existentes. Hace falta un instance refresh, terminar instancias a mano o un `UpdatePolicy` en CloudFormation.

Pipeline de AMI:

```mermaid
flowchart TB
  A["EC2 Image Builder<br/>schedule o parche"] --> B["AMI probada"] --> C["SSM parameter /<br/>launch template nuevo"] -->|"EventBridge"| D["start-instance-refresh<br/>con checkpoints y alarma"]:::key
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

### 5.3 Parchear en el sitio o reemplazar

| Escenario | Opción |
|---|---|
| Flota inmutable en ASG | AMI nueva e instance refresh |
| Servidores con estado, híbridos u on-premises | Patch Manager con maintenance windows |
| Cambio de configuración en caliente en muchas instancias | Run Command con `max-concurrency` y `max-errors` |
| Configuración que debe mantenerse | State Manager |
| Configuración de aplicación con validación y rollback | AWS AppConfig |

## 6. OpsCenter, Incident Manager y Change Manager

**OpsCenter** centraliza **OpsItems**: problemas operativos con contexto (recursos relacionados, alarmas, runbooks sugeridos). Se crean desde CloudWatch alarms, EventBridge, Security Hub o a mano. Estados principales: Open, In progress y Resolved. Deduplica con un *deduplication string*, y admite gestión centralizada entre cuentas.

```bash
aws ssm create-ops-item --title "Disco lleno en web-01" --source EC2 --priority 2 \
  --description "Uso de disco superior al 95%" \
  --operational-data '{"/aws/resources":{"Value":"[{\"arn\":\"arn:aws:ec2:us-east-1:111122223333:instance/i-0123456789abcdef0\"}]","Type":"SearchableString"},"/aws/dedup":{"Value":"{\"dedupString\":\"disk-web-01\"}","Type":"SearchableString"}}'
```

**Incident Manager** gestiona la respuesta: *response plans*, contactos, *escalation plans*, turnos *on-call*, canal de chat, runbook inicial, cronología y *post-incident analysis*.

> **Estado actual.** **Incident Manager** no admite clientes nuevos desde el 7 de noviembre de 2025. Los existentes pueden seguir usándolo. **Change Manager** está en la misma situación desde la misma fecha. AWS dirige a OpsCenter como alternativa para el seguimiento. En el examen puede aparecer Incident Manager: "escalation plan", "on-call", "response plan" y "post-incident analysis" apuntan a él.

| El escenario dice | Elige |
|---|---|
| "Page the on-call engineer and escalate if there is no acknowledgement" | Incident Manager |
| "Single place to view and investigate operational issues with related resources and runbooks" | OpsCenter |
| "Approve operational changes before they run" | Change Manager, o runbook con `aws:approve` |
| "Group resources by application and see alarms and OpsItems" | Application Manager |

## 7. Drift de CloudFormation

### 7.1 Detección

Drift es la diferencia entre lo que define la plantilla y lo que hay. La detección solo compara propiedades **definidas explícitamente** y tipos de recurso compatibles.

- Stack: `IN_SYNC`, `DRIFTED`, `NOT_CHECKED`, `UNKNOWN`.
- Recurso: `IN_SYNC`, `MODIFIED`, `DELETED`, `NOT_CHECKED`.

```bash
aws cloudformation detect-stack-drift --stack-name app
aws cloudformation describe-stack-resource-drifts --stack-name app \
  --stack-resource-drift-status-filters MODIFIED DELETED
```

Continuo y con aviso: la regla de Config `cloudformation-stack-drift-detection-check` y EventBridge sobre el cambio de cumplimiento. Para StackSets existe detección propia.

### 7.2 Remediación

**Detectar no corrige.** Y un `update-stack` con la misma plantilla tampoco: responde `No updates are to be performed`, porque compara plantilla con plantilla, no con la realidad.

| Situación | Acción |
|---|---|
| El cambio manual era correcto | Pasarlo a la plantilla y actualizar |
| El cambio manual era erróneo | **Drift-aware change set** con `REVERT_DRIFT` |
| Recurso borrado a mano | Recrear; con change set drift-aware o quitándolo de la plantilla y volviendo a añadirlo |
| Recurso creado fuera | Resource import |

```bash
aws cloudformation create-change-set --stack-name app \
  --change-set-name fix-drift --use-previous-template \
  --deployment-mode REVERT_DRIFT
aws cloudformation describe-change-set --stack-name app --change-set-name fix-drift
aws cloudformation execute-change-set --stack-name app --change-set-name fix-drift
```

Un change set drift-aware compara plantilla nueva, plantilla anterior y estado real. No revierte propiedades inmutables. El examen puede ser anterior a esta función, y entonces la respuesta esperada es revertir a mano o actualizar la plantilla.

Prevención: solo el role del pipeline puede modificar (SCP o permission boundary), y **stack policies** contra actualizaciones accidentales hechas **a través de** CloudFormation (no frenan cambios por consola).

## 8. Tabla de decisión

| Si el escenario dice | Elige | Y por qué no |
|---|---|---|
| "Automatically remediate non-compliant resources, least operational overhead" | Regla gestionada con remediación automática | Lambda programada: código y sondeo |
| "Within seconds of the change" | EventBridge sobre CloudTrail | Config tarda más |
| "Prevent" | SCP, BPA, Hooks | Config detecta después |
| "Across all accounts, including new ones" | Organization conformance pack, StackSets con auto-deployment | Aggregator: solo lectura |
| "Check resources in the pipeline before creation" | cfn-guard, CloudFormation Hooks o Config proactive | Detective llega tarde |
| "Custom rule without managing code" | Config con Guard | Lambda es código que mantener |
| "Require approval before remediation" | `aws:approve` o remediación manual | Automática no espera |
| "Ensure an agent is always installed on all instances, also new ones" | State Manager | Run Command es puntual |
| "Preserve instance for forensics" | Aislar, snapshot, standby | Terminar destruye pruebas |
| "Replace instances with the new AMI and roll back on alarm" | Instance refresh con `AlarmSpecification` y `AutoRollback` | Cambiar el launch template no basta |
| "Collect logs before termination" | Lifecycle hook | User data solo corre al arrancar |
| "Recover instance on hardware failure keeping the IP" | Alarma con acción recover | ASG crea otra instancia |

## 9. Trampas y distractores

1. Un **aggregator** ni activa Config ni remedia.
2. Las reglas **proactive** no bloquean el despliegue.
3. Una remediación de Config apunta a un **documento de SSM**, no a una Lambda.
4. `encrypted-volumes` no cifra: marca. Un volumen existente no se cifra en caliente.
5. Activar el cifrado por defecto no cambia los volúmenes ya creados.
6. Cambiar el SG no corta conexiones ya rastreadas.
7. Desactivar una clave no invalida credenciales temporales ya emitidas.
8. **Trusted Advisor** informa; no remedia por sí solo, aunque emite eventos.
9. **Inspector** encuentra vulnerabilidades, **GuardDuty** amenazas, **Macie** datos sensibles, **Config** configuración. No son intercambiables.
10. Un `AutomationAssumeRole` con trust a `config.amazonaws.com` no sirve: debe ser `ssm.amazonaws.com`.
11. Un `update-stack` sin cambios no corrige drift.
12. `recover` usa `StatusCheckFailed_System`; para `StatusCheckFailed_Instance` la acción es reboot.
13. Si el recorder está parado, "todo en verde" no significa nada.
14. Una remediación que cambia un recurso gestionado por IaC se deshará en el próximo despliegue si no se corrige el código.

## 10. Troubleshooting

| Síntoma | Causa probable | Dónde mirar | Solución |
|---|---|---|---|
| Regla sin resultados | Recorder parado o tipo no registrado | `describe-configuration-recorder-status` | Arrancar; incluir el tipo |
| El recorder no entrega | Bucket policy, KMS o role | `lastStatus` y `lastErrorCode` | Corregir la policy para `config.amazonaws.com` |
| `NON_COMPLIANT` y no se remedia | `Automatic: false`, role sin permisos o trust incorrecto | `describe-remediation-execution-status`, ejecución de Automation | Corregir `AutomationAssumeRole` |
| La remediación falla siempre y se detiene | Excepción por intentos agotados | `describe-remediation-exceptions` | Arreglar la causa y `delete-remediation-exceptions` |
| Remediación correcta pero vuelve a fallar | IaC o un operador lo revierte | CloudTrail | Corregir la plantilla, prevenir con SCP |
| La regla con Lambda queda en error | Sin permiso para `config.amazonaws.com` o sin `config:PutEvaluations` | Logs de la función | Añadir permisos |
| El organization pack falla en algunas cuentas | Recorder inactivo o falta el role | `get-organization-conformance-pack-detailed-status` | Activar Config y desplegar el role con StackSets |
| Automation: `is not authorized to perform iam:PassRole` | Falta PassRole en quien lanza | CloudTrail | Añadir `iam:PassRole` acotado |
| Run Command no llega | El nodo no es gestionado | `describe-instance-information` | Ver el capítulo de troubleshooting |
| La association no corre en nodos nuevos | Target por ID en lugar de tag | Definición de la association | Usar tags |
| La instancia sigue una hora en `Terminating:Wait` | Nadie llama a `CompleteLifecycleAction` | Actividad del ASG, ejecución de Automation | Completar el hook; reducir el heartbeat |
| Instance refresh atascado | Instancias nuevas no sanas, protección de scale-in o standby | `describe-instance-refreshes`, `StatusReason` | Arreglar el health check, revisar la protección |
| La alarma no recupera la instancia | Tipo no compatible o métrica equivocada | Historial de la alarma | `StatusCheckFailed_System` y tipo compatible |

## 11. Laboratorio opcional

**Objetivo:** cerrar automáticamente un SSH abierto. **Coste:** Config cobra por configuration item y por evaluación; es poco en una cuenta de pruebas, pero no lo dejes encendido.

1. Activa el recorder solo para `AWS::EC2::SecurityGroup`.
2. Despliega la plantilla de la sección 2.5.
3. En una VPC de pruebas crea un SG con 22 abierto a `0.0.0.0/0`, sin asociarlo a nada.
4. Espera la evaluación o fuérzala con `start-config-rules-evaluation`.
5. Mira la ejecución en Systems Manager Automation y comprueba que la regla ha desaparecido.
6. Rompe el trust del role (`config.amazonaws.com` en lugar de `ssm.amazonaws.com`), repite y observa el error. Es el fallo que más se pregunta.
7. **Limpieza:** borra el stack y el SG, para y borra el recorder y el delivery channel, y vacía el bucket.

## 12. Repaso rápido

- Config: un recorder por cuenta y Region, delivery channel a S3, regional.
- Reglas: managed, Guard (`CUSTOM_POLICY`), Lambda (`CUSTOM_LAMBDA`). Triggers por cambio o periódicos.
- Proactive informa; detective evalúa lo existente. Ninguna bloquea.
- Remediación: documento de SSM Automation, 5 intentos y 60 s por defecto, role con trust a `ssm.amazonaws.com`.
- Conformance pack: reglas y remediaciones como unidad, desplegable en la organización. Aggregator: solo ver.
- EventBridge para reaccionar a acciones; Config para garantizar estado; SCP para prevenir.
- State Manager: estado recurrente, mínimo 30 minutos, cubre nodos nuevos por tag.
- Automation multi-cuenta: AdministrationRole en la central, ExecutionRole en los destinos.
- Hooks: 3.600 s por defecto, máximo 48 h; `CompleteLifecycleAction`.
- Instance refresh: checkpoints, bake time, alarmas; rollback incompatible con `$Latest`.
- Recover: `StatusCheckFailed_System`. Reboot: `StatusCheckFailed_Instance`.
- EBS: no se cifra en el sitio.
- Instancia comprometida: aislar, snapshot, revocar sesiones, no terminar.
- Clave expuesta: evento `RISK` en us-east-1; desactivar y revocar sesiones.
- Drift: detectar no corrige; change set con `REVERT_DRIFT` o actualizar la plantilla.
- Incident Manager y Change Manager: cerrados a clientes nuevos desde el 7 de noviembre de 2025.

## 13. Fuentes

- https://repost.aws/knowledge-center/add-config-remediation-actions
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/understand-instance-refresh-default-values.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_example-tag-policies.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/monitoring-systems-manager-targets.html
- https://docs.aws.amazon.com/config/latest/developerguide/evaluate-config_components.html
- https://docs.aws.amazon.com/config/latest/developerguide/evaluate-config_develop-rules_cfn-guard.html
- https://docs.aws.amazon.com/config/latest/developerguide/remediation.html
- https://docs.aws.amazon.com/config/latest/developerguide/setup-autoremediation.html
- https://docs.aws.amazon.com/config/latest/APIReference/API_RemediationConfiguration.html
- https://docs.aws.amazon.com/config/latest/developerguide/conformance-packs.html
- https://docs.aws.amazon.com/config/latest/developerguide/config-rule-multi-account-deployment.html
- https://docs.aws.amazon.com/config/latest/developerguide/configlimits.html
- https://docs.aws.amazon.com/config/latest/developerguide/restricted-ssh.html
- https://docs.aws.amazon.com/config/latest/developerguide/stop-start-recorder.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/state-manager-associations-creating.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-multiple-accounts-regions.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/OpsCenter.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/change-manager-availability-change.html
- https://docs.aws.amazon.com/incident-manager/latest/userguide/incident-manager-availability-change.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-disablepublicaccessforsecuritygroup.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-block-public-s3-bucket.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-awssupport-containec2instance.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/awssupport-contain-iam-principal.html
- https://docs.aws.amazon.com/systems-manager-automation-runbooks/latest/userguide/automation-aws-enablecloudtrail.html
- https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCompromisedKeyQuarantineV3.html
- https://docs.aws.amazon.com/health/latest/ug/automating-instance-actions.html
- https://aws.amazon.com/blogs/compute/automate-your-it-operations-using-aws-step-functions-and-amazon-cloudwatch-events/
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/tutorial-lifecycle-hook-lambda.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-overview.html
- https://docs.aws.amazon.com/autoscaling/ec2/APIReference/API_RefreshPreferences.html
- https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/drift-aware-change-sets.html
