# 18. Protección de red y de datos

## 1. Qué cubre del exam guide y por qué importa

Task statement **6.2: Apply automation for security controls and data protection** (dominio 6, 17 %).

Conocimientos: componentes de seguridad de red (security groups, NACLs, routing, AWS Network Firewall, AWS WAF, AWS Shield), certificados y PKI, y gestión de datos (clasificación, cifrado, gestión de keys, control de acceso).

Skills: automatizar controles en entornos multi-account y multi-Region (Security Hub, Organizations, Control Tower, Systems Manager), combinar controles en defensa en profundidad, automatizar el descubrimiento de datos sensibles con Macie, y cifrar en tránsito y en reposo (KMS, CloudHSM, ACM).

La palabra clave es **automation**. Entre dos opciones que protegen lo mismo, el examen prefiere la que se aplica sola a cuentas nuevas y corrige desviaciones: Firewall Manager antes que un script por cuenta, un SCP antes que una guía, Config con remediación antes que una revisión mensual.

## 2. Seguridad de red en la VPC

### 2.1 Security groups y NACLs

| | Security group (SG) | Network ACL (NACL) |
|---|---|---|
| Se aplica a | ENI | Subnet |
| Estado | **Stateful**: la respuesta pasa sola | **Stateless**: hay que permitir la vuelta |
| Reglas | Solo Allow | Allow y **Deny** |
| Evaluación | Se evalúan todas | Por número, de menor a mayor; gana la primera que coincide |
| Referencia | CIDR, prefix list, **otro SG** | Solo CIDR |
| Por defecto | SG nuevo: sin inbound, todo outbound | La default permite todo; una custom deniega todo |

Consecuencias que se preguntan:

- **Bloquear una IP concreta**: el SG no puede (no tiene Deny). Se hace con NACL, WAF (si es HTTP) o Network Firewall.
- **NACL y puertos efímeros**: si permites entrada a 443, debes permitir salida a 1024-65535 hacia el cliente. "Conecta desde la misma subnet pero no desde otra" suele ser esto.
- La NACL **no** filtra tráfico entre instancias de la misma subnet. El SG sí.
- **Cambiar un SG no corta conexiones ya rastreadas** (tracked connections). Importa al aislar una instancia comprometida: complementa con una regla Deny en la NACL.
- Ni SG ni NACL filtran el tráfico al resolver DNS de Amazon (`VPC+2`), a IMDS ni al Time Sync. Para DNS usas Route 53 Resolver DNS Firewall.
- Encadenar SGs (el SG de la app acepta solo del SG del ALB) es mejor que CIDRs: sobrevive al auto scaling.

```mermaid
flowchart TB
  I["Internet"] -->|"443 desde 0.0.0.0/0"| A["ALB<br/>sg-alb"] -->|"8080 solo desde sg-alb"| P["App<br/>sg-app"] -->|"5432 solo desde sg-app"| D[("DB, sg-db<br/>subnet sin ruta<br/>a Internet")]:::key
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

### 2.2 Routing como control de seguridad

- **Subnet pública**: su route table tiene `0.0.0.0/0` al internet gateway. **Privada**: sale por NAT gateway. **Aislada**: sin ruta a Internet.
- **Gateway route tables (ingress routing)**: una route table asociada al IGW o VGW que manda el tráfico entrante a un endpoint de firewall antes de llegar a la subnet.
- **Transit Gateway route tables**: separan prod y dev. Sin ruta (o con ruta blackhole) no hay comunicación, sea cual sea el SG.
- **VPC Block Public Access (BPA)**: interruptor por cuenta y Región que bloquea el tráfico de los internet gateways aunque exista la ruta. Modos `block-bidirectional` y `block-ingress`; en ingress-only siguen funcionando NAT gateways y egress-only internet gateways. Admite *exclusions* por VPC o subnet y se puede imponer con una **declarative policy** de Organizations.

### 2.3 VPC endpoints y sus políticas

| | Gateway endpoint | Interface endpoint (PrivateLink) |
|---|---|---|
| Servicios | S3 y DynamoDB | La mayoría de servicios AWS, SaaS y servicios propios |
| Mecanismo | Entrada en la route table (prefix list) | ENI con IP privada y DNS privado |
| Coste | Sin cargo | Por hora y AZ, más datos |
| Security group | No | Sí |
| Desde on-premises, peering o TGW | No | Sí |
| Endpoint policy | Sí | Sí, en la mayoría |

La **endpoint policy** limita qué se puede hacer *a través* del endpoint. Evita la exfiltración a un bucket ajeno: aunque un atacante dentro de la VPC tenga sus propias credenciales, el endpoint solo deja llegar a buckets de tu organización.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "OnlyOrgPrincipalsAndOrgResources",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": "*",
      "Condition": {
        "StringEquals": {
          "aws:PrincipalOrgID": "o-exampleorgid",
          "aws:ResourceOrgID": "o-exampleorgid"
        }
      }
    }
  ]
}
```

Cuidado: las capas de imágenes de ECR y los repositorios de Amazon Linux salen de buckets S3 **de AWS**, fuera de tu organización. Una política como la anterior los rompe; añade un statement que permita `s3:GetObject` en esos buckets concretos.

En el sentido contrario, la **bucket policy** puede exigir el endpoint:

```json
{
  "Sid": "DenyUnlessFromEndpoint",
  "Effect": "Deny",
  "Principal": "*",
  "Action": ["s3:GetObject", "s3:PutObject"],
  "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
  "Condition": { "StringNotEquals": { "aws:SourceVpce": "vpce-0123456789abcdef0" } }
}
```

Efecto secundario: nadie lee desde la consola, ni un servicio de AWS que acceda por su cuenta.

Para tener ECS o EKS en subnets privadas **sin NAT** hacen falta como mínimo: `ecr.api`, `ecr.dkr`, S3 gateway, `logs`, y según el caso `sts`, `secretsmanager`, `ssm`. Session Manager necesita `ssm` y `ssmmessages` (`ec2messages` según versión y Región).

## 3. AWS Network Firewall y DNS Firewall

### 3.1 AWS Network Firewall

Firewall gestionado, stateful, con IDS/IPS, para tráfico de VPC en capas 3 a 7.

**Componentes**: *firewall* (endpoints en una subnet dedicada por AZ), *firewall policy* y *rule groups*.

```mermaid
flowchart TB
  P["Paquete"] --> S["<b>Motor STATELESS</b><br/>reglas por prioridad, 5-tupla"]
  S -->|"pass"| O["Sale"]:::ok
  S -->|"drop"| X["Descartado"]:::bad
  S -->|"forward to stateful"| F["<b>Motor STATEFUL (Suricata)</b><br/>5-tupla con estado<br/>domain list (Host en HTTP, SNI en TLS)<br/>reglas Suricata (IDS/IPS)<br/>managed rule groups"]:::key
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

**Orden stateful**:

- *Action order* (por defecto): primero `pass`, luego `drop`/`reject`, después `alert`, sin importar cómo las escribiste.
- *Strict order*: por prioridad de grupo y orden de regla, con default actions elegibles (`drop all`, `drop established`, `alert all`, `alert established`). Es el recomendado para un allowlist.

Regla Suricata que solo permite TLS hacia un dominio (con strict order y `drop established`):

```text
pass tls $HOME_NET any -> $EXTERNAL_NET 443 (tls.sni; dotprefix; content:".example.com"; endswith; msg:"permitido example.com"; flow:to_server, established; sid:1000001; rev:1;)
```

**Despliegues**:

1. *Distribuido*: endpoints en cada VPC.
2. *Centralizado con inspection VPC*: los spokes van por Transit Gateway a una VPC de inspección. Hay que activar **appliance mode** en el attachment de esa VPC, o el tráfico de ida y vuelta puede cruzar AZs distintas y el motor stateful lo descarta por ver solo la mitad del flujo.
3. *Transit gateway-attached firewall*: el firewall se adjunta directamente al TGW y AWS gestiona la VPC. Menos piezas; sigues configurando rutas estáticas en el TGW.

**Logs**: alert, flow y TLS, a S3, CloudWatch Logs o Firehose. Solo los genera el motor stateful. Con **TLS inspection** descifra usando certificados de ACM; sin ella solo ve el SNI.

### 3.2 Route 53 Resolver DNS Firewall

Filtra las consultas DNS que pasan por el Resolver de la VPC. Rule groups con domain lists propias o gestionadas por AWS (malware, botnet, GuardDuty threat list).

- Acciones: `ALLOW`, `ALERT` (deja pasar y registra), `BLOCK` con respuesta `NODATA`, `NXDOMAIN` u `OVERRIDE` (CNAME a un sinkhole).
- **DNS Firewall Advanced** detecta DNS tunneling y dominios generados por algoritmo (DGA) por comportamiento, con un umbral de confianza. En estas reglas no existe `ALLOW`.
- **Fail open** configurable por VPC: si el firewall no responde, ¿dejas resolver o no? Disponibilidad frente a seguridad.
- Solo ve lo que pasa por el Resolver. Si una instancia pregunta a `8.8.8.8` o usa DNS over HTTPS, lo evita. Se complementa bloqueando el puerto 53 saliente y con Network Firewall.
- Los resultados se ven en **Resolver query logs** (`firewall_rule_action`).

| Requisito | Servicio |
|---|---|
| Bloquear resolución de dominios maliciosos en 100 VPCs | DNS Firewall + Firewall Manager |
| Evitar exfiltración por DNS tunneling | DNS Firewall Advanced |
| Permitir egress solo a ciertos dominios, también inspeccionando protocolo | Network Firewall (stateful domain list) |
| IPS con firmas para tráfico este-oeste | Network Firewall centralizado |
| Bloquear SQL injection en un ALB | WAF, no Network Firewall |

## 4. AWS WAF, Shield y Firewall Manager

### 4.1 AWS WAF

Firewall de capa 7. Se asocia a CloudFront, Application Load Balancer, API Gateway **REST** APIs y AppSync, y también a Cognito user pools, App Runner, Verified Access y Amplify. **No** se asocia a un Network Load Balancer, a una instancia EC2 ni directamente a una HTTP API de API Gateway (para esa, pon CloudFront delante).

**Scope**: `REGIONAL` (misma Región que el recurso) o `CLOUDFRONT`, que se crea **siempre en us-east-1**. "Terraform falla al asociar la web ACL a la distribución" casi siempre es esto.

**Nombres actuales**: la consola nueva llama *protection pack* a la web ACL; la API sigue usando web ACL. **AWS WAF Classic** llegó al final de su vida el 7 de octubre de 2026.

**Evaluación**: reglas por prioridad ascendente. Acciones terminantes: `Allow`, `Block`. No terminante: `Count`. `CAPTCHA` y `Challenge` terminan o no según si el cliente presenta un token válido. Si nada coincide, se aplica la default action.

**Tipos de reglas**:

- Condiciones propias: IP set, geo match, string/regex, size, SQLi, XSS, labels.
- **AWS Managed Rules**: Core rule set (`AWSManagedRulesCommonRuleSet`), Known bad inputs, SQL database, IP reputation, Anonymous IP. Con cargo extra: Bot Control, Account Takeover Prevention (ATP) y Account Creation Fraud Prevention (ACFP).
- Rule groups propios o de Marketplace.
- **Rate-based rules**: cuentan peticiones por clave de agregación en una ventana de 60, 120, 300 o 600 segundos; límite mínimo actual de 10 (100 en material antiguo). El valor es aproximado: se reevalúa cada unos 10 segundos. Agrupan por IP, IP reenviada (`X-Forwarded-For`), header, cookie, query, etc. Con *scope-down statement* limitas a `/login`.

```yaml
Resources:
  WebAcl:
    Type: AWS::WAFv2::WebACL
    Properties:
      Name: app-acl
      Scope: REGIONAL            # CLOUDFRONT solo en us-east-1
      DefaultAction: { Allow: {} }
      VisibilityConfig:
        SampledRequestsEnabled: true
        CloudWatchMetricsEnabled: true
        MetricName: app-acl
      Rules:
        - Name: login-rate-limit
          Priority: 0
          Action: { Block: {} }
          Statement:
            RateBasedStatement:
              Limit: 100
              EvaluationWindowSec: 300
              AggregateKeyType: IP
              ScopeDownStatement:
                ByteMatchStatement:
                  FieldToMatch: { UriPath: {} }
                  PositionalConstraint: STARTS_WITH
                  SearchString: /login
                  TextTransformations: [{ Priority: 0, Type: LOWERCASE }]
          VisibilityConfig:
            SampledRequestsEnabled: true
            CloudWatchMetricsEnabled: true
            MetricName: login-rate-limit
        - Name: aws-common
          Priority: 10
          OverrideAction: { Count: {} }   # empezar en Count; luego None
          Statement:
            ManagedRuleGroupStatement:
              VendorName: AWS
              Name: AWSManagedRulesCommonRuleSet
          VisibilityConfig:
            SampledRequestsEnabled: true
            CloudWatchMetricsEnabled: true
            MetricName: aws-common
```

`OverrideAction` es para rule groups; `Action`, para reglas sueltas. Poner `Action` en un managed rule group es un error de template.

**Desplegar sin bloquear clientes legítimos**: `Count`, analizar logs y métricas, excluir las reglas con falsos positivos (rule action override), y pasar a `Block`.

**Logging**: un único destino por web ACL: CloudWatch Logs, S3 o Firehose, y su nombre **debe empezar por `aws-waf-logs-`**. Para CloudFront, el log group debe estar en us-east-1. Permite redactar campos y filtrar. Security Lake puede recoger logs aparte.

**Que nadie se salte CloudFront**: el ALB acepta solo la managed prefix list de CloudFront más un header secreto verificado por WAF o el listener; o bien **CloudFront VPC origins**, que permite un ALB interno. Para S3, Origin Access Control (OAC).

### 4.2 AWS Shield

| | Standard | Advanced |
|---|---|---|
| Coste | Incluido, automático | Suscripción con compromiso anual, cubre toda la familia de facturación consolidada |
| Capas | 3 y 4 | 3, 4 y 7 (con WAF) |
| Recursos | Todos | CloudFront, Route 53 hosted zones, Global Accelerator, ELB, Elastic IPs (EC2, NLB) |
| Visibilidad | Básica | Métricas y diagnósticos (`DDoSDetected`) |
| Soporte | - | Shield Response Team (SRT); requiere plan de soporte Business o Enterprise |
| Coste por ataque | - | Cost protection: créditos por el escalado causado por DDoS |
| WAF | Aparte | Incluye el coste estándar de WAF en recursos protegidos, hasta 1.500 WCU |
| Automático en L7 | - | Automatic application layer DDoS mitigation |

- **Proactive engagement**: el SRT te contacta, pero exige **health checks de Route 53** asociados al recurso protegido. Dato clásico de examen.
- "Protección de costes por DDoS" o "equipo 24/7 durante el ataque" = Advanced. "HTTP flood contra /search, presupuesto limitado" = WAF rate-based rule.

### 4.3 AWS Firewall Manager

Aplica políticas de firewall a toda la organización y a **recursos y cuentas futuras**. Requisitos: Organizations con all features, cuenta administradora de Firewall Manager, **AWS Config** habilitado en cada cuenta y Región, y AWS RAM para políticas de Network Firewall y DNS Firewall.

Tipos de política: AWS WAF, Shield Advanced, security groups, network ACLs, Network Firewall, Route 53 Resolver DNS Firewall y firewalls de terceros.

- En la política **WAF**, los *first rule groups* y *last rule groups* son tuyos; el equipo de la app añade reglas en medio.
- En **security groups**: *common* (replica un SG), *content audit* (detecta reglas prohibidas como 22 abierto a todo Internet) y *usage audit* (SGs redundantes o sin usar).
- Con **auto remediation**, asocia y corrige; sin ella, solo informa.

"Todas las cuentas, presentes y futuras, deben tener la misma web ACL en sus ALB": Firewall Manager, no StackSets (StackSets no detecta ALBs nuevos ni corrige cambios).

## 5. Certificados, TLS y PKI

### 5.1 AWS Certificate Manager (ACM)

| | Público de ACM | Exportable público | Privado (AWS Private CA) | Importado |
|---|---|---|---|---|
| Emisor | Amazon Trust Services | Amazon Trust Services | Tu CA privada | Tercero |
| Confianza | Navegadores | Navegadores | Solo quien confíe en tu root | Según emisor |
| Private key | No se obtiene | Exportable | Exportable | La tienes tú |
| Renovación | Gestionada | Gestionada, pero tú redespliegas | Gestionada si se pidió con ACM | **Manual**: reimportar |
| Uso | Servicios integrados | EC2, on-premises, contenedores | mTLS, tráfico interno | Servicios integrados |

**Vigencia actual (verificada)**: los certificados públicos de ACM duran **198 días** y se renuevan **45 días** antes de caducar. Los antiguos de 395 días se renuevan 60 días antes y pasan a 198. Responde al calendario del CA/Browser Forum: máximo 200 días desde marzo de 2026, 100 desde marzo de 2027 y 47 desde marzo de 2029. El examen puede seguir usando "13 meses" (395 días) y "60 días". La lección práctica: con vidas cada vez más cortas, la renovación manual no es viable.

**Validación**:

- **DNS**: un CNAME por dominio. Mientras el CNAME siga publicado y el certificado **esté en uso** por un servicio AWS, la renovación es automática. Es la respuesta preferida.
- **Email**: alguien debe pulsar un enlace en **cada** renovación. Causa típica de caducidad.
- **HTTP**: solo para CloudFront, con la característica de distribution tenants.

**Regiones**: ACM es regional. Para **CloudFront**, el certificado debe estar en **us-east-1**. Para un ALB, en la Región del ALB. Un despliegue en tres Regiones con CloudFront delante necesita cuatro certificados si us-east-1 no es una de ellas. Los certificados no se comparten entre cuentas: se solicita uno en cada una.

**Eventos** (EventBridge, `source: aws.acm`):

- `ACM Certificate Approaching Expiration`: diario; desde 45 días antes para privados e importados y 30 días antes para públicos. Configurable con `PutAccountConfiguration`.
- `ACM Certificate Renewal Action Required`, `ACM Certificate Available`, `ACM Certificate Expired` (este último no existe para importados), `ACM Certificate Revoked`.
- Además, métrica de CloudWatch `DaysToExpiry` y regla de Config `acm-certificate-expiration-check`.

```json
{
  "source": ["aws.acm"],
  "detail-type": ["ACM Certificate Approaching Expiration"],
  "detail": { "DaysToExpiry": [{ "numeric": ["<=", 30] }] }
}
```

### 5.2 AWS Private CA

- Jerarquía recomendada: root CA con uso mínimo y subordinate CAs para emitir.
- Modos: **general-purpose** (cualquier vigencia) y **short-lived** (hasta 7 días, CA más barata). El modo no se cambia después.
- Se comparte entre cuentas con **AWS RAM**: una CA central, y cada cuenta pide certificados con ACM.
- ACM renueva solo los certificados pedidos a través de ACM (`RequestCertificate`), **no** los emitidos directamente con `IssueCertificate`.
- Usos: mTLS, IAM Roles Anywhere, ECS Service Connect TLS, Kubernetes con cert-manager, VPN.

### 5.3 TLS en Elastic Load Balancing y CloudFront

| Requisito | Diseño |
|---|---|
| Terminar TLS y enrutar por path | ALB con HTTPS listener |
| Cifrado hasta la instancia | ALB HTTPS + target group HTTPS (descifra y vuelve a cifrar). El ALB **no valida** el certificado del target, así que uno autofirmado sirve |
| Que el balanceador **nunca** vea texto claro | NLB con listener **TCP** 443 (passthrough); el certificado vive en el target |
| Descargar TLS en capa 4 con IP fija | NLB con listener **TLS** |
| Varios dominios en un listener | SNI con varios certificados |
| Autenticar clientes con certificado | mTLS en ALB (verify con trust store, o passthrough) o en API Gateway |
| Obligar a TLS 1.2 o superior | Security policy del listener; minimum protocol version en CloudFront |

- Redirección HTTP a HTTPS: acción `redirect` 301 en el listener 80, o *viewer protocol policy* `redirect-to-https` en CloudFront.
- En CloudFront hay dos tramos: viewer y origin. "End-to-end encryption" exige configurar ambos (*origin protocol policy* `https-only`), y el certificado del origen debe ser de una CA de confianza.

## 6. AWS KMS a fondo

### 6.1 Tipos de keys

| | AWS owned | AWS managed (`aws/servicio`) | Customer managed |
|---|---|---|---|
| Visible en tu cuenta | No | Sí | Sí |
| Editar key policy | No | **No** | Sí |
| Uso cross-account | No | **No** | Sí |
| Rotación | La decide el servicio | Automática cada año | Opcional: 90 a 2.560 días; default 365 |
| Borrado | No | No | Sí, 7 a 30 días |
| Coste mensual | No | No | Sí |

Por tipo criptográfico: simétrica (AES-256-GCM, la que usan los servicios AWS), asimétrica (RSA, ECC y otras, para cifrar o firmar fuera de AWS) y HMAC. Por origen: `AWS_KMS`, `EXTERNAL` (material importado), `AWS_CLOUDHSM` y `EXTERNAL_KEY_STORE`.

### 6.2 Envelope encryption

KMS cifra directamente hasta **4 KB**. Para más, usa una **data key**:

```mermaid
sequenceDiagram
  participant A as Aplicación
  participant K as KMS
  rect rgba(128,128,128,0.12)
  Note over A,K: Cifrar
  A->>K: GenerateDataKey(KeyId)
  K-->>A: Plaintext DK + CiphertextBlob DK
  Note over A: Cifra los datos con<br/>la Plaintext DK (AES local)
  Note over A: Borra la Plaintext DK y guarda<br/>datos cifrados + DK cifrada
  end
  rect rgba(128,128,128,0.12)
  Note over A,K: Descifrar
  A->>K: Decrypt(DK cifrada)
  K-->>A: Plaintext DK
  Note over A: Descifra los datos<br/>(AES local)
  end
```

Los datos nunca viajan a KMS. Permisos: quien **escribe** necesita `kms:GenerateDataKey`; quien **lee**, `kms:Decrypt`. En S3, un multipart upload con SSE-KMS necesita **ambos**. Si solo `PutObject` grande falla, es esto.

**Encryption context**: pares clave-valor no secretos, autenticados (AAD). Hay que presentar los mismos al descifrar; aparecen en CloudTrail y sirven como condición (`kms:EncryptionContext:clave`). S3 usa el ARN del objeto o, con bucket key, el del bucket.

### 6.3 Key policy, IAM y grants

La **key policy** es la autoridad. El statement por defecto:

```json
{
  "Sid": "Enable IAM User Permissions",
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111122223333:root" },
  "Action": "kms:*",
  "Resource": "*"
}
```

No da acceso a nadie por sí mismo: **habilita** que las políticas IAM de la cuenta funcionen sobre la key. Si lo quitas y te equivocas con los administradores, la key queda inmanejable y hay que recurrir a AWS Support.

| Mecanismo | Úsalo para |
|---|---|
| Key policy | Administradores, usuarios principales, otras cuentas, servicios |
| IAM policy | Permisos por equipo, si la key policy delega en la cuenta |
| **Grant** | Permisos temporales y programáticos, normalmente los crean servicios (EBS, RDS, Auto Scaling). Solo conceden; se revocan o retiran |

Los grants son eventualmente consistentes: si usas uno recién creado, pasa el **grant token** o reintenta.

Key policy con separación de funciones, uso solo a través de un servicio y cross-account:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "EnableIAM",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:root" },
      "Action": "kms:*",
      "Resource": "*"
    },
    {
      "Sid": "UseOnlyThroughS3",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111122223333:role/app" },
      "Action": ["kms:Decrypt", "kms:GenerateDataKey"],
      "Resource": "*",
      "Condition": {
        "StringEquals": { "kms:ViaService": "s3.us-east-1.amazonaws.com" }
      }
    },
    {
      "Sid": "ConsumerAccountUse",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::444455556666:root" },
      "Action": ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:DescribeKey"],
      "Resource": "*"
    },
    {
      "Sid": "ConsumerAccountGrantsForAwsResources",
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::444455556666:root" },
      "Action": "kms:CreateGrant",
      "Resource": "*",
      "Condition": { "Bool": { "kms:GrantIsForAWSResource": "true" } }
    }
  ]
}
```

- `kms:ViaService`: la key solo se usa cuando la petición llega por ese servicio. Impide llamar a `Decrypt` directamente.
- **Cross-account**: key policy en la cuenta dueña **y** IAM policy en la otra, referenciando el **ARN completo** de la key. Los alias no sirven como resource en otra cuenta.

**Caso AMI compartida con Auto Scaling**: la cuenta destino lanza instancias desde una AMI cifrada con la key de otra cuenta y fallan con `Client.InternalError`. El service-linked role de Auto Scaling necesita un **grant** creado desde la cuenta del ASG (aquí la condición `GrantIsForAWSResource` estorbaría, porque lo creas tú con la CLI):

```bash
aws kms create-grant \
  --key-id arn:aws:kms:us-west-2:444455556666:key/1a2b3c4d-5e6f-1a2b-3c4d-5e6f1a2b3c4d \
  --grantee-principal arn:aws:iam::111122223333:role/aws-service-role/autoscaling.amazonaws.com/AWSServiceRoleForAutoScaling \
  --operations Decrypt Encrypt GenerateDataKey GenerateDataKeyWithoutPlaintext \
    ReEncryptFrom ReEncryptTo CreateGrant DescribeKey
```

### 6.4 Rotación

| | Automática | On-demand | Manual |
|---|---|---|---|
| Qué cambia | Material nuevo, **misma key** (ID, ARN, alias) | Igual, al instante | **Key nueva**; mueves el alias |
| Soporta | Simétricas con origen `AWS_KMS` | Simétricas `AWS_KMS` y también `EXTERNAL` (importando antes el material nuevo) | Todo: asimétricas, HMAC, custom key stores |
| Frecuencia | 90 a 2.560 días | Máximo 25 veces por key | La que quieras |
| Datos antiguos | Se descifran solos | Igual | Conserva la key antigua |

- La rotación **no** vuelve a cifrar datos ni data keys existentes. Ante compromiso de una data key hay que recifrar.
- La FAQ de KMS aún menciona 10 rotaciones on-demand; la referencia de la API indica **25**.
- La rotación manual funciona porque el ciphertext simétrico lleva dentro el ID de la key: `Decrypt` encuentra la antigua mientras exista. Las apps usan un **alias**.

### 6.5 Multi-Region keys

Keys con el mismo ID (`mrk-...`) y el mismo material en varias Regiones: cifras en una y descifras en otra sin llamada cross-Region.

- **Compartido**: ID, material, spec, uso y rotación (se configura en la primaria).
- **Independiente**: key policy, alias, grants, tags, estado. Hay que replicar la política tú mismo.
- No se convierte una single-Region en multi-Region: se crea nueva.
- Úsalas para client-side encryption global, DynamoDB global tables con cifrado en cliente, DR con datos cifrados por la app o Identity Center multi-Region.
- **No** son necesarias para copiar snapshots o replicar S3 entre Regiones: esos servicios descifran y recifran con una key del destino. S3 replication trata las multi-Region keys como si fueran keys independientes.

### 6.6 Throttling y S3 Bucket Keys

Cada cuenta y Región tiene cuota de operaciones criptográficas por segundo. Una carga con millones de objetos SSE-KMS recibe `ThrottlingException`.

1. **S3 Bucket Keys**: S3 usa una key intermedia por bucket y reduce mucho las llamadas y el coste. Afecta a objetos nuevos; el encryption context pasa a ser el ARN del **bucket** (revisa políticas que comparen el ARN del objeto) y verás menos eventos en CloudTrail.
2. Caché de data keys con el AWS Encryption SDK.
3. Backoff exponencial con jitter.
4. Aumentar la cuota en Service Quotas.

En cross-account, las llamadas cuentan contra la cuenta que hace la petición.

### 6.7 Deshabilitar y borrar

- `ScheduleKeyDeletion`: espera de **7 a 30 días** (default 30). En `PendingDeletion` no se puede usar; `CancelKeyDeletion` la recupera (queda deshabilitada). Tras el plazo, los datos son **irrecuperables**.
- Antes de borrar: **deshabilita**, busca usos en CloudTrail, y crea una alarma sobre intentos de uso (metric filter de `is pending deletion`).
- El **material importado** sí se borra al instante con `DeleteImportedKeyMaterial`, y puede tener fecha de expiración.
- Detección y prevención: EventBridge sobre `ScheduleKeyDeletion` y `DisableKey`; SCP que los niegue salvo a un role de seguridad.

```json
{
  "source": ["aws.kms"],
  "detail-type": ["AWS API Call via CloudTrail"],
  "detail": {
    "eventSource": ["kms.amazonaws.com"],
    "eventName": ["ScheduleKeyDeletion", "DisableKey", "PutKeyPolicy"]
  }
}
```

### 6.8 CloudHSM y custom key stores

| Requisito | Elige |
|---|---|
| Cifrado integrado, control de políticas, auditoría | KMS |
| HSM **single-tenant** bajo tu control, PKCS#11, JCE, Oracle TDE, SSL offload | **AWS CloudHSM** |
| Material en HSM propio **e** integración con EBS, S3, RDS | KMS **custom key store** con CloudHSM |
| Material **fuera de AWS** por regulación | KMS external key store (XKS) |
| Traer tu propio material, sin operar HSM | KMS con imported key material |

En CloudHSM, AWS no tiene acceso a las keys: si pierdes las credenciales de los usuarios del HSM, se pierden. HA: al menos dos HSM en AZs distintas. Los custom key stores tienen más latencia, menos TPS, no soportan rotación automática y no cubren cargas intensivas. Los HSM de KMS también están validados con FIPS 140-3 nivel 3 (nivel concreto por Región sin verificar), así que "necesito FIPS" por sí solo no obliga a CloudHSM; "single-tenant" o "control exclusivo" sí.

## 7. Cifrado por servicio y cómo cifrar lo existente

| Servicio | ¿Se puede activar en un recurso existente? | Cómo cifrar lo existente |
|---|---|---|
| **EBS** | No | Snapshot, crear volumen cifrado (o copiar el snapshot cifrándolo) y sustituir |
| **RDS** | No | Blue/green con `TargetKmsKeyId`, read replica cifrada y promover, o restaurar snapshot con `KmsKeyId` |
| **Aurora** | No | Restaurar el snapshot en un cluster cifrado |
| **EFS** | No (se elige al crear) | Crear otro file system cifrado y copiar con AWS DataSync o AWS Backup |
| **S3** | Sí, para objetos nuevos | Cambiar default encryption y recifrar los antiguos con S3 Batch Operations (Copy) o `CopyObject` |
| **DynamoDB** | Siempre cifrada; se puede cambiar el tipo de key | `UpdateTable` |
| **SQS / SNS** | Sí | Cambiar el atributo; mensajes ya encolados no se recifran |
| **CloudWatch Logs** | Sí | `associate-kms-key`; solo eventos nuevos |
| **Redshift** | Sí, migra en segundo plano | `modify-cluster` |
| **ElastiCache (Redis/Valkey)** | At-rest solo al crear | Restaurar un backup en un cluster nuevo |

### 7.1 EBS

```bash
aws ec2 enable-ebs-encryption-by-default --region us-east-1
aws ec2 modify-ebs-default-kms-key-id --kms-key-id alias/ebs-cmk --region us-east-1
```

- Es un ajuste **por cuenta y Región**: hay que activarlo en todas (StackSets, declarative policy, Control Tower). No afecta a lo existente.
- Un snapshot cifrado con `aws/ebs` **no se puede compartir** con otra cuenta: cópialo con una customer managed key.
- La detección continua: Config `encrypted-volumes` y `ec2-ebs-encryption-by-default`.

### 7.2 RDS: lo que cambió

La respuesta clásica: snapshot sin cifrar, **copiar** el snapshot habilitando cifrado, restaurar y redirigir. Sigue siendo válida, pero hoy la documentación de RDS admite además:

- **Blue/green deployment** con una key de destino: green cifrado y sincronizado, switchover breve. Es el de menor downtime.
- **Read replica cifrada** de una instancia sin cifrar, en la misma Región; luego se promueve.
- **Restaurar directamente** un snapshot sin cifrar especificando `KmsKeyId`, sin el paso de copia.

Estos métodos aplican a DB instances Single-AZ y Multi-AZ, no a Multi-AZ DB clusters. Material antiguo, incluidos artículos de AWS todavía publicados, afirma que no se puede crear una réplica cifrada de una instancia sin cifrar. En el examen: si solo aparece "copiar el snapshot cifrado y restaurar", es correcta; "modificar la instancia para habilitar cifrado" **siempre** es falsa.

TLS a RDS: `rds.force_ssl=1` en PostgreSQL y SQL Server, `require_secure_transport=ON` en MySQL, y el bundle de CA de RDS en el cliente.

### 7.3 EFS

En reposo: solo al crear. En tránsito: montar con el mount helper y la opción `tls`; se impone con una file system policy que deniegue `aws:SecureTransport=false`.

## 8. Amazon S3

### 8.1 Cifrado por defecto

- Desde enero de 2023 todo objeto nuevo se cifra al menos con **SSE-S3**, sin coste.
- **SSE-KMS**: control de acceso y auditoría por key. **DSSE-KMS**: doble capa para requisitos específicos.
- **SSE-C**: desde abril de 2026 está **deshabilitado por defecto** en buckets nuevos (y en buckets existentes de cuentas sin objetos SSE-C). Las escrituras con SSE-C dan 403 salvo que lo habilites con `PutBucketEncryption`.
- Pedir "obligar el cifrado" con un `Deny` cuando falta el header `x-amz-server-side-encryption` ya es innecesario para SSE-S3 y **rompe** clientes que confían en el default. Úsalo para exigir una **key concreta**.

### 8.2 Bucket policy: TLS y KMS obligatorios

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::amzn-s3-demo-bucket", "arn:aws:s3:::amzn-s3-demo-bucket/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    },
    {
      "Sid": "DenyOldTls",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::amzn-s3-demo-bucket", "arn:aws:s3:::amzn-s3-demo-bucket/*"],
      "Condition": { "NumericLessThan": { "s3:TlsVersion": "1.2" } }
    },
    {
      "Sid": "DenyExplicitNonKms",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
      "Condition": {
        "StringNotEqualsIfExists": { "s3:x-amz-server-side-encryption": "aws:kms" }
      }
    },
    {
      "Sid": "DenyWrongKey",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::amzn-s3-demo-bucket/*",
      "Condition": {
        "ArnNotEqualsIfExists": {
          "s3:x-amz-server-side-encryption-aws-kms-key-id": "arn:aws:kms:us-east-1:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
        }
      }
    }
  ]
}
```

En un `Deny`, un operador negado con `IfExists` también coincide cuando la clave falta, así que esas dos últimas reglas obligan a enviar los headers. Si quieres aceptar clientes sin header que caen en el default del bucket (configurado con esa misma key), añade `"Null": {"s3:x-amz-server-side-encryption": "false"}` y su equivalente para el key ID.

El recurso debe incluir el bucket **y** `/*`: el error más común es poner solo uno.

### 8.3 Block Public Access

Cuatro ajustes: `BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, `RestrictPublicBuckets`. Se aplican a nivel de bucket, access point, **cuenta** y organización; gana el más restrictivo. Activado por defecto en buckets nuevos, junto con ACLs deshabilitadas.

- Prevenir: BPA a nivel de cuenta + SCP que niegue `s3:PutAccountPublicAccessBlock` y `s3:PutBucketPublicAccessBlock` a todos salvo un role.
- Detectar: Config `s3-bucket-level-public-access-prohibited`, `s3-bucket-public-read-prohibited`; Access Analyzer; Macie.
- Corregir: remediación de Config con `AWS-DisableS3BucketPublicReadWrite`.

### 8.4 Object Lock, versioning y replicación

| | Governance | Compliance | Legal hold |
|---|---|---|---|
| Duración | Período de retención | Período de retención | Hasta que se quite |
| ¿Se puede saltar? | Con `s3:BypassGovernanceRetention` y el header | **Nadie, ni root** | Quien tenga `s3:PutObjectLegalHold` |
| ¿Acortar? | Con el permiso | No | - |

Requiere versioning. "WORM para auditores, nadie puede borrar durante 7 años": compliance mode. "Protección contra borrado accidental, con excepción de un admin": governance. Object Lock protege **versiones**: un `DELETE` normal sigue creando un delete marker.

Contra ransomware: versioning + Object Lock + replicación a otra cuenta (con cambio de owner) o AWS Backup con Vault Lock.

### 8.5 Access points y acceso compartido

- **Access points**: endpoints con su propia política. "Un bucket compartido por 30 equipos y una bucket policy ilegible" apunta aquí. Pueden restringirse a una VPC (`NetworkOrigin: VPC`). La bucket policy delega con `s3:DataAccessPointAccount`.
- **Multi-Region access points**: un endpoint global para varios buckets, con failover.
- **S3 Object Lambda**: transformaba en lectura; está en maintenance y cerrado a clientes nuevos desde noviembre de 2025.
- **Presigned URLs**: acceso temporal con los permisos de quien firma. Si firmaste con una sesión de role, la URL muere con la sesión.
- **Object Ownership `BucketOwnerEnforced`**: deshabilita ACLs y resuelve el "la otra cuenta subió objetos que no puedo leer".

## 9. Macie y clasificación de datos

**Clasificar** es decidir niveles (público, interno, confidencial, restringido) y aplicarlos con tags, cuentas separadas y keys por nivel. La clasificación determina controles: una tag `data-classification=restricted` puede activar reglas de Config, condiciones ABAC y backups distintos.

**Amazon Macie** descubre datos sensibles **solo en S3**.

- **Automated sensitive data discovery**: muestreo continuo de todos los buckets, con mapa de sensibilidad. Visibilidad amplia, bajo esfuerzo.
- **Sensitive data discovery jobs**: análisis profundo, puntual o programado, de buckets concretos.
- **Managed data identifiers** (PII, credenciales, tarjetas) y **custom data identifiers** (regex + keywords + proximidad); *allow lists* para excepciones.
- **Policy findings** (`Policy:IAMUser/S3BucketPublic`...) sobre configuración, y **sensitive data findings** (`SensitiveData:S3Object/Personal`...). Nunca incluyen el dato en sí.
- Findings a **EventBridge** y Security Hub. Se guardan 90 días.
- Los **discovery results** (registro de cada objeto analizado) también duran 90 días si no configuras un bucket con KMS; AWS pide hacerlo en los primeros 30 días.
- **Multi-cuenta**: delegated administrator por Región, con auto-enable.
- Para leer objetos SSE-KMS con CMK, el service-linked role de Macie necesita `kms:Decrypt` en la key policy. Si no, esos objetos aparecen como no analizables.

Automatización típica: Macie, EventBridge, Lambda o Step Functions que etiqueta el objeto, lo mueve a un bucket de cuarentena y avisa.

```json
{
  "source": ["aws.macie"],
  "detail-type": ["Macie Finding"],
  "detail": {
    "type": [{ "prefix": "SensitiveData:" }],
    "severity": { "description": ["High"] }
  }
}
```

Para datos en RDS o DynamoDB, Macie no sirve directamente: se exporta a S3. Para **logs**, CloudWatch Logs data protection policies enmascaran PII; la función similar de SNS está en maintenance.

## 10. Controles automatizados multi-cuenta

### 10.1 Preventivo, detectivo, proactivo y correctivo

| Tipo | Actúa | Herramientas |
|---|---|---|
| **Preventivo** | Antes: la llamada falla | SCP, RCP, declarative policies, BPA, boundaries, controles preventivos de Control Tower |
| **Proactivo** | Antes del despliegue | CloudFormation Hooks, controles proactivos de Control Tower, cfn-guard, Config proactive evaluation |
| **Detectivo** | Después | Config, Security Hub CSPM, GuardDuty, Access Analyzer, Macie |
| **Correctivo** | Tras detectar | Config remediation con SSM Automation, EventBridge + Lambda, Firewall Manager |

"Impedir" = preventivo. "Detectar y corregir automáticamente" = Config + SSM. Un enunciado con "must not be possible" no se resuelve con Config.

### 10.2 Security Hub: evolución y nombres

**Estado actual**: hay **dos productos** y el nombre importa.

| | **AWS Security Hub CSPM** | **AWS Security Hub** (nuevo) |
|---|---|---|
| Qué es | El Security Hub de siempre, renombrado | Solución unificada que correlaciona señales |
| Función | Comprueba estándares, agrega findings | Prioriza riesgos, *exposure findings*, attack paths, tickets a Jira y ServiceNow |
| Formato | **ASFF** | **OCSF** |
| EventBridge | `Security Hub Findings - Imported` | `Findings Imported V2` |
| Coste | Por checks y findings | Base sin cargo adicional con CSPM, GuardDuty o Inspector; plan de pago **Essentials** para exposure findings, attack paths, inventario, etc. |

En el examen, "Security Hub" suele describir lo que hoy es Security Hub CSPM: estándares, ASFF, agregación. Ambos usan `source: aws.securityhub`, así que filtra siempre por `detail-type` para no duplicar avisos.

**Security Hub CSPM**:

- **Estándares**: AWS Foundational Security Best Practices (FSBP), CIS AWS Foundations Benchmark, PCI DSS, NIST SP 800-53, entre otros. Cada control genera findings `PASSED`/`FAILED`.
- **Depende de AWS Config** para evaluar recursos: habilítalo con los tipos de recurso adecuados antes de activar estándares. Síntoma de que falta: controles sin datos. Matiz actual: con Security Hub nuevo y CSPM habilitados se usa un service-linked configuration recorder.
- **Consolidated control findings**: un solo finding por check aunque pertenezca a varios estándares.
- **Multi-cuenta**: delegated administrator. **Central configuration**: *configuration policies* desde una **home Region** hacia cuentas, OUs y linked Regions. La home Region agrega los findings.
- **Automation rules**: modifican findings al entrar (severidad, workflow `SUPPRESSED`, notas). Solo las crea el administrador, hasta 100, y son **por Región**. **No** ejecutan remediación: para eso, EventBridge.
- **Custom actions**: un analista selecciona hasta 20 findings y los envía a EventBridge.

```json
{
  "source": ["aws.securityhub"],
  "detail-type": ["Security Hub Findings - Imported"],
  "detail": {
    "findings": {
      "Severity": { "Label": ["CRITICAL", "HIGH"] },
      "Workflow": { "Status": ["NEW"] },
      "RecordState": ["ACTIVE"],
      "Compliance": { "Status": ["FAILED"] }
    }
  }
}
```

La solución **Automated Security Response on AWS** trae runbooks listos para controles habituales.

### 10.3 Config y Systems Manager

Regla de Config con remediación automática en CloudFormation:

```yaml
Resources:
  NoPublicBuckets:
    Type: AWS::Config::ConfigRule
    Properties:
      ConfigRuleName: s3-bucket-public-read-prohibited
      Source:
        Owner: AWS
        SourceIdentifier: S3_BUCKET_PUBLIC_READ_PROHIBITED
  Remediate:
    Type: AWS::Config::RemediationConfiguration
    Properties:
      ConfigRuleName: !Ref NoPublicBuckets
      TargetType: SSM_DOCUMENT
      TargetId: AWS-DisableS3BucketPublicReadWrite
      Automatic: true
      MaximumAutomaticAttempts: 3
      RetryAttemptSeconds: 60
      Parameters:
        AutomationAssumeRole:
          StaticValue: { Values: [!GetAtt RemediationRole.Arn] }   # role que confía en ssm.amazonaws.com
        S3BucketName:
          ResourceValue: { Value: RESOURCE_ID }
```

- A escala: **organization conformance packs**, que despliegan reglas y remediaciones en todas las cuentas; las cuentas miembro no pueden modificarlas. Los despliega la management account o un delegated administrator (hasta tres por organización).
- El **aggregator** solo da visibilidad multi-cuenta; no despliega ni corrige.
- **SSM Automation** multi-cuenta y multi-Región con `AWS-SystemsManager-AutomationAdministrationRole` y `...ExecutionRole`. **State Manager** mantiene agentes instalados. **Patch Manager** cubre parches.

### 10.4 Control Tower

Landing zone con cuentas *Log Archive* y *Audit*, controles preventivos (SCP), detectivos (Config) y proactivos (Hooks), y cuentas nuevas vía Account Factory ya cubiertas. Detecta *drift* en su propia configuración, por ejemplo si alguien edita sus SCPs o mueve una cuenta de OU.

| Requisito | Servicio |
|---|---|
| Cuentas nuevas con baseline de seguridad | Control Tower |
| Mostrar cumplimiento CIS/PCI en 100 cuentas | Security Hub CSPM |
| Desplegar 30 reglas de Config en toda la organización | Organization conformance pack |
| WAF, SG y firewall uniformes | Firewall Manager |
| Impedir EBS sin cifrar | SCP con `ec2:Encrypted` = false o cifrado por defecto con declarative policy |

SCP que impide crear volúmenes sin cifrar:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "DenyUnencryptedVolumes",
    "Effect": "Deny",
    "Action": ["ec2:CreateVolume", "ec2:RunInstances"],
    "Resource": "arn:aws:ec2:*:*:volume/*",
    "Condition": { "Bool": { "ec2:Encrypted": "false" } }
  }]
}
```

## 11. Defensa en profundidad: diseño de referencia

```mermaid
flowchart TB
  U["Usuarios"] --> E["<b>Borde</b><br/>Route 53, CloudFront + ACM us-east-1,<br/>WAF, Shield"]:::key
  subgraph V["VPC"]
    ALB["<b>Subnets de entrada: ALB</b><br/>ACM regional, TLS 1.2+, sg-alb"]
    APP["<b>Subnets privadas: ECS / EKS / EC2</b><br/>sg-app, IMDSv2, role por servicio"]
    VPE["VPC endpoints<br/>+ policies"]
    DB[("<b>Subnets aisladas: RDS cifrada</b><br/>sg-db, force_ssl,<br/>secreto rotado")]
    NF["Network Firewall<br/>+ DNS Firewall"]
    NAT["NAT"]
    ALB --> APP
    APP --> VPE
    APP --> DB
    APP --> NF --> NAT
  end
  E -->|"HTTPS, VPC origin"| ALB
  VPE --> S3[("<b>S3</b><br/>BPA, SSE-KMS, TLS<br/>obligatorio, Object Lock")]
  E -->|"OAC"| S3
  S3 -.- KM["KMS CMKs cifran,<br/>Macie analiza"]
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Alrededor de esa arquitectura, a nivel de organización:

| Capa | Servicios |
|---|---|
| Preventivo | SCP, RCP, declarative policies, Control Tower |
| Detección | CloudTrail org, Config, GuardDuty, Inspector, Access Analyzer |
| Agregación | Security Hub en la cuenta de seguridad (delegated admin) |
| Respuesta | EventBridge, que lanza SSM Automation, Lambda o Step Functions, y SNS |

Cómo leerlo en una pregunta "choose two/three": cada capa resuelve una amenaza distinta. SQL injection = WAF; exfiltración a dominios = DNS/Network Firewall; bucket abierto = BPA; credenciales de instancia robadas = IMDSv2 y GuardDuty; dato sensible en el bucket equivocado = Macie.

## 12. Tabla de decisión

| Si el escenario dice... | Elige | Por qué no la otra |
|---|---|---|
| Bloquear una IP que ataca una app detrás de ALB | WAF IP set | El SG no tiene Deny; la NACL no ve la IP original si hay CDN o proxy |
| Bloquear una IP hacia un NLB o EC2 | NACL o Network Firewall | WAF no se asocia a NLB |
| 1.000 intentos de login por minuto desde una IP | WAF rate-based con scope-down | Shield Standard no cubre capa 7 |
| Acceso privado a S3 desde EC2, sin coste | Gateway endpoint | El interface endpoint cobra por hora |
| Acceso privado a S3 desde on-premises | Interface endpoint | El gateway endpoint no es alcanzable desde fuera de la VPC |
| Auditoría de uso de la key y separación de funciones | SSE-KMS con CMK | SSE-S3 no tiene key policy propia |
| Certificado para CloudFront | ACM en us-east-1 | Otra Región no aparece |
| El certificado caduca pese a ACM | Pasar a validación DNS | Email necesita acción humana |
| mTLS interno con muchas cuentas | Private CA compartida con RAM | Los públicos no sirven para nombres internos |
| Cifrar RDS existente con mínimo downtime | Blue/green cifrado o réplica cifrada | No se puede modificar en sitio |
| Compartir AMI cifrada | CMK + key policy + grants | `aws/ebs` no se comparte |
| Descubrir PII en S3 de toda la organización | Macie con delegated admin | GuardDuty detecta amenazas, no contenido |

## 13. Trampas típicas

- Web ACL para CloudFront en la Región de la app: debe ser us-east-1.
- "Habilita cifrado en el volumen/instancia existente": imposible en EBS y RDS.
- "Habilita default encryption para cifrar los objetos existentes": solo afecta a los nuevos.
- "Importa el certificado para que ACM lo renueve": los importados no se renuevan.
- "Rota la key y los datos se recifran": no.
- "Usa la key `aws/s3` para acceso cross-account": no se puede editar su política.
- "Activa Shield Advanced para bloquear SQL injection": eso es WAF.
- "Security Hub remedia los findings": no por sí mismo; EventBridge + acción.
- "Firewall Manager funciona sin Config": no.
- "Config impide crear el recurso": solo detecta (salvo evaluación proactiva invocada antes del despliegue).
- "NACL que permite 443 de entrada es suficiente": falta la salida a puertos efímeros.

## 14. Troubleshooting

| Síntoma | Causa | Solución |
|---|---|---|
| `AccessDenied` de KMS en `PutObject` multipart | Falta `kms:Decrypt` | Añadir junto a `GenerateDataKey` |
| Instancias de un ASG terminan al lanzar con AMI cifrada | El service-linked role no puede usar la CMK | Key policy o `create-grant` |
| `KMSInvalidStateException` | Key deshabilitada o `PendingDeletion` | `enable-key` / `cancel-key-deletion` y `enable-key` |
| Certificado ACM en `Pending validation` | CNAME ausente o en la hosted zone equivocada, registro CAA | Publicar el CNAME, permitir `amazon.com` en CAA |
| Renovación ACM falla | CNAME borrado, certificado sin uso o validación email | Restaurar CNAME; asociarlo; migrar a DNS |
| 502 en CloudFront al origen HTTPS | Certificado del origen no coincide o es autofirmado | Certificado válido con el nombre correcto |
| Pull de ECR falla tras añadir endpoint policy de S3 | Se bloquea el bucket de capas de ECR | Permitirlo en la política |
| WAF bloquea subidas legítimas | Regla de tamaño del Common rule set | Override a Count de esa regla o excepción por path |
| Tráfico roto por Network Firewall entre AZs | Routing asimétrico | Appliance mode o rutas por AZ |
| Lambda en VPC no llega a Secrets Manager | Sin NAT ni endpoint | Interface endpoint y SG con 443 |
| Security Hub CSPM sin datos en controles | Config no graba esos tipos | Corregir el recorder |

## 15. Laboratorio opcional

Coste: una CMK cuesta alrededor de un dólar al mes prorrateado (precio sin verificar aquí); al programar su borrado deja de cobrarse. S3 mínimo.

```bash
ACC=$(aws sts get-caller-identity --query Account --output text); B=lab-datos-$ACC
KEY=$(aws kms create-key --description lab --query KeyMetadata.KeyId --output text)
aws kms enable-key-rotation --key-id $KEY --rotation-period-in-days 180
aws s3api create-bucket --bucket $B --region us-east-1
aws s3api put-bucket-encryption --bucket $B --server-side-encryption-configuration \
 "{\"Rules\":[{\"ApplyServerSideEncryptionByDefault\":{\"SSEAlgorithm\":\"aws:kms\",\"KMSMasterKeyID\":\"$KEY\"},\"BucketKeyEnabled\":true}]}"
echo hola > f.txt && aws s3 cp f.txt s3://$B/
aws s3api head-object --bucket $B --key f.txt      # SSEKMSKeyId y BucketKeyEnabled
```

1. Aplica la política `DenyInsecureTransport` y prueba `aws s3 ls s3://$B --endpoint-url http://s3.us-east-1.amazonaws.com`: debe dar `AccessDenied`.
2. Deshabilita la key (`aws kms disable-key --key-id $KEY`) e intenta leer. Puede tardar algo por la caché de bucket keys. Vuelve a habilitarla.
3. Envelope encryption manual: `aws kms generate-data-key --key-id $KEY --key-spec AES_256`.

Limpieza:

```bash
aws s3 rb s3://$B --force
aws kms schedule-key-deletion --key-id $KEY --pending-window-in-days 7
```

## 16. Repaso rápido

- SG: stateful, solo Allow, por ENI. NACL: stateless, Allow/Deny, por subnet, en orden.
- Gateway endpoint: S3 y DynamoDB, gratis, no desde on-premises.
- Network Firewall centralizado con TGW: appliance mode. DNS Firewall: `ALLOW`, `ALERT`, `BLOCK`.
- WAF: CLOUDFRONT scope en us-east-1; logs `aws-waf-logs-`; un destino; empezar en Count.
- Shield Advanced: SRT, cost protection, health checks para proactive engagement.
- Firewall Manager: Organizations all features + Config + cuenta admin.
- ACM público: 198 días, renovación a 45; DNS automático; importados, manual; CloudFront en us-east-1.
- Private CA: RAM para compartir; short-lived hasta 7 días.
- KMS: 4 KB directo; `GenerateDataKey` escribe, `Decrypt` lee; multipart necesita ambos.
- Rotación automática 90 a 2.560 días; on-demand hasta 25; no recifra datos.
- Borrado 7 a 30 días. AWS managed keys: ni política editable ni cross-account.
- Multi-Region keys: mismo ID y material, política independiente, no convertibles.
- EBS, RDS, EFS: no se cifran en sitio. S3: solo objetos nuevos.
- Object Lock compliance: ni root. Governance: con bypass.
- Macie: solo S3; resultados 90 días.
- Security Hub CSPM = estándares y ASFF. Security Hub nuevo = OCSF y exposure findings.

## 17. Fuentes

- https://docs.aws.amazon.com/vpc/latest/userguide/security-vpc-bpa.html
- https://docs.aws.amazon.com/network-firewall/latest/developerguide/suricata-rule-evaluation-order.html
- https://docs.aws.amazon.com/network-firewall/latest/developerguide/vpc-config-tgw-multi-az.html
- https://docs.aws.amazon.com/network-firewall/latest/developerguide/tgw-firewall.html
- https://docs.aws.amazon.com/Route53/latest/APIReference/API_route53resolver_FirewallRule.html
- https://aws.amazon.com/blogs/networking-and-content-delivery/secure-your-amazon-vpc-dns-resolution-with-amazon-route-53-resolver-dns-firewall/
- https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based.html
- https://repost.aws/knowledge-center/waf-rate-based-custom-key-not-blocking
- https://docs.aws.amazon.com/waf/latest/APIReference/API_LoggingConfiguration.html
- https://repost.aws/knowledge-center/waf-turn-on-logging
- https://aws.amazon.com/waf/faqs/
- https://docs.aws.amazon.com/waf/latest/developerguide/ddos-advanced-summary.html
- https://docs.aws.amazon.com/waf/latest/developerguide/ddos-get-started-health-checks.html
- https://docs.aws.amazon.com/waf/latest/developerguide/fms-prereq.html
- https://docs.aws.amazon.com/waf/latest/developerguide/working-with-policies.html
- https://docs.aws.amazon.com/acm/latest/userguide/acm-certificate-characteristics.html
- https://docs.aws.amazon.com/acm/latest/userguide/dns-renewal-validation.html
- https://docs.aws.amazon.com/acm/latest/userguide/email-validation.html
- https://docs.aws.amazon.com/acm/latest/userguide/supported-events.html
- https://docs.aws.amazon.com/acm/latest/userguide/acm-exportable-certificates.html
- https://aws.amazon.com/blogs/security/aws-certificate-manager-now-supports-exporting-public-certificates/
- https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html
- https://aws.amazon.com/blogs/security/how-to-use-aws-private-certificate-authority-short-lived-certificate-mode/
- https://repost.aws/knowledge-center/acm-share-pca-with-another-account
- https://docs.aws.amazon.com/botocore/latest/reference/services/kms/client/rotate_key_on_demand.html
- https://aws.amazon.com/kms/faqs/
- https://docs.aws.amazon.com/kms/latest/developerguide/multi-region-keys-overview.html
- https://docs.aws.amazon.com/kms/latest/developerguide/deleting-keys.html
- https://docs.aws.amazon.com/kms/latest/developerguide/conditions-kms.html
- https://docs.aws.amazon.com/kms/latest/developerguide/key-store-overview.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/key-policy-requirements-EBS-encryption.html
- https://docs.aws.amazon.com/ebs/latest/userguide/ebs-encryption.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.Encryption.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RestoreFromSnapshot.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/serv-side-encryption.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-s3-c-encryption-setting-faq.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock-managing.html
- https://docs.aws.amazon.com/macie/latest/user/discovery-results-repository-s3.html
- https://docs.aws.amazon.com/macie/latest/user/discovery-asdd-results-s3-findings.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/what-is-securityhub-v2.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/automation-rules.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/central-configuration-intro.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/enable-standards.html
- https://docs.aws.amazon.com/securityhub/latest/userguide/securityhub-v2-cwe-event-types.html
- https://docs.aws.amazon.com/config/latest/developerguide/conformance-pack-organization-apis.html
- https://aws.amazon.com/blogs/mt/aws-config-auto-remediation-s3-compliance/
- https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html
- https://docs.aws.amazon.com/general/latest/gr/full_shutdown_services.html
