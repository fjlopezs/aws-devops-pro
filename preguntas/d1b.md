# Preguntas D1B

Respuestas en `d1b-respuestas.md`.

## D1B-001 (Dominio 1, task 1.3)

A company publishes internal npm packages under the @corp scope to an AWS CodeArtifact repository. The same repository has an upstream repository with an external connection to the public npm registry. A security review finds that an attacker could publish a higher version of an internal package name to the public registry and have it pulled into builds. The company must prevent this for its internal packages while developers continue to consume public packages through the same endpoint. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Remove the external connection and have a scheduled Lambda function copy approved public packages into the repository every night.
- **B.** Add a repository policy that denies codeartifact:ReadFromRepository when the requested package version is not internal.
- **C.** Set the package origin controls of the internal packages to allow publishing and block upstream versions.
- **D.** Enable Amazon Inspector for the repository and block the installation of any package that has a critical finding.

## D1B-002 (Dominio 1, task 1.3)

A central tooling account owns an AWS CodeArtifact domain and repository. The domain policy allows codeartifact:GetAuthorizationToken and the repository policy allows codeartifact:ReadFromRepository for a CodeBuild service role in a workload account. The service role's identity policy allows both CodeArtifact actions on the correct ARNs. The build runs aws codeartifact login with the correct --domain-owner value, but the command fails with an AccessDenied error while requesting the token. What should a DevOps engineer do to resolve the error?

- **A.** Allow sts:GetServiceBearerToken in the CodeBuild service role's identity policy.
- **B.** Allow sts:GetServiceBearerToken for the workload account in the CodeArtifact domain policy.
- **C.** Configure the build to assume a role in the tooling account, because authorization tokens cannot be issued across accounts.
- **D.** Increase the value of --duration-seconds, because the default token expires before the package manager can use it.

## D1B-003 (Dominio 1, task 1.3)

A company stores container images for Java and Python services in Amazon ECR. Basic scanning on push is enabled. An audit finds that vulnerable versions of open source application libraries were deployed, and that images pushed months ago were never reevaluated after new CVEs were published. The company needs both gaps closed and wants findings to be routed automatically to a ticketing system. Which solution meets these requirements?

- **A.** Keep basic scanning, and use a scheduled Lambda function that calls StartImageScan daily on every image and opens the tickets.
- **B.** Enable tag immutability, and add a lifecycle policy that expires all of the images older than 30 days in each repository.
- **C.** Configure managed signing with AWS Signer, and reject at deployment time all of the images that lack a valid signature.
- **D.** Turn on enhanced scanning with continuous scan filters, and route the findings with Amazon EventBridge.

## D1B-004 (Dominio 1, task 1.3)

A DevOps team configures Amazon ECR replication in a tooling account in us-east-1. The rule uses the prefix filter prod/ and targets the registry of a production account in eu-west-1. After the configuration is saved, no repository appears in the production account, although new images are pushed to prod/api in the tooling account. The team also needs an image that was pushed to prod/api before the rule existed. Which combination of actions will make both the new and the existing image available in the production account? (Choose two.)

- **A.** Attach a repository policy to prod/api in the tooling account that allows the production account to pull images.
- **B.** Add a registry permissions policy in the production account that allows the tooling account to replicate images and create repositories.
- **C.** Create an IAM role in the production account that Amazon ECR in the tooling account assumes to copy the images between Regions.
- **D.** Create the prod/api repository in the production account, because replication requires the destination repository to exist.
- **E.** Push the older image again, or use replication backfill, after replication is working.

## D1B-005 (Dominio 1, task 1.3)

An Amazon ECS service on AWS Fargate (platform version 1.4.0) runs in private subnets that have no route to the internet. The VPC has interface endpoints with private DNS for ecr.api, ecr.dkr, and logs. The endpoint security groups allow HTTPS from the tasks, and the task execution role has the AmazonECSTaskExecutionRolePolicy managed policy. New tasks authenticate to Amazon ECR but fail with CannotPullContainerError because of a timeout. What should a DevOps engineer do to fix the problem while keeping the subnets private?

- **A.** Create an interface endpoint for Amazon ECS and add its security group to the network configuration of the service.
- **B.** Create a gateway endpoint for Amazon S3 and associate it with the route tables of the private subnets.
- **C.** Add the ecr:BatchGetImage and ecr:GetDownloadUrlForLayer permissions to the task role that is used by the application containers.
- **D.** Assign public IP addresses to the tasks so that the image layers can be downloaded directly from Amazon ECR.

## D1B-006 (Dominio 1, task 1.3)

A security account builds golden AMIs whose snapshots are encrypted with a customer managed KMS key. An Auto Scaling group in a workload account must launch instances directly from the shared AMI. Engineers in the workload account can already see the AMI, but the Auto Scaling group fails to launch instances with a Client.InternalError message. The security team does not want the AMI copied into the workload account. Which combination of configurations is required for the Auto Scaling group to launch the instances? (Choose three.)

- **A.** Launch permissions on the AMI for the workload account.
- **B.** An Amazon S3 bucket policy that allows the workload account to read the snapshots that back the AMI.
- **C.** A key policy in the security account that lets the workload account use the key and create grants.
- **D.** A launch template in the security account that is shared with the workload account through AWS RAM.
- **E.** A replacement of the customer managed key with the aws/ebs key, which every account is able to use.
- **F.** A KMS grant that allows the Auto Scaling service-linked role of the workload account to use the key.

## D1B-007 (Dominio 1, task 1.3)

A company uses EC2 Image Builder to create a hardened AMI every month. The distribution configuration creates a new default version of the launch template that a production Auto Scaling group uses with the $Default version. The security team discovers that production instances still run AMIs that are several months old, although the launch template is current. The company wants running instances to be replaced automatically and gradually after each successful image build. Which solution meets these requirements?

- **A.** Configure an Image Builder lifecycle policy that deprecates the previous AMI and terminates the instances that were launched from it.
- **B.** Change the Auto Scaling group to use $Latest, so that a new launch template version replaces the running instances immediately.
- **C.** Use AWS Systems Manager Patch Manager with a monthly maintenance window to install the new AMI on all running instances.
- **D.** Use an EventBridge rule for the image state change to invoke a Lambda function that starts an instance refresh.

## D1B-008 (Dominio 1, task 1.3)

A financial company deploys AWS Lambda functions as .zip packages from several development accounts. A new policy requires that only code produced by the central build system, and not modified afterward, can be deployed. Deployments that do not comply must fail. The functions also use shared Lambda layers that a platform team publishes. Which solution meets these requirements?

- **A.** Sign the packages with AWS Signer, and attach a code signing configuration that uses the Warn policy with a CloudWatch alarm.
- **B.** Sign the packages and layers with AWS Signer, and attach a code signing configuration that uses the Enforce policy.
- **C.** Store the packages in an S3 bucket with Object Lock, and allow lambda:UpdateFunctionCode only from the build accounts.
- **D.** Convert the functions to container images, and attach a code signing configuration with the Enforce policy to each function.

## D1B-009 (Dominio 1, task 1.3)

A pipeline in a tooling account stores build artifacts in an Amazon S3 bucket that uses SSE-KMS with the AWS managed key aws/s3. A deployment role in a production account must read the artifacts. The bucket policy already allows s3:GetObject for that role, and the role's identity policy allows s3:GetObject on the bucket. Every download fails with an AccessDenied error. Which combination of actions will allow the role to read newly created artifacts? (Choose two.)

- **A.** Encrypt the artifacts with a customer managed key whose key policy allows kms:Decrypt for the production role.
- **B.** Edit the key policy of the aws/s3 key in the tooling account to add the production account as a principal.
- **C.** Enable S3 Versioning on the bucket, and allow s3:GetObjectVersion for the production role in the bucket policy.
- **D.** Add kms:Decrypt on the key's ARN to the identity policy of the production role.
- **E.** Set S3 Object Ownership to bucket owner enforced, so that the production account becomes the owner of the objects.

## D1B-010 (Dominio 1, task 1.3)

CodeBuild projects and Amazon EKS nodes in a company's VPC pull base images from Docker Hub. During peak hours, builds and node scale-out events fail with toomanyrequests errors. The company wants to reduce its dependency on Docker Hub, keep using upstream image updates, and avoid maintaining custom synchronization jobs. Which solution meets these requirements?

- **A.** Create an Amazon ECR replication rule that uses Docker Hub as the source registry, and update the image references to the private registry.
- **B.** Create a scheduled CodeBuild project that pulls all of the base images from Docker Hub every hour and pushes them to private Amazon ECR repositories.
- **C.** Create an Amazon ECR pull through cache rule for Docker Hub with credentials in AWS Secrets Manager, and update the image references.
- **D.** Enable local Docker layer caching in every CodeBuild project, and increase the size of the EBS volumes that are attached to the EKS nodes.

## D1B-011 (Dominio 1, task 1.4)

A team uses AWS CodeDeploy for in-place deployments to Amazon EC2 instances. Revision 14 was deployed successfully, but its ApplicationStop script contains a bug that always returns a nonzero exit code. The team fixes the script in revision 15, but the deployment of revision 15 fails at the ApplicationStop event on every instance. The team must deploy revision 15 without replacing instances. What should the team do?

- **A.** Move the corrected stop script to the BeforeInstall event of revision 15 and create the deployment again.
- **B.** Create the deployment again with the option to ignore ApplicationStop failures.
- **C.** Set file_exists_behavior to OVERWRITE in revision 15, so that the corrected script replaces the faulty one.
- **D.** Redeploy revision 14 to all of the instances, and then create a new deployment for revision 15.

## D1B-012 (Dominio 1, task 1.4)

An Amazon ECS service uses the CODE_DEPLOY deployment controller behind an Application Load Balancer. The load balancer has a production listener on port 443 and a test listener on port 8443. The company must run automated integration tests over HTTP against the new task set before it receives any production traffic, and the deployment must roll back if the tests fail. Which solution meets these requirements?

- **A.** Specify a Lambda function that runs the tests in the AfterInstall hook of the AppSpec file.
- **B.** Specify a shell script that runs the tests in the ValidateService hook of the AppSpec file.
- **C.** Specify a Lambda function that runs the tests in the AfterAllowTestTraffic hook of the AppSpec file.
- **D.** Specify a Lambda function that runs the tests in the AfterAllowTraffic hook of the AppSpec file.

## D1B-013 (Dominio 1, task 1.4)

A company deploys one web application to development, staging, and production Amazon EC2 fleets with AWS CodeDeploy. Each environment is a separate deployment group in the same application. The log level of the web server must differ by environment. The company requires the same revision to be promoted through all environments and wants the simplest solution to maintain. Which solution meets these requirements?

- **A.** Use one hook script that reads the DEPLOYMENT_GROUP_NAME environment variable and sets the log level.
- **B.** Create a revision for each environment, and store the log level in the files section of each AppSpec file.
- **C.** Create a custom deployment configuration for each environment that passes the log level to the CodeDeploy agent.
- **D.** Create one hook script per environment, and list all of the scripts in the AfterInstall event of the AppSpec file.

## D1B-014 (Dominio 1, task 1.4)

An operations team wants to keep as much capacity as possible during in-place AWS CodeDeploy deployments to a fleet of 10 Amazon EC2 instances. The team creates a custom deployment configuration that has a minimum healthy hosts value of 95 percent. Every deployment now fails immediately, without updating any instance. The agents are running and the previous configuration worked. What is the cause of the failure?

- **A.** The percentage rounds down to 9 healthy hosts, which is not a supported minimum for in-place deployments.
- **B.** Percentage-based configurations are supported only when the deployment group contains an Auto Scaling group.
- **C.** Custom configurations require a load balancer so that CodeDeploy can evaluate the health of the hosts.
- **D.** The percentage rounds up to 10 healthy hosts, so no instance can be taken offline.

## D1B-015 (Dominio 1, task 1.4)

An Auto Scaling group is part of an AWS CodeDeploy deployment group that uses in-place deployments. During a long deployment, the group scaled out by four instances. The deployment succeeded, but the four new instances still run the previous revision hours later. The deployment group was created by a script that sets outdatedInstancesStrategy to IGNORE. The company wants all instances to converge on the new revision automatically in future deployments, without disabling scaling. What should a DevOps engineer do?

- **A.** Add the Auto Scaling group to a second deployment group that deploys the same application.
- **B.** Set outdatedInstancesStrategy to UPDATE on the deployment group.
- **C.** Suspend the Launch process of the Auto Scaling group for the duration of each deployment.
- **D.** Change the deployment configuration of the deployment group to CodeDeployDefault.AllAtOnce.

## D1B-016 (Dominio 1, task 1.4)

A company runs a web application on an AWS Elastic Beanstalk load-balanced environment with 20 Amazon EC2 instances. New versions must be deployed without downtime and without reducing the number of instances that serve traffic. The company accepts a period in which old and new versions run together and wants the lowest additional cost. Rollback speed is not a concern. Which deployment policy should the company use?

- **A.** Rolling with additional batch
- **B.** Immutable
- **C.** Rolling
- **D.** Traffic splitting

## D1B-017 (Dominio 1, task 1.4)

A company runs an AWS Elastic Beanstalk environment on a platform branch that is being retired. The Amazon RDS database was created as part of the environment. The company must move to a new major platform branch with no downtime, must not lose data, and needs a quick way to return to the old environment. Which combination of steps should a DevOps engineer take? (Choose three.)

- **A.** Take a database snapshot, set the database deletion policy to Retain, and decouple the database from the environment.
- **B.** Enable managed platform updates, and select the new major platform branch as the update target.
- **C.** Create an environment on the new platform branch that connects to the existing database, and test it.
- **D.** Change the deployment policy to Immutable, and deploy the current application version again.
- **E.** Swap the environment URLs, and keep the old environment until the DNS records expire.
- **F.** Terminate the old environment, and restore its snapshot into a database in the new environment.

## D1B-018 (Dominio 1, task 1.4)

An Amazon ECS service uses rolling updates with the ECS deployment controller. Two incidents occurred recently. In the first, a new task definition contained a wrong image tag and the service kept trying to start tasks for hours. In the second, tasks started and passed health checks, but the new version returned many HTTP 5xx responses until an engineer intervened. The company wants both types of failure to roll back automatically. Which combination of changes meets these requirements? (Choose two.)

- **A.** Set the minimum healthy percent to 100 and the maximum percent to 200.
- **B.** Enable the deployment circuit breaker with rollback.
- **C.** Increase the health check grace period of the service to 10 minutes.
- **D.** Add a CloudWatch alarm on target 5xx errors to the deployment configuration, with rollback.
- **E.** Enable service auto scaling with a target tracking policy on request count.

## D1B-019 (Dominio 1, task 1.4)

A team defines a serverless API with AWS SAM. New versions of a critical Lambda function must receive 10 percent of traffic for 10 minutes before they receive all traffic. If the function's error rate rises in that period, traffic must return to the previous version without human action. The team wants to write as little custom code as possible. The function already has a published version behind an alias. Which solution meets these requirements?

- **A.** Set AutoPublishAlias and a Linear10PercentEvery10Minutes DeploymentPreference that references a CloudWatch alarm.
- **B.** Set reserved concurrency to 10 percent for the new version, and use a CloudWatch alarm to publish the older version again.
- **C.** Set AutoPublishAlias and a Canary10Percent10Minutes DeploymentPreference that references a CloudWatch alarm.
- **D.** Write a Step Functions workflow that updates the alias weights, waits 10 minutes, checks an alarm, and then finishes the shift.

## D1B-020 (Dominio 1, task 1.4)

A company added a BeforeAllowTraffic validation function to its AWS CodeDeploy deployments for Lambda. CloudWatch Logs shows that the validation function finishes in 4 seconds with no errors and returns a JSON object that says the tests passed. However, each deployment stays in the BeforeAllowTraffic event for an hour and then fails. Which combination of actions will resolve the problem? (Choose two.)

- **A.** Increase the timeout of the validation function to 15 minutes, and allocate more memory to it.
- **B.** Call PutLifecycleEventHookExecutionStatus from the function with the Succeeded or Failed status.
- **C.** Allow codedeploy:PutLifecycleEventHookExecutionStatus in the execution role of the validation function.
- **D.** Return an object with a hookStatus field set to SUCCEEDED from the validation function.
- **E.** Move the validation function to the AfterAllowTraffic event, which does not wait for a result.

## D1B-021 (Dominio 1, task 1.4)

A CodeDeploy deployment group must target only Amazon EC2 instances that have both the tag Environment=Production and the tag Role=Web. An engineer added both tags to a single tag group. The next deployment also installed the application on production database servers and on staging web servers. What should the engineer do to target the correct instances?

- **A.** Create two deployment groups, one for each tag, and deploy to both at the same time.
- **B.** Keep one tag group, and set the tag filter type to KEY_AND_VALUE for both tags.
- **C.** Keep one tag group, and list the tags in order of priority, with Role=Web first.
- **D.** Put each tag in its own tag group within the same deployment group.

## D1B-022 (Dominio 1, task 1.4)

A DevOps engineer automates AMI rollouts with an EC2 Auto Scaling instance refresh. The refresh must stop and restore the previous configuration automatically if a latency alarm goes into the ALARM state. The Auto Scaling group uses the $Latest version of its launch template. When the engineer enables auto rollback, the instance refresh cannot be started. What should the engineer change?

- **A.** Specify a desired configuration that references a numbered version of the launch template.
- **B.** Change the launch template to resolve the AMI ID from an AWS Systems Manager parameter.
- **C.** Change the Auto Scaling group to use the $Default version instead of the $Latest version.
- **D.** Set the minimum healthy percentage to 100 so that the previous instances are preserved.

## D1B-023 (Dominio 1, task 1.4)

An Amazon ECS service on AWS Fargate has a desired count of 2, a minimum healthy percent of 75, and a maximum percent of 100. After a new task definition is deployed, the service continues to run the two old tasks. No new tasks are started, and the application logs show no errors. The company must complete deployments without dropping below two running tasks. What should a DevOps engineer do?

- **A.** Decrease the minimum healthy percent to 50.
- **B.** Increase the maximum percent to 200.
- **C.** Enable the deployment circuit breaker.
- **D.** Add a Fargate Spot capacity provider.

## D1B-024 (Dominio 1, task 1.4)

A company updates an Amazon EKS managed node group to a new AMI release. The update fails with a PodEvictionFailure error. The cluster runs a payment service with a single replica and a PodDisruptionBudget that sets minAvailable to 1. The company wants the update to finish without interrupting the payment service. What should a DevOps engineer do?

- **A.** Start the update again with the force option, so that the node group ignores the PodDisruptionBudget.
- **B.** Increase maxUnavailable in the node group update configuration, so that more nodes are updated in parallel.
- **C.** Delete the PodDisruptionBudget before the update, and create it again after all nodes are replaced.
- **D.** Increase the payment service to at least two replicas, and start the update again.

## D1B-025 (Dominio 1, task 1.4)

A retail company wants to deploy the code for a new checkout flow this week but expose it to customers next month. When it is activated, the feature must be rolled out gradually over an hour. The configuration must be validated before use, and the activation must be reverted automatically if a CloudWatch alarm is triggered. No new code deployment is allowed at activation time. Which solution meets these requirements?

- **A.** Store the feature state in an AWS Systems Manager Parameter Store parameter, and update its value on the activation date.
- **B.** Deploy the feature in a second Lambda version, and shift the alias with a CodeDeploy linear configuration on the activation date.
- **C.** Define the feature as an AWS AppConfig feature flag, and use a deployment strategy with an alarm on the environment.
- **D.** Store the feature state in an environment variable, and update the function configuration with CloudFormation on the activation date.

## D1B-026 (Dominio 1, task 1.4)

A Django application runs on an AWS Elastic Beanstalk environment with six Amazon EC2 instances. The database migration command is defined in an .ebextensions configuration file and must run after the application code is extracted but before the new version goes live. During deployments, the command currently runs on all six instances at once and causes lock errors. Which change resolves the problem?

- **A.** Define the command under container_commands with leader_only set to true.
- **B.** Define the command under commands with leader_only set to true.
- **C.** Move the command to a script in the .platform/hooks/predeploy directory.
- **D.** Change the deployment policy of the environment to Immutable.

## D1B-027 (Dominio 1, task 1.4)

A company wants to use AWS CodeDeploy for an application that runs on 200 Linux servers in its own data center. The servers have outbound HTTPS access. The security team does not allow long-term AWS access keys on the servers. Which combination of steps is required to deploy the application? (Choose three.)

- **A.** Create an IAM user for each server, and register the servers with the user ARNs.
- **B.** Register each server with an IAM session ARN, and refresh its temporary credentials periodically.
- **C.** Install the CodeDeploy agent on each server.
- **D.** Open inbound port 443 from the CodeDeploy service to each server in the data center firewall.
- **E.** Create a blue/green deployment group so that traffic can be moved between the servers.
- **F.** Tag the on-premises instances in CodeDeploy, and create an in-place deployment group that uses the tags.

## D1B-028 (Dominio 1, task 1.4)

An AWS CodeDeploy deployment group for Amazon EC2 instances has a CloudWatch alarm configured. During a faulty release, the alarm entered the ALARM state and CodeDeploy stopped the deployment. The instances that were already updated kept running the faulty revision until an engineer redeployed the previous one. The company wants the previous revision to be restored automatically in this situation. What should a DevOps engineer do?

- **A.** Set the option to continue the deployment if the alarm status cannot be retrieved.
- **B.** Add an SNS trigger to the deployment group for the DeploymentStop event type.
- **C.** Change the deployment configuration to CodeDeployDefault.OneAtATime.
- **D.** Enable automatic rollback when alarm thresholds are met in the deployment group.

## D1B-029 (Dominio 1, task 1.4)

A company deploys an application with AWS CodeDeploy to Amazon EC2 instances in private subnets. The VPC has no NAT gateway or internet gateway, and security policy forbids adding them. The CodeDeploy agent is already baked into the AMI, and the revisions are stored in an S3 bucket in the same Region. The instance profile allows access to the bucket and to the codedeploy-commands-secure actions. Deployments fail with all lifecycle events skipped. Which combination of actions will allow the deployments to succeed? (Choose three.)

- **A.** Create interface endpoints for codedeploy and codedeploy-commands-secure.
- **B.** Create an interface endpoint for Amazon SNS, so that the agent can receive deployment notifications.
- **C.** Allow inbound HTTPS from the CodeDeploy IP ranges in the instance security groups.
- **D.** Create a gateway endpoint for Amazon S3 in the VPC.
- **E.** Set enable_auth_policy to true in the CodeDeploy agent configuration file.
- **F.** Store the revisions in a GitHub repository, which does not require access to Amazon S3.

## D1B-030 (Dominio 1, task 1.4)

A company manages an Auto Scaling group with AWS CloudFormation. When the launch template changes, the company wants a complete new set of instances to be created and to signal success before any existing instance is removed. If the new instances do not become ready within 20 minutes, the update must roll back by discarding only the new instances. Which configuration meets these requirements?

- **A.** An AutoScalingRollingUpdate policy with WaitOnResourceSignals set to true, a PauseTime of 20 minutes, and a MaxBatchSize of 100
- **B.** An AutoScalingReplacingUpdate policy with WillReplace set to true, and a CreationPolicy with a 20-minute timeout
- **C.** An AutoScalingScheduledAction policy with IgnoreUnmodifiedGroupSizeProperties set to true, and a 20-minute cooldown period
- **D.** A DeletionPolicy of Retain on the Auto Scaling group, and a stack policy that denies replacement updates for 20 minutes

## D1B-031 (Dominio 1, task 1.4)

A company runs an Amazon ECS service that uses the CODE_DEPLOY deployment controller behind a Network Load Balancer. The service exposes an HTTP API and does not need any Network Load Balancer feature. The company wants each release to receive 5 percent of traffic for 20 minutes before the remaining traffic is shifted, and wants to continue using CodeDeploy. Which combination of changes is required? (Choose two.)

- **A.** Replace the Network Load Balancer with an Application Load Balancer that has two target groups.
- **B.** Use the predefined CodeDeployDefault.ECSCanary10Percent15Minutes deployment configuration.
- **C.** Create a custom time-based canary deployment configuration for the ECS compute platform.
- **D.** Install the CodeDeploy agent in a sidecar container in the task definition of the service.
- **E.** Add a second test listener on the Network Load Balancer, and assign it a weight of 5 percent.

## D1B-032 (Dominio 1, task 1.4)

An in-place AWS CodeDeploy deployment to Amazon EC2 instances behind an Application Load Balancer completes every scripted lifecycle event, including ValidateService. The deployment then stays in the AllowTraffic event for a long time and fails. The CodeDeploy agent log and the script logs on the instances contain no errors. The new version changed the application's routes. What should a DevOps engineer investigate FIRST?

- **A.** The permissions of the instance profile on the S3 revision bucket
- **B.** The exit code and the timeout value of the BeforeAllowTraffic script
- **C.** The health check path and success codes of the target group
- **D.** The deregistration delay setting that applies to the target group

## D1B-033 (Dominio 1, task 1.4)

A company exposes a REST API through Amazon API Gateway. An upcoming release changes request mapping templates and adds an authorizer, but does not change the backend Lambda code. The company wants 10 percent of production requests to use the new API definition, wants separate logs for those requests, and must be able to return all traffic to the current definition immediately. Clients must keep using the same URL. Which solution meets these requirements?

- **A.** Create a canary release deployment on the production stage with 10 percent of traffic.
- **B.** Create a weighted alias on the Lambda function that sends 10 percent of traffic to a new version.
- **C.** Create a second stage for the release, and give its invoke URL to 10 percent of the clients.
- **D.** Create a second API, and use Route 53 weighted records with a TTL of 300 seconds to split the traffic.

## D1B-034 (Dominio 1, task 1.4)

A company uses the native blue/green deployment strategy of Amazon ECS with an Application Load Balancer and a test listener rule. A release manager must review the new version through the test listener and approve it before production traffic moves. If no decision is made within 24 hours, the deployment must roll back. The company does not want to write or operate additional code. Which solution meets these requirements?

- **A.** Add a Lambda lifecycle hook at the POST_TEST_TRAFFIC_SHIFT stage that returns IN_PROGRESS until an approval record exists.
- **B.** Set the deployment bake time to 24 hours, and have the release manager stop the deployment if the new version is not acceptable.
- **C.** Add a pause lifecycle hook at the PRODUCTION_TRAFFIC_SHIFT stage with a 24-hour timeout and the CONTINUE action.
- **D.** Add a pause lifecycle hook at the POST_TEST_TRAFFIC_SHIFT stage with a 24-hour timeout and the ROLLBACK action.

## D1B-035 (Dominio 1, task 1.4)

A Lambda function is deployed with the CodeDeployDefault.LambdaCanary10Percent5Minutes configuration. The deployment group has automatic rollback and a CloudWatch alarm that evaluates the function's errors over three consecutive 5-minute periods. In the last release, the new version failed for most of its requests, but the deployment completed and all traffic moved to it before the alarm fired. The function receives thousands of requests per minute. Which combination of changes will allow the alarm to stop a similar release during the canary phase? (Choose two.)

- **A.** Configure the alarm to treat missing data as breaching instead of not breaching.
- **B.** Configure the alarm to use 1-minute periods and fewer evaluation periods.
- **C.** Use the CodeDeployDefault.LambdaAllAtOnce configuration, so that errors appear sooner.
- **D.** Increase the reserved concurrency of the function for the duration of the deployment.
- **E.** Use a canary configuration that has a longer interval, such as 15 minutes.
