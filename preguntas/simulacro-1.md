# simulacro-1

Respuestas en `simulacro-1-respuestas.md`.

## S1-001 (Dominio 2, task 2.3)

A company automates the setup of new customer environments. The process calls several AWS APIs, then waits for an external vendor to provision a network circuit, which can take up to 3 days, and finally runs validation steps. Each step needs its own retry behavior, and operators must be able to see where a process stopped. Which solution meets these requirements?

- **A.** Create a Step Functions Express workflow with Retry and Catch fields, and pause at the vendor step with a Wait state of 3 days.
- **B.** Create a Lambda function that runs all of the steps, and call the vendor API in a loop until the network circuit becomes available.
- **C.** Create an Amazon SQS queue between the steps, and use a message delay to resume the process when the vendor has finished.
- **D.** Create a Step Functions Standard workflow with Retry and Catch fields, and pause at the vendor step with waitForTaskToken.

## S1-002 (Dominio 5, task 5.1)

A company wants to collect operational events from 30 member accounts on a custom Amazon EventBridge event bus in an operations account. Rules on that bus invoke targets that are occasionally unavailable. The company must allow any account in the organization to send events, retain events that could not be delivered, and be able to process past events again after fixing a bug. Which combination of steps meets these requirements? (Choose three.)

- **A.** Attach a resource policy to the central event bus that allows events:PutEvents with a condition on aws:PrincipalOrgID.
- **B.** Attach an SCP to the organization root that allows events:PutEvents on the ARN of the central event bus.
- **C.** Create a CloudTrail trail with data events and use Athena to send the events again.
- **D.** Configure an Amazon SQS standard queue as the dead-letter queue of each rule target.
- **E.** Configure an Amazon SQS FIFO queue as the dead-letter queue of each rule target.
- **F.** Create an archive on the central event bus and use a replay to send the events again.

## S1-003 (Dominio 6, task 6.3)

A company must detect software vulnerabilities on all Amazon EC2 instances in its organization. Most instances are managed by AWS Systems Manager, but some vendor appliances have no SSM Agent and the vendor does not allow agents to be installed. All of the instances use EBS volumes with supported file systems. Findings must be available in one security account. Which solution meets these requirements?

- **A.** Designate the security account as the Amazon Inspector delegated administrator, enable EC2 scanning for the organization, and select agent-based scan mode.
- **B.** Designate the security account as the Amazon GuardDuty delegated administrator, and enable Malware Protection for EC2 for all of the accounts.
- **C.** Designate the security account as the Systems Manager delegated administrator, and run a Patch Manager Scan operation on all of the instances.
- **D.** Designate the security account as the Amazon Inspector delegated administrator, enable EC2 scanning for the organization, and select hybrid scan mode.

## S1-004 (Dominio 2, task 2.2)

A company uses AWS Control Tower and manages all infrastructure with Terraform. The platform team wants new accounts to be requested through a commit to a Git repository, enrolled in Control Tower, and customized with Terraform modules, both globally and per account. Which solution meets these requirements with the LEAST custom development?

- **A.** Use the Account Factory form in the console to create the accounts and start a CodeBuild project that applies the modules in each account.
- **B.** Use the aws_organizations_account Terraform resource in a CodePipeline pipeline and apply the modules in a second pipeline stage.
- **C.** Deploy AWS Control Tower Account Factory for Terraform (AFT) and manage the account requests and customizations in its repositories.
- **D.** Deploy Customizations for AWS Control Tower (CfCT) and convert the Terraform modules to CloudFormation templates in its manifest.

## S1-005 (Dominio 6, task 6.1)

A SaaS company runs export jobs that read objects from one Amazon S3 bucket, where each tenant has its own prefix. A scheduler assumes a single IAM role that can read the whole bucket and hands the temporary credentials to the job. A code review found that a bug in a job could read the data of another tenant. New tenants sign up every hour, and the company does not want to create or change IAM resources for each tenant. How should a DevOps engineer limit each job to the data of its own tenant?

- **A.** Attach a permissions boundary to the role that lists the prefixes of all active tenants, and update it from the sign-up workflow.
- **B.** Set the tenant ID as the role session name in the AssumeRole call, and enable AWS CloudTrail data events for the bucket.
- **C.** Have the scheduler pass an inline session policy that allows only the tenant's prefix when it calls AssumeRole for each job.
- **D.** Remove the S3 permissions from the role, and have the scheduler pass a session policy that grants access to the tenant's prefix.

## S1-006 (Dominio 4, task 4.3)

An Auto Scaling group behind an Application Load Balancer uses ELB health checks. After a new release, the application needs 6 minutes to start. The group now launches instances and terminates them a few minutes later in a continuous loop. The health check grace period is 60 seconds. The company must still replace instances when the application stops responding. What should a DevOps engineer do?

- **A.** Suspend the Terminate and ReplaceUnhealthy processes of the Auto Scaling group.
- **B.** Change the health check type of the Auto Scaling group from ELB to EC2.
- **C.** Decrease the healthy threshold count and the interval of the target group checks.
- **D.** Set a health check grace period that exceeds the application startup time.

## S1-007 (Dominio 6, task 6.3)

A developer accidentally committed an IAM user access key to a public repository, and the company noticed it only the next day. The company wants to react automatically as soon as AWS detects a publicly exposed key: deactivate the key, collect the recent API activity of the user, and notify the security team. Which solution meets these requirements?

- **A.** Create an EventBridge rule for the AWS Health event AWS_RISK_CREDENTIALS_EXPOSED that starts a Step Functions workflow for the three actions.
- **B.** Create a scheduled Lambda function that downloads the IAM credential report every hour and starts a Step Functions workflow for the three actions.
- **C.** Create an IAM Access Analyzer unused access analyzer with an EventBridge rule that starts a Step Functions workflow for the three actions.
- **D.** Create an AWS Config rule for access-keys-rotated with automatic remediation that starts a Step Functions workflow for the three actions.

## S1-008 (Dominio 6, task 6.2)

A company serves a web application through an Amazon CloudFront distribution that has an AWS WAF web ACL. The origin is an internet-facing Application Load Balancer (ALB). Logs show that attackers send requests directly to the DNS name of the ALB, and some requests arrive through CloudFront distributions that belong to other AWS accounts. The company wants its own distribution to be the only entry point to the application, no public exposure of the origin, and no secret values to store or rotate. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Restrict the security group of the ALB to the AWS managed prefix list for CloudFront, and keep the ALB as an internet-facing origin of the distribution.
- **B.** Configure CloudFront to add a custom header with a random value to origin requests, and create an ALB listener rule that forwards only requests with that value.
- **C.** Move the application to an internal ALB in private subnets, configure it as a CloudFront VPC origin, and remove the internet-facing ALB.
- **D.** Create an origin access control (OAC) for the ALB origin, and associate a second AWS WAF web ACL with the ALB that has the same rules as the distribution.

## S1-009 (Dominio 1, task 1.1)

An AWS CodeBuild action in an AWS CodePipeline pipeline calculates a release number during the build phase and stores it in the shell variable RELEASE. The next stage has a manual approval action whose message must show the release number, followed by a CloudFormation action that must receive the same number as a stack parameter. The team wants to use native pipeline features and does not want to store the number outside the pipeline. What should a DevOps engineer do?

- **A.** Declare a pipeline-level variable named RELEASE with a default value, overwrite it in the build commands, and reference #{variables.RELEASE} in both actions.
- **B.** Write RELEASE to a JSON file in the build output artifact, and read the file with Fn::GetParam in the approval message and in the parameter overrides.
- **C.** List RELEASE under exported-variables in the buildspec, assign a namespace to the build action, and reference the variable in both later actions.
- **D.** Add RELEASE to the environment variables of the CodeBuild project, and reference #{codepipeline.RELEASE} in the approval and CloudFormation actions.

## S1-010 (Dominio 5, task 5.3)

A company launches an Amazon ECS service on AWS Fargate (platform version 1.4.0) in private subnets of a VPC without internet access. The tasks use an image from Amazon ECR, the awslogs log driver, and a database password referenced from AWS Secrets Manager in the task definition. All tasks stop with the error "ResourceInitializationError: unable to pull secrets or registry auth". Which combination of steps should a DevOps engineer take? (Choose three.)

- **A.** Enable the assignment of a public IP address in the network configuration of the service.
- **B.** Create interface endpoints for Secrets Manager and CloudWatch Logs, and allow port 443 from the tasks to the endpoints.
- **C.** Verify that the task role allows secretsmanager:GetSecretValue on the secret and ecr:GetAuthorizationToken.
- **D.** Create interface endpoints for ecs-agent, ecs-telemetry, and ecs in the private subnets.
- **E.** Verify that the task execution role allows access to the image, the log group, and the secret.
- **F.** Create interface endpoints for ecr.api and ecr.dkr and an S3 gateway endpoint for the private subnets.

## S1-011 (Dominio 5, task 5.2)

A company requires versioning on all Amazon S3 buckets in an account. Buckets are created by different tools, and some users disable versioning later. The company wants existing and future buckets to be evaluated whenever their configuration changes, and noncompliant buckets to be corrected automatically without custom code. Which solution meets these requirements?

- **A.** Enable the s3-bucket-versioning-enabled AWS Config managed rule with automatic remediation that runs a Systems Manager Automation runbook.
- **B.** Create an EventBridge rule for the CreateBucket API call that invokes a Lambda function to enable versioning on the new bucket immediately after its creation.
- **C.** Create an SCP that denies s3:PutBucketVersioning to all principals and attach the policy to the organizational unit of the account.
- **D.** Create a State Manager association that runs an Automation runbook to enable versioning on a fixed list of buckets every 30 days.

## S1-012 (Dominio 1, task 1.3)

A company stores release images in an Amazon ECR private repository. An audit produced three requirements: a pushed release tag must never point to different content, untagged images older than 14 days must be removed automatically, and all images must be available in a separate disaster recovery account in another Region. Which combination of steps meets these requirements? (Choose three.)

- **A.** Create a pull through cache rule in the disaster recovery account that imports all of the images on a daily schedule.
- **B.** Attach an IAM policy that denies ecr:PutImage to all principals after the first release has been pushed.
- **C.** Add a repository lifecycle policy that expires untagged images based on the days since they were pushed.
- **D.** Turn on image tag immutability for the repository.
- **E.** Add an S3 Lifecycle rule to the bucket that stores the image layers and expire the objects after 14 days.
- **F.** Create a replication rule in the source registry and a registry permissions policy in the disaster recovery account that allows the replication.

## S1-013 (Dominio 3, task 3.3)

An internal application runs on one primary and one standby Amazon EC2 instance in different Availability Zones. Clients find the application through a record in an Amazon Route 53 private hosted zone. Both instances have only private IP addresses and no load balancer. The company wants DNS to direct clients to the standby instance automatically when the primary instance fails. Which solution meets these requirements?

- **A.** Create a multivalue answer record for both private IP addresses, and let the clients retry with the other address when one of them fails.
- **B.** Create a latency record for each private IP address, and reduce the TTL of both records so that clients resolve the name more frequently.
- **C.** Create failover records, and associate the primary record with a health check based on a CloudWatch alarm for the primary instance.
- **D.** Create failover records, and associate the primary record with an HTTP health check that targets the private IP address of the instance.

## S1-014 (Dominio 3, task 3.2)

A trading application runs on Windows EC2 instances in an Auto Scaling group. A new instance needs 12 minutes to install and warm up the software before it can serve requests. Market news causes sudden, unpredictable traffic spikes that must be absorbed within 2 minutes. The company does not want to pay for idle running instances. Which solution meets these requirements?

- **A.** Replace the scaling policy with step scaling and set the instance warmup and the cooldown to 0 seconds.
- **B.** Enable predictive scaling in forecast and scale mode with a scheduling buffer time of 12 minutes so that instances are ready before the spikes.
- **C.** Add a warm pool with instances in the Stopped state and a launch lifecycle hook that completes after the initialization finishes.
- **D.** Increase the minimum capacity of the group to the peak level and use a schedule to reduce it on weekends.

## S1-015 (Dominio 4, task 4.3)

An online travel agency sells through a web application behind an Application Load Balancer. Last night a third-party script broke the date picker, so no customer could complete a booking. Every server response was still HTTP 200, all targets stayed healthy, and the problem was discovered only when traffic returned in the morning. The company wants to detect a broken booking flow within minutes at any hour, even when there are no visitors, and to notify the on-call team automatically. Which solution meets these requirements?

- **A.** Change the health check path of the target group to the booking page, and create a CloudWatch alarm on the UnHealthyHostCount metric.
- **B.** Create a CloudWatch Synthetics canary that runs the booking flow in a headless browser, and create an alarm on its success metric.
- **C.** Add the CloudWatch RUM web client to the booking pages, and create a CloudWatch alarm on the number of JavaScript errors of the sessions.
- **D.** Create a CloudWatch anomaly detection alarm on the HTTPCode_Target_5XX_Count metric of the load balancer with a period of one minute.

## S1-016 (Dominio 1, task 1.3)

A company publishes internal npm packages to an AWS CodeArtifact repository. The same repository has an upstream with an external connection to the public npm registry, which developers need for open source packages. The security team is concerned that an attacker could publish a public package with the name of an internal package and a higher version number. Which solution prevents this attack with the LEAST impact on developers?

- **A.** Configure package origin controls on the internal packages to allow direct publishing and block upstream versions.
- **B.** Add a repository policy that denies codeartifact:PublishPackageVersion to all principals except the role of the build pipeline.
- **C.** Require all projects to commit lock files and configure CodeBuild to fail when a dependency version differs from the lock file.
- **D.** Remove the external connection from the upstream repository and require developers to import each open source package manually.

## S1-017 (Dominio 1, task 1.3)

A company builds container images for AWS Lambda functions and stores them in Amazon ECR in a shared services account. A deployment role in a workload account (111122223333) has full ECR and Lambda permissions in its identity-based policy. When the role creates a function from the shared image in the same Region, the call fails because Lambda cannot access the image. What should a DevOps engineer do?

- **A.** Add ecr:BatchGetImage and ecr:GetDownloadUrlForLayer for the shared repository to the execution role of the new Lambda function, and create the function again.
- **B.** Add statements to the ECR repository policy that allow the workload account and the Lambda service principal, scoped by aws:sourceArn, to pull the image.
- **C.** Add an ECR interface VPC endpoint to the workload account and attach the new Lambda function to the subnets of the endpoint.
- **D.** Add a trust policy statement to the ECR service-linked role of the shared account that allows the workload account to assume the role.

## S1-018 (Dominio 2, task 2.2)

A company attaches an SCP to its workload OU. The SCP denies all actions when aws:RequestedRegion is not eu-west-1 or eu-central-1. After the change, administrators in the workload accounts can no longer manage IAM roles or Amazon Route 53 hosted zones. The company still wants to prevent the use of regional services outside the two approved Regions. What should a DevOps engineer do?

- **A.** Replace the SCP with a permissions boundary that has the same statement and attach it to the administrator roles.
- **B.** Add a second SCP that allows iam:* and route53:* on all resources, and attach it to the same workload OU.
- **C.** Change the statement to use NotAction with the list of global services, and keep the Region condition.
- **D.** Add us-east-1 to the list of approved Regions in the aws:RequestedRegion condition of the statement.

## S1-019 (Dominio 4, task 4.1)

A company wants to send the CloudWatch metrics of the AWS/EC2, AWS/ECS, and AWS/RDS namespaces to a third-party observability provider that is a supported Amazon Data Firehose destination. The provider must receive the data with a delay of only a few minutes. The current solution, a Lambda function that calls GetMetricData, is throttled as the number of resources grows. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create an SQS queue and more Lambda functions so that the GetMetricData calls are distributed over time and across the namespaces.
- **B.** Create an EventBridge rule that matches metric updates in the three namespaces and sends them to an API destination of the provider.
- **C.** Create a CloudWatch metric stream with include filters for the three namespaces that delivers to a Firehose stream for the provider.
- **D.** Create a CloudWatch Logs subscription filter for the three namespaces that delivers to a Firehose stream for the provider.

## S1-020 (Dominio 6, task 6.2)

A company connects 20 VPCs with an AWS Transit Gateway. All outbound internet traffic must be inspected centrally with Suricata-compatible intrusion prevention rules and allowed only to an approved list of domains. During a proof of concept with AWS Network Firewall endpoints in two Availability Zones of an inspection VPC, some connections between VPCs are dropped intermittently. Which solution meets the requirements and fixes the drops?

- **A.** Keep the central inspection VPC with stateful rule groups, and enable appliance mode on its transit gateway attachment.
- **B.** Replace the firewall with AWS WAF web ACLs on each NAT gateway, and block the domains that are not on the approved list.
- **C.** Keep the central inspection VPC with stateless rule groups, and enable DNS support on its transit gateway attachment.
- **D.** Replace the firewall with a network ACL in each VPC, and allow outbound traffic only to the IP addresses of the approved domains.

## S1-021 (Dominio 2, task 2.1)

A production CloudFormation stack contains an Amazon RDS DB instance. A recent property change replaced the DB instance and data was lost. The company defines three requirements: reviewers must see whether an update replaces a resource before it runs, updates that would replace or delete the DB instance must be rejected by default, and a snapshot must exist if the resource is ever deleted or replaced. Which combination of steps meets these requirements? (Choose three.)

- **A.** Enable termination protection on the stack and grant permission to disable it only to administrators.
- **B.** Apply a stack policy that denies Update:Replace and Update:Delete on the logical ID of the DB instance.
- **C.** Run each stack update with the --disable-rollback option so that failed updates preserve the resources.
- **D.** Set the DeletionPolicy and UpdateReplacePolicy attributes of the DB instance to Snapshot.
- **E.** Run drift detection on the stack before each update and stop the pipeline when drift is reported.
- **F.** Create a change set in the pipeline and require a manual approval before the change set is executed.

## S1-022 (Dominio 6, task 6.2)

A company in AWS Organizations must protect every Application Load Balancer in all accounts with the same AWS WAF rules. New load balancers must be protected automatically, and account administrators must not be able to leave a load balancer without the rules. The security team will manage the rules from a dedicated account. Which combination of steps meets these requirements? (Choose three.)

- **A.** Create a CloudFormation template with a web ACL and require the teams to associate it with every load balancer they create.
- **B.** Create a Firewall Manager policy for AWS WAF that covers Application Load Balancers and has automatic remediation enabled.
- **C.** Create a Shield Advanced subscription in the dedicated account and enable proactive engagement for all of the load balancers.
- **D.** Create a web ACL in the dedicated account and share it with all of the accounts by using AWS Resource Access Manager.
- **E.** Enable AWS Config with recording of the relevant resource types in every account and Region in scope.
- **F.** Enable all features in the organization and designate the dedicated account as the AWS Firewall Manager administrator.

## S1-023 (Dominio 1, task 1.4)

A company runs a payment portal on a load-balanced AWS Elastic Beanstalk environment. During deployments, the portal must keep its full capacity, the new version must run only on newly launched instances, and a failed deployment must leave the original instances unchanged. The company cannot rely on DNS changes because some clients cache records for hours. Which deployment approach meets these requirements?

- **A.** Set the deployment policy to Rolling with additional batch.
- **B.** Set the deployment policy of the environment to Immutable.
- **C.** Set the deployment policy to Rolling with a batch size of 25 percent.
- **D.** Clone the environment, deploy to the clone, and swap the environment URLs.

## S1-024 (Dominio 5, task 5.1)

A company has 120 accounts in AWS Organizations and an Enterprise Support plan. Teams missed several scheduled maintenance notices because each account displays its own events in the AWS Health Dashboard. The operations team wants to receive the AWS Health events of all accounts in one operations account and create tickets automatically. The team must not use the management account for daily work. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Enable AWS Health organizational view, register the operations account as a delegated administrator, and create an EventBridge rule in that account.
- **B.** Deploy an EventBridge rule for Health events in every account and Region with StackSets, and forward the events to an event bus in the operations account.
- **C.** Create a Lambda function in the operations account that assumes a role in every account each hour and calls the DescribeEvents operation of the AWS Health API.
- **D.** Enable AWS Trusted Advisor organizational view, and create an EventBridge rule in the operations account that matches changes in the service limit checks.

## S1-025 (Dominio 2, task 2.1)

Teams in 45 accounts deploy CloudFormation stacks from the console, the AWS CLI, and the AWS CDK. The security team wrote AWS CloudFormation Guard rules for the required encryption, logging, and deletion protection properties. Stack operations that create noncompliant resources must be stopped before the resources are provisioned, regardless of the deployment method. Which solution meets these requirements?

- **A.** Create AWS Config rules for the required properties with a conformance pack, and enable automatic remediation in every account.
- **B.** Activate a CloudFormation Guard Hook in FAIL mode in every account with StackSets, and load the rules from Amazon S3.
- **C.** Attach an SCP to the organization root that denies the create API calls of each service when the calling template lacks the properties.
- **D.** Add a cfn-guard validate step to a shared CodeBuild buildspec and require every team to include it in the deployment pipeline.

## S1-026 (Dominio 1, task 1.2)

A team hosts its code in GitHub and merges to the main branch several times a day. Broken code is often discovered only after the merge, when the release pipeline runs. The team wants unit tests and static analysis to run for every proposed change to main, and wants GitHub to block the merge if they fail. No deployment should occur at this point. Which solution meets these requirements?

- **A.** Create a CodeBuild project with a webhook filter for PUSH events with HEAD_REF main, report the build status, and make the result a required check in GitHub.
- **B.** Add a test stage at the start of the release pipeline and configure automatic stage rollback so that main returns to the previous commit when the tests fail.
- **C.** Create a CodeBuild project with a webhook filter for pull request events with BASE_REF main, report the build status, and make it a required check in GitHub.
- **D.** Create an EventBridge Scheduler schedule that starts a CodeBuild build of every open branch each night and sends the failed reports to an Amazon SNS topic.

## S1-027 (Dominio 5, task 5.3)

In an Amazon EKS cluster, new pods remain in the ContainerCreating state with the message "failed to assign an IP address to container". The node subnets have fewer than 10 free IP addresses, and the 10.0.0.0/16 range cannot be extended with more corporate addresses. The nodes have enough CPU and memory. The cluster must continue to use the Amazon VPC CNI plugin. Which solution resolves the problem?

- **A.** Add a secondary 100.64.0.0/16 CIDR to the VPC, create pod subnets, configure custom networking with ENIConfig resources, and replace the nodes.
- **B.** Set ENABLE_PREFIX_DELEGATION to true on the aws-node DaemonSet, increase the maximum number of pods, and replace the nodes in the current subnets.
- **C.** Configure Karpenter to launch additional nodes in the current subnets whenever pods remain unscheduled for more than 1 minute.
- **D.** Replace the nodes with larger instance types that support more network interfaces and more secondary IP addresses in the current subnets.

## S1-028 (Dominio 3, task 3.2)

An AWS Lambda function processes messages from an Amazon SQS standard queue and writes to an Amazon RDS database that supports about 40 concurrent writers. To protect the database, a developer set the reserved concurrency of the function to 40. During traffic peaks, the function is throttled and valid messages are moved to the dead-letter queue. How should a DevOps engineer prevent this problem while still protecting the database?

- **A.** Set the maximum concurrency of the SQS event source mapping to 40, within the reserved concurrency.
- **B.** Set the provisioned concurrency of the function to 40 and remove the reserved concurrency setting.
- **C.** Set the batch size of the SQS event source mapping to 1 and reduce the visibility timeout of the queue.
- **D.** Set the maxReceiveCount of the queue redrive policy to 1 and process the dead-letter queue every hour.

## S1-029 (Dominio 1, task 1.3)

A company needs a hardened Linux AMI that is rebuilt every week, tested, and copied to three workload accounts in two Regions. The EC2 launch template in each workload account must reference the newest AMI without manual changes. The company wants to minimize custom code. Which solution meets these requirements?

- **A.** Create a scheduled CodeBuild project that builds the AMI with a script, copies it to each account and Region, and runs a Lambda function that updates the launch templates.
- **B.** Create a Systems Manager Automation runbook that creates the AMI and shares the launch permissions with the accounts, which look up the AMI by name at launch.
- **C.** Create a Patch Manager maintenance window that patches the running instances every week and creates an AMI from one of the patched instances.
- **D.** Create an EC2 Image Builder pipeline with a weekly schedule, test components, and distribution settings for the target accounts and their launch templates.

## S1-030 (Dominio 6, task 6.1)

A company uses AWS IAM Identity Center with an external identity provider. Engineers belong to more than 50 cost centers and must start and stop only the EC2 instances that are tagged with their own cost center. Engineers change cost centers frequently. The company wants to avoid creating and assigning a permission set for each cost center. Which solution meets these requirements?

- **A.** Create one group for each cost center in the identity provider, and use one permission set whose policy compares the instance tag with the group name of the engineer.
- **B.** Add a CostCenter tag to the role that Identity Center creates in each account, and use one policy that compares the instance tag with the role tag.
- **C.** Pass the cost center as an attribute for access control, and use one permission set whose policy compares the instance tag with aws:PrincipalTag/CostCenter.
- **D.** Pass the cost center as an attribute for access control, and use one permission set whose policy compares it with aws:RequestTag/CostCenter.

## S1-031 (Dominio 1, task 1.1)

An AWS CodeBuild project runs integration tests that need a database password. The password is defined as a plaintext environment variable in the project and has appeared in build logs. A new policy requires that the password be encrypted, rotated automatically every 30 days, and consumed by the builds without changing the project after each rotation. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Store the password as a CodePipeline pipeline-level variable, pass it to the build action as an environment variable, and update the variable every 30 days.
- **B.** Store the password in AWS Secrets Manager with rotation enabled, map it in the secrets-manager section of the buildspec env, and grant the service role read access.
- **C.** Store the password as a Parameter Store SecureString, map it in the parameter-store section of the buildspec env, and write a scheduled Lambda function that rotates the value.
- **D.** Encrypt the password with AWS KMS, commit the ciphertext to the repository, and add a pre_build command that decrypts it and exports it as an environment variable.

## S1-032 (Dominio 2, task 2.3)

A security team needs a list of all software packages and versions installed on EC2 instances and on-premises servers across 25 accounts and three Regions. All servers are Systems Manager managed nodes. The team wants to run SQL queries on the data from one account and does not want to write collection scripts. Which solution meets these requirements?

- **A.** Configure Run Command to list the packages on all nodes each day, send the output in CSV format to a central S3 bucket, and query it with Amazon Athena.
- **B.** Configure Systems Manager Inventory on all nodes, use resource data syncs to send the data to a central S3 bucket, and query it with Amazon Athena.
- **C.** Enable Amazon Inspector in all accounts, export the findings to a central S3 bucket, and query the package names with Amazon Athena.
- **D.** Install the CloudWatch agent on all nodes, send the package manager logs to a central log group, and query them with Logs Insights.

## S1-033 (Dominio 4, task 4.1)

A DevOps engineer creates a customer managed KMS key with the default key policy and tries to associate it with a CloudWatch Logs log group in us-west-2. The engineer has administrator permissions, but the operation fails because the key does not exist or is not allowed to be used with the log group ARN. The key must be usable only for this log group. What should the engineer do?

- **A.** Create a KMS grant that allows the CloudWatch agent role to encrypt and decrypt, with a grant constraint on the name of the log group.
- **B.** Add a key policy statement that allows the roles that write to the log group to use the key, with a condition on the kms:ViaService value of Amazon S3.
- **C.** Replace the key with an asymmetric KMS key and add a key policy statement that allows logs.us-west-2.amazonaws.com to encrypt the log events with the public key.
- **D.** Add a key policy statement that allows logs.us-west-2.amazonaws.com to use the key, conditioned on the kms:EncryptionContext:aws:logs:arn of the log group.

## S1-034 (Dominio 5, task 5.2)

A security team wants to respond within a few minutes whenever anyone adds a rule to a security group that allows SSH from 0.0.0.0/0. The response must remove the rule and send a message that includes the identity that made the change. Changes made to other ports must not be affected. A CloudTrail trail is already enabled. Which solution meets these requirements?

- **A.** Create an EventBridge rule that matches the AuthorizeSecurityGroupIngress call from CloudTrail and invokes a Lambda function to revoke the rule and report the identity.
- **B.** Create an SCP that denies ec2:AuthorizeSecurityGroupIngress in the account and an EventBridge rule that publishes the denied calls to an SNS topic.
- **C.** Create a periodic AWS Config rule that checks the security groups every 24 hours and runs a remediation action that removes the rule and publishes the group ID to SNS.
- **D.** Create a VPC flow log in CloudWatch Logs with a metric filter for accepted traffic on port 22 and an alarm that invokes a Lambda function to revoke the rule.

## S1-035 (Dominio 2, task 2.1)

A platform team must deploy a security baseline, defined in one CloudFormation template, to 60 accounts in two OUs and to two Regions. Accounts that join these OUs later must receive the baseline automatically. The team works from a platform account and is not allowed to use the organization's management account for daily operations. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create a CodePipeline pipeline in the platform account with one CloudFormation deploy action for each account and Region, and add actions as accounts are created.
- **B.** Register the platform account as a delegated administrator for StackSets and create a service-managed StackSet that targets both OUs with automatic deployment.
- **C.** Publish the template as a Service Catalog product, share the portfolio with both OUs, and require each account owner to launch the product in both Regions.
- **D.** Create a self-managed StackSet in the platform account and an EventBridge rule that runs a Lambda function to create roles and stack instances in each new account.

## S1-036 (Dominio 5, task 5.1)

An AWS Lambda function reads records from an Amazon Kinesis data stream. When one malformed record causes an error, Lambda retries the whole batch until the record expires, and processing of the shard stops for hours. The team wants valid records to continue to be processed and wants details of the failed records to be kept for analysis. Which combination of changes to the event source mapping meets these requirements? (Choose two.)

- **A.** Enable BisectBatchOnFunctionError and set a finite value for MaximumRetryAttempts.
- **B.** Increase the ParallelizationFactor so that several batches of each shard are processed at the same time.
- **C.** Set the MaximumRecordAgeInSeconds to -1 so that the function always has time to process the record.
- **D.** Configure an on-failure destination for the discarded records.
- **E.** Increase the BatchSize and the batching window so that the function is invoked less frequently.

## S1-037 (Dominio 3, task 3.2)

An Auto Scaling group of worker instances processes video jobs from an Amazon SQS queue. Each job takes about 20 minutes. The group scales on average CPU utilization, which does not follow the number of waiting jobs. During scale-in events, instances are terminated while they are processing jobs. Which combination of steps will resolve these problems? (Choose two.)

- **A.** Have each worker enable instance scale-in protection while it processes a job and disable it afterward.
- **B.** Publish a backlog-per-instance custom metric and use it in a target tracking scaling policy.
- **C.** Use a target tracking scaling policy that is based on the ApproximateNumberOfMessagesVisible metric of the queue.
- **D.** Increase the default cooldown of the Auto Scaling group so that scale-in events occur less frequently.
- **E.** Increase the health check grace period of the Auto Scaling group to a value that is longer than one job.

## S1-038 (Dominio 2, task 2.2)

A central team maintains approved CloudFormation templates for databases and storage. Developers in 40 accounts of an OU must be able to provision these templates by themselves, in their own accounts, without having permissions on the underlying services. Administrators in each account will grant the developer roles access to the portfolio. Which combination of steps should the central team take? (Choose three.)

- **A.** Store the templates in a shared Amazon S3 bucket and allow the developer roles to create stacks from the bucket.
- **B.** Attach the PowerUserAccess managed policy to the developer roles so that the products can create the resources.
- **C.** Deploy an IAM role with the same name, trusted by servicecatalog.amazonaws.com, to all of the accounts with StackSets.
- **D.** Add a launch constraint to each product that specifies the ARN of a provisioning role in the central account.
- **E.** Add a launch constraint to each product that specifies the name of an IAM role instead of a role ARN.
- **F.** Create the products in an AWS Service Catalog portfolio and share the portfolio with the OU through AWS Organizations.

## S1-039 (Dominio 1, task 1.4)

An in-place AWS CodeDeploy deployment to a fleet of Amazon EC2 instances fails during the ApplicationStop event. The logs show that the stop script references a service name that no longer exists. A developer corrects the script in the new revision and deploys again, but ApplicationStop fails with the same error. The new revision must be deployed without replacing the instances. What should a DevOps engineer do?

- **A.** Create a new deployment of the corrected revision with file-exists-behavior set to OVERWRITE.
- **B.** Create a new deployment of the corrected revision with the CodeDeployDefault.AllAtOnce configuration.
- **C.** Create a new deployment of the corrected revision with the option to ignore ApplicationStop failures.
- **D.** Move the corrected stop script to the BeforeInstall event and create a new deployment of the revision.

## S1-040 (Dominio 6, task 6.3)

A regulated company must keep AWS API activity logs of all current and future accounts in its organization for 5 years. Member account administrators must not be able to stop the logging, nobody may delete or overwrite the logs during the retention period, and auditors must be able to prove that log files were not modified after delivery. Which combination of steps meets these requirements? (Choose three.)

- **A.** Deliver the logs to an S3 bucket in a dedicated account with S3 Object Lock in governance mode for 5 years.
- **B.** Enable S3 server access logging on the log bucket so that all changes to the log files are recorded.
- **C.** Deliver the logs to an S3 bucket in a dedicated account with S3 Object Lock in compliance mode for 5 years.
- **D.** Create a multi-Region trail in each account with StackSets and require administrators to keep it enabled.
- **E.** Enable log file validation on the trail so that CloudTrail delivers digest files.
- **F.** Create an AWS CloudTrail organization trail that applies to all Regions.

## S1-041 (Dominio 1, task 1.1)

A V2 pipeline in AWS CodePipeline deploys an Amazon ECS service to production. In the last two releases, the deployment action succeeded but the application error rate rose within 10 minutes, and engineers had to redeploy the previous version manually. A CloudWatch alarm already tracks the error rate. The team wants the pipeline itself to return the stage to the last successful version in these cases. What should a DevOps engineer do?

- **A.** Add an onSuccess condition to the production stage with a CloudWatchAlarm rule, a 10-minute wait time, and a Rollback result.
- **B.** Change the pipeline execution mode to PARALLEL so that the previous version can be released again while the alarm is evaluated.
- **C.** Add a manual approval action after the deployment action and subscribe the on-call engineers to its SNS notification topic.
- **D.** Set the onFailure result of the production stage to ROLLBACK so that the stage returns to the previous successful execution.

## S1-042 (Dominio 3, task 3.3)

A company in AWS Organizations uses AWS Backup to protect Amazon RDS databases in a production account. After a ransomware assessment, the company must keep a copy of every backup in a separate account and Region. Nobody, including the root user of that account, may delete the copies or shorten their retention for 1 year. The databases are encrypted with KMS keys. Which combination of steps meets these requirements? (Choose three.)

- **A.** Apply AWS Backup Vault Lock in compliance mode to the destination vault with a minimum retention period of 1 year.
- **B.** Encrypt the databases with the AWS managed key aws/rds and add the separate account to the policy of that key.
- **C.** Enable cross-account backup from the management account and add a copy action to the backup plan that targets a vault in the separate account.
- **D.** Apply AWS Backup Vault Lock in governance mode to the destination vault with a minimum retention period of 1 year.
- **E.** Encrypt the databases with a customer managed key shared with the separate account, and allow backup:CopyIntoBackupVault in the destination vault policy.
- **F.** Attach an SCP to the separate account that denies backup:DeleteRecoveryPoint to all principals except the root user.

## S1-043 (Dominio 2, task 2.2)

A compliance team must apply the same set of 30 AWS Config rules, with their remediation actions, to all accounts in an organization. The team needs one place to query the compliance state of all accounts and Regions. AWS Config is already recording in every account. The team must work from its own audit account rather than from the management account. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create an individual aggregator authorization in each account, and deploy the rules from the audit account with a script that assumes a role in every account.
- **B.** Create an organization trail that delivers to the audit account, and write Amazon Athena queries that evaluate the configuration of the resources from the events.
- **C.** Create a conformance pack in the audit account, and share it with all of the member accounts by using AWS Resource Access Manager.
- **D.** Register the audit account as a delegated administrator for AWS Config, deploy an organization conformance pack, and create an organization aggregator.

## S1-044 (Dominio 4, task 4.2)

A security team uses Amazon Athena to analyze 3 years of AWS CloudTrail logs from an organization trail in Amazon S3. Queries for one account and one day scan the whole dataset, time out, and are expensive. The team wants to reduce the scanned data and does not want to run jobs that load new partitions every day. What should a DevOps engineer do?

- **A.** Create the table with partitions on account, Region, and date, and run MSCK REPAIR TABLE from a scheduled Lambda function every day.
- **B.** Use the CloudTrail Event history page to filter the events of each account by date, and export the results to the S3 bucket.
- **C.** Create the table without partitions, and add a LIMIT clause and an eventTime filter to the WHERE clause of the queries.
- **D.** Create the table with partition projection on account, Region, and date, and filter the queries on these columns.

## S1-045 (Dominio 5, task 5.2)

A team updates an Auto Scaling group to a new AMI with an instance refresh. After the last update, 5xx errors increased and engineers had to stop the refresh and restore the old AMI manually. A CloudWatch alarm tracks the 5xx errors. The team wants the next refresh to pause for verification at 20 percent and to restore the previous configuration automatically if the alarm is triggered. Which solution meets these requirements?

- **A.** Set the group to a numbered launch template version, and start the refresh with a desired configuration, a checkpoint at 20 percent, and the alarm only.
- **B.** Set the maximum instance lifetime of the group to 1 day, and update the launch template so that the instances are replaced in small groups.
- **C.** Set the group to a numbered launch template version, and start the refresh with a desired configuration, a checkpoint at 20 percent, the alarm, and auto rollback.
- **D.** Set the group to the $Latest launch template version, and start the refresh with a checkpoint at 20 percent, the alarm, and auto rollback.

## S1-046 (Dominio 3, task 3.1)

A web application runs in an Auto Scaling group across three Availability Zones. All private subnets route internet traffic through one NAT gateway. The application uses a Single-AZ Amazon RDS for PostgreSQL DB instance, and reporting queries slow down transactions. The company wants to remove the single points of failure, fail over the database in less than 35 seconds, and offload the reporting queries. Which combination of steps meets these requirements? (Choose two.)

- **A.** Migrate the database to an RDS Multi-AZ DB cluster deployment and send the reporting queries to the reader endpoint.
- **B.** Create an RDS read replica in another Region and send the reporting queries and the failover traffic to the replica.
- **C.** Replace the NAT gateway with a NAT instance and create a CloudWatch alarm that recovers the instance when a check fails.
- **D.** Create a NAT gateway in each Availability Zone and route each private subnet to the NAT gateway in its own Availability Zone.
- **E.** Convert the database to an RDS Multi-AZ DB instance deployment and send the reporting queries to the standby instance.

## S1-047 (Dominio 3, task 3.3)

A company must define a disaster recovery strategy for an order application that runs on Amazon EC2 and Amazon Aurora in one Region. The recovery Region must be able to serve a small share of requests at any moment so that recovery can be tested continuously with synthetic transactions. The RTO is 15 minutes and the RPO is 1 minute. The solution must cost less than running full production capacity in two Regions. Which strategy meets these requirements?

- **A.** Multi-site active/active, with full production capacity and an Aurora global database in both Regions.
- **B.** Backup and restore, with AWS Backup copies to the recovery Region and CloudFormation templates.
- **C.** Pilot light, with an Aurora global database secondary cluster and an Auto Scaling group of zero instances.
- **D.** Warm standby, with a scaled-down but functional stack and an Aurora global database secondary cluster.

## S1-048 (Dominio 1, task 1.4)

A company runs Amazon EC2 instances in private subnets of a VPC that has no NAT gateway and no internet gateway. AWS CodeDeploy deployments to these instances stay pending because the CodeDeploy agent cannot reach the service. Revisions are stored in Amazon S3 in the same Region. Security policy prohibits internet access. Which combination of steps will allow the deployments to succeed? (Choose three.)

- **A.** Attach the AWSCodeDeployRole managed policy to the instance profile so that the agent can poll for deployment commands.
- **B.** Create an egress-only internet gateway and add a route for ::/0 to the route tables of the private subnets.
- **C.** Create an S3 gateway endpoint and associate it with the route tables of the private subnets.
- **D.** Create an inbound security group rule that allows the CodeDeploy service IP ranges to connect to the agent on port 443.
- **E.** Set enable_auth_policy to true in the agent configuration and add the codedeploy-commands-secure permissions to the instance profile.
- **F.** Create interface VPC endpoints for codedeploy and codedeploy-commands-secure.

## S1-049 (Dominio 2, task 2.3)

A company manages 500 Linux EC2 instances with AWS Systems Manager. Development instances must receive security patches as soon as they are released. Production instances must receive the same patches 7 days after release. Installation in both environments must occur only on Sundays between 02:00 and 05:00. The instances have an environment tag and a PatchGroup tag. Which combination of steps meets these requirements? (Choose two.)

- **A.** Create a State Manager association that runs AWS-RunPatchBaseline with the Scan operation on all of the instances every 30 minutes.
- **B.** Create maintenance windows on Sundays at 02:00 that target each environment and run AWS-RunPatchBaseline with the Install operation.
- **C.** Create two custom patch baselines with auto-approval delays of 0 and 7 days, and register each one with the patch group of its environment.
- **D.** Create one custom patch baseline with a 7-day auto-approval delay, and add the development patches to its approved patches list each week.
- **E.** Create an EventBridge rule that runs AWS-RunPatchBaseline with the Install operation whenever a new patch is released for the operating system.

## S1-050 (Dominio 4, task 4.1)

A high-volume AWS Lambda function records business metrics by calling PutMetricData synchronously in each invocation. The calls add latency and are sometimes throttled. The team needs to alarm on the metrics and also needs to investigate individual requests by customer ID, which has millions of values, without creating a metric for each customer. Which solution meets these requirements?

- **A.** Send the metrics to an Amazon SQS queue, and use a second Lambda function that calls PutMetricData with the customer ID as a dimension.
- **B.** Write structured logs in the CloudWatch embedded metric format, with the customer ID as a log property and not as a metric dimension.
- **C.** Write structured logs in the CloudWatch embedded metric format, with the customer ID as a dimension of each of the published metrics.
- **D.** Enable Lambda Insights on the function, and use the enhanced monitoring metrics to alarm on the business values of each customer.

## S1-051 (Dominio 1, task 1.1)

A company runs AWS CodePipeline in a tools account. A new stage must deploy an AWS CloudFormation stack to a production account (111122223333) in the same Region. The artifact bucket in the tools account is encrypted with the AWS managed key aws/s3. The first deployment fails because the production account cannot read the input artifact. Which combination of steps will allow the deployment while keeping a single pipeline? (Choose three.)

- **A.** Attach an SCP to the production account that allows codepipeline.amazonaws.com to read objects from the artifact bucket.
- **B.** Create a KMS grant on the aws/s3 key that allows the production account role to decrypt the artifacts in the bucket.
- **C.** Create an IAM user in the production account and store its access keys as an encrypted variable of the pipeline action.
- **D.** Create a role in the production account that trusts the tools account, allow the pipeline service role to assume it, and set it as the roleArn of the action.
- **E.** Encrypt the artifact store with a customer managed KMS key whose key policy allows the production account to use the key.
- **F.** Update the artifact bucket policy so that principals in the production account can get and put the artifact objects.

## S1-052 (Dominio 4, task 4.3)

A Java application on an Auto Scaling group of Linux EC2 instances becomes slow when memory is almost full, while CPU utilization stays low. A DevOps engineer must scale the group on the average memory utilization of all of its instances. Which solution meets these requirements?

- **A.** Install the CloudWatch agent, aggregate mem_used_percent on the AutoScalingGroupName dimension, and use that metric in a target tracking policy.
- **B.** Install the CloudWatch agent, publish mem_used_percent with only the InstanceId dimension, and create one target tracking policy per instance.
- **C.** Create a target tracking policy that uses the predefined metric type for the average memory utilization of the Auto Scaling group.
- **D.** Enable detailed monitoring on the instances, and use the MemoryUtilization metric of the AWS/EC2 namespace in a target tracking policy.

## S1-053 (Dominio 1, task 1.2)

A repository contains 2,400 Jest tests that run sequentially in one AWS CodeBuild build and take 50 minutes. The developers want feedback in less than 15 minutes and want failed tests from every group to be reported. The team does not want to maintain a list of which tests run in which build. Which solution meets these requirements?

- **A.** Create four CodeBuild projects that run the same buildspec and add them as parallel actions with the same runOrder in CodePipeline.
- **B.** Configure a batch build with build-fanout and a parallelism value, and run the suite with the codebuild-tests-run command and a sharding strategy.
- **C.** Increase the compute type of the project to the largest size and enable local caching for the source and the dependencies.
- **D.** Configure a batch build with build-list, define one entry for each test folder, and set fast-fail to true so that the batch finishes sooner.

## S1-054 (Dominio 5, task 5.3)

An AWS CodeDeploy blue/green deployment to Amazon EC2 instances behind an Application Load Balancer fails during the AllowTraffic lifecycle event after a long wait. The CodeDeploy agent logs and the deployment logs contain no errors, and all of the earlier events succeeded on the replacement instances. The new version moved the application's status page to a different path. What is the MOST likely solution?

- **A.** Update the health check path of the target group so that the replacement instances can become healthy.
- **B.** Add elasticloadbalancing:RegisterTargets to the instance profile of the replacement instances.
- **C.** Update the CodeDeploy agent on the replacement instances and restart it before the next deployment.
- **D.** Add an AllowTraffic script to the AppSpec file that waits until the application has started.

## S1-055 (Dominio 4, task 4.2)

A team wants to trace requests through a Python service that runs on Amazon ECS with the AWS Fargate launch type and is instrumented with the AWS X-Ray SDK. The team must be able to find traces by customer tier with filter expressions in the X-Ray console. Currently, no traces appear. Which combination of steps should a DevOps engineer take? (Choose three.)

- **A.** Record the customer tier as an annotation on the segments.
- **B.** Install the X-Ray daemon on the container host with a user data script.
- **C.** Attach the AWSXRayDaemonWriteAccess policy to the task execution role.
- **D.** Attach the AWSXRayDaemonWriteAccess policy to the task role.
- **E.** Add the X-Ray daemon as a sidecar container that listens on UDP port 2000 in the task definition.
- **F.** Record the customer tier as metadata on the segments.

## S1-056 (Dominio 1, task 1.2)

A company uses AWS CodeDeploy blue/green deployments for an Amazon ECS service behind an Application Load Balancer. The company must run an automated acceptance suite against the new task set before any customer traffic reaches it. If the suite fails, the deployment must stop and customers must remain on the original task set. Which combination of steps meets these requirements? (Choose two.)

- **A.** Specify a Lambda function in the AfterAllowTestTraffic hook that runs the suite and reports the result with PutLifecycleEventHookExecutionStatus.
- **B.** Specify a Lambda function in the BeforeInstall hook that runs the suite against the replacement task set and returns a nonzero exit code on failure.
- **C.** Add a ValidateService script to the container image and reference the script in the hooks section of the AppSpec file.
- **D.** Set the deployment configuration to CodeDeployDefault.ECSCanary10Percent5Minutes and monitor the target group error metrics.
- **E.** Add a test listener to the load balancer and specify it in the CodeDeploy deployment group together with the production listener.

## S1-057 (Dominio 5, task 5.3)

A CloudFormation update of a production stack fails, and the stack enters the UPDATE_ROLLBACK_FAILED state. The events show that the rollback cannot restore a security group rule resource that an engineer had deleted manually. The other resources of the stack serve production traffic. The team must return the stack to a state in which it can be updated, without interrupting the application. What should a DevOps engineer do?

- **A.** Start a new stack update with a template that no longer contains the deleted resource and let CloudFormation reconcile the stack.
- **B.** Continue the update rollback and skip the deleted resource, then align the template with the actual resources.
- **C.** Run drift detection on the stack so that CloudFormation creates the deleted resource again and completes the rollback.
- **D.** Delete the stack with the option to retain the failed resource, then create the stack again from the last known good template.

## S1-058 (Dominio 4, task 4.3)

Three teams must react when objects are created in the same Amazon S3 bucket. One team needs all objects with the prefix logs/, another team needs all objects with the prefix logs/app/, and the third team needs only objects larger than 15 MB. An attempt to add three S3 event notifications fails with a configuration error. Which solution meets these requirements without custom filtering code?

- **A.** Configure S3 Inventory for the bucket, and send the daily report to an Amazon SNS topic that has a subscription filter policy for each team.
- **B.** Configure one S3 event notification for each team, and use a different event type and suffix filter to avoid the configuration conflict.
- **C.** Configure one S3 event notification to a Lambda function that checks the key and the size and then invokes the function of each team.
- **D.** Enable EventBridge notifications on the bucket, and create one rule for each team with an event pattern on the key prefix or the object size.

## S1-059 (Dominio 6, task 6.1)

An application with many concurrent connections reads its Amazon RDS for MySQL credentials from AWS Secrets Manager. Single-user rotation is enabled every 30 days. During each rotation, some requests fail because the application uses a password that has just been changed. The company wants credentials to keep rotating automatically without these failures. Which solution meets these requirements?

- **A.** Keep the single-user rotation strategy, and configure the application to read the AWSPREVIOUS version when the login with the current version fails.
- **B.** Change the rotation to the alternating users strategy, and provide a separate secret with superuser credentials to the rotation function.
- **C.** Change the rotation to run every 365 days, and restart the application as the last step of the rotation function.
- **D.** Keep the single-user rotation strategy, and schedule the rotation window during the hours with the lowest traffic.

## S1-060 (Dominio 6, task 6.2)

A company stores customer uploads in hundreds of Amazon S3 buckets across 35 accounts in AWS Organizations. The compliance team must find out which buckets contain personal data, keep this information up to date as buckets are added, and notify the data owners when personal data is found. The team wants to work from one security account. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Designate the security account as the Amazon GuardDuty administrator, enable S3 Protection, and route the findings with EventBridge to SNS.
- **B.** Designate the security account as the AWS Config administrator, deploy the S3 managed rules, and route the compliance changes with EventBridge to SNS.
- **C.** Designate the security account as the Amazon Macie administrator, enable automated sensitive data discovery, and route the findings with EventBridge to SNS.
- **D.** Designate the security account as the Amazon Inspector administrator, enable scanning in all accounts, and route the findings with EventBridge to SNS.

## S1-061 (Dominio 1, task 1.1)

A financial company must deploy every approved commit to production individually and in commit order, because auditors match each production change to one commit. The team uses a CodePipeline V1 pipeline. When several commits arrive close together, some of them never reach the production stage because a newer execution overtakes them. Which change meets the audit requirement?

- **A.** Disable the transition into the production stage and enable it once each day.
- **B.** Migrate the pipeline to type V2 and set the execution mode to PARALLEL.
- **C.** Add a manual approval action at the beginning of the production stage.
- **D.** Migrate the pipeline to type V2 and set the execution mode to QUEUED.

## S1-062 (Dominio 6, task 6.3)

A security team must continuously identify two things across an organization: resource policies that share resources with accounts outside the organization, and IAM roles that have not been used for 90 days. Sharing between accounts of the organization is approved and must not generate findings. The team works from a delegated administrator account. Which solution meets these requirements?

- **A.** Create an external access analyzer with the account as the zone of trust in every account, and an unused access analyzer with the organization as its scope.
- **B.** Enable Amazon GuardDuty in the organization, and use its IAM finding types to list external sharing and the roles that have been inactive for 90 days.
- **C.** Create an IAM Access Analyzer external access analyzer and an unused access analyzer with a 90-day tracking period, both with the organization as their scope.
- **D.** Enable Amazon Detective in the organization, and use its entity profiles to list external sharing and the roles that have been inactive for 90 days.

## S1-063 (Dominio 3, task 3.1)

A company runs an Amazon Aurora global database with a primary cluster in us-east-1 and a secondary cluster in eu-west-1. For a quarterly disaster recovery exercise, the company must make eu-west-1 the primary Region without losing data, keep replication between the Regions, and return to us-east-1 afterward. All clusters are healthy. Which action should a DevOps engineer take?

- **A.** Perform a managed failover of the global database that allows data loss to eu-west-1.
- **B.** Perform a switchover of the global database to the secondary cluster in eu-west-1.
- **C.** Restore the latest snapshot of the us-east-1 cluster in eu-west-1 and redirect the application.
- **D.** Remove the eu-west-1 cluster from the global database and promote it to a standalone cluster.

## S1-064 (Dominio 3, task 3.2)

A company runs an Amazon ECS cluster on an Auto Scaling group of EC2 instances. When the services scale out, tasks remain unplaced because the cluster lacks capacity. When the Auto Scaling group scales in on CPU utilization, it terminates instances that are running tasks. Which solution resolves both problems with the LEAST operational overhead?

- **A.** Create a target tracking policy on the Auto Scaling group that uses the ECS cluster memory reservation metric, and add a lifecycle hook that drains the terminating instances.
- **B.** Create a capacity provider for the Auto Scaling group with managed scaling and managed termination protection, and use it in the capacity provider strategy of the services.
- **C.** Create a daemon service that reports the running tasks of each instance to CloudWatch, and use a step scaling policy that is based on the reported metric.
- **D.** Create a scheduled Lambda function that compares pending tasks with free capacity, changes the desired capacity, and sets protection on the busy instances.

## S1-065 (Dominio 2, task 2.1)

An application runs on Amazon ECS and AWS Lambda. Product managers want to turn features on and off without a new deployment. Each configuration change must be checked against a JSON schema, reach the application gradually over 20 minutes, and be reverted automatically if a CloudWatch alarm is triggered. Which solution meets these requirements with the LEAST development effort?

- **A.** Store the flags in Parameter Store as versioned JSON parameters, and have each application poll the latest version every minute.
- **B.** Store the flags in an Amazon DynamoDB table, and use a Lambda function on the table stream to validate each change and restore the previous version of bad items.
- **C.** Store the flags as environment variables in the task definition and the function, and release changes with CodeDeploy linear deployments.
- **D.** Store the flags in an AWS AppConfig configuration profile with a validator, and deploy them with a linear strategy and an environment alarm.

## S1-066 (Dominio 4, task 4.2)

An operations team receives too many alerts from an online store. The number of orders per minute follows a strong daily and weekly pattern, so a fixed threshold produces false alarms at night. In addition, one database problem usually triggers 15 separate alarms at the same time. The team wants to detect unusual order volume and to receive one notification for each incident. Which combination of steps meets these requirements? (Choose two.)

- **A.** Configure the related alarms to treat missing data as breaching so that all of them change state in the same evaluation period.
- **B.** Create an anomaly detection alarm on the orders metric that is triggered when the value is outside the expected band.
- **C.** Create a composite alarm that combines the related alarms, and configure the SNS action only on the composite alarm.
- **D.** Configure the related alarms as high-resolution alarms with a period of 10 seconds and publish all of them to the same SNS topic.
- **E.** Create a static threshold alarm on the orders metric and set the threshold to the lowest value observed during the previous month.

## S1-067 (Dominio 3, task 3.1)

A media company serves static downloads through an Amazon CloudFront distribution with an Amazon S3 origin in us-east-1. During a recent Regional problem, viewers received HTTP 503 errors for objects that were not cached. Objects are only downloaded with GET requests. The company wants automatic recovery for viewers without changing the public domain name. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Replicate the bucket to another Region and configure an origin group with the replica as the secondary origin for 5xx status codes.
- **B.** Replicate the bucket to another Region and use a Route 53 failover record that points the public domain to the active S3 bucket.
- **C.** Replicate the bucket to another Region and use a Lambda function that updates the distribution origin when an alarm is triggered.
- **D.** Increase the minimum and default TTL values of the cache behavior to 1 year so that all objects remain in the edge locations.

## S1-068 (Dominio 6, task 6.2)

A public website uses an Amazon CloudFront distribution with a certificate from an external certificate authority that was imported into AWS Certificate Manager (ACM). The certificate expired and caused an outage because nobody imported the new one. The company controls the DNS of the domain in Amazon Route 53 and has no requirement to use the external authority. Which solution prevents the problem from happening again with the LEAST operational overhead?

- **A.** Import the certificate again in us-east-1, and create an EventBridge rule that notifies the team when the ACM certificate is approaching expiration.
- **B.** Import the certificate again in us-east-1, and create a CloudWatch alarm on the DaysToExpiry metric that starts the ACM managed renewal of the certificate.
- **C.** Request a public ACM certificate with DNS validation in the Region of the origin, associate it with the distribution, and keep the validation record in the hosted zone.
- **D.** Request a public ACM certificate with DNS validation in us-east-1, associate it with the distribution, and keep the validation record in the hosted zone.

## S1-069 (Dominio 2, task 2.3)

An audit shows that hundreds of Amazon EC2 instances are not managed by AWS Systems Manager because they were launched without an IAM instance profile. All of the instances run a current version of SSM Agent, require IMDSv2, and have network access to the Systems Manager endpoints. New instances must also be managed automatically. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create an AWS Config rule that detects the instances and a Lambda function that attaches a profile.
- **B.** Create an activation for hybrid nodes and register each instance with the activation code and ID.
- **C.** Create a State Manager association that attaches an instance profile to every unmanaged instance.
- **D.** Turn on Default Host Management Configuration in each account and Region where the instances run.

## S1-070 (Dominio 3, task 3.1)

A company has a serverless API in one Region that uses Amazon API Gateway, AWS Lambda, and an Amazon DynamoDB table. The company wants the API to serve users from the closest of two Regions, accept writes in both, and continue to work under the same domain name if the API in one Region fails. Which combination of steps meets these requirements? (Choose three.)

- **A.** Deploy an edge-optimized API endpoint in the first Region that forwards the requests to the functions in both Regions.
- **B.** Add a replica in the second Region to convert the DynamoDB table to a global table.
- **C.** Deploy Regional API endpoints and the functions in both Regions, and configure the same custom domain name in each Region.
- **D.** Create a DynamoDB Accelerator (DAX) cluster in the second Region and configure it as a cache of the table in the first Region.
- **E.** Create a Route 53 simple routing record that returns the Regional domain names of both of the API endpoints.
- **F.** Create Amazon Route 53 latency alias records for the two Regional domain names and associate a health check with each record.

## S1-071 (Dominio 1, task 1.4)

A team deploys an AWS Lambda function behind Amazon API Gateway with AWS SAM. Releases currently replace the function code for all users at once. The team wants 10 percent of the traffic to use the new version for 10 minutes, then all traffic, with an automatic return to the previous version if a CloudWatch alarm on errors is triggered. Which solution requires the LEAST custom code?

- **A.** Set AutoPublishAlias on the function and add a DeploymentPreference of type Canary10Percent10Minutes that lists the alarm.
- **B.** Publish a new version in the pipeline, set weighted routing on the alias with the AWS CLI, and use a Lambda function to change the weights.
- **C.** Enable a canary release on the API Gateway stage with 10 percent of the traffic and promote the canary after 10 minutes with a scheduled script.
- **D.** Deploy a second stack with the new version and use Amazon Route 53 weighted records with a health check based on the alarm to split traffic.

## S1-072 (Dominio 4, task 4.1)

An audit found credit card numbers and passport numbers in the application logs that a payment platform writes to Amazon CloudWatch Logs. Developers must keep searching the logs with CloudWatch Logs Insights but must not see these values. A small fraud investigation team must be able to see the original values in new log events. The solution must also cover log groups that are created later, without custom code. Which combination of steps meets these requirements? (Choose two.)

- **A.** Create an account-level data protection policy in CloudWatch Logs that audits and masks the managed data identifiers for this data.
- **B.** Grant the logs:Unmask permission only to the IAM role that the fraud investigation team uses.
- **C.** Create a subscription filter that sends the events to a Lambda function, which writes redacted copies to a second log group.
- **D.** Create an Amazon Macie sensitive data discovery job that scans the log groups daily and redacts the values it finds.
- **E.** Deny the logs:StartQuery and logs:FilterLogEvents permissions to every IAM role except the role of the fraud team.

## S1-073 (Dominio 6, task 6.1)

Engineers in an AWS account can launch Amazon EC2 instances and create AWS Lambda functions. Their policy also allows iam:PassRole on all resources. During a test, an engineer without administrator access launched an instance with the instance profile of an administrator role and used its credentials to change IAM settings. Engineers must still be able to use the existing application roles, which all have the path /app/, with these two services only. Which combination of changes meets these requirements? (Choose two.)

- **A.** Restrict the Resource element of the iam:PassRole statement to the ARN pattern of the roles in the /app/ path.
- **B.** Add an explicit deny for sts:AssumeRole on the administrator roles to the policy that is attached to the engineers.
- **C.** Tag the application roles, and allow iam:PassRole on all resources only when the aws:ResourceTag condition matches the tag.
- **D.** Add a condition to the iam:PassRole statement that limits iam:PassedToService to the EC2 and Lambda service principals.
- **E.** Create an EventBridge rule for the PassRole event in AWS CloudTrail that invokes a function to stop the new resource.

## S1-074 (Dominio 2, task 2.1)

A company uses the AWS CDK and a pipeline in a tools account to deploy to staging and production accounts. Deployments to production fail because the pipeline cannot assume the CDK deployment roles in that account. The security team also requires that CloudFormation in production use a restricted set of permissions instead of administrator access. What should a DevOps engineer do?

- **A.** Create an IAM user with a custom policy in the production account, store its keys in Secrets Manager, and export them in the CodeBuild project that runs cdk deploy.
- **B.** Run cdk bootstrap in the production account and Region with --trust set to the tools account and --cloudformation-execution-policies set to a custom policy.
- **C.** Run cdk bootstrap in the tools account and Region with --trust set to the production account and --cloudformation-execution-policies set to a custom policy.
- **D.** Run cdk bootstrap in the production account and Region with --trust-for-lookup set to the tools account and attach a custom policy to the lookup role.

## S1-075 (Dominio 1, task 1.2)

An AWS CodeBuild project on EC2 compute runs unit tests in the build phase and pushes a container image to Amazon ECR in the post_build phase. A developer finds that images from builds with failed tests are present in the ECR repository, even though those builds are marked as failed. Which change prevents these images from being pushed?

- **A.** Set on-failure to ABORT for the build phase in the buildspec.
- **B.** Set on-failure to CONTINUE for the build phase in the buildspec.
- **C.** Move the unit test commands to the finally block of the build phase.
- **D.** Add a reports section that uploads the test results in JUnit XML format.
