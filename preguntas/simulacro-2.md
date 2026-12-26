# simulacro-2

Respuestas en `simulacro-2-respuestas.md`.

## S2-001 (Dominio 4, task 4.2)

AWS Lambda functions process orders for 30,000 customers. The team needs CloudWatch alarms on error count and latency for each function, and it must be able to find which customers were affected when an alarm fires. An earlier version called PutMetricData with a customer ID dimension, which increased invocation time and produced a very large custom metrics bill. Which solution meets these requirements at the LOWEST cost?

- **A.** Write JSON logs that include the customer ID, and create a metric filter that publishes error and latency metrics with the customer ID as a dimension.
- **B.** Write logs in the embedded metric format with the service and function as dimensions and the customer ID as a property, and query the logs with Logs Insights.
- **C.** Write logs in the embedded metric format with the service, function, and customer ID as dimensions, and use CloudWatch Metrics Insights to find affected customers.
- **D.** Write the customer ID as X-Ray trace metadata, sample all of the requests, and use filter expressions on the metadata to find affected customers.

## S2-002 (Dominio 2, task 2.3)

A company manages 200 on-premises Linux servers and several Amazon EC2 Auto Scaling groups in one account and Region. A security agent must be installed and its configuration file must match an approved version on all servers. If someone changes the file, it must be corrected within 30 minutes. Servers that are added later must be configured automatically, and compliance must be visible in AWS Systems Manager. Which solution meets these requirements?

- **A.** Register the on-premises servers with a hybrid activation, tag all nodes, and create a State Manager association that runs an Automation runbook for that tag every 30 minutes.
- **B.** Install the agent in the AMI and in the on-premises server image, and create an AWS Config rule that reports nodes whose configuration file has changed every 30 minutes.
- **C.** Register the on-premises servers with a hybrid activation, list all node IDs, and create an EventBridge schedule that calls Run Command for that list every 30 minutes.
- **D.** Register the on-premises servers with a hybrid activation, tag all nodes, and create a State Manager association that runs a Command document for that tag every 30 minutes.

## S2-003 (Dominio 3, task 3.2)

A ticketing application uses Amazon API Gateway, AWS Lambda, and Amazon Aurora MySQL. Sales start at 09:00 every weekday, and traffic grows by a factor of 50 within one minute. During that minute, users see high latency from cold starts, and Aurora rejects connections with "too many connections" errors. The team wants to fix both problems without paying for peak capacity all day. Which combination of actions meets these requirements? (Choose two.)

- **A.** Configure Application Auto Scaling target tracking on provisioned concurrency utilization for the $LATEST version of the function.
- **B.** Configure a reserved concurrency value on the function that is equal to the expected peak number of concurrent requests at 09:00.
- **C.** Configure Application Auto Scaling scheduled actions that raise the provisioned concurrency of the function alias before 09:00 and lower it afterward.
- **D.** Create an Amazon RDS Proxy for the Aurora cluster, and change the function to connect to the proxy endpoint.
- **E.** Increase the max_connections parameter of the Aurora cluster to the expected peak number of concurrent function invocations.

## S2-004 (Dominio 5, task 5.3)

A Standard AWS Step Functions workflow loads data every night. Its first two states take 7 hours. Last night the third state, a Task that writes to Amazon DynamoDB, failed because an engineer had removed a permission from the execution role by mistake. The permission has been restored. The state machine definition is correct and has not changed. The team needs to finish the load as soon as possible without repeating completed work. What should a DevOps engineer do?

- **A.** Convert the workflow to an Express workflow, and start it with the same input.
- **B.** Redrive the failed execution so that it continues from the state that failed.
- **C.** Add a Retry field to the failed state, and then redrive the failed execution.
- **D.** Start a new execution with the same execution name and the same input.

## S2-005 (Dominio 1, task 1.1)

AWS CodeBuild projects in 25 workload accounts run integration tests against a shared database. The database credentials are stored in one AWS Secrets Manager secret in a central security account and are rotated every 7 days. The security team requires a single copy of the secret and requires that its value is never written into project definitions. How should a DevOps engineer give the builds access to the current credentials?

- **A.** Share the secret with the workload accounts through AWS Resource Access Manager, allow the build service roles in their IAM policies, and reference the shared secret by name in the buildspec.
- **B.** Keep the secret encrypted with aws/secretsmanager, allow the build service roles in the secret resource policy and in their IAM policies, and reference the secret by name in the buildspec.
- **C.** Copy the secret to a SecureString parameter in each workload account by using a Lambda function after each rotation, and reference the parameter in the parameter-store section of the buildspec.
- **D.** Encrypt the secret with a customer managed key, allow the build service roles in the key, secret, and IAM policies, and reference the secret by full ARN in the buildspec.

## S2-006 (Dominio 3, task 3.2)

A company runs the same Amazon API Gateway REST API and AWS Lambda backend in us-east-1 and eu-west-1. Clients must use one custom domain name, reach the Region with the lowest latency, and be redirected automatically if the backend dependencies of a Region stop working even though API Gateway itself is available. Which combination of steps meets these requirements? (Choose two.)

- **A.** Create one edge-optimized custom domain name that maps to the API stages of both Regions, and use an ACM certificate in us-east-1.
- **B.** Create Route 53 latency alias records for the two Regional domain names, and associate each record with a health check that tests the backend dependencies.
- **C.** Create Route 53 latency alias records for the two Regional domain names, and rely only on the Evaluate Target Health option of each record.
- **D.** Create an AWS Global Accelerator accelerator with both API stages as endpoints, and set the traffic dial of each endpoint group to 100%.
- **E.** Create a Regional custom domain name with the same name in both Regions, and use an ACM certificate that exists in each Region.

## S2-007 (Dominio 2, task 2.3)

An operations team must run a monthly cleanup in us-east-1 across 400 accounts. For each account, the process must list unattached Amazon EBS volumes, create a snapshot of each volume, wait for the snapshot, and delete the volume. The team wants per-account retries and visibility, high parallelism, and as little custom code as possible. Which solution meets these requirements?

- **A.** Create an AWS Step Functions workflow in every account with StackSets, and use an EventBridge schedule in each account to start the workflow on the first day of the month.
- **B.** Create an AWS Step Functions workflow with a Distributed Map over the account list, and attach resource-based policies to the EBS volumes that allow the workflow role to delete them.
- **C.** Create an AWS Step Functions workflow with a Distributed Map over the account list, and use AWS SDK integrations with the Credentials field to assume a role in each account.
- **D.** Create an AWS Lambda function that loops over the account list, assumes a role in each account with AWS STS, and calls the Amazon EC2 API operations with the AWS SDK.

## S2-008 (Dominio 6, task 6.1)

A company has 250 member accounts in AWS Organizations. An audit found several Amazon S3 bucket policies that grant access to specific AWS accounts outside the company. The security team must make sure that no principal outside the organization can access any S3 bucket in the member accounts, whatever a bucket policy allows. AWS services that act on behalf of the company must continue to work. Which solution meets these requirements centrally?

- **A.** Attach a service control policy to the organization root that denies S3 actions when aws:PrincipalOrgID does not match the organization and the caller is not an AWS service.
- **B.** Attach a resource control policy to the organization root that denies S3 actions when aws:PrincipalOrgID does not match the organization and the caller is not an AWS service.
- **C.** Deploy an IAM Access Analyzer external access analyzer for the organization, and send every finding for an S3 bucket to the bucket owner and the security team through Amazon EventBridge.
- **D.** Attach an S3 policy to the organization root that turns on all S3 Block Public Access settings for every account, and prevent the member accounts from changing them.

## S2-009 (Dominio 4, task 4.3)

A company must detect Amazon S3 buckets without default access logging in 80 accounts and enable logging on them automatically. The rule and its remediation must be managed from a security account that is not the management account. Member accounts must not be able to change the rule, and accounts that join later must be covered. AWS Config recording is already enabled everywhere. Which combination of steps meets these requirements? (Choose two.)

- **A.** Use StackSets with automatic deployment to create, in every member account, the IAM role that the Systems Manager Automation document assumes for the remediation.
- **B.** Create the rule and its remediation in each account with a self-managed StackSet, and send an email reminder to account owners when a new account joins the organization.
- **C.** Create an SCP that denies s3:CreateBucket unless access logging is specified in the request, and attach the policy to the root of the organization.
- **D.** Create an AWS Config aggregator for the organization in the security account, and attach the rule and an automatic remediation action to the aggregator so that it corrects all accounts.
- **E.** Register the security account as a delegated administrator for AWS Config multi-account setup, and deploy an organization conformance pack that contains the rule and its remediation configuration.

## S2-010 (Dominio 5, task 5.2)

An Amazon EC2 Auto Scaling group replaces unhealthy instances before engineers can investigate them. The team needs the application logs and a memory dump of each instance that the group terminates because of a failed health check or a scale-in event. Collection takes about 10 minutes, and the instance must terminate automatically afterward. Which solution meets these requirements?

- **A.** Add a termination lifecycle hook with a sufficient heartbeat timeout, and use an EventBridge rule to start a runbook that uploads the data to Amazon S3 and completes the lifecycle action.
- **B.** Add an EventBridge rule for successful instance termination events of the Auto Scaling group, and use the rule to start an Automation runbook that uploads the data to Amazon S3 from the instance.
- **C.** Add a shutdown script to the launch template user data that uploads the data to Amazon S3, and increase the health check grace period of the Auto Scaling group to 10 minutes.
- **D.** Add instance scale-in protection to all instances of the Auto Scaling group, and use a scheduled Lambda function that uploads the data to Amazon S3 and then removes the protection.

## S2-011 (Dominio 6, task 6.2)

An application encrypts sensitive fields on the client side with an AWS KMS key before it writes items to an Amazon DynamoDB global table in us-east-1 and ap-southeast-1. If us-east-1 becomes unavailable, the application in ap-southeast-1 must still be able to decrypt the items that were written in us-east-1. Normal reads in ap-southeast-1 must not make cross-Region calls. Which solution meets these requirements?

- **A.** Encrypt the fields with a single-Region key in each Region, assign the same alias to both keys, and use the alias to select the key in each application.
- **B.** Encrypt the fields with a single-Region key in us-east-1, create a grant for the application role in ap-southeast-1, and use the us-east-1 key from both applications.
- **C.** Encrypt the global table with a customer managed key in each Region, turn off client-side encryption, and use the table encryption settings to protect the fields.
- **D.** Encrypt the fields with a multi-Region primary key in us-east-1, create a replica key in ap-southeast-1, and use the key of the local Region in each application.

## S2-012 (Dominio 2, task 2.1)

A company uses CDK Pipelines in a tools account to deploy an application into staging and production accounts. The target accounts were bootstrapped in the past so that they trust a sandbox account, and that trust must remain in place. The security team requires that CloudFormation does not run with administrator permissions in the target accounts. Which combination of steps will allow the tools account to deploy? (Choose two.)

- **A.** Run cdk bootstrap in each target account with --trust for both the tools account and the sandbox account, and pass a custom policy ARN to --cloudformation-execution-policies.
- **B.** Set crossAccountKeys to true on the pipeline so that a customer managed KMS key encrypts the artifacts that the target accounts must read.
- **C.** Run cdk bootstrap in each target account with --trust for the tools account only, because the existing trust for the sandbox account is preserved when the bootstrap stack is updated.
- **D.** Run cdk bootstrap in the tools account with --trust for both target accounts, and pass a custom policy ARN to --cloudformation-execution-policies.
- **E.** Set the pipeline to use the default Amazon S3 managed encryption for artifacts, and add the target accounts to the policy of the bootstrap assets bucket.

## S2-013 (Dominio 6, task 6.3)

A company stores container images in Amazon ECR repositories in 60 accounts. The build pipelines scan each image once when it is pushed. A critical vulnerability in a language library was disclosed weeks after the affected images had been pushed, and the company did not notice that running workloads used them. The security team wants to detect such cases automatically in all current and future accounts and to alert the owners. Which solution meets these requirements?

- **A.** Use Amazon ECR basic scanning with scan on push in all accounts, and create a scheduled Lambda function that sends the scan results of the newest image to the owners.
- **B.** Use Amazon Inspector with a delegated administrator to turn on continuous ECR scanning in all accounts, and create EventBridge rules that route critical findings to the owners.
- **C.** Use Amazon GuardDuty with a delegated administrator to turn on Runtime Monitoring in all accounts, and create EventBridge rules that route high severity findings to the owners.
- **D.** Use AWS Config with an organization rule that checks that image scanning is turned on in all repositories, and create EventBridge rules that route noncompliant resources to the owners.

## S2-014 (Dominio 5, task 5.3)

An Amazon ECS service on AWS Fargate (platform version 1.4.0) runs in private subnets that have no route to the internet. Tasks stop with "ResourceInitializationError: unable to pull secrets or registry auth", and the message shows an i/o timeout on a call to api.ecr. The task definition references an Amazon ECR image, an AWS Secrets Manager secret, and the awslogs log driver. The VPC has an interface endpoint for ecr.dkr and a gateway endpoint for Amazon S3. The task execution role has the required permissions. Which combination of actions will allow the tasks to start? (Choose two.)

- **A.** Attach the AmazonECSTaskExecutionRolePolicy managed policy to the task role, and force a new deployment of the service.
- **B.** Replace the S3 gateway endpoint with an S3 interface endpoint, and add its DNS name to the image URI in the task definition.
- **C.** Create interface VPC endpoints with private DNS for the ecr.api, secretsmanager, and logs services in the VPC.
- **D.** Configure the security groups of the interface endpoints to allow inbound HTTPS traffic on port 443 from the tasks.
- **E.** Set the assignPublicIp option of the service network configuration to ENABLED, and force a new deployment of the service.

## S2-015 (Dominio 4, task 4.2)

An organization trail in AWS CloudTrail delivers logs from 150 accounts to a central Amazon S3 bucket. Analysts query the logs with Amazon Athena, usually for one account, one Region, and a few days. The table has no partitions, so each query scans the whole bucket, is expensive, and often times out. New accounts are added every week. Which solution reduces the scanned data with the LEAST ongoing maintenance?

- **A.** Create a workgroup with a limit on the data scanned per query, and require the analysts to add a LIMIT clause and the event time to every query.
- **B.** Create a view on the existing table that filters on the account, Region, and date columns of each event, and require the analysts to query only the view.
- **C.** Create the table with partitions for account, Region, and date, and run an AWS Glue crawler every night so that the new partitions are added to the AWS Glue Data Catalog.
- **D.** Create the table with partitions for account, Region, and date, and use partition projection so that Athena calculates the partition locations from the table properties.

## S2-016 (Dominio 4, task 4.2)

A microservices application on Amazon ECS is instrumented with the AWS Distro for OpenTelemetry (ADOT) and sends traces to AWS X-Ray. All requests enter through a frontend service, which then calls an orders service and a payments service. The team wants to record every request to /checkout and only 1% of requests to /health. The rates must be adjustable during an incident without a new deployment. Which solution meets these requirements?

- **A.** Create X-Ray sampling rules in the console for the payments and orders services that match each URL path, and configure the instrumentation to use the centralized sampling rules.
- **B.** Create X-Ray groups in the console with filter expressions for each URL path, and set a different sampling percentage in the settings of each group.
- **C.** Create a local sampling rules file for the frontend service that matches each URL path, and package the file in the container image of the frontend service.
- **D.** Create X-Ray sampling rules in the console for the frontend service that match each URL path, and configure the instrumentation to use the centralized sampling rules.

## S2-017 (Dominio 5, task 5.1)

An AWS Lambda function consumes an Amazon Kinesis data stream with an event source mapping that uses default settings. A corrupt record caused every retry of a batch to fail. Processing of that shard stopped for many hours, and the iterator age of the function kept growing. The team wants to limit how long a corrupt record can block a shard, process the valid records in the same batch, and keep information about the discarded records for later analysis. Which combination of changes meets these requirements? (Choose two.)

- **A.** Double the number of shards in the stream, and extend the data retention period of the stream to 7 days.
- **B.** Configure a dead-letter queue on the Lambda function so that records are moved to it after two failed invocations.
- **C.** Configure an Amazon SQS queue as the on-failure destination in the DestinationConfig of the event source mapping.
- **D.** Increase the ParallelizationFactor value to 10 so that Lambda processes several batches of the shard at the same time.
- **E.** Set a finite MaximumRetryAttempts value, and turn on BisectBatchOnFunctionError in the event source mapping.

## S2-018 (Dominio 1, task 1.1)

A DevOps engineer defines an AWS CodePipeline pipeline in us-east-1 with AWS CloudFormation. The template has one ArtifactStore property. The engineer adds deployment actions that run in eu-west-1 and ap-southeast-2, and the stack update fails validation because of the new cross-Region actions. All artifacts must be encrypted with customer managed keys. Which change resolves the problem?

- **A.** Keep ArtifactStore, and point it to an S3 Multi-Region Access Point that includes one encrypted bucket in each of the three Regions.
- **B.** Replace ArtifactStore with ArtifactStores, and map each of the three Regions to a bucket and a KMS key that exist in that Region.
- **C.** Keep ArtifactStore, and enable S3 Cross-Region Replication from its bucket to encrypted buckets in the two additional Regions.
- **D.** Replace ArtifactStore with ArtifactStores, and map each of the three Regions to the us-east-1 bucket and its multi-Region KMS key.

## S2-019 (Dominio 6, task 6.1)

A company assigns access to 70 AWS accounts through one AWS IAM Identity Center permission set named DataOps. The permissions must name account-specific resources, such as the KMS key and log groups of each account, so the policy content differs between accounts. The security team wants to keep a single permission set. Accounts that are added to the DataOps OU later must be ready for assignments. Which combination of steps meets these requirements? (Choose two.)

- **A.** Create the policy only in the management account, and let IAM Identity Center copy it to each account when the permission set is assigned.
- **B.** Use CloudFormation StackSets with automatic deployment to create a customer managed policy with the same name and path in each account.
- **C.** Attach an account-specific inline policy to the AWSReservedSSO role in each account after the permission set has been assigned.
- **D.** Reference the customer managed policy by its name and path in the DataOps permission set, and assign the set to the accounts.
- **E.** Convert the policy to an SCP for each account, and give the DataOps permission set the AdministratorAccess managed policy.

## S2-020 (Dominio 1, task 1.4)

A company runs an application on Amazon EKS behind an Application Load Balancer that the AWS Load Balancer Controller manages with IP targets. During every rolling update of the Kubernetes Deployment, clients receive HTTP 502 and 504 errors for several seconds. The new pods pass their readiness probes, and the application exits as soon as it receives SIGTERM. Which combination of changes will remove these errors? (Choose two.)

- **A.** Add a preStop hook that delays container shutdown, and set a termination grace period that covers target deregistration and in-flight requests.
- **B.** Change the target type to instance so that traffic goes through node ports and kube-proxy decides which pods receive the requests.
- **C.** Set the deregistration delay of the target group to 0 seconds so that the load balancer stops using old pods immediately.
- **D.** Enable pod readiness gates for the namespace so that a new pod counts as ready only after its target is healthy in the target group.
- **E.** Raise the maxUnavailable value of the Deployment strategy to 50% so that the rolling update replaces the old pods more quickly.

## S2-021 (Dominio 5, task 5.1)

A company has 160 AWS accounts. Teams regularly miss AWS Health notifications about Amazon EC2 instance retirements and scheduled Amazon RDS maintenance. The operations team wants to receive the Health events of all accounts in one member account, create a ticket for each event automatically, and avoid the use of the management account. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create a scheduled Lambda function in the operations account that assumes a role in every account, calls the DescribeEvents operation of the Health API, and creates a ticket for each new event.
- **B.** Enable AWS Trusted Advisor organizational view, register the operations account as a delegated administrator, and create an EventBridge rule for check results that invokes the ticketing function.
- **C.** Deploy an EventBridge rule for Health events in every account and Region with StackSets, and configure each rule to publish to an SNS topic in the operations account that invokes the ticketing function.
- **D.** Enable the AWS Health organizational view, register the operations account as a delegated administrator, and create an EventBridge rule there that invokes the ticketing function.

## S2-022 (Dominio 1, task 1.2)

A team's integration test suite has 4,000 test files and takes 80 minutes in a single AWS CodeBuild build. Tests must run serially within a build environment because they share local ports. Developers add test files daily and do not want to maintain any list of test files or directories. The team must reduce the total duration to less than 20 minutes. Which solution meets these requirements?

- **A.** Configure a batch build with build-matrix, and define an environment variable that contains one test directory for each generated build.
- **B.** Move the project to the largest compute type, and configure the test framework to start one worker process per available vCPU.
- **C.** Configure a batch build with build-fanout and a parallelism value, and use codebuild-tests-run with a file search pattern.
- **D.** Configure a batch build with build-list, and define one buildspec override that names the test files for each build in the list.

## S2-023 (Dominio 3, task 3.3)

An online store runs on Amazon ECS with Amazon Aurora in one Region. The business requires an RPO of a few seconds. In a Regional failure, the disaster recovery (DR) Region must begin serving requests immediately at reduced capacity and must reach full capacity within 15 minutes. The team wants to send synthetic transactions to the DR environment every day. The solution must cost less than running full capacity in two Regions. Which DR design meets these requirements?

- **A.** Aurora Global Database, with the ECS services and load balancer in the DR Region running continuously at a low task count and scaled out on failover.
- **B.** Aurora Global Database, with the ECS services and load balancer in the DR Region deployed with a desired count of zero and started during failover.
- **C.** Aurora automated snapshots copied to the DR Region every hour, with the ECS services and load balancer created from CloudFormation during failover.
- **D.** Aurora Global Database, with the ECS services and load balancer in the DR Region running continuously at the same task count as the primary Region.

## S2-024 (Dominio 1, task 1.3)

A company configured private image replication in Amazon ECR from a build account in us-east-1 to a production account in eu-west-1. New images are pushed to the build account, but no repositories or images appear in the production account. AWS CloudTrail in the production account shows failed CreateRepository and ReplicateImage events. What should a DevOps engineer do to resolve the problem?

- **A.** In the production account in eu-west-1, add a repository creation template that allows the build account to perform ecr:PutImage and ecr:InitiateLayerUpload.
- **B.** In the build account in us-east-1, add a repository policy to each repository that allows the production account to perform ecr:BatchGetImage and ecr:GetDownloadUrlForLayer.
- **C.** In the production account in eu-west-1, add a registry permissions policy that allows the build account to perform ecr:ReplicateImage and ecr:CreateRepository.
- **D.** In the build account in us-east-1, add a registry permissions policy that allows the production account to perform ecr:ReplicateImage and ecr:CreateRepository.

## S2-025 (Dominio 6, task 6.1)

VPC flow logs from 300 accounts of an organization are delivered to one Amazon S3 bucket in a logging account. The bucket policy allows the delivery.logs.amazonaws.com service principal to write objects and lists every account ID in an aws:SourceAccount condition. The policy has reached its size limit, and new accounts are added every week. AWS customers outside the organization must not be able to use the log delivery service to write to the bucket. How should a DevOps engineer change the bucket policy?

- **A.** Replace the aws:SourceAccount condition with an aws:PrincipalOrgID condition that contains the ID of the organization.
- **B.** Remove the aws:SourceAccount condition, and rely on the service principal because only AWS can use that identity.
- **C.** Replace the aws:SourceAccount condition with an aws:SourceArn condition that uses wildcards for the Region and account ID.
- **D.** Replace the aws:SourceAccount condition with an aws:SourceOrgID condition that contains the ID of the organization.

## S2-026 (Dominio 1, task 1.1)

A company has 200 GitHub Actions workflows and does not want to rewrite them. Some jobs must now run database migration tests against an Amazon Aurora cluster that is reachable only inside a VPC. Every job must start in a clean environment, and the company does not want to patch servers or pay for idle capacity. The database must not be exposed to the internet. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Run self-hosted runners on an EC2 Auto Scaling group in the VPC, and scale the group with a Lambda function that reads the GitHub job queue.
- **B.** Run the jobs on GitHub-hosted runners, and allow the published IP address ranges of GitHub in the security group of a public Aurora endpoint.
- **C.** Create an AWS CodeBuild runner project that is attached to the VPC, and set the runs-on label of the affected jobs to that project.
- **D.** Create an AWS CodePipeline pipeline with a CodeBuild action that is attached to the VPC, and move the steps of the affected jobs to a buildspec file.

## S2-027 (Dominio 2, task 2.1)

A platform team updates a StackSet that has stacks in 200 accounts and three Regions. The update must finish in a small canary Region before it starts in the other Regions. Within a Region, 50 accounts must be updated at a time even if some accounts fail, and the operation must stop if more than 10 accounts fail in that Region. Which operation preferences meet these requirements?

- **A.** Parallel Region deployment with the canary Region first, maximum concurrent accounts of 50, failure tolerance of 10, and SOFT_FAILURE_TOLERANCE concurrency mode.
- **B.** Sequential Region order with the canary Region first, maximum concurrent accounts of 50, failure tolerance of 10, and SOFT_FAILURE_TOLERANCE concurrency mode.
- **C.** Sequential Region order with the canary Region first, maximum concurrent accounts of 50, failure tolerance of 50, and STRICT_FAILURE_TOLERANCE concurrency mode.
- **D.** Sequential Region order with the canary Region first, maximum concurrent accounts of 50, failure tolerance of 10, and STRICT_FAILURE_TOLERANCE concurrency mode.

## S2-028 (Dominio 4, task 4.1)

A company has 90 application accounts that run in eu-west-1. Support engineers must search logs, query metrics, and follow AWS X-Ray traces of all accounts from one operations account in the same Region while they troubleshoot. The company does not want to build or operate a pipeline that exports telemetry, and new accounts in the organization must be easy to include. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create a cross-account IAM role in every application account with StackSets, and give the engineers a CloudWatch dashboard that switches roles for each account.
- **B.** Create a CloudWatch metric stream and a log subscription filter in every application account with StackSets, and send the data to an Amazon S3 bucket in the operations account.
- **C.** Create a CloudWatch Observability Access Manager sink in the operations account with a policy for the organization, and deploy links to the source accounts with StackSets.
- **D.** Create an Amazon Managed Grafana workspace in the operations account, and add one CloudWatch data source and one X-Ray data source for every application account.

## S2-029 (Dominio 1, task 1.1)

A company runs AWS CodePipeline in a tools account. A new stage must deploy an AWS CloudFormation stack into a separate production account in the same Region. The artifact bucket currently uses the default AWS managed key for Amazon S3, and the deployment action fails with access errors. The security team does not allow long-lived credentials. Which combination of steps will make the cross-account deployment work? (Choose three.)

- **A.** Create a role in the production account that trusts the tools account, specify it as the role for the action, and let it pass a CloudFormation execution role.
- **B.** Share the artifact bucket with the production account by using AWS Resource Access Manager (AWS RAM) and accept the share there.
- **C.** Encrypt the artifacts with a customer managed KMS key whose key policy allows both the pipeline service role and the production account to use the key.
- **D.** Create an IAM user in the production account and store its access keys in Secrets Manager for the CloudFormation action to use.
- **E.** Keep the AWS managed key for Amazon S3 and add the production account as a principal in the key policy of that key.
- **F.** Add a bucket policy to the artifact bucket that grants the production account permission to read the pipeline artifacts.

## S2-030 (Dominio 4, task 4.1)

A company sends Amazon CloudWatch metrics from 40 accounts to a third-party observability platform. The platform polls the CloudWatch API in every account, and the polling is now throttled and delivers metrics up to 10 minutes late. All accounts already share their metrics with a monitoring account through CloudWatch cross-account observability in the same Region. The company wants near-real-time delivery and automatic inclusion of new metrics. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create an EventBridge scheduled rule in the monitoring account that invokes a Lambda function every minute to call GetMetricData and post the results to the platform.
- **B.** Create a CloudWatch metric stream in each of the 40 accounts with StackSets, and send each stream to a Firehose stream in the monitoring account.
- **C.** Create a CloudWatch metric stream in the monitoring account that includes the metrics of linked accounts, and send it to the platform through Amazon Data Firehose.
- **D.** Create a CloudWatch Logs subscription filter in the monitoring account that selects metric data, and send it to the platform through Amazon Data Firehose.

## S2-031 (Dominio 1, task 1.4)

A team deploys an Amazon API Gateway REST API and AWS Lambda functions with the AWS Serverless Application Model (AWS SAM). New function code must receive 10% of production traffic for 5 minutes before it receives all traffic. A smoke test must run before any traffic is shifted. The deployment must roll back automatically if the function's error alarm goes into the ALARM state. Which solution requires the LEAST effort?

- **A.** Set AutoPublishAlias on the functions, and add a DeploymentPreference with a canary type, the CloudWatch alarm, and a PreTraffic hook function.
- **B.** Enable canary settings on the API Gateway stage with 10% of traffic, and add a CloudFormation rollback trigger that monitors the CloudWatch alarm.
- **C.** Set AutoPublishAlias on the functions, and add a Step Functions workflow that changes the alias weights, runs the smoke test, and checks the CloudWatch alarm.
- **D.** Add a DeploymentPreference with the AllAtOnce type and a PostTraffic hook function, and add a CloudFormation rollback trigger that monitors the CloudWatch alarm.

## S2-032 (Dominio 3, task 3.3)

A retail platform uses an Amazon DynamoDB global table, an Amazon Aurora MySQL cluster, and an Amazon S3 bucket for product images. A faulty release overwrote and deleted valid data in all three stores, and the global table replicated the damage to the second Region within seconds. The defect was found 6 days later. The company must be able to undo such logical damage for up to 14 days, with a recovery point no more than 5 minutes before the bad release. Which combination of actions meets these requirements? (Choose three.)

- **A.** Add a third replica Region to the DynamoDB global table, and redirect the application to that replica after a faulty release.
- **B.** Enable point-in-time recovery for the DynamoDB table, and restore the table to a new table at a time before the faulty release.
- **C.** Enable Aurora backtrack with the longest possible window, and rewind the cluster in place to a time before the faulty release.
- **D.** Schedule a nightly copy of the S3 bucket to a second bucket with the sync command, and delete objects that no longer exist in the source.
- **E.** Set the Aurora automated backup retention to 14 days or more, and restore to a new cluster at a time before the faulty release.
- **F.** Enable S3 Versioning, and add a lifecycle rule that keeps noncurrent object versions for at least 14 days before they expire.

## S2-033 (Dominio 1, task 1.3)

A platform team builds a hardened Amazon Machine Image (AMI) every month with EC2 Image Builder in a central account. Auto Scaling groups in 30 accounts and two Regions use launch templates that are owned by those accounts. After each successful build, every account must own a copy of the AMI, and its launch template must have a new default version that uses that AMI. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Publish the AMI ID to an Amazon SNS topic after each build, and run a Lambda function in every target account that copies the AMI and creates a new default launch template version in each Region.
- **B.** In the distribution settings, list the target account IDs and the launch template configurations for each Region, and create the EC2ImageBuilderDistributionCrossAccountRole role in every target account.
- **C.** Deploy the complete Image Builder pipeline to every target account and Region with CloudFormation StackSets, and let each pipeline build the AMI and update the launch template of its own account.
- **D.** In the distribution settings, grant launch permissions to the organization ARN and add launch template configurations for each Region, and create a cross-account distribution role in every target account.

## S2-034 (Dominio 6, task 6.1)

Employees federate into a hub role with SAML and then use the AWS CLI to assume shared operations roles in 40 workload accounts. During an investigation, the AWS CloudTrail events in a workload account showed only the shared role and a session name that the caller had chosen freely. Auditors now require every event in the workload accounts to contain the corporate user name, and users must not be able to change that value when they move from one role to another. Which solution meets these requirements?

- **A.** Have the identity provider set the source identity attribute, and allow and require it in the trust policies of the hub role and the operations roles.
- **B.** Have the identity provider set the role session name, and add an sts:RoleSessionName condition that requires a value in the trust policies of the operations roles.
- **C.** Have the identity provider send the user name as a transitive session tag, and allow sts:TagSession in the trust policies of the hub role and the operations roles.
- **D.** Have each employee pass the user name as an external ID, and add an sts:ExternalId condition to the trust policies of the hub role and the operations roles.

## S2-035 (Dominio 1, task 1.2)

A company maintains a public GitHub repository. An AWS CodeBuild project uses a webhook to build and test every pull request, including pull requests from forks. The same project also publishes release packages, so its service role can write to production Amazon S3 buckets and read signing secrets. A security review shows that an external contributor could modify the build scripts in a pull request and use those permissions. The company must continue to test external pull requests. Which combination of actions will reduce this risk MOST effectively? (Choose two.)

- **A.** Configure the webhook pull request build policy so that pull requests from forks require comment approval from a trusted repository role before a build starts.
- **B.** Add an actor account ID webhook filter with the pattern 123456|234567, which lists the numeric GitHub IDs of the internal maintainers.
- **C.** Create a separate CodeBuild project for pull request validation, and give it a service role that has no access to the release buckets or the signing secrets.
- **D.** Move the signing secrets into Secrets Manager, and reference them as SECRETS_MANAGER environment variables in the existing CodeBuild project.
- **E.** Change the webhook event filter to PUSH events on the main branch only, so that builds start only after a maintainer has merged the code.

## S2-036 (Dominio 4, task 4.3)

An operations team wants one place to react to Amazon ECS task failures and AWS CodePipeline failures in 120 accounts of an organization. The events must reach a central account in near real time, where one set of rules sends notifications and starts runbooks. Accounts outside the organization must not be able to send events. Which combination of steps meets these requirements? (Choose two.)

- **A.** In the central account, create an Amazon SQS queue whose policy allows any AWS principal, and use it as the target of rules in the member accounts.
- **B.** In each member account, deploy an EventBridge archive on the default event bus and replay it on the central event bus every five minutes.
- **C.** In the central account, create EventBridge rules on the default event bus that list the 120 account IDs in the account field of the event pattern.
- **D.** In the central account, create a custom EventBridge event bus with a resource-based policy that allows events:PutEvents to principals that match aws:PrincipalOrgID.
- **E.** In each member account, deploy an EventBridge rule on the default event bus that targets the central event bus and uses an IAM role that can call events:PutEvents.

## S2-037 (Dominio 3, task 3.1)

A payments company is designing a new Amazon DynamoDB table for an application that is active in us-east-1 and us-east-2. If a Region fails, no acknowledged write can be lost, and reads in either Region must always return the latest value of an item. The application uses single-item conditional writes and does not use transactions. The company accepts higher write latency. Which design meets these requirements?

- **A.** Create a global table with multi-Region eventual consistency that has replicas in us-east-1 and us-east-2, and place a DynamoDB Accelerator cluster in each Region.
- **B.** Create a global table with multi-Region eventual consistency that has replicas in us-east-1, us-east-2, and us-west-2, and use strongly consistent reads.
- **C.** Create a separate table in us-east-1 and us-east-2 with point-in-time recovery, and use DynamoDB Streams with a Lambda function to copy every write between them.
- **D.** Create a global table with multi-Region strong consistency that has replicas in us-east-1 and us-east-2 and a witness in us-west-2, and use strongly consistent reads.

## S2-038 (Dominio 6, task 6.1)

A company runs 40 Amazon EKS clusters in one platform account. Pods must read objects from Amazon S3 buckets and items from Amazon DynamoDB tables in several data accounts. The data accounts do not want to maintain an IAM OpenID Connect (OIDC) provider for each cluster, and application code must not call AWS STS. Credentials must be limited to specific Kubernetes service accounts. Which combination of steps meets these requirements? (Choose two.)

- **A.** Add permissions for the buckets and tables of the data accounts to the IAM role of the EKS nodes, and block access to the instance metadata service from the pods.
- **B.** Install the EKS Pod Identity Agent, and create a pod identity association for each service account that specifies a role in the platform account and a target role in the data account.
- **C.** Configure the trust policy of the target role in the data account to allow the platform account role to assume it, and allow the platform account role to assume the target role.
- **D.** Install the EKS Pod Identity Agent, and create a pod identity association for each service account that specifies the data account role as the only role of the association.
- **E.** Add an eks.amazonaws.com/role-arn annotation with the ARN of the data account role to each service account, and create an OIDC provider for the cluster in the data account.

## S2-039 (Dominio 1, task 1.4)

A company uses AWS CodeDeploy in-place deployments for an Amazon EC2 Auto Scaling group. During a recent deployment, the group scaled out because of high traffic. The deployment succeeded, but the instances that were launched during the deployment continued to run the previous application revision for days. Instances that the group launched after the deployment have the new revision. What is the MOST likely cause, and how should it be corrected?

- **A.** The deployment configuration allows too many unhealthy instances. Change the deployment group to the CodeDeployDefault.OneAtATime deployment configuration.
- **B.** The deployment group is configured not to update outdated instances automatically. Turn on automatic updates to outdated instances for the deployment group.
- **C.** The launch lifecycle hook that CodeDeploy created was removed from the Auto Scaling group. Re-create the association between the deployment group and the Auto Scaling group.
- **D.** The CodeDeploy agent is missing on the instances that were launched during the deployment. Add the agent to the AMI that the launch template uses.

## S2-040 (Dominio 2, task 2.1)

A company has 100 accounts in which teams deploy with raw CloudFormation templates, the AWS CDK, and AWS SAM. The security team has written AWS CloudFormation Guard rules that require encryption and private access for Amazon S3 and Amazon RDS resources. Noncompliant resources must be blocked before they are provisioned, whichever pipeline or user starts the stack operation. Which solution meets these requirements?

- **A.** Store the rules in Amazon S3, and use StackSets to deploy AWS Config custom policy rules in proactive mode in every account and Region.
- **B.** Store the rules in Amazon S3, and use StackSets to activate a CloudFormation Guard Hook in FAIL mode in every account and Region.
- **C.** Store the rules in a shared repository, and require every deployment pipeline to run the cfn-guard command before the deploy action.
- **D.** Convert the rules to service control policies, and attach them to the OUs so that noncompliant create requests are denied by IAM.

## S2-041 (Dominio 6, task 6.1)

An application runs in us-east-1 and eu-west-1 and connects to an Amazon Aurora MySQL database with credentials in AWS Secrets Manager. The secret is rotated every 30 days with a single-user strategy, and some requests fail during each rotation because the password in the database has already changed. The application in each Region must read the secret from its own Region. Which solution removes these errors and keeps the secret consistent with the LEAST operational effort?

- **A.** Use the single-user rotation strategy for the secret in the primary Region, and replicate the secret to eu-west-1 with a Lambda function that runs every hour.
- **B.** Use the single-user rotation strategy for the secret in the primary Region, and extend the client-side cache of the secret to 30 days in both Regions.
- **C.** Use the alternating users rotation strategy for the secret in the primary Region, and replicate the secret to eu-west-1 with Secrets Manager replication.
- **D.** Use the alternating users rotation strategy for a separate secret in each Region, and schedule the two rotations at different times of the day.

## S2-042 (Dominio 4, task 4.3)

A composite CloudWatch alarm combines five metric alarms and opens a ticket when it goes into the ALARM state. During planned deployments, the alarm opens unnecessary tickets for a few minutes. The pipeline can publish a custom metric every minute while a deployment is in progress. Tickets must be suppressed during deployments, the alarm must keep evaluating its state, and notifications must resume automatically even if a pipeline execution fails halfway. Which solution meets these requirements?

- **A.** Add a pipeline action that calls DisableAlarmActions for the composite alarm at the start of a deployment, and add another action that calls EnableAlarmActions in the last stage.
- **B.** Increase the evaluation periods and the datapoints to alarm of the five metric alarms, so that short breaches during a deployment do not change the state of the composite alarm.
- **C.** Add a pipeline action that calls SetAlarmState to set the composite alarm to OK at the start of a deployment, and add another action that repeats the call in the last stage.
- **D.** Create an alarm on the custom metric that treats missing data as not breaching, and configure it as the suppressor alarm of the composite alarm with a wait period and an extension period.

## S2-043 (Dominio 1, task 1.2)

An Amazon ECS service on AWS Fargate uses AWS CodeDeploy blue/green deployments with a production listener and a test listener on an Application Load Balancer. The team wants an automated acceptance test suite to call the replacement task set over the test listener. If any test fails, the deployment must roll back before a production user reaches the new version. Which solution meets these requirements?

- **A.** Specify a Lambda function for the AfterInstall hook in the AppSpec file, run the tests in it, and report the result with PutLifecycleEventHookExecutionStatus.
- **B.** Specify a Lambda function for the AfterAllowTestTraffic hook in the AppSpec file, run the tests in it, and report the result with PutLifecycleEventHookExecutionStatus.
- **C.** Specify a Lambda function for the AfterAllowTraffic hook in the AppSpec file, run the tests in it, and report the result with PutLifecycleEventHookExecutionStatus.
- **D.** Add a CodeBuild test action to the pipeline stage that follows the CodeDeploy action, run the tests in it, and stop and roll back the deployment if the build reports a failure.

## S2-044 (Dominio 2, task 2.2)

A company plans to bring 15 existing accounts under an AWS Control Tower landing zone. A readiness review shows that each account already has an AWS Config recorder and delivery channel in several governed Regions. The compliance team does not allow these Config resources to be deleted. No enrollment has been attempted yet. What should a DevOps engineer do to enroll the accounts?

- **A.** Ask AWS Support to add the accounts to the AWS Control Tower allow list, align the existing AWS Config resources with the required settings, and register the OU.
- **B.** Move the accounts to a registered OU, attach the FullAWSAccess policy to that OU, and create a second AWS Config recorder with the AWS Control Tower naming convention.
- **C.** Turn on automatic account enrollment in the landing zone settings, move the accounts to a registered OU, and re-create the AWS Config aggregator in the audit account.
- **D.** Create the AWSControlTowerExecution role in the accounts, enroll each account from the console, and let AWS Control Tower take ownership of the AWS Config resources.

## S2-045 (Dominio 1, task 1.2)

A pipeline in AWS CodePipeline runs unit tests in AWS CodeBuild. The company wants the pipeline to stop when a test fails or when line coverage drops below 80%. Developers also want to see test results and coverage trends in the AWS console without downloading files. Which solution meets these requirements with the LEAST custom development?

- **A.** Store the HTML coverage report as a build artifact in Amazon S3, and add a manual approval action so that a reviewer can reject any execution whose coverage is below 80%.
- **B.** Publish the coverage value as a custom CloudWatch metric from the buildspec, and configure an alarm that invokes a Lambda function that stops the pipeline when coverage is below 80%.
- **C.** Publish JUnit XML and Cobertura XML files through the reports section of the buildspec, and set an 80% minimum line coverage on the report group so that CodeBuild fails the build.
- **D.** Configure the test tool to exit with a nonzero code when a test fails or coverage is below 80%, and publish JUnit XML and Cobertura XML files as CodeBuild reports.

## S2-046 (Dominio 5, task 5.2)

A security operations team has a custom Systems Manager Automation runbook that removes public inbound rules from security groups. During an incident, the team must run the runbook from a central account against all accounts of two OUs in three Regions, limit the number of simultaneous executions, and stop if too many executions fail. The solution must use built-in features. Which combination of steps meets these requirements? (Choose two.)

- **A.** Copy the runbook to every target account and Region with StackSets, and invoke each copy from an EventBridge rule in the default event bus of that account.
- **B.** Start the automation in the central account with target locations that list the OUs and Regions, and set the maximum concurrency and maximum errors values.
- **C.** Start the AWS-RunShellScript document with Run Command in the central account, and select the instances of the target accounts by their resource tags.
- **D.** Create a resource data sync from the target accounts to the central account, and start the automation on the synchronized security group records.
- **E.** Deploy the AWS-SystemsManager-AutomationExecutionRole role to the target accounts with StackSets, and let it trust the administration role of the central account.

## S2-047 (Dominio 2, task 2.2)

A company governs its accounts with an AWS Control Tower landing zone. The platform team writes all infrastructure in Terraform and wants engineers to request new accounts through pull requests in Git. Every new account must receive a common set of Terraform resources, and production accounts must receive an additional set. The accounts must stay enrolled in AWS Control Tower. Which solution meets these requirements?

- **A.** Publish the Account Factory product to a Service Catalog portfolio, and require engineers to attach the pull request that lists the Terraform modules to each product launch.
- **B.** Deploy AWS Control Tower Account Factory for Terraform (AFT), and define account requests, global customizations, and account customizations in its Git repositories.
- **C.** Deploy Customizations for AWS Control Tower (CfCT), and define account requests, OU baselines, and account baselines in the manifest file of its Git repository.
- **D.** Write a Terraform module that calls the AWS Organizations CreateAccount API, and use a CodeBuild project to run the shared and production modules in each new account.

## S2-048 (Dominio 5, task 5.3)

New pods in an Amazon EKS cluster remain in the ContainerCreating state with the event "failed to assign an IP address to container". The cluster uses the Amazon VPC CNI plugin with default settings and IPv4. The /24 node subnets have almost no free addresses, although the nodes still have free CPU, memory, and pod capacity. The network team cannot assign more corporate address space to the VPC. Which solution resolves the problem?

- **A.** Replace the nodes with larger instance types in the existing subnets, so that each node supports more network interfaces and more secondary addresses.
- **B.** Associate a secondary 100.64.0.0/16 CIDR block with the VPC, create pod subnets in it, and enable VPC CNI custom networking with an ENIConfig for each Availability Zone.
- **C.** Enable prefix delegation in the VPC CNI plugin on the existing subnets, and raise the maximum number of pods on each node to use the additional addresses per interface.
- **D.** Raise the WARM_IP_TARGET and MINIMUM_IP_TARGET values of the VPC CNI plugin on the existing nodes, so that addresses are reserved before pods are scheduled.

## S2-049 (Dominio 6, task 6.2)

A company with 180 accounts in five Regions wants every account to be evaluated against the AWS Foundational Security Best Practices standard, with one place to view the findings of all Regions. It also needs continuous visibility of which Amazon S3 buckets contain personal data, without the need to define a job for each bucket. Settings must apply automatically to new accounts, and a security account must manage everything. Which combination of actions meets these requirements? (Choose two.)

- **A.** Designate the security account as the Security Hub CSPM delegated administrator, set a home Region that aggregates the other Regions, and apply an organization-wide configuration policy that enables the standard.
- **B.** Designate the security account as the Amazon GuardDuty delegated administrator, and turn on S3 Protection for all existing and new member accounts in each Region.
- **C.** Create an AWS Config organization aggregator in the security account, and add an advanced query that returns every S3 bucket whose tags show that it contains personal data.
- **D.** Designate the security account as the Amazon Macie delegated administrator, and turn on automated sensitive data discovery for all existing and new member accounts in each Region.
- **E.** Deploy Security Hub CSPM to each account and Region with a self-managed StackSet, and create a Lambda function that copies the findings to a bucket in the security account.

## S2-050 (Dominio 2, task 2.2)

A company attached an SCP to its Workloads OU to restrict usage to eu-west-1 and eu-central-1. The SCP denies all actions on all resources when aws:RequestedRegion is not one of the two Regions. After the change, teams cannot manage IAM roles, Amazon Route 53 zones, or Amazon CloudFront distributions. In addition, a central incident response role in each account must be able to act in every Region. Teams must not be able to create Regional resources in other Regions. Which combination of changes meets these requirements? (Choose two.)

- **A.** Add us-east-1 to the list of allowed Regions in the condition, because global services process their API requests in that Region.
- **B.** Attach the AdministratorAccess policy to the incident response role, because identity-based policies are evaluated before SCPs.
- **C.** Add a second statement to the SCP that explicitly allows the global services and the incident response role in every Region.
- **D.** Replace the Action element of the Deny statement with a NotAction element that lists the required global services.
- **E.** Add an ArnNotLike condition on aws:PrincipalArn to the Deny statement so that it does not apply to the incident response role.

## S2-051 (Dominio 3, task 3.1)

A media company stores objects in an Amazon S3 bucket in us-east-1 and needs a standby bucket in eu-west-1. Applications must read and write through a single endpoint. Operators must decide when traffic moves to the standby Region, the move must take effect within minutes, and objects that are written during a failover must be present in us-east-1 after failback. Which solution meets these requirements?

- **A.** Create Amazon Route 53 failover records that point to the two bucket endpoints, configure one-way replication from us-east-1 to eu-west-1, and invert the health check to fail over.
- **B.** Create an Amazon CloudFront distribution with an origin group for both buckets, configure two-way replication, and let CloudFront use the secondary origin after an error.
- **C.** Create an S3 Multi-Region Access Point with one active and one passive Region, configure two-way replication with replica modification sync, and use its failover controls.
- **D.** Create an S3 Multi-Region Access Point with two active Regions, configure one-way replication from us-east-1 to eu-west-1, and let it route requests to the closest bucket.

## S2-052 (Dominio 2, task 2.1)

A CloudFormation stack contains 380 resources, including production Amazon Aurora and Amazon DynamoDB resources. The team wants to move the data resources into a separate stack and give several of them clearer logical IDs. No resource can be replaced or interrupted, and the team wants CloudFormation to validate and preview the change before it runs. Which approach meets these requirements with the FEWEST steps?

- **A.** Set DeletionPolicy to Retain on the data resources, remove them from the original template, and then create the new stack from a template that declares the same resources.
- **B.** Add an AWS::CloudFormation::Stack resource that points to a template with the data resources, and update the original stack so that CloudFormation moves them into the nested stack.
- **C.** Write the two resulting templates, create a stack refactor operation that maps the changed logical IDs, review the generated actions, and execute the refactor.
- **D.** Export the identifiers of the data resources as stack outputs, create a new stack that consumes them with Fn::ImportValue, and then remove the resources from the original template.

## S2-053 (Dominio 1, task 1.3)

A company publishes an internal Python package named acme-billing to an AWS CodeArtifact repository. The repository has an upstream repository with an external connection to PyPI. During a review, an engineer finds that a build resolved acme-billing version 99.0.0, which an unknown party had published to PyPI. Builds must continue to install other packages from PyPI. Which solution prevents this problem from recurring?

- **A.** Remove the external connection to PyPI from the upstream repository, and copy approved packages manually to the internal repository.
- **B.** Attach a repository policy that denies codeartifact:PublishPackageVersion to all principals outside the company.
- **C.** Configure the package origin controls of acme-billing so that Publish is set to Block and Upstream is set to Allow.
- **D.** Configure the package origin controls of acme-billing so that Publish is set to Allow and Upstream is set to Block.

## S2-054 (Dominio 1, task 1.1)

A regulated company deploys through one AWS CodePipeline pipeline that includes a long approval stage. Auditors found that some merged commits never reached production on their own because a newer pipeline execution overtook an older execution that was waiting. Every commit must now be deployed individually and in the order in which it was merged. The team must also keep the ability to use the CodePipeline stage rollback feature. What should the team do?

- **A.** Convert the pipeline to type V2, and set the pipeline execution mode to QUEUED.
- **B.** Keep the pipeline in SUPERSEDED mode, and disable the inbound transition during approvals.
- **C.** Convert the pipeline to type V2, and set the pipeline execution mode to PARALLEL.
- **D.** Keep the pipeline in SUPERSEDED mode, and move the approval action to the first stage.

## S2-055 (Dominio 3, task 3.2)

An Amazon ECS service on AWS Fargate processes messages from an Amazon SQS queue. Each message takes about 2 seconds to process and must wait no longer than 5 minutes. CPU utilization stays near 20% even when the queue has a large backlog. The number of running tasks varies during the day. Which scaling configuration will meet the latency goal MOST accurately?

- **A.** Target tracking on the ApproximateNumberOfMessagesVisible metric of the queue, with a target value of 150 and a short scale-out cooldown period.
- **B.** Target tracking on the ECSServiceAverageCPUUtilization metric of the service, with a target value of 20 and a short scale-out cooldown period.
- **C.** Target tracking on a metric math expression that divides the number of visible messages by the number of running tasks, with a target value of 150.
- **D.** Step scaling on the ApproximateAgeOfOldestMessage metric of the queue, with one additional task when the age is higher than 5 minutes.

## S2-056 (Dominio 2, task 2.3)

A company runs 3,000 Amazon EC2 instances in 50 accounts and six Regions. The operations team must scan all instances for missing patches every day and install patches every Sunday. Each operating system must use a custom patch baseline that the team defines once. The configuration must be managed from one place and must cover new accounts in selected OUs. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create a patch policy with Systems Manager Quick Setup for the selected OUs and Regions, and specify the custom baselines and separate scan and install schedules.
- **B.** Create a Quick Setup host management configuration for the selected OUs and Regions, and turn on the daily scan of instances for missing patches.
- **C.** Create a State Manager association with the AWS-RunPatchBaseline document in a central account, and target the instances of all accounts by resource tag.
- **D.** Create a maintenance window with a Patch Manager task in every account and Region through StackSets, and register the custom baselines with patch groups.

## S2-057 (Dominio 3, task 3.2)

A data company runs fault-tolerant batch pods with very different CPU and memory requests on Amazon EKS. The current managed node groups, scaled by Cluster Autoscaler, leave nodes half empty and take a long time to provide suitable capacity. The company wants to use Spot Instances, drain nodes gracefully when an interruption notice arrives, and reduce the number of underused nodes. Which solution meets these requirements with the LEAST operational effort?

- **A.** Install Karpenter, define a NodePool that allows many instance types and Spot capacity, enable consolidation, and configure the interruption queue.
- **B.** Create one Spot managed node group for each instance type, and set the Cluster Autoscaler expander to choose the node group that leaves the least waste.
- **C.** Create a target tracking policy on the Auto Scaling group of the nodes that keeps average CPU at 80%, and use a mixed instances policy with Spot capacity.
- **D.** Create a Fargate profile for the batch namespace, and set the capacity provider strategy of the profile to use Fargate Spot for most of the pods.

## S2-058 (Dominio 4, task 4.1)

A compliance policy requires that Amazon CloudWatch Logs log groups are encrypted with a customer managed KMS key. A DevOps engineer creates a symmetric key with the default key policy and runs the associate-kms-key command for a log group. The command fails with an error that says the key does not exist or cannot be used with the log group. The key must be usable only for the log groups of this account. What should the engineer do?

- **A.** Replace the key with an asymmetric key for encryption, and allow the Regional CloudWatch Logs service principal to call kms:GetPublicKey with a condition on the source account.
- **B.** Add an IAM policy to the engineer's role that allows kms:GenerateDataKey and kms:Decrypt on the key, with a condition on the kms:ViaService key for the logs service.
- **C.** Add a key policy statement that allows the execution roles of the applications to use the key, with a condition on the kms:EncryptionContext:aws:logs:arn key.
- **D.** Add a key policy statement that allows the Regional CloudWatch Logs service principal to use the key, with a condition on the kms:EncryptionContext:aws:logs:arn key.

## S2-059 (Dominio 5, task 5.3)

A team changed an AWS CodeBuild project to run in a VPC so that integration tests can reach a private Amazon RDS database. The project uses two public subnets whose route table sends 0.0.0.0/0 to an internet gateway. The builds can now reach the database, but the npm install command times out when it contacts the public npm registry. The security group of the project allows all outbound traffic. What should the team do to fix the builds?

- **A.** Configure the project to use private subnets whose route table sends 0.0.0.0/0 to a NAT gateway in a public subnet.
- **B.** Configure the security group of the project to allow inbound traffic on port 443 from the npm registry address ranges.
- **C.** Configure the project to keep the public subnets, and increase the build timeout and the queued timeout of the project.
- **D.** Configure the project to keep the public subnets, and associate an Elastic IP address with each CodeBuild network interface.

## S2-060 (Dominio 1, task 1.3)

A company with 60 AWS accounts in AWS Organizations wants to standardize its npm dependencies on AWS CodeArtifact. All public packages must enter the company through one controlled location. Package assets must be stored only once, and every team needs its own repository for internal packages. New accounts must receive access without policy changes. Which combination of steps meets these requirements? (Choose two.)

- **A.** Create one CodeArtifact domain in a shared account, attach a domain policy that uses aws:PrincipalOrgID to allow access, and create all team repositories in that domain.
- **B.** Create one repository that has the external connection to the public npm registry, and configure that repository as an upstream of every team repository.
- **C.** Share the CodeArtifact domain with the organization by using AWS Resource Access Manager, and let each account accept the resource share when it is created.
- **D.** Add an external connection to the public npm registry to every team repository, and use package groups to record which team requested each package.
- **E.** Create a CodeArtifact domain in each account, and add the shared account's repository as an upstream of the repositories in every other domain.

## S2-061 (Dominio 6, task 6.3)

A company must keep an audit trail of API activity in all accounts and all Regions of its organization for 7 years. Auditors require proof that log files were not changed after delivery. No one, including the root user of the log archive account, may delete the files during the retention period. The security team must be notified within minutes when a root user signs in to any account. Which combination of steps meets these requirements? (Choose three.)

- **A.** Create a single-Region trail in each account with StackSets, and turn on SSE-KMS encryption with a customer managed key for each of the trails.
- **B.** Deliver the trail to an S3 bucket in the log archive account that has S3 Object Lock in compliance mode with a retention period of 7 years.
- **C.** Send the trail to CloudWatch Logs, and create a metric filter and an alarm for root user sign-in events that publishes to an SNS topic.
- **D.** Schedule an Amazon Athena query each night that searches the trail for root user sign-in events, and send the results to the security team by email.
- **E.** Deliver the trail to an S3 bucket in the log archive account that has S3 Object Lock in governance mode, and grant only the root user permission to bypass it.
- **F.** Create a multi-Region organization trail in AWS CloudTrail, and turn on log file integrity validation for the trail.

## S2-062 (Dominio 3, task 3.1)

A bank runs an Amazon Aurora PostgreSQL global database with a primary cluster in us-east-1 and a secondary cluster in us-west-2. A regulator requires the bank to operate from the other Region for one month each quarter. The planned move must not lose any data, must keep the replication topology, and must not require changes to the database endpoint in the application configuration. Networking between the Regions is in place. What should the DevOps engineer do?

- **A.** Configure the application to use the cluster writer endpoint, and add a cross-Region reader that the Aurora failover priority can promote.
- **B.** Configure the application to use an Amazon Route 53 record, and detach the secondary cluster from the global database to promote it.
- **C.** Configure the application to use the global writer endpoint, and perform a switchover of the global database to the secondary cluster.
- **D.** Configure the application to use the global writer endpoint, and perform a managed failover of the global database that allows data loss.

## S2-063 (Dominio 5, task 5.3)

A parent CloudFormation stack named app contains a nested stack with the logical ID Network. An update of the parent stack failed. During the rollback, CloudFormation could not restore a security group with the logical ID WebSg in the nested stack, because an engineer had deleted it manually. The parent stack is now in the UPDATE_ROLLBACK_FAILED state. The stack also contains a production database that must not be affected. How should the DevOps engineer return the stack to a usable state?

- **A.** Run continue-update-rollback on the nested stack, specify WebSg as a resource to skip, and then run an update on the parent stack.
- **B.** Run update-stack on the parent stack with a template that no longer contains the WebSg resource, and then add the security group again.
- **C.** Run delete-stack on the parent stack with the database specified in the retain-resources option, and then create the stack again.
- **D.** Run continue-update-rollback on the parent stack, skip the Network.WebSg resource, and then correct the drift of the security group.

## S2-064 (Dominio 4, task 4.2)

A company runs 12 Amazon EKS clusters with a self-managed Prometheus server in each cluster. The servers run out of memory frequently and lose data when their pods restart. The company wants to keep its PromQL dashboards, its Prometheus alerting rules, and its Alertmanager routing files. It wants to stop operating Prometheus servers and agents, and alerts must go to Amazon SNS. Which solution meets these requirements?

- **A.** Use Amazon Managed Service for Prometheus with AWS managed collectors for the clusters, load the current rules and alert manager files, and visualize with Amazon Managed Grafana.
- **B.** Use Fluent Bit to send the metrics endpoints of the pods to Amazon OpenSearch Service, convert the rules into OpenSearch monitors, and visualize with OpenSearch Dashboards.
- **C.** Use CloudWatch Container Insights with the CloudWatch agent for the clusters, convert the rules into CloudWatch alarms that publish to Amazon SNS, and visualize with CloudWatch dashboards.
- **D.** Use the Prometheus Operator with Amazon EBS persistent volumes and two replicas in each cluster, keep the current rules and alert manager files, and visualize with Amazon Managed Grafana.

## S2-065 (Dominio 3, task 3.3)

An application spans a networking account, an application account, and a database account. It uses Amazon EC2 Auto Scaling groups, Amazon ECS tasks, and Amazon Aurora DB clusters. The company wants to prove each quarter that the application tolerates the loss of one Availability Zone. The test must affect resources in all three accounts at the same time and must stop automatically if customer-facing errors exceed a threshold. Which solution meets these requirements with the LEAST custom work?

- **A.** Run an AWS FIS experiment in the database account that uses the aws:rds:failover-db-cluster action, with a stop condition based on a CloudWatch alarm for database connections.
- **B.** Run an ARC zonal shift for the load balancers of the application in the affected Availability Zone, and cancel the shift with a Lambda function that a CloudWatch alarm invokes.
- **C.** Run an AWS FIS multi-account experiment from the AZ Availability: Power Interruption scenario, with target account roles and a cross-account CloudWatch alarm as stop condition.
- **D.** Run a Systems Manager Automation runbook in each account that stops instances by Availability Zone and fails over the databases, and add an approval step before each action.

## S2-066 (Dominio 2, task 2.1)

An e-commerce company runs services on AWS Lambda and Amazon ECS. Product managers must be able to turn features on or off without a code deployment. A change must reach targets gradually over 20 minutes, must be checked for valid syntax before it is released, and must revert automatically if a CloudWatch alarm for checkout errors goes into the ALARM state. Which solution meets these requirements with the LEAST development effort?

- **A.** Store the flags in Systems Manager Parameter Store with a parameter label for each release, and use a scheduled Lambda function to move the label and check the state of the alarm.
- **B.** Store the flags in an Amazon DynamoDB global table, and use DynamoDB Streams to invoke a Lambda function that notifies the services and restores old items after an alarm.
- **C.** Use AWS AppConfig feature flags with a linear deployment strategy and a bake time, associate the alarm with the AppConfig environment, and read the flags through the AppConfig Agent.
- **D.** Store the flags in Lambda environment variables and in ECS task definitions, and use CodeDeploy canary deployments with the alarm to release every change to the flags.

## S2-067 (Dominio 3, task 3.3)

A trading application runs in an active-passive configuration in two Regions, and Amazon Route 53 failover records direct the clients. Operators must start a failover manually from a runbook. The failover must not depend on the availability of any AWS control plane, and a safeguard must prevent both Regions from being turned off by mistake. Which solution meets these requirements?

- **A.** Associate the records with ARC routing control health checks, define a safety rule, and have the runbook change their state through the Regional cluster endpoints.
- **B.** Replace the records with an AWS Global Accelerator accelerator, define two endpoint groups, and have the runbook change the traffic dials through the Global Accelerator API.
- **C.** Associate the records with standard endpoint health checks, define a calculated health check, and have the runbook invert the primary health check through the Route 53 API.
- **D.** Replace the failover records with weighted records, define an IAM policy that limits the weights, and have the runbook change the weights through the Route 53 API.

## S2-068 (Dominio 1, task 1.4)

An Amazon ECS service uses AWS CodeDeploy blue/green deployments with the CodeDeployDefault.ECSAllAtOnce configuration behind an Application Load Balancer. After a recent release, CodeDeploy reported a successful deployment, but the new tasks failed the load balancer health checks after the traffic had shifted, and the application was down until an engineer intervened. Which combination of changes will reduce the impact of a similar release and restore the previous version automatically? (Choose two.)

- **A.** Enable the Amazon ECS deployment circuit breaker with the rollback option on the service so that failed deployments return to the last completed deployment.
- **B.** Increase the minimum healthy percent of the service to 100 so that the scheduler keeps the original tasks running until the new tasks are healthy.
- **C.** Associate a CloudWatch alarm on unhealthy hosts and HTTP 5xx errors with the deployment group, and enable automatic rollback when the alarm threshold is met.
- **D.** Increase the health check grace period of the service so that the replacement tasks have more time to start before the load balancer evaluates them.
- **E.** Change the deployment configuration to a canary or linear configuration so that health checks run on the replacement task set before production traffic shifts to it.

## S2-069 (Dominio 2, task 2.2)

A central platform team publishes approved Amazon RDS and Amazon ECS templates as AWS Service Catalog products. Developers in 70 member accounts must launch the products in their own accounts. Developers must not have direct permissions to create the underlying resources. The platform team wants to maintain a single copy of the portfolio. Which combination of steps meets these requirements? (Choose two.)

- **A.** Share the portfolio with the organization or the relevant OUs, and turn on principal name sharing for the IAM role name that developers use in each account.
- **B.** Add a launch constraint that specifies the full ARN of a launch role in the platform account, and allow the member accounts to assume that role.
- **C.** Copy the portfolio and its products to each member account with a StackSet, and associate the developer role in each account with the local portfolio.
- **D.** Add a launch constraint that specifies a launch role by local role name, and deploy a role with that name to the platform account and all member accounts.
- **E.** Add a template constraint that limits the allowed parameter values, and attach the PowerUserAccess managed policy to the developer role in each account.

## S2-070 (Dominio 6, task 6.3)

Development teams submit IAM policies as part of CloudFormation templates through a CI/CD pipeline. The security team maintains a reference policy that describes the maximum access that is acceptable. The pipeline must fail before deployment if a policy in a template grants any access that goes beyond the reference policy. The team does not want to write its own policy analysis logic. Which solution meets these requirements?

- **A.** Add an IAM Access Analyzer unused access analyzer for the organization, and fail the build when the analyzer has an active finding for the roles in the template.
- **B.** Add a build step that runs the IAM Access Analyzer CheckNoNewAccess custom policy check against the reference policy, and fail the build when the check does not pass.
- **C.** Add a build step that calls the IAM SimulateCustomPolicy operation with a list of sensitive actions, and fail the build when any action in the list is allowed.
- **D.** Add a build step that runs the IAM Access Analyzer ValidatePolicy check on each policy, and fail the build when the check returns an error or a security warning.

## S2-071 (Dominio 2, task 2.1)

A company acquired a business whose production environment was built by hand in the AWS Management Console. The environment has about 250 resources in one Region, including load balancers, queues, tables, and IAM roles, and there is no documentation of their settings. The DevOps team must bring the resources under AWS CloudFormation management without re-creating them, and wants to avoid describing each property by hand. Which solution meets these requirements with the LEAST effort?

- **A.** Scan the Region with the CloudFormation IaC generator, create a template from the selected resources, and import them into a stack.
- **B.** Record the resources with AWS Config, export a configuration snapshot, and pass the snapshot file to CloudFormation as the template of a new stack.
- **C.** Write an AWS CDK app that references each resource with its fromLookup or fromArn method, and deploy the app to create the stack for the environment.
- **D.** Create a stack with an empty template, run drift detection on it so that CloudFormation finds the resources, and accept the detected changes.

## S2-072 (Dominio 6, task 6.2)

Teams in 60 accounts run internal Application Load Balancers that serve names in a private DNS domain. Laptops and servers already trust the root certificate authority (CA) that the company operates on premises. The load balancers need TLS certificates that chain to that root and renew automatically. The security team wants to operate one issuing CA for all accounts. Which solution meets these requirements?

- **A.** Create a subordinate CA in AWS Private CA that the corporate root signs, share it through AWS RAM, and let the teams request certificates from it in ACM.
- **B.** Request public certificates in ACM for the internal names in every account, and place the DNS validation records in the Route 53 private hosted zones.
- **C.** Issue the certificates from the on-premises CA, import them into ACM in every account, and rely on ACM managed renewal to replace them before they expire.
- **D.** Create a separate root CA in AWS Private CA in every account, distribute the 60 root certificates to all clients, and let the teams request certificates in ACM.

## S2-073 (Dominio 4, task 4.1)

A security team must receive all Amazon CloudWatch Logs events from 200 accounts and three Regions in near real time. An Amazon Kinesis data stream in us-east-1 in a central logging account feeds the security analysis tool. New log groups must be included without extra work, and only accounts in the organization can send data. Which combination of steps meets these requirements? (Choose two.)

- **A.** In the logging account, create a CloudWatch Logs destination in each of the three Regions that points to the stream, with an access policy that uses aws:PrincipalOrgID.
- **B.** In each source account and Region, deploy an account-level subscription filter policy that references the destination in the same Region.
- **C.** In each source account and Region, schedule an hourly export task that writes the log groups to an S3 bucket in the central logging account.
- **D.** In each source account and Region, create a subscription filter for every log group that references the ARN of the central data stream directly.
- **E.** In the logging account, create one CloudWatch Logs destination in us-east-1 that points to the stream, with an access policy that lists the 200 account IDs.

## S2-074 (Dominio 5, task 5.1)

An AWS Lambda function processes messages from an Amazon SQS standard queue in batches of 10 and writes each message to a payment provider. When one message in a batch is malformed, the function raises an exception and all 10 messages are processed again, which causes duplicate calls to the provider. Malformed messages must be isolated for analysis, and the current throughput must be kept. Which solution meets these requirements?

- **A.** Increase the visibility timeout of the queue to six times the function timeout, keep raising an exception for each failed message, and configure a dead-letter queue on the Lambda function.
- **B.** Turn on ReportBatchItemFailures for the event source mapping, return the IDs of the failed messages, and configure a redrive policy with a dead-letter queue on the source queue.
- **C.** Turn on ReportBatchItemFailures for the event source mapping, keep raising an exception for each failed message, and configure an on-failure destination on the Lambda function.
- **D.** Set the batch size of the event source mapping to 1, keep raising an exception for each failed message, and configure a redrive policy with a dead-letter queue on the source queue.

## S2-075 (Dominio 6, task 6.2)

An organization keeps its data processing accounts in one OU. Nothing in these accounts may be reachable from the internet, but the workloads must keep outbound access through their NAT gateways. Many VPCs already have internet gateways and public subnets, and teams create new VPCs often. Account administrators must not be able to weaken the control, whatever they configure in route tables or security groups. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Attach an EC2 declarative policy to the OU that sets VPC Block Public Access to block ingress and does not allow exclusions.
- **B.** Attach an SCP to the OU that denies the ec2:CreateInternetGateway and ec2:AttachInternetGateway actions to all principals.
- **C.** Apply a Firewall Manager security group policy to the OU that audits and removes inbound rules that allow 0.0.0.0/0.
- **D.** Deploy a StackSet to the OU that adds a network ACL to every public subnet and denies all inbound traffic from the internet.
