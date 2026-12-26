# Disaster recovery, backup y pruebas de resiliencia

## 1. Qué cubre y por qué importa

Este capítulo desarrolla el task statement 3.3, "Implement automated recovery processes to meet RTO and RPO requirements", del dominio 3 (Resilient Cloud Solutions, 15% del examen).

Conocimientos que pide el exam guide:

- Conceptos de disaster recovery: RTO y RPO.
- Estrategias de backup y recuperación, por ejemplo pilot light y warm standby.
- Procedimientos de recuperación.

Habilidades que pide:

- Probar el failover de cargas Multi-AZ y multi-Region (RDS, Aurora, Route 53, CloudFront).
- Identificar e implementar backup y recuperación cross-Region adecuados (AWS Backup, S3, Systems Manager).
- Configurar un load balancer para recuperarse del fallo de un backend.

La palabra clave es *automated*. Tener un backup no basta: hay que demostrar que se restaura dentro del plazo, que nadie puede borrarlo y que el procedimiento no depende de la memoria de una persona.

### Alta disponibilidad no es disaster recovery

| | Alta disponibilidad | Disaster recovery | Backup |
|---|---|---|---|
| Cubre | Fallos frecuentes y pequeños: instancia, AZ | Eventos raros y grandes: Region, cuenta comprometida | Corrupción, borrado, ransomware |
| Mecanismo | Redundancia activa | Entorno alternativo y conmutación | Copias en el tiempo |
| ¿Basta por sí solo? | No: replica también los errores | No, si los datos replicados están corruptos | No, si restaurar tarda más que el RTO |

La replicación continua copia un `DROP TABLE` en segundos. Por eso toda estrategia, incluso active/active, necesita recuperación a un punto en el tiempo.

## 2. RTO y RPO

```mermaid
flowchart LR
  A["Último dato<br/>recuperable"]:::ok -->|"<b>RPO</b><br/>datos perdidos"| B["Desastre"]:::bad -->|"<b>RTO</b><br/>tiempo sin servicio"| C["Servicio<br/>restaurado"]:::ok
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

- **RPO** (recovery point objective): cuánta pérdida de datos es aceptable, en tiempo. Lo determina la frecuencia de backup o el retraso de replicación.
- **RTO** (recovery time objective): cuánto puede durar la interrupción. Lo determinan la detección, la decisión, el aprovisionamiento, la restauración, la validación y el cambio de tráfico.

Son objetivos de negocio. Lo que consigues de verdad es la *recovery capability*, y solo se conoce probando. Error habitual de cálculo: contar solo la restauración de la base de datos y olvidar los 30 minutos que tarda alguien en decidir.

Ejemplo: un backup cada 6 horas da un RPO de hasta 6 horas más lo que tarde en completarse y copiarse a la otra Region. Si el requisito es 15 minutos, ningún snapshot programado sirve: hace falta PITR o replicación.

## 3. Las cuatro estrategias

```mermaid
flowchart LR
  A["<b>Backup &<br/>restore</b><br/>RPO/RTO: horas"] --> B["<b>Pilot light</b><br/>RPO: minutos<br/>RTO: decenas<br/>de minutos"] --> C["<b>Warm standby</b><br/>RPO: segundos<br/>RTO: minutos"] --> D["<b>Multi-site<br/>active/active</b><br/>Casi cero"]:::key
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

De izquierda a derecha aumentan el coste y la complejidad, y bajan el RPO y el RTO.

| | Backup & restore | Pilot light | Warm standby | Multi-site active/active |
|---|---|---|---|---|
| Datos en la Region de DR | Copias de backups | Réplica viva | Réplica viva | Réplica viva, escritura local o global |
| Cómputo en la Region de DR | Nada | Definido pero apagado o a cero | En marcha a escala reducida | En marcha a escala completa |
| ¿Atiende peticiones ya? | No | No, hasta encender y escalar | Sí, con menos capacidad | Sí, siempre |
| Al fallar | Desplegar IaC, restaurar datos, cambiar tráfico | Encender cómputo, promover datos, cambiar tráfico | Escalar, promover datos, cambiar tráfico | Retirar la Region del enrutamiento |
| Coste | Almacenamiento | Datos y poco más | Entorno reducido permanente | Dos entornos completos |
| Encaja con | RPO/RTO de horas; no crítico | Decenas de minutos con presupuesto limitado | Minutos | Casi sin interrupción |

Los rangos son orientativos. Decide con esta regla:

1. ¿El entorno de DR puede contestar **una** petición ahora mismo? Si no, es backup & restore o pilot light. Si sí, warm standby o active/active.
2. ¿Hay datos vivos replicados? Si no, backup & restore. Si sí, pilot light.
3. ¿Los usuarios lo usan a diario? Si sí, active/active.

**Hot standby** es un warm standby a capacidad completa que no recibe tráfico. Aporta static stability: no depende de escalar en plena crisis.

El examen pide la opción **más barata que cumpla los números**. Con RTO de 4 horas, active/active es incorrecta aunque funcione.

### 3.1 Backup & restore

Backups copiados a otra Region y, mejor, a otra cuenta. Infraestructura en CloudFormation, CDK o Terraform. El riesgo está en lo que no figura en el código: AMI, imágenes de contenedor, certificados, secretos, parámetros, cuotas y registros DNS.

### 3.2 Pilot light

La base de datos replica de forma continua (cross-Region read replica, Aurora Global Database, DynamoDB global tables). Existen la VPC, los load balancers y los launch templates, con el ASG en `min=0, desired=0`. Al activarse:

1. Promover la base de datos.
2. Subir la capacidad del ASG, el servicio ECS o el node group.
3. Esperar a targets `healthy`.
4. Cambiar el tráfico.

### 3.3 Warm standby

Igual, pero con cada componente en marcha al mínimo. Se puede enviar un porcentaje de tráfico real o sintético para validar de forma continua. Vigila que la configuración no diverja: mismo pipeline para ambas Regions.

### 3.4 Multi-site active/active

Usuarios repartidos con Route 53 latency o Global Accelerator. La dificultad son las escrituras: *write global* (DynamoDB global tables), *write local* o *write partitioned*. Cada Region debe soportar la carga de la otra: dimensiona al 100% en cada una o acepta degradación controlada.

### 3.5 Replicación por servicio

| Dato | Backup & restore | Pilot light / warm standby | Active/active |
|---|---|---|---|
| RDS | Copia de snapshots o automated backup replication | Cross-Region read replica | — |
| Aurora | Copia de snapshots | Global Database | Lecturas locales y write forwarding |
| DynamoDB | AWS Backup cross-Region | Global tables | Global tables |
| S3 | — | CRR | CRR bidireccional y MRAP |
| EFS | AWS Backup | EFS replication | — |
| EC2 y servidores propios | AMI o snapshots | Elastic Disaster Recovery | Flota activa en ambas |
| ElastiCache | Snapshot exportado a S3 | Global Datastore | Lecturas locales |
| Secretos | — | Réplicas de Secrets Manager | Réplicas |
| Imágenes | — | ECR replication | ECR replication |

## 4. AWS Backup

### 4.1 Componentes

- **Backup plan**: reglas (frecuencia, ventana, retención, transición a cold storage, copias) y configuración avanzada.
- **Resource assignment (selection)**: recursos por tag, ARN o tipo, y el IAM role que usa el servicio.
- **Backup vault**: contenedor cifrado de **recovery points**, con su access policy y su lock.
- **Jobs**: backup, copy, restore, scan.

Cada tipo de recurso se debe habilitar por Region en *service opt-in*. Síntoma clásico: el plan selecciona por tag un recurso y no se crea ningún backup, porque el servicio no está habilitado.

```yaml
Resources:
  Vault:
    Type: AWS::Backup::BackupVault
    DeletionPolicy: Retain
    Properties:
      BackupVaultName: prod-vault
      EncryptionKeyArn: !GetAtt BackupKey.Arn
      LockConfiguration:
        MinRetentionDays: 7
        MaxRetentionDays: 400
        ChangeableForDays: 7       # con este campo es compliance mode
  Plan:
    Type: AWS::Backup::BackupPlan
    Properties:
      BackupPlan:
        BackupPlanName: prod-plan
        BackupPlanRule:
          - RuleName: daily
            TargetBackupVault: !Ref Vault
            ScheduleExpression: cron(0 5 * * ? *)
            StartWindowMinutes: 60
            CompletionWindowMinutes: 360
            Lifecycle:
              DeleteAfterDays: 35
            CopyActions:
              - DestinationBackupVaultArn: arn:aws:backup:us-east-1:444455556666:backup-vault:dr-vault
                Lifecycle:
                  DeleteAfterDays: 90
          - RuleName: continuous
            TargetBackupVault: !Ref Vault
            EnableContinuousBackup: true     # PITR
            Lifecycle:
              DeleteAfterDays: 35
  Selection:
    Type: AWS::Backup::BackupSelection
    Properties:
      BackupPlanId: !Ref Plan
      BackupSelection:
        SelectionName: tagged
        IamRoleArn: !GetAtt BackupRole.Arn
        ListOfTags:
          - ConditionType: STRINGEQUALS
            ConditionKey: backup
            ConditionValue: prod
```

### 4.2 PITR y cold storage

**Continuous backup** permite PITR en RDS, Aurora, S3 y SAP HANA en EC2, con hasta 35 días. No está disponible para Multi-AZ DB clusters. Una copia de un continuous backup se convierte en snapshot: en el destino **no hay PITR**.

**Cold storage**: EFS, EBS, DynamoDB con advanced features y otros. No lo admiten RDS, S3 ni EC2. Un recovery point en cold storage debe permanecer allí al menos 90 días, y no puede copiarse a otra cuenta o Region.

**Fully managed por AWS Backup** (EFS, S3, DynamoDB con advanced features, entre otros): recovery points con ARN propio de AWS Backup y cifrado con la clave del vault, independiente de la del recurso. Los demás (RDS, EBS, EC2) conservan la clave del recurso de origen.

### 4.3 Vault Lock

Impide borrar recovery points antes de tiempo o cambiar su retención (WORM).

| | Governance mode | Compliance mode |
|---|---|---|
| Se activa con | Lock sin `ChangeableForDays` | Lock con `ChangeableForDays` |
| ¿Quién lo quita? | Quien tenga `backup:DeleteBackupVaultLockConfiguration` | Nadie tras el periodo de gracia, ni root ni AWS |
| Periodo de gracia | No aplica | Al menos 3 días (72 h) |
| Requisito típico | Proteger de errores de operadores | "No user, including root, can delete backups" |

```bash
aws backup put-backup-vault-lock-configuration \
  --backup-vault-name prod-vault \
  --changeable-for-days 3 \
  --min-retention-days 7 \
  --max-retention-days 400
```

Un job cuya retención quede fuera del mínimo y máximo **falla**. Es la causa habitual de que los backups dejen de crearse tras activar el lock. Prueba primero en governance: compliance es irreversible.

Una vault access policy que deniega `backup:DeleteRecoveryPoint` ayuda, pero quien pueda editar la política puede quitarla. No equivale a compliance.

### 4.4 Logically air-gapped vault

Vault que AWS guarda en una cuenta del servicio, aislada de la tuya. Siempre lleva compliance lock y admite cifrado con clave de AWS o customer managed key.

- Se comparte por **AWS RAM** con otras cuentas, que pueden **restaurar directamente**, sin copiar antes. Reduce el RTO tras un ransomware.
- **Multi-party approval**: si pierdes la cuenta propietaria, un equipo aprobador puede dar acceso al vault desde otra cuenta.

| | Vault con compliance lock | Logically air-gapped vault |
|---|---|---|
| Inmutable | Sí | Sí |
| Ubicación | Tu cuenta | Cuenta del servicio |
| Compartir para restaurar | Copia cross-account previa | RAM, restauración directa |
| Elige si | Cumplimiento WORM | Cuenta comprometida o recuperación rápida en cuenta limpia |

### 4.5 Copias cross-Region y cross-account

Requisitos de la copia entre cuentas:

1. Las cuentas están en la **misma organización**, y la función se activa desde la management account:

```bash
aws backup update-global-settings \
  --global-settings isCrossAccountBackupEnabled=true
```

2. El vault de destino tiene una access policy que permite `backup:CopyIntoBackupVault`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowOrgCopies",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "backup:CopyIntoBackupVault",
      "Resource": "*",
      "Condition": {
        "StringEquals": { "aws:PrincipalOrgID": "o-exampleorgid" }
      }
    }
  ]
}
```

3. **Cifrado**. Los recursos que no son fully managed deben estar cifrados con una **customer managed key**, y su key policy debe permitir el uso a la cuenta de destino. Con la clave gestionada por AWS (`aws/rds`, `aws/ebs`) la copia falla: es el fallo más preguntado. El vault de destino no debe usar la clave gestionada por AWS para estos casos.

Estado actual: RDS, Aurora, DocumentDB y Neptune ya admiten copiar a otra Region y otra cuenta en una sola acción. Material anterior describe dos pasos (primero Region, después cuenta), y el examen puede suponerlos. Los Multi-AZ DB clusters no admiten estas copias.

Arquitectura recomendada:

```mermaid
flowchart TB
  subgraph A["Cuenta de workload (us-west-2)"]
    V[("Vault local")]
  end
  subgraph B["Cuenta de backup (us-east-1)"]
    L[("Vault con compliance lock<br/>o air-gapped")]:::key
    S["SCP que deniega borrar<br/>y desactivar claves"] -.->|"protege"| L
  end
  V -->|"copia"| L
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

La cuenta separada protege de credenciales comprometidas; la Region separada, de un evento regional.

### 4.6 Gobierno con Organizations

Las **backup policies** definen planes en JSON y se heredan desde el root, una OU o una cuenta. Los planes aparecen en cada cuenta y los usuarios locales no pueden modificarlos.

```json
{
  "plans": {
    "OrgDaily": {
      "regions": { "@@assign": ["us-west-2"] },
      "rules": {
        "Daily": {
          "schedule_expression": { "@@assign": "cron(0 5 * * ? *)" },
          "target_backup_vault_name": { "@@assign": "org-vault" },
          "lifecycle": { "delete_after_days": { "@@assign": "35" } }
        }
      },
      "selections": {
        "tags": {
          "ByTag": {
            "iam_role_arn": { "@@assign": "arn:aws:iam::$account:role/OrgBackupRole" },
            "tag_key": { "@@assign": "backup" },
            "tag_value": { "@@assign": ["prod"] }
          }
        }
      }
    }
  }
}
```

**El vault y el IAM role deben existir en cada cuenta.** La política no los crea ni avisa: despliégalos con un StackSet de tipo service-managed. Es el detalle que distingue la respuesta completa de la incompleta.

Hay cross-account monitoring para ver los jobs de toda la organización, y administrador delegado.

### 4.7 Restore testing

Un **restore testing plan** restaura recovery points de forma periódica, mide el tiempo y borra los recursos creados. Para comprobar el contenido:

```mermaid
flowchart TB
  A["Restore testing plan"] --> B["Restore job COMPLETED"] -->|"EventBridge:<br/>Restore Job State Change"| C["Lambda: conecta y ejecuta<br/>consultas de control"]:::key --> D["PutRestoreValidationResult:<br/>SUCCESSFUL o FAILED"] --> E["Limpieza automática"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

```python
import boto3

backup = boto3.client("backup")

def handler(event, context):
    detail = event["detail"]
    ok = run_smoke_queries(detail["createdResourceArn"])
    backup.put_restore_validation_result(
        RestoreJobId=detail["restoreJobId"],
        ValidationStatus="SUCCESSFUL" if ok else "FAILED",
        ValidationStatusMessage="Consultas de control ejecutadas",
    )
```

Es la respuesta para "regularly verify that backups are recoverable with the least operational overhead".

### 4.8 Backup Audit Manager

Evalúa controles de forma continua y genera informes diarios en S3. Los **frameworks** agrupan controles: recursos protegidos por un plan, frecuencia y retención mínimas, recovery points cifrados, vault con lock, copias cross-Region y cross-account programadas. Máximo 15 frameworks por cuenta y Region. Necesita **AWS Config** activado para seguir los recursos.

No confundir con AWS Audit Manager, que reúne evidencias para auditorías generales y puede usar estos resultados. AWS Backup también emite eventos a EventBridge: crea una regla sobre `Backup Job State Change` con estado `FAILED` para avisar.

## 5. Backups nativos por servicio

### 5.1 EBS

- Snapshots incrementales en S3 gestionado por AWS, regionales. Borrar uno intermedio no rompe la cadena.
- Se copian a otra Region y se comparten entre cuentas. Uno cifrado con la clave por defecto **no se puede compartir**: cópialo con una customer managed key y comparte la clave.
- Un volumen restaurado carga bloques bajo demanda y es lento al principio. **Fast snapshot restore** lo evita, con coste por AZ y hora; también puedes leer todo el volumen antes de usarlo.
- **Recycle Bin** conserva snapshots y AMI borrados durante un plazo. **Snapshot Lock** los hace inmutables.
- Varios volúmenes de una instancia: snapshot multi-volume para que sean crash-consistent entre sí. Para consistencia de aplicación, congela E/S con scripts pre y post de SSM, o VSS en Windows.

**Data Lifecycle Manager (DLM)** automatiza snapshots y AMI de EBS por tags, sin coste propio. Las event-based policies copian snapshots compartidos por otra cuenta. AWS Backup es la opción si hay varios servicios, inmutabilidad o gobierno central; DLM, si solo es EBS y AMI.

### 5.2 RDS y Aurora

| | Automated backups | Manual snapshots |
|---|---|---|
| Retención | 0–35 días en RDS; 1–35 en Aurora | Hasta que los borres |
| PITR | Sí, normalmente hasta los últimos 5 minutos | No: solo ese instante |
| Al borrar la instancia | Se borran, salvo que elijas conservarlos | Permanecen |
| Compartir con otra cuenta | No directamente; copia a manual | Sí |

Reglas:

- Restaurar **siempre crea una instancia nueva** con otro endpoint. Planifica el cambio: renombrar instancias, un CNAME propio o actualizar el secreto.
- Tras restaurar, comprueba security groups y parameter group: si no los indicas, usa los predeterminados.
- Retención 0 desactiva los automated backups, y con ellos PITR y la creación de read replicas.

**Cross-Region automated backup replication** (RDS): replica snapshots y transaction logs a otra Region y permite PITR allí. Es más barato que una read replica cross-Region y da un RPO de minutos, a cambio de un RTO de restauración.

```bash
# Se ejecuta en la Region de destino
aws rds start-db-instance-automated-backups-replication \
  --region us-east-1 \
  --source-db-instance-arn arn:aws:rds:us-west-2:111122223333:db:orders \
  --kms-key-id arn:aws:kms:us-east-1:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab \
  --backup-retention-period 14

# PITR en la Region de DR
aws rds restore-db-instance-to-point-in-time \
  --region us-east-1 \
  --source-db-instance-automated-backups-arn arn:aws:rds:us-east-1:111122223333:auto-backup:ab-example \
  --target-db-instance-identifier orders-dr \
  --use-latest-restorable-time \
  --db-subnet-group-name dr-private \
  --vpc-security-group-ids sg-0123456789abcdef0
```

**Copia cross-Region de un snapshot cifrado.** Las KMS keys son regionales, así que hay que indicar una clave de la Region de destino:

```bash
aws rds copy-db-snapshot \
  --region us-east-1 \
  --source-region us-west-2 \
  --source-db-snapshot-identifier arn:aws:rds:us-west-2:111122223333:snapshot:orders-20261201 \
  --target-db-snapshot-identifier orders-20261201-dr \
  --kms-key-id alias/dr-rds
```

**Compartir un snapshot cifrado con otra cuenta**: 1) copiarlo con una customer managed key si usaba `aws/rds`; 2) permitir a la otra cuenta usar la clave en la key policy; 3) compartir el snapshot; 4) la otra cuenta lo copia con su propia clave, para no depender de la tuya.

Las **multi-Region keys** de KMS comparten material de clave entre Regions y evitan volver a cifrar en datos cifrados del lado cliente. Para RDS y EBS, AWS las trata como claves regionales normales: la copia igualmente recifra.

### 5.3 DynamoDB

- **PITR**: 1 a 35 días, a cualquier segundo, tabla nueva.
- **On-demand backups**: retención indefinida.
- AWS Backup con advanced features añade copias cross-Region y cross-account y cold storage.
- **Export to S3** desde PITR sin consumir RCU, para análisis.

### 5.4 S3: versioning, Object Lock y Glacier

**Versioning** convierte un borrado en un delete marker: se recupera eliminando el marker. **MFA Delete** exige MFA para borrar versiones o suspender versioning; solo lo activa el root por API o CLI.

**Object Lock** aplica WORM por versión. Requiere versioning.

| | Governance | Compliance | Legal hold |
|---|---|---|---|
| Duración | Hasta la fecha | Hasta la fecha | Hasta que se retire |
| ¿Se puede saltar? | Con `s3:BypassGovernanceRetention` y la cabecera `x-amz-bypass-governance-retention:true` | Nadie, ni root | Con `s3:PutObjectLegalHold` |
| ¿Se puede acortar? | Con el mismo permiso | No, solo ampliar | — |

Un borrado simple sobre un objeto bloqueado crea un delete marker: "desaparece", pero la versión sigue ahí.

**Clases de archivo**:

| Clase | Recuperación | Estancia mínima facturada |
|---|---|---|
| Glacier Instant Retrieval | Milisegundos | 90 días |
| Glacier Flexible Retrieval | Expedited 1–5 min; Standard 3–5 h; Bulk 5–12 h | 90 días |
| Glacier Deep Archive | Standard hasta 12 h; Bulk hasta 48 h | 180 días |

Comprueba siempre el RTO frente a la clase: Deep Archive no cumple un RTO de 4 horas. Expedited necesita *provisioned capacity* para tener garantía de disponibilidad. Con S3 Batch Operations puedes lanzar la restauración de millones de objetos.

## 6. AWS Elastic Disaster Recovery (DRS)

Replica servidores completos (físicos, virtuales, de otra nube o EC2) a nivel de bloque.

```mermaid
flowchart TB
  subgraph O["Servidor origen"]
    A["AWS Replication<br/>Agent"]
  end
  subgraph D["Region/AZ de destino"]
    S["<b>Staging subnet</b><br/>replication servers<br/>pequeños + EBS"] -->|"launch<br/>(drill o recovery)"| R["<b>Recovery subnet</b><br/>instancias a tamaño completo"]:::key
  end
  A -->|"1500/tcp<br/>continuo"| S
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

- **RPO de segundos y RTO de minutos**, sin pagar cómputo a tamaño completo hasta el failover. Es un pilot light gestionado.
- Consistencia de tipo crash-consistent.
- **Point-in-time snapshots**: cada 10 minutos en la última hora, cada hora en 24 horas y diarios durante 7 días (ampliable). Permiten volver a antes de un ransomware.
- **Drill**: lanza instancias de prueba sin detener la replicación. Haz drills con frecuencia.
- **Failback**: replicación en sentido inverso y vuelta al origen.
- Launch settings: tipo de instancia (right-sizing), subnet, security groups, conservar IP privada y post-launch actions con SSM.

| Necesidad | Servicio |
|---|---|
| DR continuo de servidores | Elastic Disaster Recovery |
| Migrar servidores una vez | Application Migration Service (MGN), que usa un agente similar |
| Backups periódicos con retención | AWS Backup |
| Base de datos RDS o Aurora | Replicación nativa; DRS no cubre servicios gestionados |

## 7. AWS DMS y Storage Gateway

**AWS DMS** mueve datos entre bases, con el origen en funcionamiento: *full load*, *CDC* o ambos. Sirve para migrar entre motores con poco downtime y para mantener una réplica en otra Region o motor cuando no hay replicación nativa. *Data validation* compara filas. La conversión de esquema se hace con DMS Schema Conversion o SCT. La instancia de replicación puede ser Multi-AZ. Si ambos lados son Aurora MySQL, la replicación nativa es más simple que DMS.

**Storage Gateway** conecta almacenamiento local con AWS:

| Tipo | Protocolo | Uso en DR |
|---|---|---|
| S3 File Gateway | NFS, SMB | Archivos locales guardados como objetos S3 |
| Volume Gateway, cached | iSCSI | Datos principales en AWS, caché local |
| Volume Gateway, stored | iSCSI | Datos principales locales, copia asíncrona como snapshots EBS |
| Tape Gateway | iSCSI VTL | Sustituir cintas; archivo en Glacier |

Los snapshots de Volume Gateway se restauran como volúmenes EBS: el camino para levantar un servidor local en EC2.

Estado actual: **FSx File Gateway** está cerrado a clientes nuevos desde octubre de 2024. **AWS DataSync** sirve para transferencias programadas o copias entre file systems y Regions.

## 8. DR de la infraestructura, los pipelines y la configuración

La infraestructura como código solo ayuda si funciona en la otra Region **sin depender de la primera**.

| Elemento | Riesgo | Preparación |
|---|---|---|
| AMI | Son regionales | Copiarlas en el pipeline (EC2 Image Builder distribuye a varias Regions). Resolver el ID por SSM Parameter Store en cada Region |
| Imágenes de contenedor | ECR es regional | Private registry replication cross-Region y cross-account |
| Plantillas y artefactos | Bucket en la Region caída | CRR. Las acciones cross-Region de CodePipeline exigen un artifact bucket en cada Region |
| Pipeline | Vive en una Region | Definirlo como código y poder crearlo en la otra; o desplegar ya a ambas en cada release |
| Terraform state | Bucket S3 en una Region | CRR y versioning; el locking también debe existir en destino |
| Secretos | Secrets Manager es regional | Réplicas de secretos; `PromoteReplica` si hace falta que sea independiente |
| Parámetros | Parameter Store no replica solo | Escribirlos desde el pipeline en ambas Regions |
| Certificados | ACM es regional | Emitirlos por adelantado; para CloudFront, en us-east-1 |
| KMS | Claves regionales | Claves por Region o multi-Region keys |
| Cuotas | Regionales | Igualarlas con Service Quotas; una quota request template cubre las cuentas nuevas |
| Direcciones IP | CIDR solapados | CIDR distintos por Region |
| Nombres globales | Bucket ya usado | Incluir la Region en el nombre |

Para mantener la paridad: StackSets con las dos Regions como destino, o el mismo módulo desplegado por el pipeline. Un entorno de DR creado una sola vez a mano ya habrá divergido el día que lo necesites. AWS Config con un aggregator ayuda a compararlos.

La elección de la herramienta importa menos que ensayarla. Mide el tiempo real de un `create-stack` completo: las distribuciones de CloudFront, las bases de datos y los NAT gateways tardan minutos.

## 9. Automatizar la recuperación

### 9.1 SSM Automation como runbook

Un runbook de Systems Manager Automation deja escritos los pasos, sus esperas, sus aprobaciones y su registro.

```yaml
schemaVersion: "0.3"
description: Failover a la Region de DR
assumeRole: "{{ AutomationAssumeRole }}"
parameters:
  AutomationAssumeRole: { type: String }
  AsgName: { type: String }
  ReplicaId: { type: String }
  ApproverArn: { type: String }
  TopicArn: { type: String }
mainSteps:
  - name: approve
    action: aws:approve
    timeoutSeconds: 1800
    inputs:
      NotificationArn: "{{ TopicArn }}"
      Message: Aprobar el failover a DR
      MinRequiredApprovals: 1
      Approvers: ["{{ ApproverArn }}"]
  - name: promoteReplica
    action: aws:executeAwsApi
    inputs:
      Service: rds
      Api: PromoteReadReplica
      DBInstanceIdentifier: "{{ ReplicaId }}"
  - name: waitForDatabase
    action: aws:waitForAwsResourceProperty
    timeoutSeconds: 1800
    inputs:
      Service: rds
      Api: DescribeDBInstances
      DBInstanceIdentifier: "{{ ReplicaId }}"
      PropertySelector: "$.DBInstances[0].DBInstanceStatus"
      DesiredValues: ["available"]
  - name: scaleOut
    action: aws:executeAwsApi
    onFailure: Abort
    inputs:
      Service: autoscaling
      Api: UpdateAutoScalingGroup
      AutoScalingGroupName: "{{ AsgName }}"
      MinSize: 6
      DesiredCapacity: 6
    isEnd: true
```

Consejos:

- Guarda el runbook **en la Region de DR** y ejecútalo desde allí.
- Al promover, el estado puede seguir `available` unos instantes: en un runbook real comprueba también que la instancia ya no tiene `ReadReplicaSourceDBInstanceIdentifier`.
- Ejecución multicuenta y multi-Region desde una cuenta central, con targets por tag, `MaxConcurrency` y `MaxErrors`.
- Se dispara desde EventBridge, una alarma, Incident Manager o a mano. Para ramas y compensaciones complejas, Step Functions.

¿Failover automático o con aprobación? Dentro de una Region, automático. Entre Regions suele convenir que el sistema detecte y prepare, y una persona apruebe: un falso positivo provoca pérdida de datos por el lag o split-brain. Una vez aprobado, no debe haber pasos manuales.

### 9.2 ARC en la recuperación

- **Routing control** cambia el tráfico con garantías del data plane y safety rules.
- **Region switch** orquesta el plan completo entre Regions y cuentas: escalar, promover datos, mover tráfico, aprobaciones. Compite con el runbook propio cuando se pide una solución gestionada.
- **Zonal shift** es la mitigación rápida de una AZ.
- **Readiness check** está cerrado a clientes nuevos.

El capítulo de alta disponibilidad los describe en detalle.

### 9.3 Recuperar un backend con el load balancer

El load balancer es la primera línea de recuperación:

1. El health check detecta el fallo tras `intervalo x UnhealthyThresholdCount`.
2. El target deja de recibir peticiones nuevas.
3. El ASG, con `HealthCheckType: ELB`, lo termina y lanza otro. ECS y Kubernetes hacen lo propio.
4. El sustituto pasa por warmup o slow start y entra en servicio.

Opciones para degradar con elegancia:

- **Target groups con pesos** en un listener: mover tráfico al entorno anterior con un `modify-listener`.
- **Regla de listener de prioridad alta con `fixed-response` 503** o redirect a una página de mantenimiento en S3.
- **Route 53 failover a un sitio estático** en S3 y CloudFront cuando no queda ningún target sano.
- **Target group health** con umbral de `dns_failover` para vaciar una AZ degradada.

```bash
# Volver al target group anterior en un solo paso
aws elbv2 modify-listener \
  --listener-arn arn:aws:elasticloadbalancing:us-west-2:111122223333:listener/app/api/50dc6c495c0c9188/f2f7dc8efc522ab2 \
  --default-actions '[{"Type":"forward","ForwardConfig":{"TargetGroups":[
    {"TargetGroupArn":"arn:aws:elasticloadbalancing:us-west-2:111122223333:targetgroup/blue/73e2d6bc24d8a067","Weight":100},
    {"TargetGroupArn":"arn:aws:elasticloadbalancing:us-west-2:111122223333:targetgroup/green/09966783158cda59","Weight":0}]}}]'
```

Una instancia EC2 única con fallo de hardware se recupera con *simplified automatic recovery* o una alarma sobre `StatusCheckFailed_System` con acción `recover`, que conserva ID, IP y volúmenes EBS. No arregla `StatusCheckFailed_Instance` (el sistema operativo): para eso, acción `reboot` o reemplazo.

## 10. Probar el failover

### 10.1 RDS y Aurora

| Prueba | Comando | Qué demuestra |
|---|---|---|
| Failover Multi-AZ de RDS | `aws rds reboot-db-instance --db-instance-identifier orders --force-failover` | La aplicación reconecta tras el cambio de DNS |
| Failover de Aurora o Multi-AZ cluster | `aws rds failover-db-cluster --db-cluster-identifier orders --target-db-instance-identifier orders-2` | Promoción de un reader concreto |
| Cambio de Region de Aurora | `aws rds switchover-global-cluster …` | DR sin pérdida de datos |
| Crash de instancia Aurora MySQL | `ALTER SYSTEM CRASH INSTANCE;` | Reinicio, **no** failover |
| Crash en Aurora PostgreSQL | `SELECT aurora_inject_crash('instance');` | Igual |

Un reboot sin `--force-failover` reinicia en el sitio y no prueba Multi-AZ. Las fault injection queries de Aurora también simulan fallo de réplica, de disco y congestión.

Después del failover, revisa los eventos de RDS, el tiempo de reconexión de los clientes y si algún componente cacheó la IP anterior.

### 10.2 Route 53 y CloudFront

- Route 53: haz fallar el endpoint del health check, o **invierte** el health check, y comprueba la respuesta con `dig` y la herramienta *Test record*. `SetAlarmState` no mueve un health check basado en alarma.
- CloudFront: deniega temporalmente el acceso al origen primario o devuelve uno de los códigos configurados en un entorno de prueba, y comprueba que un `GET` llega al secundario. Un objeto en caché no prueba nada: pide uno no cacheado.
- ARC: cambia los routing controls en ensayos regulares.

### 10.3 AWS Fault Injection Service (FIS)

FIS ejecuta experimentos controlados sobre recursos reales.

| Componente | Función |
|---|---|
| Actions | Qué fallo inyectar, con parámetros y duración. `startAfter` las encadena; sin él, empiezan en paralelo |
| Targets | Recursos por ARN, tags o filtros, con selection mode `ALL`, `COUNT(n)` o `PERCENT(n)` |
| Stop conditions | Alarmas de CloudWatch que detienen el experimento |
| IAM role | Lo que FIS puede hacer, confiando en `fis.amazonaws.com` |
| Logs e informe | CloudWatch Logs, S3 y experiment report |
| Safety lever | Bloquea todos los experimentos de la cuenta y Region |

```yaml
Resources:
  AzStopExperiment:
    Type: AWS::FIS::ExperimentTemplate
    Properties:
      Description: Detener la mitad de las instancias web de una AZ
      RoleArn: !GetAtt FisRole.Arn
      StopConditions:
        - Source: aws:cloudwatch:alarm
          Value: !GetAtt HighErrorRateAlarm.Arn
      Targets:
        webInstances:
          ResourceType: aws:ec2:instance
          ResourceTags:
            chaos: allowed
          Filters:
            - Path: Placement.AvailabilityZone
              Values: [us-west-2a]
            - Path: State.Name
              Values: [running]
          SelectionMode: PERCENT(50)
      Actions:
        stopInstances:
          ActionId: aws:ec2:stop-instances
          Parameters:
            startInstancesAfterDuration: PT10M     # vuelven a los 10 minutos
          Targets:
            Instances: webInstances
      Tags:
        Name: web-az-stop
```

Acciones que conviene reconocer:

| Escenario | Acción |
|---|---|
| Fallo de instancias | `aws:ec2:stop-instances`, `aws:ec2:terminate-instances` |
| Interrupción Spot | `aws:ec2:send-spot-instance-interruptions` |
| Sin capacidad EC2 en una AZ | `aws:ec2:asg-insufficient-instance-capacity-error` |
| CPU, memoria, latencia de red en EC2 | `aws:ssm:send-command` con documentos `AWSFIS-Run-*` |
| Pérdida de conectividad | `aws:network:disrupt-connectivity` |
| Failover de Aurora | `aws:rds:failover-db-cluster` |
| Reinicio de RDS, con failover opcional | `aws:rds:reboot-db-instances` |
| Volumen que no responde | `aws:ebs:pause-volume-io` |
| Réplica DynamoDB desincronizada | `aws:dynamodb:global-table-pause-replication` |
| Errores y latencia en Lambda | `aws:lambda:invocation-error`, `aws:lambda:invocation-add-delay` |
| Pods de EKS y tareas de ECS | `aws:eks:pod-*`, `aws:ecs:task-*` |
| Errores de API de AWS | `aws:fis:inject-api-throttle-error` y similares |

La **scenario library** trae experimentos completos: *AZ Availability: Power Interruption*, *AZ: Application Slowdown*, *Cross-AZ: Traffic Slowdown* y *Cross-Region: Connectivity*.

Puntos finos:

- Una stop condition **detiene, no deshace**. Una instancia terminada no vuelve. Prefiere acciones con duración.
- Las acciones basadas en SSM necesitan SSM Agent e instance profile. Si fallan, la causa más probable es esa.
- *Multi-account experiments*: una cuenta orquestadora y roles en las cuentas de destino. Usa AZ ID.
- FIS se puede lanzar desde un pipeline para validar la resiliencia en cada release, en un entorno previo.
- Experimento útil: hipótesis medible, estado estable, radio de impacto pequeño, condición de parada, conclusión.

### 10.4 Game days

Un game day ensaya personas y procesos además de la tecnología: quién decide, si los permisos funcionan, si el runbook está al día, si las alarmas llegaron. Mide RTO y RPO reales y abre tareas con lo que falló. Realízalo con regularidad y tras cambios de arquitectura.

| Tipo | Alcance |
|---|---|
| Tabletop | Se recorre el runbook hablado |
| Componente | Un failover de base de datos |
| Simulación | FIS en un entorno previo |
| Completo | Producción opera desde la Region de DR un tiempo y vuelve |

## 11. AWS Resilience Hub

Evalúa si una aplicación puede cumplir su RTO y RPO.

1. Define la **application** a partir de stacks de CloudFormation, resource groups, estado de Terraform, clusters EKS o aplicaciones de AppRegistry.
2. Asigna una **resiliency policy** con RTO y RPO por tipo de interrupción: *Application*, *Infrastructure*, *Availability Zone* y *Region*.
3. Ejecuta un **assessment**: estima el RTO y RPO de cada componente y marca `Policy met` o `Policy breached`, con recomendaciones.
4. Aplica recomendaciones: alarmas, SOP como documentos de SSM Automation y experimentos de FIS.
5. Repite. La puntuación de 0 a 100 combina cumplimiento de la política (40%), alarmas, SOP y experimentos (20% cada uno).

Detecta **drift** a diario y avisa por SNS. Se puede llamar desde un pipeline para bloquear un release que rompa la política.

Resilience Hub **estima**; FIS **prueba**; ARC **conmuta**; AWS Backup **conserva**. Muchas preguntas se resuelven asignando el verbo del enunciado al servicio.

Estado actual: en mayo de 2026 AWS lanzó una nueva generación de Resilience Hub, con sistemas, user journeys, descubrimiento de dependencias, análisis de modos de fallo e integración con Organizations. Los clientes existentes pueden seguir con la versión anterior, que es la que describe este apartado y la más probable en el examen.

## 12. Tablas de decisión

| El escenario dice | Elige | Por qué no la alternativa |
|---|---|---|
| RTO 24 h, RPO 24 h, mínimo coste | Backup & restore cross-Region | Pilot light paga réplicas |
| RTO 30 min, RPO de segundos o pocos minutos, coste contenido | Pilot light | Warm standby paga cómputo constante |
| RTO de pocos minutos; debe responder al instante con capacidad reducida | Warm standby | Pilot light no responde hasta encender |
| Sin interrupción perceptible | Active/active | Las demás exigen conmutar |
| Servidores locales, RPO de segundos, RTO de minutos | Elastic Disaster Recovery | Las AMI periódicas dan RPO de horas |
| "Nobody, including root, can delete backups" | Vault Lock en compliance | Governance y las políticas se pueden quitar |
| Restaurar en una cuenta limpia tras ransomware | Logically air-gapped vault compartido por RAM | El vault normal exige copiar antes |
| Mismo plan de backup en 200 cuentas | Organizations backup policies y StackSets para vault y role | Un plan por cuenta no escala |
| Verificar restauraciones de forma periódica | AWS Backup restore testing | Una Lambda propia es más mantenimiento |
| Informe de cumplimiento de backups | Backup Audit Manager | Config por sí solo no cubre jobs |
| Recuperar RDS a las 14:32 de ayer | PITR | Un snapshot diario pierde horas |
| RPO de minutos cross-Region para RDS, barato | Automated backup replication | La read replica cuesta una instancia |
| Validar que la AZ puede caer | FIS, AZ Availability: Power Interruption | Resilience Hub solo estima |
| Demostrar que se cumple RTO/RPO antes de publicar | Resilience Hub en el pipeline | FIS no evalúa la política |
| Migrar Oracle a Aurora PostgreSQL con poco downtime | DMS con CDC | Un snapshot no cambia de motor |

## 13. Trampas y distractores habituales

- "Enable Multi-AZ" como protección frente a corrupción o borrado.
- "Replicate with global tables, so backups are not required".
- "Share the snapshot encrypted with the default `aws/rds` key". Imposible.
- "Copy the KMS key to the other Region". Las claves normales no se copian; se indica una de destino o se usa una multi-Region key.
- "Restore the RDS snapshot into the existing instance". Siempre crea otra.
- "Pilot light can serve traffic immediately".
- "Vault Lock without `ChangeableForDays`" cuando se pide inmutabilidad total: eso es governance.
- "The backup policy creates the vault and role".
- "Use `reboot-db-instance`" sin `--force-failover` para probar Multi-AZ.
- "The FIS stop condition rolls back the changes".
- "Store archives in Deep Archive" con un RTO de una hora.
- "Update Route 53 records manually during failover" cuando se pide no depender del control plane.
- Runbooks, artefactos o secretos guardados solo en la Region que puede caer.

## 14. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| No se crean backups de recursos con el tag correcto | Servicio sin opt-in en la Region, o el role no tiene permisos | Activar el opt-in; añadir las políticas gestionadas de AWS Backup |
| La copia cross-account falla con error de KMS | Recurso cifrado con clave gestionada por AWS, o key policy incompleta | Recifrar con customer managed key y compartirla |
| La copia falla con `AccessDenied` | Falta `CopyIntoBackupVault` en el vault de destino, u opción global desactivada | Corregir la política; activar cross-account backup |
| Los jobs fallan tras activar Vault Lock | Retención fuera de `MinRetentionDays` y `MaxRetentionDays` | Alinear el lifecycle del plan |
| La backup policy de Organizations no genera backups | Vault o role inexistentes en la cuenta | Desplegarlos con StackSets |
| El job expira (`EXPIRED`) | No empezó dentro de la start window | Ampliar la ventana; repartir horarios |
| El PITR en la Region de destino no aparece | La copia de un continuous backup es un snapshot | Usar automated backup replication de RDS |
| La base restaurada no acepta conexiones | Security group o subnet group por defecto | Indicarlos al restaurar |
| Volumen restaurado muy lento | Carga diferida desde el snapshot | Fast snapshot restore o lectura previa |
| La instancia de DR no arranca | AMI o clave KMS inexistentes en la Region | Copiar AMI cifrada con clave local |
| DRS con lag creciente | Ancho de banda insuficiente o TCP 1500 bloqueado | Abrir el puerto; ampliar replication server |
| Experimento FIS en `failed` sin efecto | Targets vacíos, role sin permisos, SSM Agent ausente | Revisar tags, role e instance profile |

## 15. Laboratorio opcional

Coste: RDS Multi-AZ, copias entre Regions y FIS (se cobra por minuto de acción). No uses compliance mode en el laboratorio: no podrás borrar los recovery points hasta que venzan.

1. Crea una RDS for PostgreSQL Multi-AZ pequeña, cifrada con una customer managed key y con el tag `backup=lab`.
2. Crea un vault con lock en **governance** (`MinRetentionDays: 1`), un plan con copia a otra Region y lanza un backup on-demand con `aws backup start-backup-job`.
3. Pide un job con retención superior al máximo del lock y observa el fallo.
4. Ejecuta `reboot-db-instance --force-failover` mientras un script hace `SELECT 1` cada segundo. Anota los segundos de corte: es tu RTO real para ese fallo.
5. Borra una tabla y recupérala con PITR en una instancia nueva. Mide el tiempo.
6. Crea un restore testing plan y revisa la duración que informa.
7. Crea la plantilla FIS del apartado 10.3 sobre un ASG de prueba, con una alarma de errores como stop condition.
8. Limpieza: borra el lock governance, los recovery points de ambas Regions, los vaults, las instancias RDS (incluidas las restauradas) y las claves KMS programadas para borrado.

## 16. Repaso rápido

- RPO son datos; RTO es tiempo de servicio.
- Pilot light: datos vivos y cómputo apagado. Warm standby: responde ya, a menor escala.
- La respuesta correcta es la más barata que cumple RTO y RPO.
- Vault Lock: governance se puede quitar; compliance no, tras un mínimo de 72 h.
- Air-gapped vault: cuenta del servicio, siempre compliance, se comparte por RAM.
- Copias cross-account: misma organización, política en el vault, customer managed key.
- Backup policies: vault y role deben existir en cada cuenta.
- Copia de un continuous backup: snapshot, sin PITR.
- RDS: retención máxima de 35 días; PITR hasta los últimos 5 minutos; siempre instancia nueva.
- Snapshot cifrado a otra Region: clave KMS de destino.
- Object Lock compliance: ni root. Legal hold: sin fecha.
- Glacier Flexible Standard: 3–5 h. Deep Archive Standard: hasta 12 h.
- DRS: RPO de segundos, RTO de minutos, TCP 1500, drills sin impacto.
- `--force-failover` para RDS; `failover-db-cluster` para Aurora.
- Los crash queries de Aurora no provocan failover.
- FIS: actions, targets, stop conditions, role. Parar no es deshacer.
- Resilience Hub estima, FIS prueba, ARC conmuta, Backup conserva.

## 17. Fuentes

- https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html
- https://aws.amazon.com/blogs/architecture/disaster-recovery-dr-architecture-on-aws-part-iii-pilot-light-and-warm-standby/
- https://docs.aws.amazon.com/aws-backup/latest/devguide/backup-feature-availability.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/vault-lock.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/multipartyapproval.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/create-cross-account-backup.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/restore-testing-validation.html
- https://docs.aws.amazon.com/aws-backup/latest/devguide/working-with-audit-frameworks.html
- https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_backup_syntax.html
- https://repost.aws/knowledge-center/backup-organization-backups
- https://repost.aws/knowledge-center/backup-troubleshoot-cross-account-copy
- https://docs.aws.amazon.com/dlm/latest/APIReference/API_CreateLifecyclePolicy.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_CopySnapshot.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/AutomatedBackups.Replicating.Enable.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RebootInstance.html
- https://repost.aws/knowledge-center/share-encrypted-rds-snapshot-kms-key
- https://aws.amazon.com/blogs/database/backup-strategies-for-amazon-dynamodb/
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock-managing.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/restoring-objects-retrieval-options.html
- https://repost.aws/knowledge-center/s3-manage-data-retrieval
- https://docs.aws.amazon.com/drs/latest/userguide/CloudEndure-Concepts.html
- https://docs.aws.amazon.com/drs/latest/userguide/Replication-Related-FAQ.html
- https://docs.aws.amazon.com/storagegateway/latest/vgw/WhatIsStorageGateway.html
- https://docs.aws.amazon.com/filegateway/latest/filefsxw/DocumentHistory.html
- https://docs.aws.amazon.com/systems-manager/latest/userguide/running-automations-multiple-accounts-regions.html
- https://docs.aws.amazon.com/r53recovery/latest/dg/working-with-rs-execution-blocks.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraMySQL.Managing.FaultInjectionQueries.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Managing.FaultInjectionQueries.html
- https://docs.aws.amazon.com/fis/latest/userguide/what-is.html
- https://docs.aws.amazon.com/fis/latest/userguide/fis-actions-reference.html
- https://docs.aws.amazon.com/fis/latest/userguide/scenario-library-scenarios.html
- https://docs.aws.amazon.com/fis/latest/userguide/multi-account.html
- https://aws.amazon.com/blogs/mt/how-to-use-the-aws-resilience-hub-score/
- https://docs.aws.amazon.com/resilience-hub/latest/userguide/next-gen-what-changes.html
