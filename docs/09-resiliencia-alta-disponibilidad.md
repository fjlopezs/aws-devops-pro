# Resiliencia y alta disponibilidad: Multi-AZ y multi-Region

## 1. Qué cubre y por qué importa

Este capítulo desarrolla el task statement 3.1, "Implement highly available solutions to meet resilience and business requirements", del dominio 3 (Resilient Cloud Solutions, 15% del examen).

Conocimientos que pide el exam guide:

- Despliegues Multi-AZ y multi-Region en la capa de cómputo y en la de datos.
- SLAs.
- Métodos de replicación y failover para servicios con estado.
- Técnicas de alta disponibilidad.

Habilidades que pide:

- Traducir requisitos de negocio a necesidades técnicas de resiliencia.
- Identificar y corregir single points of failure (SPOF) en cargas existentes.
- Habilitar soluciones cross-Region donde existan (DynamoDB, RDS, Route 53, S3, CloudFront).
- Configurar load balancing para trabajar entre Availability Zones.
- Configurar aplicaciones y servicios relacionados en varias AZ y Regions minimizando el downtime.

Las preguntas suelen dar un requisito medible (RPO de cero, recuperación en menos de un minuto, "sin cambiar la connection string") y cuatro arquitecturas que mejoran algo. La correcta es la que cumple todos los números. Por eso conviene saber qué replica de forma síncrona, qué de forma asíncrona, quién detecta el fallo, quién dirige el tráfico y cuánto tarda cada paso.

### Cómo leer un requisito de resiliencia

| El enunciado dice | Te está pidiendo |
|---|---|
| "Survive the loss of an Availability Zone" | Multi-AZ. No hace falta multi-Region y suele ser más caro de lo necesario |
| "Survive a Regional outage" | Multi-Region: datos replicados, cómputo en la otra Region y enrutamiento global |
| "No data loss", "RPO of zero" | Replicación síncrona: Multi-AZ, Aurora dentro de la Region, DynamoDB MRSC, MemoryDB |
| "RPO of seconds" entre Regions | Aurora Global Database, DynamoDB global tables (MREC), ElastiCache Global Datastore |
| "Minimize application changes" | Endpoint estable: cluster endpoint, global writer endpoint, RDS Proxy, Global Accelerator |
| "Least operational overhead" | La función gestionada antes que la Lambda propia |
| "Even if the control plane is unavailable" | Recuperación basada en el data plane: health checks de Route 53, ARC routing control, capacidad ya creada |

## 2. Disponibilidad, SLAs y static stability

### 2.1 Definiciones y cálculo

La disponibilidad es el porcentaje de tiempo en que la carga cumple su función. Se expresa con dos magnitudes:

```text
A = MTBF / (MTBF + MTTR)

MTBF: mean time between failures
MTTR: mean time to repair (incluye MTTD, el tiempo de detección)
```

Se mejora de dos formas: fallar menos (MTBF) o recuperarse antes (MTTR). En la nube suele rendir más bajar el MTTR: mejores health checks, failover automático y rollback automático.

Downtime aproximado de cada objetivo:

| Disponibilidad | Al año | A un mes de 30 días |
|---|---|---|
| 99% | 3,65 días | 7,2 h |
| 99,9% | 8,76 h | 43,2 min |
| 99,95% | 4,38 h | 21,6 min |
| 99,99% | 52,6 min | 4,3 min |
| 99,999% | 5,3 min | 26 s |

**Dependencias en serie (hard dependencies).** Si la aplicación necesita que todas funcionen, se multiplican:

```text
A = A1 x A2 x A3
ALB 99,99% x ECS 99,99% x Aurora 99,99% = 99,97%
```

El sistema es menos disponible que su peor pieza. Cada dependencia obligatoria resta.

**Componentes redundantes e independientes.** Basta con que funcione uno:

```text
A = 1 - (1 - A1) x (1 - A2)
Dos copias del 99,5%: 1 - 0,005 x 0,005 = 99,9975%
```

El whitepaper "Availability and Beyond" advierte que estas fórmulas son una estimación. Suponen fallos independientes, y en la práctica un despliegue malo, un certificado caducado o una dependencia compartida afectan a todas las copias a la vez. La respuesta operativa es convertir hard dependencies en soft dependencies (colas, cachés, valores por defecto, circuit breakers), separar los cambios por AZ o Region y no desplegar en todas las celdas al mismo tiempo.

### 2.2 Qué es y qué no es un SLA

Un SLA de AWS es un compromiso comercial: si el uptime mensual baja del umbral, puedes reclamar service credits. No garantiza que tu aplicación alcance ese porcentaje ni cubre tu pérdida de negocio. Además, muchos SLA exigen una arquitectura concreta.

| Servicio | Configuración | SLA |
|---|---|---|
| EC2 (Region-level) | Instancias en dos o más AZ | 99,99% |
| RDS | Multi-AZ DB instance o Multi-AZ DB cluster | 99,95% |
| RDS | Single-AZ DB instance | 99,5% |
| Aurora | Cluster con instancias en varias AZ | 99,99% |
| Aurora | Single-AZ | 99,9% |
| DynamoDB | Global tables | 99,999% |
| OpenSearch Service | Multi-AZ with Standby | 99,99% |
| Redshift | Multi-AZ / Single-AZ | 99,99% / 99,9% |
| FSx | Multi-AZ | 99,99% |
| Route 53 | Data plane (respuestas DNS) | 100% |

Diferencia tres siglas: el **SLI** es la medida (porcentaje de peticiones correctas), el **SLO** es tu objetivo interno y el **SLA** es el contrato con consecuencias. El SLO de un servicio debería ser más estricto que el SLA que ofreces.

### 2.3 Control plane, data plane y static stability

El **control plane** crea y modifica recursos (`RunInstances`, `ChangeResourceRecordSets`, `CreateDBInstance`). El **data plane** hace el trabajo diario (instancias en marcha, respuestas DNS, lecturas de S3). Los control planes son más complejos y tienen más probabilidad de fallar.

Una carga tiene **static stability** cuando sigue funcionando sin cambios aunque falle una dependencia. En un evento de AZ, eso significa no necesitar lanzar nada:

Demanda: 6 instancias. Diseño con 3 AZ.

| | Sin static stability | Con static stability |
|---|---|---|
| AZ-a | 2 | 3 |
| AZ-b | 2 | 3 |
| AZ-c | 2 | 3 |
| Total | 6 | 9 |
| Cae AZ-a | Quedan 4 | Quedan 6 |
| Consecuencia | Hay que lanzar 2 justo cuando todos lanzan | La demanda está cubierta sin llamar al control plane |

El coste de sobredimensionar depende del número de AZ. Para soportar la pérdida de una, con dos AZ necesitas el 200% de la demanda; con tres, el 150%. Es un argumento habitual para usar tres AZ.

Consecuencias prácticas:

- El control plane de Route 53 para hosted zones públicas está en us-east-1. Un runbook de failover que edita registros DNS a mano depende de esa Region. Un failover record con health check no: la evaluación la hace el data plane, que es global.
- Cambiar pesos (`ChangeResourceRecordSets`) es control plane. Cambiar el estado de un ARC routing control en su cluster es data plane, en cinco endpoints regionales.
- Un Auto Scaling group que debe crecer en la Region de recuperación depende del control plane de EC2 y de que haya capacidad. Las On-Demand Capacity Reservations reducen el segundo riesgo.
- IAM también tiene su control plane en us-east-1; crear roles durante un incidente es mala idea. Los roles deben existir de antemano.

### 2.4 SPOFs y su remediación

| SPOF | Cómo se detecta en el enunciado | Remediación |
|---|---|---|
| Una instancia EC2 | "A single EC2 instance runs…" | ASG en varias AZ detrás de un ALB. Si no puede haber más de una, ASG con min=max=desired=1 en varias subnets para autocurarla |
| Estado en la instancia | Sesiones en memoria, archivos en EBS | ElastiCache, DynamoDB, EFS, S3 |
| Un NAT gateway zonal | "All private subnets route to one NAT gateway" | Un NAT gateway por AZ con route table por AZ, o un regional NAT gateway |
| RDS Single-AZ | "Database downtime during maintenance" | Multi-AZ DB instance o cluster |
| Una subnet en el ASG o en el LB | `VPCZoneIdentifier` con una subnet | Subnets en al menos dos AZ |
| VPN con un customer gateway | "The on-premises device failed" | Segunda conexión VPN desde otro customer gateway |
| Direct Connect único | "One Direct Connect connection" | Segunda conexión en otra location, o VPN de respaldo |
| Una Region | "Regional outage" | Réplica de datos, cómputo y DNS |
| Certificado, secreto o clave en una Region | El failover arranca y falla al descifrar | ACM por Region, réplicas de Secrets Manager, KMS multi-Region keys |
| Dependencia externa síncrona | "The third-party API is slow" | Cola, timeouts, retry con backoff y jitter, circuit breaker |
| El proceso humano | "An engineer manually promotes…" | Automatización con aprobación y ensayo periódico |

Un EBS volume vive en una sola AZ. Una instancia que se relanza en otra AZ no puede adjuntar el volumen antiguo: hay que restaurar un snapshot o usar EFS. Es una trampa frecuente en ASG con volúmenes de datos.

## 3. Elastic Load Balancing

### 3.1 Los tipos

| | ALB | NLB | GWLB |
|---|---|---|---|
| Capa | 7 (HTTP, HTTPS, gRPC, WebSocket) | 4 (TCP, UDP, TLS) | 3 (paquetes IP), encapsula con GENEVE en el puerto 6081 |
| Uso | Routing por host, path, header, query; autenticación OIDC o Cognito; WAF | IP fija por AZ, latencia baja, protocolos no HTTP, PrivateLink | Insertar firewalls o IDS de terceros de forma transparente |
| Targets | instance, ip, lambda | instance, ip, alb | instance, ip |
| IP estática | No (usa un NLB o Global Accelerator delante) | Sí, una por AZ, con Elastic IP opcional | No aplica; se consume con GWLB endpoints |
| Cross-zone | Activado a nivel de LB; se puede desactivar por target group | Desactivado por defecto | Desactivado por defecto |

Combinación habitual: NLB con target group de tipo `alb` cuando necesitas IP fija o PrivateLink y también routing de capa 7.

Classic Load Balancer es de generación anterior. En el examen aparece como punto de partida de una migración, no como destino.

### 3.2 Cross-zone load balancing

Un load balancer tiene un nodo en cada AZ habilitada y DNS reparte clientes entre los nodos. Lo que cambia es a quién envía cada nodo:

```text
AZ-a: 2 targets, AZ-b: 8 targets. DNS reparte 50/50.

Cross-zone ON:   cada target recibe 10% del total
Cross-zone OFF:  cada target de AZ-a recibe 25%
                 cada target de AZ-b recibe 6,25%
```

- **ALB**: siempre activado en el load balancer. En cada target group puedes fijar `load_balancing.cross_zone.enabled` en `true`, `false` o `use_load_balancer_configuration`. No se cobra la transferencia entre AZ del ALB a sus targets. Con cross-zone desactivado no puedes usar stickiness ni targets Lambda en ese target group.
- **NLB**: desactivado por defecto. Se activa en el load balancer o por target group. Con él activado se cobra la transferencia entre AZ.
- Con cross-zone desactivado, una AZ habilitada sin targets sanos se considera no sana y sale de DNS. Todas las AZ deben tener capacidad propia suficiente.

¿Cuándo desactivarlo? Cuando quieres aislar AZ (arquitectura en celdas, zonal shift limpio) o reducir tráfico entre AZ, y mantienes capacidad equilibrada. ¿Cuándo activarlo? Cuando los targets están desequilibrados entre AZ y ves algunos saturados.

Síntoma típico en un NLB: "instances in one AZ have much higher CPU". Causa: número distinto de targets por AZ con cross-zone apagado.

### 3.3 Health checks

Valores del ALB:

| Parámetro | Rango | Valor por defecto |
|---|---|---|
| `HealthCheckIntervalSeconds` | 5–300 | 30 (35 si el target es Lambda) |
| `HealthCheckTimeoutSeconds` | 2–120 | 5 (30 si es Lambda) |
| `HealthyThresholdCount` | 2–10 | 5 |
| `UnhealthyThresholdCount` | 2–10 | 2 |
| `Matcher` | 200–499 | 200 (gRPC: 12) |

Un target recién registrado solo necesita pasar un health check para recibir tráfico; el healthy threshold se aplica a los que vuelven de `unhealthy`.

Estados: `initial`, `healthy`, `unhealthy`, `unused`, `draining`, `unavailable`. El reason code te dice dónde mirar:

| Reason code | Significado |
|---|---|
| `Target.ResponseCodeMismatch` | Respondió con un código fuera del matcher |
| `Target.Timeout` | No respondió a tiempo; security group, proceso lento o puerto erróneo |
| `Target.FailedHealthChecks` | La conexión se cerró o la respuesta es inválida |
| `Target.NotInUse` | El target group no está en ningún listener, o la AZ del target no está habilitada |
| `Elb.InternalError` | Problema del lado del load balancer |

**Fail-open.** Si todos los targets de todas las AZ habilitadas están unhealthy, el load balancer envía tráfico a todos. Evita que un health check mal diseñado apague el servicio. Los atributos de target group health permiten definir umbrales mínimos (número o porcentaje) para dos acciones: `target_group_health.dns_failover.*` saca la zona de DNS y `target_group_health.unhealthy_state_routing.*` activa el envío a todos los targets.

**Shallow o deep health check.** Un check superficial (`/healthz` que comprueba el proceso) no detecta una base de datos caída. Uno profundo que consulta la base de datos marca toda la flota como unhealthy cuando la base parpadea; si el ASG usa health check de tipo ELB, terminará reemplazando instancias sanas en bucle. Recomendación: check superficial para decidir reemplazos, y uno que incluya dependencias para el failover entre Regions o para alarmas.

### 3.4 Deregistration delay, slow start y algoritmos

**Deregistration delay** (`deregistration_delay.timeout_seconds`, 0–3600, por defecto 300). Al sacar un target pasa a `draining`: no recibe peticiones nuevas y termina las que tiene. Bájalo si las peticiones duran poco y el despliegue tarda demasiado; súbelo si hay descargas largas. La aplicación debe seguir viva ese tiempo: si cierra antes, el cliente recibe 5xx. En ECS y Kubernetes hay que cuadrarlo con `stopTimeout` o `terminationGracePeriodSeconds`.

**Slow start** (`slow_start.duration_seconds`, 0 lo desactiva; 30–900 s). El target recibe una cuota creciente de peticiones mientras calienta caché o JVM. No funciona con `least_outstanding_requests` ni con `weighted_random`.

**Algoritmos del ALB**:

- `round_robin`: por defecto. Bueno si las peticiones cuestan parecido.
- `least_outstanding_requests`: para peticiones de duración muy variable.
- `weighted_random`: admite Automatic Target Weights, que reduce el tráfico a targets con anomalías de errores. No admite slow start ni stickiness.

**Stickiness**. Por duración (cookie `AWSALB`) o basada en una cookie de la aplicación. Resuelve sesiones locales a corto plazo, pero desequilibra la carga y se pierde la sesión con el target. Si el enunciado pide que las sesiones sobrevivan a la pérdida de una instancia, la respuesta es externalizarlas a ElastiCache o DynamoDB, no stickiness.

### 3.5 Gateway Load Balancer

El tráfico entra por un GWLB endpoint (un tipo de VPC endpoint que se pone como next hop en route tables), viaja encapsulado en GENEVE al appliance y vuelve por el mismo camino. Por defecto usa 5-tuple flow hash; se puede fijar stickiness por 2-tuple o 3-tuple.

Cuando un appliance falla, los flujos existentes siguen yendo a él por defecto (`target_failover.on_unhealthy = no_rebalance`) y se pierden. Con `rebalance`, el GWLB rehace el hash y los manda a targets sanos. Los dos atributos (`on_deregistration` y `on_unhealthy`) deben tener el mismo valor.

### 3.6 Ejemplo de target group resistente

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Parameters:
  VpcId:
    Type: AWS::EC2::VPC::Id
Resources:
  ApiTargetGroup:
    Type: AWS::ElasticLoadBalancingV2::TargetGroup
    Properties:
      VpcId: !Ref VpcId
      Port: 8080
      Protocol: HTTP
      TargetType: ip
      HealthCheckPath: /healthz        # superficial: solo el proceso
      HealthCheckIntervalSeconds: 10
      HealthCheckTimeoutSeconds: 5
      HealthyThresholdCount: 2
      UnhealthyThresholdCount: 3
      Matcher:
        HttpCode: "200"
      TargetGroupAttributes:
        - Key: deregistration_delay.timeout_seconds
          Value: "60"
        - Key: load_balancing.algorithm.type
          Value: least_outstanding_requests
        - Key: target_group_health.dns_failover.minimum_healthy_targets.percentage
          Value: "50"                  # la AZ sale de DNS por debajo del 50%
```

### 3.7 Zonal shift y zonal autoshift

Son funciones de Amazon Application Recovery Controller (ARC) para alejar tráfico de una AZ con problemas grises: la AZ no está caída, pero falla lo bastante como para dañar tu servicio y los health checks no lo ven.

- **Zonal shift**: lo inicias tú. Es temporal (hasta 72 horas, ampliable) y no tiene coste. Recursos admitidos: ALB, NLB, EC2 Auto Scaling groups y EKS.
- **Zonal autoshift**: AWS desplaza el tráfico cuando su telemetría indica un problema en la AZ. Obliga a configurar **practice runs** semanales de unos 30 minutos, que comprueban que tu carga aguanta sin una AZ. Puedes definir ventanas bloqueadas y una alarma de CloudWatch que interrumpe el ensayo.

```bash
# Alejar el tráfico de una AZ durante dos horas
aws arc-zonal-shift start-zonal-shift \
  --resource-identifier arn:aws:elasticloadbalancing:us-west-2:111122223333:loadbalancer/app/api/50dc6c495c0c9188 \
  --away-from usw2-az1 \
  --expires-in 2h \
  --comment "Errores 5xx concentrados en usw2-az1"
```

Se usa el **AZ ID** (`usw2-az1`), no el nombre (`us-west-2a`), porque el nombre puede apuntar a zonas físicas distintas en cuentas distintas. Un zonal shift no crea capacidad: sin static stability, las AZ restantes se saturan. Tampoco tiene efecto si el load balancer está en fail-open.

## 4. Amazon Route 53

### 4.1 Routing policies

| Policy | Qué decide | Úsala cuando |
|---|---|---|
| Simple | Devuelve todos los valores; sin health check | Un único recurso |
| Failover | PRIMARY si está sano; si no, SECONDARY | Active-passive |
| Weighted | Proporción por peso (0–255) | Canary, blue/green por DNS, migración gradual |
| Latency | La Region con menor latencia medida para el usuario | Active-active por rendimiento |
| Geolocation | Ubicación del usuario: continente, país o estado de EE. UU. | Derechos de contenido, idioma, residencia de datos |
| Geoproximity | Distancia entre usuario y recurso, con bias de -99 a +99 | Mover poco a poco la frontera entre Regions |
| Multivalue answer | Hasta 8 registros sanos al azar | Reparto simple sin load balancer |
| IP-based | Bloques CIDR del origen que tú defines | Enviar un ISP o red conocida a un endpoint |

Detalles que se preguntan:

- **Geolocation** gana el ámbito más pequeño (país antes que continente). Sin un registro **default**, los usuarios no localizados reciben "no answer". Geolocation no significa "el más cercano"; eso es geoproximity.
- **Latency** no mide si la Region está sana. Combínala con health checks o con `EvaluateTargetHealth`.
- **Weighted**: un registro con peso 0 no recibe tráfico, salvo que todos los de peso mayor que cero estén unhealthy. Si quieres que nunca lo reciba, bórralo.
- **Geoproximity** usa `distancia_con_bias = distancia real x (1 - bias/100)`. Un bias positivo agranda la zona del recurso. Cambia el bias en pasos pequeños.
- **Multivalue** con todos los registros unhealthy devuelve hasta ocho de ellos (fail-open).
- Todas las policies funcionan en private hosted zones, salvo IP-based.
- Estado actual: la documentación añade una policy de **AZ-affinity**, orientada a mantener el tráfico dentro de la AZ del cliente. Es reciente y es poco probable que salga en el examen.

Se pueden anidar: registros alias de latency que apuntan a registros weighted, que a su vez apuntan a los ALB de cada Region. El health check de abajo se propaga hacia arriba con `EvaluateTargetHealth: true`.

### 4.2 Alias y CNAME

Un **alias record** apunta a un recurso de AWS (ALB, NLB, CloudFront, API Gateway, S3 website, Global Accelerator, otro registro de la misma zona). Se puede usar en el zone apex (`example.com`), no tiene coste por consulta a recursos de AWS y hereda la salud del destino con `EvaluateTargetHealth`. Un CNAME no puede ir en el apex.

### 4.3 Health checks

Tipos:

1. **Endpoint**: HTTP, HTTPS o TCP desde checkers en varias Regions. Intervalo de 30 s, o 10 s con coste adicional; no se puede cambiar después de crearlo. Failure threshold de 1 a 10, por defecto 3. El endpoint está sano si más del 18% de los checkers lo ven sano.
   - HTTP/HTTPS: conexión TCP en 4 s y respuesta 2xx o 3xx en los 2 s siguientes. TCP: conexión en 10 s.
   - String matching: busca el texto en los primeros 5.120 bytes.
   - HTTPS no valida el certificado: un certificado caducado no hace fallar el check.
2. **Calculated**: combina hasta 255 health checks hijos con AND, OR o "al menos N". Sirve para no cambiar de Region por el fallo de un solo componente.
3. **CloudWatch alarm**: sigue el flujo de datos de la alarma. Forzar el estado con `SetAlarmState` no lo afecta. `InsufficientDataHealthStatus` decide qué pasa sin datos (`Healthy`, `Unhealthy`, `LastKnownStatus`). No admite alarmas de otra cuenta.

Un health check nuevo se considera sano hasta que hay datos. También puedes **invertir** el resultado, útil para hacer un failover manual o para checks "de mantenimiento".

**Recursos privados.** Los checkers públicos no llegan a una IP privada. El patrón que el examen espera: una métrica de CloudWatch (propia o de la aplicación), una alarma sobre ella y un health check basado en la alarma, asociado al failover record de la private hosted zone.

Estado actual: en noviembre de 2026 Route 53 añadió health checks sobre endpoints privados mediante un health check source con ENIs en tus subnets. Es más directo, pero se ejecuta desde una sola Region y no puede ser hijo de un calculated health check. Si una pregunta solo ofrece el patrón de CloudWatch, ese es el correcto.

Los security groups y network ACLs deben permitir los rangos de los checkers públicos (servicio `ROUTE53_HEALTHCHECKS` en `ip-ranges.json`). Olvidarlo produce un health check siempre rojo.

### 4.4 Tiempo de failover por DNS

```text
Tiempo aproximado = intervalo x failure threshold + TTL

Estándar: 30 s x 3 + TTL 60 s = 150 s
Rápido:   10 s x 3 + TTL 60 s = 90 s
```

A eso se suman los clientes que ignoran el TTL. La JVM, según su configuración, puede cachear DNS para siempre. Si el requisito es "clients cache DNS" o "failover in under a minute without DNS", la respuesta es Global Accelerator.

### 4.5 Failover active-passive en CloudFormation

```yaml
Resources:
  PrimaryHealthCheck:
    Type: AWS::Route53::HealthCheck
    Properties:
      HealthCheckConfig:
        Type: HTTPS
        FullyQualifiedDomainName: api-usw2.example.com
        ResourcePath: /health/deep
        RequestInterval: 10          # rápido; no se puede cambiar después
        FailureThreshold: 3
  PrimaryRecord:
    Type: AWS::Route53::RecordSet
    Properties:
      HostedZoneName: example.com.
      Name: api.example.com.
      Type: A
      SetIdentifier: primary
      Failover: PRIMARY
      HealthCheckId: !Ref PrimaryHealthCheck
      AliasTarget:
        DNSName: !ImportValue PrimaryAlbDnsName
        HostedZoneId: !ImportValue PrimaryAlbZoneId
        EvaluateTargetHealth: true
  SecondaryRecord:
    Type: AWS::Route53::RecordSet
    Properties:
      HostedZoneName: example.com.
      Name: api.example.com.
      Type: A
      SetIdentifier: secondary
      Failover: SECONDARY
      AliasTarget:
        DNSName: !ImportValue SecondaryAlbDnsName
        HostedZoneId: !ImportValue SecondaryAlbZoneId
        EvaluateTargetHealth: true
```

`!ImportValue` solo lee exports de la misma cuenta y Region. Para el ALB de la segunda Region necesitas parámetros, SSM Parameter Store o StackSets; aquí se usa para acortar.

### 4.6 ARC: routing control, region switch y readiness check

**Routing control** es un interruptor on/off que gobierna un health check de Route 53. No mide nada: decides tú. Se aloja en un **cluster** con endpoints en cinco Regions, de modo que se puede accionar aunque una Region falle. Las **safety rules** evitan errores: una *assertion rule* exige, por ejemplo, que al menos una Region esté en `On`; una *gating rule* condiciona un grupo de controles a otro interruptor.

```bash
# El runbook debe probar los endpoints del cluster por turnos
aws route53-recovery-cluster update-routing-control-states \
  --region us-west-2 \
  --endpoint-url https://host-aaaaaa.us-west-2.example.com/v1 \
  --update-routing-control-state-entries \
    '[{"RoutingControlArn":"arn:aws:route53-recovery-control::111122223333:controlpanel/abc/routingcontrol/usw2","RoutingControlState":"Off"},
      {"RoutingControlArn":"arn:aws:route53-recovery-control::111122223333:controlpanel/abc/routingcontrol/use1","RoutingControlState":"On"}]'
```

**Region switch** orquesta la recuperación completa con planes formados por execution blocks: escalar ASG, ECS y EKS, promover Aurora Global Database o réplicas RDS, cambiar routing controls o health checks, invocar Lambda, pedir aprobación manual. Evalúa el plan de forma periódica, pero no garantiza capacidad.

Estado actual: **ARC readiness check** está cerrado a clientes nuevos. Si aparece en el examen, su función era auditar que las réplicas tuvieran configuración, cuotas y capacidad equivalentes; nunca decidía un failover.

Route 53 ofrece además **accelerated recovery** para hosted zones públicas: es opcional y busca recuperar la capacidad de cambiar registros en 60 minutos si us-east-1 tiene problemas.

## 5. CloudFront

### 5.1 Origin groups y origin failover

Un origin group contiene un origen primario y uno secundario. CloudFront prueba el secundario cuando el primario devuelve uno de los códigos configurados (por ejemplo 500, 502, 503, 504, 403, 404), no acepta la conexión o agota el tiempo.

- **Solo actúa en peticiones `GET`, `HEAD` y `OPTIONS`.** Un `POST` o `PUT` no cambia de origen. Es la restricción más preguntada.
- Se decide petición a petición, sin memoria: cada cache miss intenta primero el origen primario y paga su timeout.
- Ajusta los tiempos: intentos de conexión de 1 a 3, connection timeout de 1 a 10 s, y response timeout en orígenes custom.

Para APIs con escrituras, pon Route 53 failover en el dominio de origen. El patrón híbrido combina ambos: origin failover cubre los errores inmediatos de lectura y Route 53 mueve todo el tráfico cuando el health check cae.

```yaml
OriginGroups:
  Quantity: 1
  Items:
    - Id: static-ha
      FailoverCriteria:
        StatusCodes:
          Quantity: 4
          Items: [500, 502, 503, 504]
      Members:
        Quantity: 2
        Items:
          - OriginId: s3-usw2      # primario
          - OriginId: s3-use1      # réplica por CRR
```

### 5.2 Origin access control

OAC permite que solo tu distribución lea el bucket. Firma con SigV4, admite SSE-KMS, todas las Regions y todos los métodos. OAI (origin access identity) es el mecanismo anterior: sin soporte de SSE-KMS y no recomendado para configuraciones nuevas.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontOAC",
      "Effect": "Allow",
      "Principal": { "Service": "cloudfront.amazonaws.com" },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::static-usw2-example/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::111122223333:distribution/EDFDVBD6EXAMPLE"
        }
      }
    }
  ]
}
```

Los dos buckets del origin group necesitan su política. Si usas SSE-KMS, la key policy de cada clave debe permitir `kms:Decrypt` a `cloudfront.amazonaws.com` con la misma condición. Olvidar el bucket secundario deja un failover que devuelve 403 justo cuando se necesita.

## 6. AWS Global Accelerator

Da dos direcciones IP anycast estáticas. El usuario entra por el edge más próximo y viaja por la red de AWS hasta el endpoint group (uno por Region) y, dentro de él, hasta un ALB, NLB, instancia EC2 o Elastic IP.

- **Traffic dial**: porcentaje del tráfico que acepta un endpoint group. Sirve para blue/green entre Regions.
- **Endpoint weight**: reparto dentro del grupo.
- **Client affinity**: `NONE` (5-tuple) o `SOURCE_IP`.
- **Failover**: si un endpoint group no tiene endpoints sanos, el tráfico va al siguiente grupo sano más cercano, aunque su dial esté en 0. Si ninguno está sano, hace fail-open. No depende del TTL de DNS. Las conexiones activas no se trasladan: el cliente debe reconectar.

| | CloudFront | Global Accelerator |
|---|---|---|
| Protocolo | HTTP/HTTPS | TCP y UDP |
| Caché | Sí | No |
| IP estática | No por defecto | Sí, dos anycast |
| Failover | Por petición, entre orígenes, solo lecturas | Por conexión, entre Regions |
| Elige si | Contenido cacheable, WAF en el edge | Juegos, VoIP, IoT, allowlist de IP, failover sin DNS |

## 7. Amazon RDS

### 7.1 Multi-AZ DB instance, Multi-AZ DB cluster y read replicas

```mermaid
flowchart LR
  subgraph I["Multi-AZ DB instance"]
    direction TB
    P["primary<br/>AZ-a"]:::key -->|"síncrona"| S["standby<br/>AZ-b<br/>no atiende lecturas"]
  end
  subgraph C["Multi-AZ DB cluster"]
    direction TB
    W["writer<br/>AZ-a"]:::key -->|"semisíncrona"| R1["reader 1<br/>atiende lecturas"]
    W -->|"semisíncrona"| R2["reader 2<br/>atiende lecturas"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

| | Multi-AZ DB instance | Multi-AZ DB cluster | Read replica |
|---|---|---|---|
| Finalidad | Disponibilidad | Disponibilidad y lecturas | Escalar lecturas; DR entre Regions |
| Replicación | Síncrona | Semisíncrona (confirma al menos un reader) | Asíncrona |
| AZ | 2 | 3 | La que elijas, incluso en otra Region |
| ¿Lee el standby? | No | Sí, dos readers | Sí |
| Failover | Automático, 60–120 s | Automático, normalmente menos de 35 s | Manual: promoción |
| Motores | Todos los de RDS | MySQL y PostgreSQL | Según motor |
| Endpoints | Uno, cambia por DNS | Writer, reader e instance | Uno por réplica |

En una DB instance Multi-AZ, el failover cambia el registro DNS del endpoint hacia el standby. Ocurre por fallo de la AZ, de la instancia o del almacenamiento, por cambios de clase, por parches del sistema operativo o si lo fuerzas con reboot. Los backups se toman del standby en la mayoría de motores, lo que evita pausas de I/O en la primaria.

Read replicas:

- Se crean a mano; RDS no las autoescala (Aurora sí).
- Pueden ser Multi-AZ, y así la réplica promovida ya nace con alta disponibilidad.
- Promover rompe la replicación y crea una DB instance independiente con otro endpoint. La aplicación debe apuntar a él.
- Se necesita tener automated backups activados en el origen (retención mayor que 0).
- La métrica es `ReplicaLag`. Antes de promover en un failover planificado, para las escrituras y espera a que llegue a 0.
- Borrar la instancia de origen con réplicas en la misma Region convierte cada una en independiente.

**Combinación clásica**: Multi-AZ en la Region primaria para el fallo de AZ, más cross-Region read replica para el fallo de Region. El RPO entre Regions es el lag en ese momento.

### 7.2 RDS Proxy

RDS Proxy se sitúa entre la aplicación y la base de datos, mantiene un pool de conexiones y las multiplexa.

Resuelve dos problemas:

1. **Demasiadas conexiones.** Lambda abre una por entorno de ejecución. Con mil concurrencias agota `max_connections`. El proxy reutiliza conexiones entre transacciones.
2. **Failover lento por DNS.** El proxy conserva las conexiones de cliente inactivas y conecta con la nueva primaria sin esperar a la propagación de DNS. En Aurora reduce el tiempo de failover hasta un 66%.

**Pinning**: ciertas operaciones de sesión (por ejemplo, un `SET` en PostgreSQL, tablas temporales) fijan la conexión a un cliente y anulan la multiplexación. Síntoma: el proxy está, pero las conexiones a la base no bajan. Métrica: `DatabaseConnectionsCurrentlySessionPinned`.

Usa credenciales de Secrets Manager e IAM authentication. Vive en la VPC y no es accesible públicamente.

### 7.3 Blue/green deployments

RDS crea un entorno **green** que es copia de producción (**blue**) y lo mantiene al día por replicación lógica o física según el cambio. Pruebas en green, haces los cambios (major version, parámetros, esquema compatible) y ejecutas el **switchover**, que suele durar menos de un minuto (sin verificar en todos los casos).

```mermaid
flowchart LR
  subgraph A["Antes del switchover"]
    direction TB
    A1["Aplicación"] --> A2["mydb.xxxx<br/>blue, v14"]:::blue -->|"replicación"| A3["mydb-green-abc<br/>green, v16"]:::ok
  end
  subgraph D["Después del switchover"]
    direction TB
    D1["Aplicación"] --> D2["mydb.xxxx<br/>ahora v16"]:::ok
    D3["mydb-old1<br/>antiguo, v14"]:::blue
  end
  A -->|"switchover"| D
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef blue fill:#dbe8f6,stroke:#2b5f94,color:#1d2329
```

El switchover renombra los endpoints: la aplicación no cambia la connection string. Antes comprueba que la replicación está sana y al día, bloquea escrituras, espera, renombra. Si supera el timeout, revierte y no cambia nada.

Limitaciones que importan:

- El entorno antiguo se conserva, pero ya no recibe cambios: **no hay rollback automático con los datos nuevos**.
- No admite cross-Region read replicas, réplicas en cascada ni Multi-AZ DB clusters.
- No admite contraseñas maestras gestionadas por Secrets Manager.
- En PostgreSQL con replicación lógica no se replican DDL ni ciertos objetos, y la aplicación de cambios es de un solo hilo.
- El historial de PITR no pasa a green. Conserva blue el tiempo de tu retención.
- CloudFormation puede crear el despliegue (`AWS::RDS::Deployment`), pero no hacer el switchover; después hay que corregir drift.

Estado actual: la documentación vigente admite RDS Proxy si la base se registró en él antes de crear el blue/green deployment. Material anterior dice que no es compatible, y el examen podría reflejar esa versión.

```bash
aws rds create-blue-green-deployment \
  --blue-green-deployment-name orders-pg16 \
  --source arn:aws:rds:us-west-2:111122223333:db:orders \
  --target-engine-version 16.8 \
  --target-db-parameter-group-name orders-pg16

aws rds switchover-blue-green-deployment \
  --blue-green-deployment-identifier bgd-example1234567890 \
  --switchover-timeout 300      # segundos; si se supera, revierte
```

## 8. Amazon Aurora

### 8.1 Arquitectura y failover dentro de la Region

Aurora separa cómputo y almacenamiento. El **cluster volume** guarda seis copias en tres AZ, se repara solo y crece automáticamente. Las instancias (un writer y hasta 15 Aurora Replicas) comparten ese volumen, así que un replica no tiene que copiar datos para convertirse en writer.

Endpoints:

| Endpoint | Apunta a | Uso |
|---|---|---|
| Cluster (writer) | La primaria actual | Escrituras |
| Reader | Reparte conexiones entre réplicas | Lecturas |
| Instance | Una instancia concreta | Diagnóstico; no lo uses en la aplicación |
| Custom | Un subconjunto que defines | Separar analítica de tráfico web |
| Global writer | Writer del cluster primario de una Global Database | Escribir sin conocer la Region |

El reader endpoint reparte **conexiones**, no consultas. Un pool de larga vida se queda pegado a las réplicas antiguas y las nuevas quedan ociosas.

Failover:

- Aurora elige la réplica con **promotion tier** más bajo (0 es la mayor prioridad, 15 la menor). A igual tier, la más grande.
- Normalmente tarda menos de 60 segundos, a menudo menos de 30.
- Sin réplicas, Aurora recrea la primaria en la misma AZ, best effort, normalmente en menos de 10 minutos. "Aurora con una sola instancia" protege los datos frente a la pérdida de una AZ, pero no el cómputo.
- Pon en tier 0–1 una réplica del mismo tamaño que el writer. Una pequeña promovida se satura.

### 8.2 Aurora Global Database

Un cluster primario y hasta 10 Regions secundarias de solo lectura. La replicación es física, en la capa de almacenamiento, con lag típico inferior a un segundo y sin cargar el writer.

| | Switchover | Failover gestionado | Detach and promote (manual) |
|---|---|---|---|
| Cuándo | Planificado; todo sano | Caída no planificada de la Region primaria | El gestionado no está disponible, p. ej. por versiones incompatibles |
| RPO | 0: sincroniza antes de cambiar | Distinto de cero, segundos | Distinto de cero |
| Topología | Se conserva | Se conserva; reincorpora la antigua primaria cuando vuelve | Hay que reconstruirla |
| Nombre antiguo | Managed planned failover | — | Unplanned failover |

Requisitos del switchover: mismas versiones major y minor en ambos clusters. En versiones recientes suele recuperar escrituras en menos de 30 segundos.

```bash
# Ensayo planificado, sin pérdida de datos
aws rds switchover-global-cluster \
  --region us-west-2 \
  --global-cluster-identifier orders-global \
  --target-db-cluster-identifier arn:aws:rds:us-east-1:111122223333:cluster:orders-use1

# Emergencia: acepta la pérdida del lag pendiente
aws rds failover-global-cluster \
  --region us-east-1 \
  --global-cluster-identifier orders-global \
  --target-db-cluster-identifier arn:aws:rds:us-east-1:111122223333:cluster:orders-use1 \
  --allow-data-loss
```

Una Global Database **no hace failover sola** entre Regions. Alguien o algo (Lambda, Step Functions, Region switch) debe lanzarlo.

El **global writer endpoint** apunta siempre al writer vigente. Evita cambiar la configuración de la aplicación tras el cambio. Si usas el cluster endpoint normal, debes actualizarlo.

Cosas que no se heredan al promover: parameter group, alarmas, integraciones y roles. Configúralos iguales en cada Region.

**Write forwarding**: los clusters secundarios aceptan escrituras y las reenvían al primario. La aplicación local no necesita una segunda conexión, pero la latencia es la de ida y vuelta entre Regions. Se elige la consistencia de lectura: `eventual`, `session` o `global`. No es multi-writer.

**RPO gestionado** (Aurora PostgreSQL): `rds.global_db_rpo` pone un techo al lag. Si todas las secundarias lo superan, la primaria detiene los commits. Cambia disponibilidad por protección de datos.

Un cluster secundario **headless** (sin instancias) abarata el DR: solo pagas almacenamiento y replicación. A cambio, en el failover hay que crear instancias.

Limitaciones: sin backtrack y sin Aurora Auto Scaling en secundarios.

### 8.3 Serverless v2, clones y backtrack

**Aurora Serverless v2** escala cada instancia en ACU (unos 2 GiB de memoria por ACU) entre un mínimo y un máximo, sin cortar conexiones. Las versiones recientes admiten un mínimo de 0 ACU con auto-pause. Puedes mezclar instancias provisioned y serverless en el mismo cluster. Los readers con promotion tier 0–1 escalan junto al writer para poder sustituirlo; los de tier 2–15 escalan de forma independiente. Sigue necesitando un reader en otra AZ para tener failover rápido.

**Clones**: copia copy-on-write del volumen. Se crea en minutos y solo paga las páginas que cambian. Es la respuesta para "probar una migración con datos de producción sin afectar al rendimiento y a bajo coste". Misma Region; entre cuentas mediante AWS RAM. No es un backup: comparte páginas físicas.

**Backtrack** (solo Aurora MySQL): rebobina el cluster completo, en el sitio, hasta 72 horas. Debe activarse al crear o restaurar el cluster. Tarda minutos y no crea un cluster nuevo. Frente a PITR:

| | Backtrack | PITR |
|---|---|---|
| Resultado | Mismo cluster, mismo endpoint | Cluster nuevo, endpoint nuevo |
| Motores | Aurora MySQL | Todos |
| Alcance temporal | Hasta 72 h | Hasta 35 días |
| Protege del borrado del cluster | No | Sí, si se conservan backups |

### 8.4 Elegir la base relacional

| Requisito | Elección | Por qué no las otras |
|---|---|---|
| Fallo de AZ, SQL Server u Oracle | RDS Multi-AZ DB instance | Aurora y Multi-AZ cluster no admiten esos motores |
| Failover < 35 s y lecturas, PostgreSQL en RDS | Multi-AZ DB cluster | La DB instance Multi-AZ tarda 60–120 s y no lee |
| DR cross-Region con RPO de segundos y RTO de minutos | Aurora Global Database | Una cross-Region read replica tiene más lag y promoción manual por réplica |
| DR cross-Region barato, RPO de horas | Copia de snapshots | Global Database paga una segunda Region |
| Escrituras activas en dos Regions | DynamoDB global tables, o Aurora DSQL si el modelo encaja | Aurora Global tiene un solo writer |

Estado actual: **Amazon Aurora DSQL** es una base SQL distribuida serverless compatible con PostgreSQL, con opción multi-Region active-active. No figura con peso en la guía del examen (sin verificar); basta con saber que existe.

## 9. DynamoDB

### 9.1 Dentro de la Region

Las tablas replican en tres AZ sin configuración. Las lecturas son eventually consistent por defecto; con `ConsistentRead=true` son strongly consistent dentro de la Region.

### 9.2 Global tables y sus dos modos de consistencia

| | MREC: multi-Region eventual consistency | MRSC: multi-Region strong consistency |
|---|---|---|
| Replicación | Asíncrona, normalmente un segundo o menos | Síncrona a al menos otra Region antes de confirmar |
| RPO | Mayor que 0 | 0 |
| Regions | Cualquier número | Exactamente tres: tres réplicas, o dos réplicas y un witness |
| Conflictos | Last writer wins | `ReplicatedWriteConflictException` |
| Latencia | Local | Mayor en escrituras y lecturas fuertes |
| No admite | — | TTL, LSI, transacciones |
| Cambio de modo | No se cambia en el sitio | Se crea a partir de una tabla vacía |

MREC es el valor por defecto y lo que las preguntas clásicas llaman "global tables". Una lectura strongly consistent en MREC solo ve las escrituras hechas en su propia Region.

**Last writer wins** implica que dos Regions que actualizan el mismo ítem a la vez pierden una de las escrituras sin error. Patrones para evitarlo: fijar una Region de escritura por ítem o usuario (*write to one Region* o *write to your Region*), o registrar eventos inmutables en lugar de contadores.

No se sincronizan entre réplicas: PITR, deletion protection, tags, resource policies ni el destino de Kinesis Data Streams. Hay que configurarlos en cada Region. Es un distractor muy plausible: "PITR was enabled on the primary replica only".

DAX es regional y no se entera de lo que llega por replicación: puede servir datos antiguos hasta que caduque el TTL.

```yaml
Resources:
  Orders:
    Type: AWS::DynamoDB::GlobalTable
    Properties:
      TableName: orders
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - { AttributeName: pk, AttributeType: S }
      KeySchema:
        - { AttributeName: pk, KeyType: HASH }
      StreamSpecification:
        StreamViewType: NEW_AND_OLD_IMAGES   # necesario con varias réplicas MREC
      Replicas:
        - Region: us-west-2
          PointInTimeRecoverySpecification:
            PointInTimeRecoveryEnabled: true
        - Region: us-east-1
          PointInTimeRecoverySpecification:  # se declara por réplica
            PointInTimeRecoveryEnabled: true
```

El recurso `AWS::DynamoDB::GlobalTable` se despliega en un solo stack en una Region; no lo repitas con StackSets en cada Region.

### 9.3 Streams y PITR

**DynamoDB Streams** guarda los cambios 24 horas, en orden por ítem. View types: `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE`, `NEW_AND_OLD_IMAGES`. Máximo dos consumidores por shard; en global tables, uno. Para más consumidores o retención larga, usa Kinesis Data Streams for DynamoDB (hasta 365 días), sabiendo que no garantiza orden ni ausencia de duplicados.

**PITR** permite restaurar a cualquier segundo dentro de una ventana configurable de 1 a 35 días. Siempre a una tabla **nueva**, sin auto scaling, TTL, streams, tags ni alarmas: hay que recrearlos. Las global tables replican también los borrados erróneos; sin PITR no te protegen de un error lógico.

## 10. Amazon S3

### 10.1 Replicación

Requisitos: versioning en ambos buckets, un IAM role que S3 pueda asumir y, si el destino es de otra cuenta, una bucket policy en él.

| Tema | Comportamiento |
|---|---|
| Objetos existentes | No se replican; usa **S3 Batch Replication** |
| Objetos que ya son réplicas | No se encadenan (A→B→C no lleva A a C); usa Batch Replication o reglas de A a C |
| Delete markers | Opcional con `DeleteMarkerReplication`; no disponible con filtros por tag |
| Borrado de una versión concreta | No se replica, para proteger de borrados maliciosos |
| Objetos SSE-KMS | Hay que activarlo (`SourceSelectionCriteria`) e indicar la clave de destino |
| Glacier Flexible Retrieval y Deep Archive | No se replican |
| Acciones de lifecycle | No se replican; define reglas en cada bucket |
| Dos sentidos | Dos reglas opuestas, con replica modification sync si quieres sincronizar metadatos |

**SRR** (same Region): agregación de logs, copia entre cuentas o entornos, soberanía. **CRR** (cross-Region): DR, latencia, cumplimiento.

**S3 Replication Time Control (RTC)**: replica el 99,9% de los objetos en 15 minutos con SLA, y añade métricas y eventos (`OperationMissedThreshold`, `OperationReplicatedAfterThreshold`). Si el enunciado da un plazo de 15 minutos o pide demostrar el cumplimiento, la respuesta es RTC.

```json
{
  "Role": "arn:aws:iam::111122223333:role/s3-replication",
  "Rules": [
    {
      "ID": "dr-usw2-use1",
      "Status": "Enabled",
      "Priority": 1,
      "Filter": { "Prefix": "" },
      "DeleteMarkerReplication": { "Status": "Disabled" },
      "SourceSelectionCriteria": {
        "SseKmsEncryptedObjects": { "Status": "Enabled" }
      },
      "Destination": {
        "Bucket": "arn:aws:s3:::app-data-use1-example",
        "EncryptionConfiguration": {
          "ReplicaKmsKeyID": "arn:aws:kms:us-east-1:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab"
        },
        "ReplicationTime": { "Status": "Enabled", "Time": { "Minutes": 15 } },
        "Metrics": { "Status": "Enabled", "EventThreshold": { "Minutes": 15 } }
      }
    }
  ]
}
```

Permisos del role de replicación: `s3:GetReplicationConfiguration` y `s3:ListBucket` en el origen; `s3:GetObjectVersionForReplication`, `s3:GetObjectVersionAcl` y `s3:GetObjectVersionTagging` en sus objetos; `s3:ReplicateObject`, `s3:ReplicateDelete` y `s3:ReplicateTags` en el destino; `kms:Decrypt` en la clave de origen y `kms:Encrypt` en la de destino.

### 10.2 Multi-Region Access Points

Un MRAP da un único endpoint global para buckets de varias Regions y enruta cada petición al de menor latencia. No replica por sí mismo: necesitas CRR, en ambos sentidos si hay escrituras en las dos.

Los **failover controls** marcan cada Region como activa o pasiva y cambian el tráfico en minutos, sin tocar la aplicación. Las peticiones usan SigV4A, y los SDK antiguos pueden no soportarlo.

## 11. Otros almacenes

### 11.1 ElastiCache y MemoryDB

- **ElastiCache (Valkey o Redis OSS)**: replication group con Multi-AZ y automatic failover; replicación asíncrona, puede perder las últimas escrituras. Memcached no replica ni persiste.
- **Global Datastore**: cluster primario más secundarios de lectura en otras Regions. Lag típico inferior a un segundo, promoción **manual** en menos de un minuto.
- **MemoryDB**: base de datos duradera con transaction log en varias AZ. Las escrituras confirmadas no se pierden en un failover. Elige MemoryDB cuando el almacén en memoria es la fuente de verdad; ElastiCache cuando es caché.

### 11.2 EFS y FSx

- **EFS Regional** guarda datos en varias AZ; **One Zone** en una. Un mount target por AZ: montar desde otra AZ añade coste y dependencia.
- **EFS replication**: a otra Region, a la misma o a otra cuenta. RPO de 15 minutos en la mayoría de los file systems. El destino es de solo lectura mientras existe la configuración. Hacer failover consiste en **borrar la replication configuration**, y entonces el destino acepta escrituras. Métrica: `TimeSinceLastSync`. No es consistente a un punto en el tiempo.
- **FSx**: Windows File Server, NetApp ONTAP y OpenZFS ofrecen Multi-AZ. Lustre es Single-AZ. Para cross-Region, ONTAP usa SnapMirror; los demás, copia de backups o DataSync.

### 11.3 OpenSearch y Redshift

- **OpenSearch Multi-AZ with Standby**: tres AZ, una de ellas en espera, tres dedicated masters y data nodes en múltiplos de tres. Requiere al menos dos réplicas por índice. Los nodos en espera reciben datos pero no consultas. Para otra Region: cross-cluster replication o snapshots.
- **Redshift**: Multi-AZ en clusters RA3 (o RG) con cómputo en dos AZ, RPO 0 y un único endpoint. *Cluster relocation* mueve un cluster Single-AZ a otra AZ con el mismo endpoint. Para otra Region, copia automática de snapshots; si están cifrados con KMS necesitas un **snapshot copy grant** en la Region de destino.

## 12. Red resistente

### 12.1 NAT por AZ

```mermaid
flowchart LR
  subgraph M["Mal: SPOF y coste entre AZ"]
    direction LR
    MA["AZ-a"] --> MN["NAT-a"]:::bad
    MB["AZ-b"] --> MN
    MC["AZ-c"] --> MN
  end
  subgraph B["Bien: cada AZ es autónoma"]
    direction LR
    BA["AZ-a: subnet<br/>privada, rt-a"] --> NA["NAT-a"]:::ok
    BB["AZ-b: subnet<br/>privada, rt-b"] --> NB["NAT-b"]:::ok
    BC["AZ-c: subnet<br/>privada, rt-c"] --> NC["NAT-c"]:::ok
  end
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Un NAT gateway zonal es redundante dentro de su AZ, no entre AZ. Una sola route table con tres NAT gateways no sirve: solo puede haber una ruta `0.0.0.0/0`.

Estado actual: existe el **regional NAT gateway**, con un único ID que se extiende por las AZ donde hay cargas y no necesita subnet pública. En preguntas clásicas, la respuesta sigue siendo uno por AZ.

Para S3 y DynamoDB, un gateway endpoint quita la dependencia del NAT y no tiene coste por hora. Los interface endpoints deben tener una ENI en cada AZ usada.

### 12.2 Conectividad híbrida

- Una conexión **Site-to-Site VPN** trae dos túneles en AZ distintas del lado de AWS. Configura los dos. Para cubrir el fallo del equipo local, crea una segunda conexión con otro customer gateway.
- Con **BGP** el cambio de camino es automático; con rutas estáticas necesitas más trabajo.
- Cada túnel llega a 1,25 Gbps. Con Transit Gateway puedes sumar túneles con ECMP; con virtual private gateway, no.
- **Direct Connect**: resiliencia máxima con conexiones en dos locations y equipos separados. Un VPN como respaldo es la opción económica.

### 12.3 Transit Gateway entre Regions

Un Transit Gateway es regional y altamente disponible. Conecta subnets de **cada AZ** en el attachment: el tráfico de una AZ sin subnet en el attachment no sale por él. Entre Regions se usa **inter-Region peering**, cifrado y con rutas estáticas; no propaga rutas por BGP. AWS Cloud WAN automatiza esa propagación si gestionas muchas Regions.

## 13. Tablas de decisión

| El escenario dice | Elige | Por qué no la alternativa |
|---|---|---|
| Clientes que cachean DNS y requieren failover rápido entre Regions | Global Accelerator | Route 53 depende del TTL |
| Socios con allowlist de IP | NLB con Elastic IP, o Global Accelerator si es multi-Region | El ALB cambia de IP |
| Errores 503 puntuales del bucket primario, sitio estático | CloudFront origin group con réplica CRR | Route 53 mueve todo y tarda más |
| `POST` que deben sobrevivir al fallo de Region | Route 53 failover o Global Accelerator | Origin failover no cubre `POST` |
| Fallo gris en una AZ, mitigar ya | Zonal shift | Quitar la subnet del LB es control plane y no se revierte solo |
| Failover manual controlado sin depender de us-east-1 | ARC routing control | Editar registros DNS usa el control plane |
| Usuarios de la UE atendidos solo desde la UE | Geolocation con registro default | Latency puede enviar a otro continente |
| Lambda agota conexiones de RDS | RDS Proxy | Más réplicas no reducen conexiones de escritura |
| Escritura en cualquier Region, conflicto tolerable | DynamoDB MREC | Aurora Global tiene un solo writer |
| Escritura multi-Region sin pérdida | DynamoDB MRSC | MREC es asíncrono |
| Actualizar major version de RDS con mínimo downtime y prueba previa | Blue/green deployment | Una actualización en el sitio para la base durante minutos |
| Copia de producción para pruebas, rápida y barata | Aurora clone | Restaurar un snapshot copia todo |
| Deshacer un `DELETE` erróneo en Aurora MySQL en minutos, mismo endpoint | Backtrack (si ya estaba activado) | PITR crea otro cluster |
| Demostrar que los objetos se replican en 15 minutos | S3 RTC | CRR sin RTC no tiene plazo |

## 14. Trampas y distractores habituales

- "Use the standby of a Multi-AZ DB instance for reporting". No se puede leer del standby.
- "Create a read replica for high availability". Es asíncrona y la promoción es manual: no cumple RPO cero ni failover automático.
- "Enable S3 CRR to copy the existing 200 TB". Solo afecta a objetos nuevos.
- "CloudFront origin failover for the REST API". Falla con escrituras.
- "Latency routing for automatic failover" sin health check ni `EvaluateTargetHealth`.
- "Aurora Global Database fails over automatically". Lo tienes que iniciar.
- "Global tables protect against accidental deletes". Replican el borrado.
- "Route 53 health check against a private IP". Los checkers públicos no llegan.
- "Enable sticky sessions so sessions survive instance failure". Se pierden igual.
- "Set `HealthCheckType` to EC2" cuando la aplicación se cuelga pero la VM sigue viva: hace falta `ELB`.
- Confundir AZ name con AZ ID en arquitecturas multicuenta.
- "Multi-AZ RDS" cuando el requisito es una caída de Region, y "multi-Region" cuando solo se pide sobrevivir a una AZ.

## 15. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| Targets `unhealthy` con `Target.Timeout` | El security group del target no admite el del ALB, o el proceso escucha en `127.0.0.1` | Permitir el SG del ALB; escuchar en `0.0.0.0` |
| 502 al desplegar | La aplicación cierra antes de terminar el draining, o keep-alive menor que el idle timeout del ALB | Manejar SIGTERM; subir el keep-alive por encima del idle timeout |
| 503 del ALB | Target group sin targets registrados | Revisar ASG o servicio ECS y la AZ habilitada |
| 504 del ALB | El target no responde dentro del idle timeout | Investigar latencia; ajustar el timeout |
| Una AZ con el doble de carga en un NLB | Cross-zone desactivado y targets desiguales | Activar cross-zone o equilibrar |
| El failover DNS no ocurre | El registro no tiene health check, o el alias lleva `EvaluateTargetHealth: false` | Asociar health check; activar la evaluación |
| El health check de Route 53 siempre está rojo | Firewall bloquea a los checkers, o el endpoint responde un redirect inesperado | Permitir `ROUTE53_HEALTHCHECKS`; comprobar código y ruta |
| Tras el failover de RDS la aplicación sigue fallando | DNS cacheado en el cliente o pool con conexiones muertas | TTL bajo en la JVM, validar conexiones, RDS Proxy |
| Réplica S3 en `FAILED` | Falta permiso KMS o bucket policy de destino | Corregir role, clave y política; relanzar con Batch Replication |
| CloudFront da 403 al usar el origen secundario | Bucket policy u OAC ausentes en el segundo bucket | Añadir la política en ambos |
| `AuroraGlobalDBReplicationLag` crece | Escrituras masivas en el primario | Repartir la carga; vigilar antes de un switchover |
| Instancias sin salida a Internet tras caer una AZ | Rutas hacia el NAT de esa AZ | Un NAT por AZ con su route table |

## 16. Laboratorio opcional

Coste: ALB, dos health checks y EC2 generan cargos por hora. Hazlo en una cuenta de pruebas y bórralo al acabar.

1. Crea en una Region una VPC con tres subnets públicas y tres privadas, un ALB y un ASG con `min=3` repartido en tres AZ, con health check de tipo `ELB`.
2. Conéctate a una instancia por Session Manager y detén el servidor web. Observa el orden: el target pasa a `unhealthy`, el ASG lo termina y lanza otro.
3. Inicia un zonal shift de 30 minutos sobre una AZ. Consulta el DNS del ALB antes y después: desaparece la IP de esa zona.
4. Crea un segundo ALB, en otra Region si quieres, y dos failover records en una hosted zone. Para el primario y mide el tiempo con `dig` cada 5 segundos. Compáralo con la fórmula del apartado 4.4.
5. Crea dos buckets con versioning y una regla CRR. Sube un objeto antes de la regla y otro después; comprueba `ReplicationStatus` con `aws s3api head-object`. Replica el antiguo con Batch Replication.
6. Limpieza: cancela el zonal shift, borra registros, health checks, ASG, ALB, NAT gateways, versiones de los buckets y VPC.

## 17. Repaso rápido

- Serie: se multiplican. Paralelo: `1 - (1 - A)^n`.
- Tres AZ con static stability necesitan el 150% de la demanda; dos AZ, el 200%.
- El data plane de Route 53 es global; su control plane público está en us-east-1.
- ALB: cross-zone siempre activo en el LB y sin coste entre AZ. NLB: apagado por defecto y con coste.
- Deregistration delay: 300 s por defecto.
- Todos los targets unhealthy: fail-open.
- Health check de Route 53: 30 s o 10 s, umbral 3, sano con más del 18% de checkers.
- Recurso privado: métrica, alarma y health check de CloudWatch.
- Origin failover: solo `GET`, `HEAD`, `OPTIONS`.
- Global Accelerator: dos IP anycast, failover sin DNS.
- RDS Multi-AZ instance: 60–120 s, standby ilegible. Multi-AZ cluster: menos de 35 s, dos readers.
- Aurora: 6 copias en 3 AZ, 15 réplicas, tiers 0–15.
- Aurora Global: switchover RPO 0; failover RPO de segundos; ambos los inicias tú.
- Backtrack: Aurora MySQL, 72 h, en el sitio.
- DynamoDB MREC: last writer wins. MRSC: tres Regions, RPO 0.
- PITR de DynamoDB se activa por réplica y restaura en una tabla nueva.
- S3 CRR: versioning en ambos, solo objetos nuevos; RTC son 15 minutos.
- EFS: failover borrando la replication configuration.
- Un NAT gateway zonal por AZ, cada uno con su route table.

## 18. Fuentes

- https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/understanding-availability.html
- https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/availability-with-dependencies.html
- https://docs.aws.amazon.com/whitepapers/latest/advanced-multi-az-resilience-patterns/control-planes-and-data-planes.html
- https://aws.amazon.com/compute/sla/
- https://aws.amazon.com/rds/sla/
- https://aws.amazon.com/rds/aurora/sla/
- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/network/edit-target-group-attributes.html
- https://docs.aws.amazon.com/elasticloadbalancing/latest/gateway/edit-target-group-attributes.html
- https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-shift.resource-types.html
- https://docs.aws.amazon.com/r53recovery/latest/dg/routing-control.about.html
- https://docs.aws.amazon.com/r53recovery/latest/dg/arc-readiness-availability-change.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-weighted.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-geo.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-geoproximity.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-multivalue.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-private-hosted-zones.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-private-endpoints.html
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/accelerated-recovery.html
- https://aws.amazon.com/blogs/networking-and-content-delivery/improve-web-application-availability-with-cloudfront-and-route53-hybrid-origin-failover/
- https://aws.amazon.com/blogs/networking-and-content-delivery/amazon-cloudfront-introduces-origin-access-control-oac/
- https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoints-endpoint-weights.unhealthy-endpoints.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-considerations.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Overview.Endpoints.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.how-it-works.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Managing.Clone.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraMySQL.Managing.Backtrack.html
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-requirements.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-what-is-isnot-replicated.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-batch-replication-batch.html
- https://docs.aws.amazon.com/AmazonS3/latest/userguide/MrapFailover.html
- https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Redis-Global-Datastore.html
- https://docs.aws.amazon.com/efs/latest/ug/efs-replication.html
- https://docs.aws.amazon.com/redshift/latest/mgmt/managing-cluster-multi-az.html
- https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html
- https://aws.amazon.com/directconnect/resiliency-recommendation/
