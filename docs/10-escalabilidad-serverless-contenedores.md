# Escalabilidad: Auto Scaling, contenedores, serverless y desacoplamiento

## 1. Qué cubre y por qué importa

Este capítulo desarrolla el task statement 3.2, "Implement solutions that are scalable to meet business requirements", del dominio 3 (Resilient Cloud Solutions, 15% del examen).

Conocimientos que pide el exam guide:

- Métricas adecuadas para servicios que escalan.
- Arquitecturas distribuidas y con bajo acoplamiento.
- Arquitecturas serverless.
- Plataformas de contenedores.

Habilidades que pide:

- Identificar y corregir problemas de escalado.
- Implementar auto scaling, load balancing y caching apropiados.
- Desplegar aplicaciones basadas en contenedores (ECS, EKS).
- Desplegar cargas en varias Regions para escalar globalmente.
- Configurar aplicaciones serverless (API Gateway, Lambda, Fargate).

Casi todas las preguntas se resuelven con tres decisiones: **qué métrica** representa la carga, **qué mecanismo** reacciona a ella y **qué pasa durante la transición** (arranque, drenaje, interrupciones Spot, throttling aguas abajo). El distractor típico usa la métrica equivocada, como CPU en un worker limitado por una cola.

### Elegir la métrica

Una buena métrica de target tracking cumple dos condiciones: refleja la utilización y baja de forma proporcional al añadir capacidad.

| Carga | Métrica útil | Métrica engañosa |
|---|---|---|
| Web limitada por CPU | `ASGAverageCPUUtilization` | `Latency`: no baja proporcionalmente |
| Web con peticiones homogéneas | `ALBRequestCountPerTarget` | `RequestCount` total: no cambia al añadir targets |
| Worker de cola | Backlog por instancia o tarea | `ApproximateNumberOfMessagesVisible` a secas |
| Memoria en EC2 | Métrica propia del CloudWatch agent | No existe métrica de memoria nativa |
| Lambda con provisioned concurrency | `LambdaProvisionedConcurrencyUtilization` | `Invocations` |
| Kinesis | `IteratorAgeMilliseconds`, throughput por shard | CPU del consumidor |

## 2. Amazon EC2 Auto Scaling

### 2.1 Componentes

- **Launch template**: AMI, tipo de instancia, security groups, instance profile, user data. Tiene versiones. Las launch configurations son el mecanismo antiguo: sin versiones ni soporte de funciones nuevas.
- **Auto Scaling group (ASG)**: `MinSize`, `MaxSize`, `DesiredCapacity`, subnets, health checks, target groups.
- **Scaling policies**: modifican `DesiredCapacity`. El ASG siempre intenta que la capacidad real iguale la deseada.

El ASG equilibra entre AZ. Si una AZ falla, lanza en las demás; cuando vuelve, **AZRebalance** redistribuye lanzando primero y terminando después, por lo que puede superar el máximo temporalmente.

### 2.2 Políticas de escalado

| Política | Cómo funciona | Cuándo elegirla |
|---|---|---|
| Target tracking | Mantiene una métrica cerca de un valor; crea y gestiona las alarmas | Opción por defecto |
| Step scaling | Ajustes distintos según cuánto se supera la alarma | Necesitas una reacción más agresiva a desviaciones grandes |
| Simple scaling | Un ajuste y espera el cooldown | Heredado; casi nunca es la respuesta |
| Scheduled | Cambia min, max o desired a una hora | Patrón conocido: "every weekday at 9 AM" |
| Predictive | Machine learning sobre el histórico | Patrón cíclico y arranque lento |

**Target tracking.** Métricas predefinidas: `ASGAverageCPUUtilization`, `ASGAverageNetworkIn`, `ASGAverageNetworkOut` y `ALBRequestCountPerTarget` (esta exige `ResourceLabel` con el ALB y el target group). También acepta métricas propias y metric math. No edites ni borres sus alarmas. Con `DisableScaleIn: true` solo escala hacia fuera.

Con varias políticas, el ASG **escala hacia fuera si cualquiera lo pide** y **reduce solo si todas lo permiten**. Prioriza la disponibilidad. Con step y target tracking a la vez, gana la que da mayor capacidad.

**Step scaling** evalúa la alarma de forma continua, incluso con instancias calentando. No usa cooldown, sino instance warmup.

```json
{
  "AdjustmentType": "PercentChangeInCapacity",
  "PolicyType": "StepScaling",
  "MinAdjustmentMagnitude": 2,
  "StepAdjustments": [
    { "MetricIntervalLowerBound": 0,  "MetricIntervalUpperBound": 15, "ScalingAdjustment": 10 },
    { "MetricIntervalLowerBound": 15, "MetricIntervalUpperBound": 30, "ScalingAdjustment": 30 },
    { "MetricIntervalLowerBound": 30, "ScalingAdjustment": 50 }
  ]
}
```

Los límites son relativos al umbral de la alarma. Con umbral de 60%, el primer escalón cubre de 60 a 75%.

**Predictive scaling.** Necesita al menos 24 horas de datos y analiza hasta 14 días. Genera una previsión horaria para 48 horas y la actualiza cada 6. Modos: `ForecastOnly` para validar y `ForecastAndScale`. Solo escala hacia fuera, así que se combina con target tracking. `SchedulingBufferTime` lanza las instancias con antelación para cubrir el arranque.

**Scheduled scaling.** Se define en UTC salvo que indiques `TimeZone`. Fija min, max o desired; las políticas dinámicas siguen actuando dentro de esos límites. Error frecuente: subir solo `DesiredCapacity`, y que target tracking lo baje enseguida. Sube `MinSize`.

### 2.3 Warmup y cooldown

| | Default instance warmup | Default cooldown |
|---|---|---|
| Aplica a | Target tracking, step, predictive, instance refresh | Solo simple scaling |
| Efecto | La instancia nueva no cuenta en la métrica agregada hasta calentar | Bloquea otra actividad de escalado |
| Valor | Sin definir por defecto; AWS recomienda fijarlo | 300 s |

Sin warmup, una instancia que arranca con 100% de CPU por la inicialización provoca más escalado del necesario. Una instancia que aún no recibe tráfico baja la media y lo frena. Fija `DefaultInstanceWarmup` con el tiempo real hasta que la métrica se estabiliza.

### 2.4 Lifecycle hooks

Pausan la instancia para ejecutar acciones propias.

```mermaid
flowchart LR
  subgraph O["Scale out"]
    direction TB
    A["Pending"] --> B["Pending:Wait<br/>instalar software,<br/>registrar en un inventario"]:::key --> C["Pending:Proceed"] --> D["InService"]:::ok
  end
  subgraph I["Scale in"]
    direction TB
    E["InService"]:::ok --> F["Terminating"] --> G["Terminating:Wait<br/>drenar, subir logs a S3"]:::key --> H["Terminating:Proceed"] --> J["Terminated"]
  end
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
```

- Transiciones: `autoscaling:EC2_INSTANCE_LAUNCHING` y `autoscaling:EC2_INSTANCE_TERMINATING`.
- `HeartbeatTimeout`: 3.600 s por defecto. Se prolonga con `RecordLifecycleActionHeartbeat`. El tiempo total máximo es 48 horas o 100 veces el heartbeat, lo que sea menor.
- `DefaultResult`: `CONTINUE` o `ABANDON` si expira. En un lanzamiento, `ABANDON` termina la instancia y el ASG lanza otra. En una terminación, ambos terminan; `ABANDON` cancela los demás hooks.
- La instancia se registra en el load balancer **después** de completar el hook de lanzamiento.
- Notificación por EventBridge (recomendado), SNS o SQS. EventBridge puede invocar Lambda o un runbook de Systems Manager.
- Los hooks de terminación son best effort. No sustituyen a exportar logs de forma continua.

```yaml
  UploadLogsHook:
    Type: AWS::AutoScaling::LifecycleHook
    Properties:
      AutoScalingGroupName: !Ref WebAsg
      LifecycleTransition: autoscaling:EC2_INSTANCE_TERMINATING
      HeartbeatTimeout: 300
      DefaultResult: CONTINUE
  LogsRule:
    Type: AWS::Events::Rule
    Properties:
      EventPattern:
        source: [aws.autoscaling]
        detail-type: ["EC2 Instance-terminate Lifecycle Action"]
        detail:
          AutoScalingGroupName: [!Ref WebAsg]
      Targets:
        - Id: run-automation
          Arn: !Sub arn:aws:ssm:${AWS::Region}:${AWS::AccountId}:automation-definition/UploadLogs:$DEFAULT
          RoleArn: !GetAtt EventsRole.Arn
          InputTransformer:
            InputPathsMap:
              instance: $.detail.EC2InstanceId
              token: $.detail.LifecycleActionToken
            InputTemplate: '{"InstanceId":["<instance>"],"Token":["<token>"]}'
```

```bash
# El script de la instancia confirma que terminó
aws autoscaling complete-lifecycle-action \
  --auto-scaling-group-name web-asg \
  --lifecycle-hook-name upload-logs \
  --instance-id i-0123456789abcdef0 \
  --lifecycle-action-result CONTINUE
```

La instancia necesita `autoscaling:CompleteLifecycleAction`. Si falta, el síntoma es que cada instancia pasa el heartbeat completo en `Wait`.

### 2.5 Warm pools

Grupo de instancias ya inicializadas que esperan en `Stopped`, `Hibernated` o `Running`. Al escalar, el ASG usa primero el warm pool. Es la respuesta cuando la aplicación tarda muchos minutos en arrancar y el cliente no quiere pagar instancias activas de más: en `Stopped` solo pagas EBS y direcciones IP asociadas.

- Tamaño por defecto: `MaxSize` menos la capacidad deseada. Se limita con `MaxGroupPreparedCapacity` y `MinSize`.
- `ReuseOnScaleIn` devuelve instancias al pool en vez de terminarlas.
- El lifecycle hook de lanzamiento actúa al entrar en el pool y al salir. Úsalo para asegurar que la inicialización terminó: Auto Scaling no espera al user data.
- No admite Spot. Estado actual: la documentación permite mixed instances solo con On-Demand y sin pesos; antes no se permitían en absoluto.

### 2.6 Mixed instances y Spot

```yaml
  WorkerAsg:
    Type: AWS::AutoScaling::AutoScalingGroup
    Properties:
      MinSize: "3"
      MaxSize: "60"
      VPCZoneIdentifier: !Ref PrivateSubnetIds
      CapacityRebalance: true            # reemplaza ante riesgo de interrupción
      DefaultInstanceWarmup: 120
      MixedInstancesPolicy:
        InstancesDistribution:
          OnDemandBaseCapacity: 3        # mínimo garantizado
          OnDemandPercentageAboveBaseCapacity: 20
          SpotAllocationStrategy: price-capacity-optimized
        LaunchTemplate:
          LaunchTemplateSpecification:
            LaunchTemplateId: !Ref WorkerTemplate
            Version: !GetAtt WorkerTemplate.LatestVersionNumber
          Overrides:                     # más tipos = más pools Spot
            - InstanceType: m6i.large
            - InstanceType: m6a.large
            - InstanceType: m7i.large
            - InstanceType: m5.large
```

Estrategias Spot:

- `price-capacity-optimized`: recomendada. Pools con más capacidad y, entre ellos, menor precio.
- `capacity-optimized`: minimiza interrupciones.
- `capacity-optimized-prioritized`: respeta tu orden en lo posible.
- `lowest-price`: más interrupciones; no recomendada.

Una instancia Spot recibe un aviso de interrupción **dos minutos** antes, por EventBridge y por instance metadata. La **rebalance recommendation** puede llegar antes. Con `CapacityRebalance`, el ASG lanza el reemplazo antes de terminar la instancia en riesgo.

En lugar de una lista de tipos puedes usar **attribute-based instance type selection** (`InstanceRequirements`): declaras vCPU y memoria, y los tipos nuevos entran solos.

### 2.7 Termination policies y protección

Primero se elige la AZ más desequilibrada. Después, dentro de ella, la política. La `Default` termina la instancia con la configuración más antigua y, si hay empate, la más próxima a la siguiente hora de facturación. Otras: `OldestInstance`, `NewestInstance`, `OldestLaunchTemplate`, `OldestLaunchConfiguration`, `ClosestToNextInstanceHour`, `AllocationStrategy`, o una función Lambda propia.

| Mecanismo | Evita | No evita |
|---|---|---|
| Scale-in protection | Terminación por scale-in | Reemplazo por unhealthy, terminación manual, interrupción Spot |
| Standby | Tráfico y health checks mientras diagnosticas | Sigue facturando |
| Termination protection de EC2 | Terminación por la API de EC2 | Terminación por el ASG |
| Suspender `ReplaceUnhealthy` | Que se terminen instancias unhealthy | Otros procesos |

Un worker que procesa trabajos largos puede activarse scale-in protection al tomar un mensaje y quitársela al terminar. Es la respuesta a "jobs are interrupted during scale-in".

```bash
# Investigar una instancia sin perderla
aws autoscaling enter-standby \
  --auto-scaling-group-name web-asg \
  --instance-ids i-0123456789abcdef0 \
  --should-decrement-desired-capacity
```

Sin `--should-decrement-desired-capacity`, usa `--no-should-decrement-desired-capacity` y el ASG lanza un sustituto.

### 2.8 Health checks y procesos

Tipos: `EC2` (siempre activo), `ELB`, `VPC_LATTICE`, `EBS` y personalizados con `SetInstanceHealth`. `HealthCheckGracePeriod` da tiempo al arranque. Si es menor que el arranque real y el tipo es `ELB`, el ASG entra en un bucle: lanza, marca unhealthy, termina.

Procesos que se pueden suspender: `Launch`, `Terminate`, `AddToLoadBalancer`, `AlarmNotification`, `AZRebalance`, `HealthCheck`, `InstanceRefresh`, `ReplaceUnhealthy`, `ScheduledActions`. Efectos útiles:

- Suspender `Terminate` impide reducir, pero el grupo puede crecer un 10% por encima del máximo en un rebalanceo.
- Suspender `AddToLoadBalancer` deja instancias sin registrar, y **no se registran solas al reanudar**: hay que hacerlo a mano.
- Suspender `AlarmNotification` durante un despliegue evita escalados.
- AWS puede suspender procesos administrativamente si el grupo lleva más de 24 horas fallando al lanzar.

### 2.9 Instance maintenance policy e instance refresh

La **instance maintenance policy** fija los porcentajes mínimo (0–100) y máximo (100–200) de capacidad sana durante reemplazos.

| Opción | Min / Max | Efecto |
|---|---|---|
| Launch before terminating | 100 / >100 | Prioriza disponibilidad; cuesta más un rato |
| Terminate and launch | <100 / 100 | Prioriza coste |
| Custom | A medida | Equilibrio |

**Instance refresh** reemplaza instancias de forma gradual tras cambiar el launch template. Admite checkpoints, alarmas que detienen el proceso, `SkipMatching` y auto rollback. Este último exige declarar la desired configuration y no usar `$Latest` ni `$Default`. El detalle del despliegue está en el capítulo de estrategias de despliegue.

### 2.10 Escalar workers por backlog de SQS

El número de mensajes no baja proporcionalmente al número de instancias, así que se usa el **backlog por instancia**:

```text
backlog por instancia = ApproximateNumberOfMessages / instancias InService
backlog aceptable     = latencia máxima aceptable / tiempo medio por mensaje

Ejemplo
  Latencia aceptable: 10 s     Tiempo por mensaje: 0,1 s
  Backlog aceptable = 100
  Cola = 1.500 mensajes, 10 instancias -> 150 por instancia
  150 > 100 -> hacen falta 15 instancias, es decir, 5 más
```

Se implementa con metric math en target tracking, sin publicar métricas propias:

```json
{
  "TargetValue": 100,
  "CustomizedMetricSpecification": {
    "Metrics": [
      {
        "Id": "m1",
        "Label": "Mensajes visibles",
        "MetricStat": {
          "Metric": {
            "Namespace": "AWS/SQS",
            "MetricName": "ApproximateNumberOfMessagesVisible",
            "Dimensions": [{ "Name": "QueueName", "Value": "orders" }]
          },
          "Stat": "Sum"
        },
        "ReturnData": false
      },
      {
        "Id": "m2",
        "Label": "Instancias en servicio",
        "MetricStat": {
          "Metric": {
            "Namespace": "AWS/AutoScaling",
            "MetricName": "GroupInServiceInstances",
            "Dimensions": [{ "Name": "AutoScalingGroupName", "Value": "workers" }]
          },
          "Stat": "Average"
        },
        "ReturnData": false
      },
      { "Id": "e1", "Label": "Backlog por instancia", "Expression": "m1 / m2", "ReturnData": true }
    ]
  }
}
```

`GroupInServiceInstances` requiere activar las métricas de grupo. Con cero instancias la división no da dato: mantén un mínimo de una, o añade una step policy para el arranque desde cero.

## 3. Application Auto Scaling

Escala recursos que no son instancias EC2:

| Recurso | Dimensión |
|---|---|
| ECS service | `ecs:service:DesiredCount` |
| DynamoDB table o GSI | `dynamodb:table:ReadCapacityUnits`, `…:WriteCapacityUnits` |
| Aurora Replicas | `rds:cluster:ReadReplicaCount` |
| Lambda provisioned concurrency | `lambda:function:ProvisionedConcurrency` |
| ElastiCache | Shards o réplicas |
| Spot Fleet, EMR, SageMaker, MSK storage, Keyspaces | Varias |

Se registra un **scalable target** con mínimo y máximo, y se le asocian políticas target tracking, step, scheduled o, en ECS, predictive.

```bash
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --resource-id service/prod/api \
  --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 3 --max-capacity 50

aws application-autoscaling put-scaling-policy \
  --service-namespace ecs \
  --resource-id service/prod/api \
  --scalable-dimension ecs:service:DesiredCount \
  --policy-name cpu60 \
  --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration '{
    "TargetValue": 60,
    "PredefinedMetricSpecification": {
      "PredefinedMetricType": "ECSServiceAverageCPUUtilization"
    },
    "ScaleOutCooldown": 30,
    "ScaleInCooldown": 300
  }'
```

No confundas los tres nombres: **EC2 Auto Scaling** (instancias), **Application Auto Scaling** (el resto) y **AWS Auto Scaling** (scaling plans que coordinan ambos).

## 4. Amazon ECS

### 4.1 Dos niveles de escalado

```mermaid
flowchart TB
  A["Más peticiones"] --> B["Service Auto Scaling<br/>sube DesiredCount"] --> C["Las tareas nuevas no caben:<br/>PROVISIONING"]:::bad --> D["El capacity provider sube<br/>CapacityProviderReservation"]:::key --> E["El ASG lanza instancias"] --> F["Las tareas pasan a RUNNING"]:::ok
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
  classDef ok fill:#d9efe0,stroke:#1c6b3c,color:#1d2329
  classDef bad fill:#f8dada,stroke:#a82a2a,color:#1d2329
```

Con Fargate, el segundo nivel desaparece. Si el enunciado dice "tasks remain in PROVISIONING/PENDING while CPU of the service is high", el problema está en la capacidad del cluster, no en la política del servicio.

Service Auto Scaling usa `ECSServiceAverageCPUUtilization`, `ECSServiceAverageMemoryUtilization` o `ALBRequestCountPerTarget`. Durante un despliegue se desactiva el scale-in y sigue activo el scale-out.

### 4.2 Capacity providers y managed scaling

Un capacity provider une un ASG al cluster. **Managed scaling** crea una política target tracking sobre:

```text
CapacityProviderReservation = instancias necesarias / instancias en marcha x 100
```

Con `targetCapacity: 100` se ajusta lo justo. Con 80 queda un 20% libre para que las tareas nuevas arranquen sin esperar. No cambies a mano esa política ni la capacidad deseada.

- **Managed termination protection**: evita terminar instancias con tareas. Requiere managed scaling y scale-in protection activada en el ASG.
- **Managed draining**: pone la instancia en `DRAINING` y mueve las tareas antes de terminarla.

```yaml
  SpotProvider:
    Type: AWS::ECS::CapacityProvider
    Properties:
      AutoScalingGroupProvider:
        AutoScalingGroupArn: !Ref EcsAsg
        ManagedScaling:
          Status: ENABLED
          TargetCapacity: 80
        ManagedTerminationProtection: ENABLED
        ManagedDraining: ENABLED
```

**Capacity provider strategy**: `base` son las primeras tareas en ese proveedor (solo uno puede tenerlo) y `weight` reparte el resto. No se puede mezclar Fargate con proveedores ASG en la misma estrategia.

```yaml
      CapacityProviderStrategy:
        - CapacityProvider: FARGATE
          Base: 2          # dos tareas siempre en On-Demand
          Weight: 1
        - CapacityProvider: FARGATE_SPOT
          Weight: 4        # del resto, 4 de cada 5 en Spot
```

**Fargate Spot** avisa con dos minutos: evento de cambio de estado y `SIGTERM`. `stopTimeout` es 30 s por defecto y 120 s como máximo. ECS no sustituye por On-Demand si falta Spot: de ahí la `base` en `FARGATE`.

### 4.3 Placement y equilibrio entre AZ

Solo en launch type EC2:

- **Strategies**: `spread` (reparte por `attribute:ecs.availability-zone` o `instanceId`), `binpack` (llena por `cpu` o `memory`, ahorra) y `random`.
- **Constraints**: `distinctInstance` y `memberOf` con expresiones del cluster query language.

En Fargate no existen; reparte entre las AZ de las subnets que indiques. **AZ rebalancing** corrige desequilibrios tras un incidente; con estrategias, exige que la primera sea `spread` por AZ. Los servicios creados tras septiembre de 2025 lo tienen activado por defecto.

### 4.4 Networking

| Modo | Características |
|---|---|
| `awsvpc` | Una ENI y un security group por tarea. Obligatorio en Fargate. Target group de tipo `ip` |
| `bridge` | Puertos dinámicos en el host. Target group de tipo `instance` |
| `host` | Puerto directo del host; una tarea por puerto |

En EC2, `awsvpc` consume ENIs de la instancia. **ENI trunking** (`awsvpcTrunking`) aumenta el número de tareas por instancia. Las tareas Fargate en subnets privadas necesitan NAT o VPC endpoints: `ecr.api`, `ecr.dkr`, S3 gateway y `logs`. Falta alguno y ves `CannotPullContainerError` o `ResourceInitializationError`.

Service Connect o Cloud Map resuelven la comunicación entre servicios.

### 4.5 Roles

- **Task execution role**: lo usa el agente para descargar la imagen, leer secretos e inyectarlos, y escribir logs.
- **Task role**: lo usa tu código.
- **Container instance role**: el instance profile de EC2.

Pregunta clásica: la tarea no arranca al leer un secreto. Falta permiso en el execution role. Si arranca pero recibe `AccessDenied` de S3, falta en el task role.

## 5. Amazon EKS

### 5.1 Capas de escalado

| Componente | Qué escala | Señal |
|---|---|---|
| HPA (Horizontal Pod Autoscaler) | Número de pods | CPU o memoria frente a `requests`; métricas propias o externas con un adaptador |
| VPA (Vertical Pod Autoscaler) | `requests` y `limits` del pod | Uso histórico |
| Cluster Autoscaler | `DesiredCapacity` de los ASG | Pods `Pending` por falta de recursos |
| Karpenter | Lanza instancias EC2 directamente | Pods `Pending` y sus requisitos |
| EKS Auto Mode | Karpenter y componentes gestionados por AWS | Igual que Karpenter |
| KEDA (open source) | Pods según eventos, incluso a cero | Longitud de cola, lag |

HPA necesita **Metrics Server** (no viene instalado en un cluster estándar) y `requests` definidos. Sin ellos, `kubectl get hpa` muestra `<unknown>`. No uses HPA y VPA sobre la misma métrica de CPU o memoria: se contradicen.

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api
  minReplicas: 3
  maxReplicas: 60
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 60     # porcentaje de requests.cpu
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300   # evita oscilaciones
```

### 5.2 Cluster Autoscaler, Karpenter y Auto Mode

**Cluster Autoscaler** cambia la capacidad deseada de node groups existentes, dentro de su mínimo y máximo. Todos los tipos de un mismo node group deben tener CPU y memoria parecidas. Con volúmenes EBS conviene un node group por AZ, porque el volumen está atado a su zona.

**Karpenter** no usa node groups: lee los requisitos de los pods pendientes, elige el tipo de instancia y la lanza. También consolida nodos infrautilizados, sustituye los que se desvían de su configuración (*drift*) y caduca los antiguos.

```yaml
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: general
spec:
  template:
    spec:
      nodeClassRef:
        group: karpenter.k8s.aws
        kind: EC2NodeClass
        name: default
      requirements:
        - key: karpenter.sh/capacity-type
          operator: In
          values: ["spot", "on-demand"]
        - key: karpenter.k8s.aws/instance-category
          operator: In
          values: ["c", "m", "r"]
      expireAfter: 720h
  disruption:
    consolidationPolicy: WhenEmptyOrUnderutilized
    consolidateAfter: 1m
    budgets:
      - nodes: "10%"            # límite de nodos interrumpidos a la vez
  limits:
    cpu: "1000"                 # tope de gasto
```

**EKS Auto Mode** gestiona cómputo (Karpenter), red, almacenamiento de bloques y load balancing. Los nodos usan Bottlerocket, viven 21 días como máximo y se cobra un cargo de gestión por instancia. Elige Auto Mode cuando se pide el menor esfuerzo operativo; Karpenter propio cuando se necesita AMI a medida.

**Fargate profiles**: seleccionan pods por namespace y labels. Un pod por microVM. Solo subnets privadas; sin DaemonSets, contenedores privilegiados, GPU ni `HostPort`; targets de tipo `ip`. Los agentes que corren como DaemonSet deben pasar a sidecar.

### 5.3 Disponibilidad de los pods

- **Readiness probe**: decide si el pod recibe tráfico. Si falla, sale de los endpoints.
- **Liveness probe**: reinicia el contenedor. No la hagas depender de la base de datos: reiniciaría toda la flota.
- **Startup probe**: suspende las otras dos mientras la aplicación arranca.
- **PodDisruptionBudget**: limita interrupciones *voluntarias* (drain, upgrade, consolidación). No protege de la caída de un nodo. Un PDB imposible (`minAvailable` igual a las réplicas) bloquea los upgrades de node groups.
- **Topology spread constraints** por `topology.kubernetes.io/zone`: reparto entre AZ.
- **Terminación**: Kubernetes envía `SIGTERM` y espera `terminationGracePeriodSeconds` (30 s). Un `preStop` con una espera corta permite que el load balancer deje de enviar tráfico antes de parar.

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: api
spec:
  maxUnavailable: 1
  selector:
    matchLabels:
      app: api
```

### 5.4 IRSA y EKS Pod Identity

| | IRSA | EKS Pod Identity |
|---|---|---|
| Base | OIDC provider por cluster y `sts:AssumeRoleWithWebIdentity` | Agente DaemonSet y principal `pods.eks.amazonaws.com` |
| Trust policy | Incluye el OIDC del cluster; se edita por cada cluster | La misma para todos los clusters |
| Configuración | Annotation en el ServiceAccount | Pod identity association por la API de EKS |
| ABAC | No aporta session tags | Session tags de cluster, namespace y service account |
| Cross-account | Directo | Encadenando roles |
| Fargate | Sí | No |

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "pods.eks.amazonaws.com" },
      "Action": ["sts:AssumeRole", "sts:TagSession"]
    }
  ]
}
```

Los dos evitan que los pods hereden el role del nodo. "Least privilege per pod" apunta siempre a uno de ellos, nunca a ampliar el node role.

## 6. AWS Lambda

### 6.1 Concurrencia

```text
Concurrencia = peticiones por segundo x duración media en segundos
200 rps x 0,5 s = 100 entornos
```

| Tipo | Qué hace | Coste |
|---|---|---|
| Unreserved | Bolsa común de la cuenta y Region: 1.000 por defecto, ampliable | — |
| Reserved concurrency | Garantiza **y limita** la función. Con 0 la detiene | Gratis |
| Provisioned concurrency | Entornos ya inicializados: elimina cold starts | Se paga mientras esté configurada |

- Debes dejar al menos 100 sin reservar.
- Provisioned se configura en una **versión o alias**, no en `$LATEST`, y no puede superar la reserved.
- Cada función escala hasta 1.000 entornos adicionales cada 10 segundos.
- Application Auto Scaling ajusta la provisioned concurrency por horario o por `LambdaProvisionedConcurrencyUtilization`.
- Al superar el límite hay throttling: error 429 y métrica `Throttles`.

| Invocación | Qué ocurre ante throttling o error |
|---|---|
| Síncrona (API Gateway, ALB, SDK) | El error vuelve al cliente, que debe reintentar |
| Asíncrona (S3, SNS, EventBridge) | Lambda la encola. Errores de la función: dos reintentos. Throttling: reintenta hasta 6 horas. Después, DLQ u on-failure destination |
| Event source mapping (SQS, Kinesis, DynamoDB Streams) | El mensaje vuelve a la cola o se reintenta el lote |

**SnapStart** toma una instantánea del entorno inicializado al publicar una versión y restaura desde ella. Runtimes: Java 11 o superior, Python 3.12 o superior y .NET 8 o superior. No es compatible con provisioned concurrency, EFS ni más de 512 MB de almacenamiento efímero. Cuidado con el estado único creado en la inicialización (semillas aleatorias, conexiones, credenciales): se clona en todos los entornos. En los runtimes gestionados de Java no tiene cargo adicional; en los demás se paga por mantener la instantánea en caché y por cada restauración.

Elige **SnapStart** para cold starts en Java a bajo coste, y **provisioned concurrency** cuando se exige latencia de dos dígitos de milisegundos de forma constante.

### 6.2 SQS como origen

- Visibility timeout de la cola: al menos **seis veces** el timeout de la función.
- `maxReceiveCount` de al menos 5 antes de la DLQ. **La DLQ se configura en la cola de origen**, no en la función.
- `ReportBatchItemFailures`: devuelve solo los mensajes fallidos. Sin él, un error repite todo el lote.
- **Maximum concurrency** del event source mapping (mínimo 2): limita cuántas invocaciones simultáneas genera esa cola. Usar reserved concurrency para limitar provoca throttling, y los mensajes acaban en la DLQ sin haberse procesado.
- Empieza con 5 invocaciones concurrentes, crece 300 por minuto y llega a 1.250. El *provisioned mode* reserva pollers para picos bruscos, y no se combina con maximum concurrency.
- Lote máximo: 10.000 en standard (más de 10 exige ventana de al menos 1 s) y 10 en FIFO.

```yaml
Transform: AWS::Serverless-2016-10-31
Resources:
  OrdersDlq:
    Type: AWS::SQS::Queue
    Properties:
      MessageRetentionPeriod: 1209600      # 14 días; mayor que la cola origen
  Orders:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 180               # 6 x 30 s
      RedrivePolicy:
        deadLetterTargetArn: !GetAtt OrdersDlq.Arn
        maxReceiveCount: 5
  Worker:
    Type: AWS::Serverless::Function
    Properties:
      Runtime: python3.13
      Handler: app.handler
      CodeUri: src/
      Timeout: 30
      Events:
        Queue:
          Type: SQS
          Properties:
            Queue: !GetAtt Orders.Arn
            BatchSize: 10
            FunctionResponseTypes: [ReportBatchItemFailures]
            ScalingConfig:
              MaximumConcurrency: 20       # protege la base de datos
```

```python
def handler(event, context):
    failures = []
    for record in event["Records"]:
        try:
            process(record["body"])          # debe ser idempotente
        except Exception:
            failures.append({"itemIdentifier": record["messageId"]})
    return {"batchItemFailures": failures}   # lista vacía = todo correcto
```

### 6.3 Kinesis y DynamoDB Streams como origen

Por defecto hay una invocación concurrente por shard, y un lote que falla **bloquea el shard** para mantener el orden, hasta que los registros caducan. Controles:

| Parámetro | Efecto |
|---|---|
| `ParallelizationFactor` (1–10) | Varios lotes concurrentes por shard, manteniendo el orden por partition key |
| `BisectBatchOnFunctionError` | Divide el lote para aislar el registro defectuoso |
| `MaximumRetryAttempts` | Límite de reintentos |
| `MaximumRecordAgeInSeconds` | Descarta registros antiguos |
| `DestinationConfig.OnFailure` | Envía metadatos del lote descartado a SQS o SNS, entre otros destinos |

Síntoma: `IteratorAge` sube sin parar. Si hay errores, es un poison pill: bisect, reintentos limitados y on-failure destination. Si no los hay, falta capacidad: más shards, más paralelismo, más memoria, o enhanced fan-out si varios consumidores compiten.

## 7. Amazon API Gateway

| | REST API | HTTP API | WebSocket API |
|---|---|---|---|
| Coste | Mayor | Menor | Por mensaje y conexión |
| Caché de respuestas | Sí | No | No |
| API keys y usage plans | Sí | No | Sí, con límites |
| Canary release | Sí | No | Sí (sin verificar) |
| WAF directo | Sí | No | (sin verificar) |
| Endpoint privado | Sí | No | No |
| JWT authorizer nativo | No (Cognito o Lambda) | Sí | No |

Tipos de endpoint REST: **edge-optimized** (pasa por CloudFront gestionado), **regional** (mejor para tu propio CloudFront o para multi-Region) y **private** (solo por interface VPC endpoint con resource policy).

**Stages**: cada stage apunta a un deployment. Cambiar recursos sin crear un deployment nuevo no tiene efecto: causa típica de "changes are not visible". Las stage variables permiten apuntar a un alias de Lambda distinto por stage; cada alias necesita su permiso `lambda:InvokeFunction`.

**Canary**: el stage envía un porcentaje al nuevo deployment. Logs y métricas del canary van separados. Se promueve o se elimina. Afecta a la configuración de la API; para el código de Lambda se usan alias con pesos o CodeDeploy.

**Caché** (REST): TTL de 300 s por defecto y 3.600 s como máximo; 0 la desactiva. Solo cachea `GET` por defecto. Se paga por hora según tamaño. Añade a la cache key los parámetros que cambian la respuesta: si no, un usuario puede recibir datos de otro. Un cliente con permiso `execute-api:InvalidateCache` puede enviar `Cache-Control: max-age=0`.

**Throttling** con token bucket. Por defecto, 10.000 peticiones por segundo por cuenta y Region, con burst de 5.000. Orden de aplicación: límites por cliente y método del usage plan, por método del stage, de la cuenta y de la Region. Al superarlos devuelve `429 Too Many Requests`. Una API ruidosa puede agotar la cuota de toda la cuenta: pon límites por stage.

**Timeout de integración**: 29 segundos por defecto; en REST APIs regionales y privadas se puede solicitar un aumento, que puede exigir reducir la cuota de throttling de la cuenta. Para trabajos largos, el diseño correcto es asíncrono: API Gateway escribe en SQS o inicia Step Functions, y responde 202.

**Multi-Region**: API regional en cada Region, custom domain con el mismo nombre en ambas, certificado ACM en cada una y Route 53 con latency o failover y health checks.

## 8. Desacoplar: SQS, SNS, EventBridge y Kinesis

| Requisito | Servicio | Motivo |
|---|---|---|
| Cola de trabajo, un consumidor por mensaje | SQS | Absorbe picos; cada consumidor va a su ritmo |
| Un evento a muchos suscriptores | SNS, con una cola SQS por suscriptor | Fan-out con aislamiento de fallos |
| Enrutar por contenido, eventos de AWS o SaaS, cross-account | EventBridge | Reglas con patrones, archive y replay |
| Flujo ordenado, varios lectores, relectura | Kinesis Data Streams | Retención de 24 h a 365 días |
| Cargar un flujo en S3, Redshift u OpenSearch | Data Firehose | Sin consumidores propios |
| Flujo con pasos, esperas y compensaciones | Step Functions | Estado visible y reintentos declarados |
| Protocolos AMQP, MQTT, JMS existentes | Amazon MQ | Migrar sin reescribir |

### 8.1 SQS

- **Standard**: throughput casi ilimitado, at-least-once y orden best effort. **FIFO**: orden por `MessageGroupId` y deduplicación en 5 minutos.
- Retención: 4 días por defecto, de 60 s a 14 días. La retención en la DLQ de colas standard cuenta desde el envío original: ponla mayor que la de la cola origen.
- Visibility timeout: 30 s por defecto y 12 h máximo. Si es menor que el proceso, el mensaje se procesa dos veces. Prolóngalo con `ChangeMessageVisibility`.
- **Long polling** (`ReceiveMessageWaitTimeSeconds` hasta 20 s): menos respuestas vacías y menos coste.
- Delay hasta 15 minutos.
- Estado actual: el tamaño máximo de mensaje es 1 MiB. Material anterior y quizá el examen usan 256 KB. Para más, Extended Client Library con S3.
- En FIFO, usar un único `MessageGroupId` serializa todo. El paralelismo es el número de grupos.
- **DLQ redrive** devuelve los mensajes a la cola origen después de corregir el fallo.

El cifrado con una KMS key gestionada por AWS impide que otros servicios publiquen: si SNS o EventBridge no entregan a una cola cifrada, la causa suele ser que la key policy no autoriza a `sns.amazonaws.com` o `events.amazonaws.com`. Hace falta una customer managed key.

### 8.2 SNS

Filter policies por atributos o por cuerpo del mensaje: cada suscriptor recibe solo lo suyo. La DLQ se asocia a la **suscripción**, no al topic. Los errores del lado cliente (cola borrada, política cambiada) no se reintentan. Un topic FIFO entrega a colas FIFO o standard.

La queue policy de cada cola debe permitir `sqs:SendMessage` al principal `sns.amazonaws.com` con `aws:SourceArn` del topic.

### 8.3 EventBridge

- Reintentos: 24 horas y hasta 185 veces con backoff; configurable por target. La DLQ se asocia al target.
- **Archive y replay**: reprocesar eventos pasados tras corregir un consumidor.
- **Global endpoints**: envían eventos a un bus secundario en otra Region cuando un health check falla; con replicación de eventos activada, el RPO se reduce. Requiere buses con el mismo nombre en ambas.
- **EventBridge Scheduler**: tareas programadas a escala; **Pipes**: punto a punto con filtro y enriquecimiento.

### 8.4 Kinesis Data Streams

Cada shard admite 1 MB/s o 1.000 registros/s de entrada, y 2 MB/s de salida compartidos entre consumidores. **Enhanced fan-out** da 2 MB/s por consumidor y shard. Modos *provisioned* (gestionas shards con `UpdateShardCount`) y *on-demand* (escala solo).

`ProvisionedThroughputExceededException` con utilización media baja indica una **hot partition key**: mejora la distribución de claves antes de añadir shards.

## 9. Caching

| Capa | Servicio | Úsala para |
|---|---|---|
| Edge | CloudFront | Estáticos y respuestas públicas cacheables |
| API | Caché de API Gateway | `GET` repetidos en REST APIs |
| Aplicación | ElastiCache | Sesiones, consultas costosas, contadores |
| Base de datos | DAX | Lecturas de DynamoDB en microsegundos sin cambiar la lógica |

**CloudFront**: sube el cache hit ratio reduciendo lo que forma parte de la cache key (cache policy) y separa lo que solo se reenvía al origen (origin request policy). **Origin Shield** añade una capa de caché común. Prefiere nombres de archivo versionados a las invalidaciones.

**Patrones con ElastiCache**:

| Patrón | Ventaja | Inconveniente |
|---|---|---|
| Lazy loading (cache-aside) | Solo guarda lo que se pide; tolera la pérdida de caché | Primer acceso lento; datos posiblemente antiguos |
| Write-through | Dato siempre fresco | Escritura más lenta; guarda datos que nadie lee |
| TTL | Limita la antigüedad | Un vencimiento simultáneo provoca una estampida; añade jitter |

Valkey o Redis OSS frente a Memcached: replicación, Multi-AZ, persistencia, estructuras de datos y pub/sub en los primeros; simplicidad multihilo en el segundo. *Cluster mode enabled* escala escrituras con shards.

**DAX**: cluster en tu VPC, compatible con la API de DynamoDB. Item cache y query cache con TTL de 5 minutos por defecto. Sirve lecturas **eventually consistent**; las strongly consistent pasan directamente a la tabla. No ayuda a cargas de escritura.

## 10. Escalado de bases de datos

### 10.1 DynamoDB

- **On-demand**: se adapta solo y admite de inmediato hasta el doble del pico anterior. Para un pico mayor conocido, usa *warm throughput* para precalentar. Elígelo con tráfico impredecible.
- **Provisioned con auto scaling**: más barato con tráfico estable. Reacciona en minutos; un pico instantáneo puede sufrir throttling. **Burst capacity** guarda hasta 300 segundos de capacidad no usada.
- Cada partición admite 3.000 RCU y 1.000 WCU. **Adaptive capacity** mueve capacidad hacia particiones calientes, pero no salva una clave única que supere ese límite: usa write sharding (sufijo en la partition key) o DAX para lecturas.
- Un GSI con poca capacidad de escritura **frena la tabla base**. Autoescala también los índices.

### 10.2 RDS

- **Storage autoscaling**: crece cuando el espacio libre es del 10% o menos durante al menos 5 minutos. Aumenta lo mayor entre 10 GiB, 10% o la previsión de 7 horas. Nunca reduce. Se activa con `MaxAllocatedStorage`.
- Estado actual: la documentación limita a cuatro modificaciones de almacenamiento en 24 horas; antes la regla era esperar 6 horas entre una y otra.
- Cómputo: cambio de clase con breve interrupción (menor con Multi-AZ). Lecturas: read replicas manuales. Conexiones: RDS Proxy.

### 10.3 Aurora

- **Aurora Auto Scaling** añade o quita Aurora Replicas según la CPU media o las conexiones medias de los readers. Funciona con el reader endpoint. Necesita que exista al menos una réplica.
- **Serverless v2** escala la capacidad de cada instancia, también del writer. Es la opción para escrituras variables.

```yaml
  ReplicaTarget:
    Type: AWS::ApplicationAutoScaling::ScalableTarget
    Properties:
      ServiceNamespace: rds
      ResourceId: !Sub cluster:${AuroraCluster}
      ScalableDimension: rds:cluster:ReadReplicaCount
      MinCapacity: 1
      MaxCapacity: 8
  ReplicaPolicy:
    Type: AWS::ApplicationAutoScaling::ScalingPolicy
    Properties:
      PolicyName: readers-cpu
      PolicyType: TargetTrackingScaling
      ScalingTargetId: !Ref ReplicaTarget
      TargetTrackingScalingPolicyConfiguration:
        TargetValue: 60
        PredefinedMetricSpecification:
          PredefinedMetricType: RDSReaderAverageCPUUtilization
```

## 11. Elastic Beanstalk y App Runner

**Elastic Beanstalk** crea y gestiona ASG, load balancer, alarmas y despliegues a partir de tu código. Puntos de examen:

- **Web server environment** y **worker environment**. En el worker, un daemon en cada instancia lee de SQS y envía el mensaje por HTTP a la aplicación local. `cron.yaml` define tareas periódicas.
- Configuración con `.ebextensions/*.config` y hooks en `.platform/`.
- Crea la base de datos **fuera** del environment. Si nace con él, se borra con él y complica un blue/green.
- Deployment policies: all at once, rolling, rolling with additional batch, immutable, traffic splitting. Blue/green con **Swap environment URLs**, que intercambia CNAME.

**App Runner** despliega un contenedor o un repositorio como servicio web con escalado por concurrencia de peticiones. Estado actual: **cerrado a clientes nuevos desde el 30 de abril de 2026**; AWS recomienda ECS Express Mode. En una pregunta antigua puede ser la respuesta de "least operational overhead" para una web en contenedor.

## 12. Escalado global multi-Region

```mermaid
flowchart TB
  R["Route 53 (latency) o Global Accelerator"]:::key
  subgraph W["us-west-2"]
    W1["CloudFront / ALB / API"] --> W2["ECS, EKS o Lambda"]
    W2 --> W3[("DynamoDB")]
    W2 --> W4[("S3")]
    W5["Secrets Manager, ECR"]
  end
  subgraph E["eu-west-1"]
    E1["CloudFront / ALB / API"] --> E2["ECS, EKS o Lambda"]
    E2 --> E3[("DynamoDB")]
    E2 --> E4[("S3")]
    E5["Réplica del secreto<br/>y de las imágenes"]
  end
  R --> W1
  R --> E1
  W3 <-->|"global table"| E3
  W4 <-->|"CRR bidireccional"| E4
  W5 -->|"réplica"| E5
  classDef key fill:#fde8d0,stroke:#9a4a00,color:#1d2329
```

Decisiones:

1. **¿Dónde se escribe?** Una Region (Aurora Global, con write forwarding si conviene) o todas (DynamoDB global tables).
2. **¿Cómo llegan los artefactos?** Replicación de ECR, CRR de S3 y copia de AMI. Una Region que descarga imágenes de otra no es independiente.
3. **¿Cómo se despliega?** El mismo pipeline, Region a Region, con validación entre etapas. StackSets para la infraestructura común.
4. **¿Capacidad y cuotas?** Las cuotas son por Region. Si una debe absorber a la otra, pide la ampliación antes.

## 13. Tablas de decisión

| El escenario dice | Elige | Por qué no la alternativa |
|---|---|---|
| Workers EC2 con CPU baja y cola creciente | Target tracking por backlog por instancia | CPU no refleja la carga |
| Arranque de 10 minutos, picos imprevisibles | Warm pool | Predictive exige un patrón |
| Pico diario a la misma hora, arranque lento | Predictive o scheduled scaling | Target tracking llega tarde |
| Trabajos de 40 minutos cortados al reducir | Scale-in protection por instancia, o lifecycle hook con heartbeats | Cooldown no protege instancias |
| Subir logs antes de terminar | Hook `EC2_INSTANCE_TERMINATING` | El user data solo corre al arrancar |
| Contenedores sin gestionar servidores | ECS en Fargate | ECS en EC2 exige gestionar AMI |
| Kubernetes con cómputo variado y ahorro | Karpenter o Auto Mode | Cluster Autoscaler depende de node groups |
| Permisos por pod en muchos clusters, sin OIDC | EKS Pod Identity | IRSA requiere un provider por cluster |
| Lambda satura una base de datos desde SQS | Maximum concurrency en el ESM | Reserved concurrency produce throttling |
| Función crítica debe tener capacidad aunque otras crezcan | Reserved concurrency | Provisioned es para latencia y cuesta |
| Cold starts de Java, coste mínimo | SnapStart | Provisioned se paga por hora |
| API con planes por cliente y cuotas | REST API con usage plans | HTTP API no tiene API keys |
| Varios servicios reciben el mismo pedido | SNS con colas SQS | Una sola cola reparte, no duplica |
| Reprocesar eventos de la semana pasada | EventBridge archive y replay, o Kinesis con retención | SQS borra al consumir |
| Lecturas de DynamoDB en microsegundos | DAX | ElastiCache exige cambiar el código |
| Pico impredecible en DynamoDB | On-demand | Auto scaling tarda minutos |

## 14. Trampas y distractores habituales

- "Increase the cooldown" para target tracking: el cooldown por defecto solo afecta a simple scaling.
- "Use `RequestCount`" en lugar de `ALBRequestCountPerTarget`.
- "Predictive scaling will scale in at night". No reduce.
- "Configure provisioned concurrency on `$LATEST`". No es posible.
- "Attach a DLQ to the Lambda function" para un origen SQS: la DLQ va en la cola.
- "Increase the memory" cuando el problema es throttling por concurrencia; aunque más memoria da más CPU y puede reducir la duración.
- "Set reserved concurrency to a high number" creyendo que elimina cold starts.
- "Use task placement strategies on Fargate".
- "Add permissions to the node IAM role" para un pod.
- "Increase shards" ante una hot key.
- "Suspend `ReplaceUnhealthy`" como solución permanente a un health check mal configurado.
- "HPA adds nodes". Añade pods; los nodos los añade otro componente.

## 15. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| El ASG lanza y termina instancias en bucle | Grace period corto o health check ELB erróneo | Subir el grace period; corregir ruta o puerto |
| Instancias paradas en `Pending:Wait` | Nadie completa el hook, o falta permiso IAM | Llamar a `CompleteLifecycleAction`; revisar el role |
| El ASG no crece aunque la alarma salta | `MaxSize` alcanzado, proceso suspendido o `InsufficientInstanceCapacity` | Revisar activity history; añadir tipos y AZ |
| El grupo no reduce | Otra política lo impide, scale-in protection o `DisableScaleIn` | Revisar todas las políticas |
| ECS: "unable to place a task" | Falta CPU, memoria, puerto o ENI; constraint imposible | Capacity provider; `awsvpcTrunking`; revisar constraints |
| ECS: `CannotPullContainerError` | Sin NAT ni endpoints, o execution role sin permisos | Añadir endpoints de ECR y S3; corregir el role |
| HPA muestra `<unknown>` | Falta Metrics Server o `requests` | Instalarlo; definir `requests` |
| Pods `Pending` con Karpenter activo | `limits` alcanzado o requisitos incompatibles | Revisar eventos del pod y del NodePool |
| Upgrade de node group atascado | PDB que no permite desalojar | Ajustar PDB o réplicas |
| Lambda: mensajes procesados dos veces | Visibility timeout corto | Seis veces el timeout; idempotencia |
| Mensajes en la DLQ sin errores de código | Throttling por reserved concurrency baja | Maximum concurrency en el ESM |
| `IteratorAge` creciente | Poison pill o capacidad insuficiente | Bisect y destino de fallos; más paralelismo |
| API Gateway 429 | Límite de cuenta, stage o usage plan | Ajustar límites; caché; backoff en clientes |
| API Gateway 502 | Lambda devuelve un formato inválido | Corregir `statusCode`, `headers`, `body` como string |
| API Gateway 504 | La integración supera el timeout | Diseño asíncrono |
| Regla de EventBridge sin efecto (`FailedInvocations`) | Falta resource policy o role del target | Añadir permiso y DLQ |

## 16. Laboratorio opcional

Coste: EC2, y NAT gateway si lo usas. Bórralo todo al terminar.

1. Crea una cola SQS y un ASG de workers (`min=1`, `max=6`) que duerma 5 segundos por mensaje. Activa las métricas de grupo.
2. Aplica la política de backlog por instancia del apartado 2.10 con `TargetValue: 20`. Envía 500 mensajes y observa la activity history.
3. Añade un lifecycle hook de terminación que complete la acción tras copiar un archivo a S3. Quita el permiso `CompleteLifecycleAction` y comprueba que la instancia agota el heartbeat.
4. Sustituye los workers por la plantilla SAM del apartado 6.2. Haz fallar un mensaje de cada diez y compara el comportamiento con y sin `ReportBatchItemFailures`.
5. Baja la reserved concurrency a 2 y envía 1.000 mensajes: observa `Throttles` y la DLQ. Repite con `MaximumConcurrency: 2`.
6. Limpieza: borra stacks, ASG, launch template, colas, objetos de S3 y log groups.

## 17. Repaso rápido

- Varias políticas: scale-out si una lo pide; scale-in si todas lo permiten.
- Default cooldown (300 s): solo simple scaling. Define `DefaultInstanceWarmup`.
- Predictive: 24 h de datos mínimo, 48 h de previsión, solo hacia fuera.
- Hooks: heartbeat de 3.600 s, máximo 48 h.
- Warm pool: launch hook para esperar la inicialización; sin Spot.
- Spot: aviso de 2 minutos; `price-capacity-optimized`.
- Backlog aceptable = latencia aceptable / tiempo por mensaje.
- ECS: `targetCapacity` menor que 100 deja margen. Fargate Spot no cae a On-Demand.
- Execution role arranca la tarea; task role la usa el código.
- HPA escala pods; Karpenter escala nodos; PDB solo cubre interrupciones voluntarias.
- Pod Identity no funciona en Fargate; IRSA sí.
- Lambda: 1.000 por Region; +1.000 cada 10 s por función; 100 sin reservar.
- SQS con Lambda: visibility 6 veces el timeout; DLQ en la cola; maximum concurrency para limitar.
- API Gateway: 10.000 rps y burst de 5.000; caché solo en REST.
- SNS: DLQ por suscripción. EventBridge: DLQ por target, 24 h de reintentos.
- Kinesis: 1 MB/s de entrada y 2 MB/s de salida por shard.
- DynamoDB: 3.000 RCU y 1.000 WCU por partición.
- RDS storage autoscaling nunca reduce.

## 18. Fuentes

- https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-target-tracking.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-simple-step.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-predictive-scaling.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-default-instance-warmup.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-scaling-cooldowns.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/lifecycle-hooks-overview.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-warm-pools.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/allocation-strategies.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-capacity-rebalancing.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-termination-policies.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-suspend-resume-processes.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-maintenance-policy-overview-and-considerations.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-rollback.html
- https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/cluster-auto-scaling.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-targettracking.html
- https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-rebalancing.html
- https://docs.aws.amazon.com/eks/latest/userguide/service-accounts.html
- https://docs.aws.amazon.com/eks/latest/userguide/fargate.html
- https://docs.aws.amazon.com/eks/latest/best-practices/identity-and-access-management.html
- https://docs.aws.amazon.com/eks/latest/best-practices/scale-control-plane.html
- https://aws.amazon.com/blogs/containers/how-to-build-highly-available-kubernetes-applications-with-amazon-eks-auto-mode/
- https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html
- https://docs.aws.amazon.com/lambda/latest/dg/provisioned-concurrency.html
- https://docs.aws.amazon.com/lambda/latest/dg/scaling-behavior.html
- https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html
- https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html
- https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html
- https://docs.aws.amazon.com/lambda/latest/dg/kinesis-on-failure-destination.html
- https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html
- https://repost.aws/knowledge-center/api-gateway-timeout-limit
- https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html
- https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-caching.html
- https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html
- https://repost.aws/knowledge-center/api-gateway-throttling
- https://docs.aws.amazon.com/help-panel/AWSSimpleQueueService/latest/console/hp-createq-config-retention.html
- https://aws.amazon.com/blogs/compute/more-room-to-build-serverless-services-now-support-payloads-up-to-1-mb/
- https://docs.aws.amazon.com/sns/latest/dg/sns-configure-dead-letter-queue.html
- https://aws.amazon.com/blogs/compute/introducing-global-endpoints-for-amazon-eventbridge/
- https://aws.amazon.com/kinesis/data-streams/pricing/
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIOPS.Autoscaling.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Integrating.AutoScaling.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html
- https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/concepts-worker.html
- https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html
