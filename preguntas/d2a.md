# Preguntas D2A

Respuestas en `d2a-respuestas.md`.

## D2A-001 (Dominio 2, task 2.1)

A company runs a web tier in an Auto Scaling group that is defined in a CloudFormation template. The group uses a launch template in the same stack. A DevOps engineer updates the AMI ID in the launch template and updates the stack. The stack reaches UPDATE_COMPLETE, but all running instances still use the old AMI. Future updates must replace the running instances in batches, keep at least four instances in service, and not require a second full-size fleet. Which change meets these requirements?

- **A.** Add a CreationPolicy attribute with a resource signal count of four to the Auto Scaling group.
- **B.** Add an UpdatePolicy attribute with AutoScalingReplacingUpdate and WillReplace set to true.
- **C.** Add an UpdatePolicy attribute with AutoScalingRollingUpdate and MinInstancesInService set to 4.
- **D.** Set the launch template version to $Latest so that the group launches the newest version on every stack update.

## D2A-002 (Dominio 2, task 2.1)

A CloudFormation stack creates an Auto Scaling group whose instances install an application through user data. The stack often reaches CREATE_COMPLETE even though the application failed to install, and the team discovers the failure hours later. The stack must fail and roll back when any of the three initial instances does not finish its configuration within 15 minutes. Which solution meets these requirements?

- **A.** Add a CreationPolicy with a Count of 3 and a Timeout of PT15M to the group, and run cfn-signal with the exit code of the installation.
- **B.** Add a DependsOn attribute to the group that references the launch template, and set the stack creation timeout to 15 minutes.
- **C.** Run cfn-hup on every instance with a 15-minute interval, and configure a hook that reruns cfn-init when the installation has not finished.
- **D.** Set the health check type of the group to ELB with a grace period of 15 minutes, and enable rollback on failure for the stack.

## D2A-003 (Dominio 2, task 2.1)

A stack contains an AWS::RDS::DBInstance resource with DeletionPolicy set to Retain. A developer changed a property that requires replacement. The stack update succeeded, but the original database and its data were deleted. The company must ensure that a future replacement keeps a recoverable copy of the data. What should a DevOps engineer do?

- **A.** Enable termination protection on the stack.
- **B.** Change the DeletionPolicy attribute of the database from Retain to Snapshot.
- **C.** Add a DependsOn attribute from the database to an AWS Backup plan in the same stack.
- **D.** Add an UpdateReplacePolicy attribute with a value of Snapshot to the database resource.

## D2A-004 (Dominio 2, task 2.1)

A production stack is in the UPDATE_ROLLBACK_FAILED state. The stack events show that the rollback failed because an engineer had manually deleted an SQS queue that belongs to the stack. The stack also contains a database that must stay available. The team needs to return the stack to a state in which it can be updated again, with the stack matching the real resources. What should the team do?

- **A.** Create a change set that removes the queue from the template, and execute the change set on the stack.
- **B.** Re-create the queue with the same name and configuration, and then call ContinueUpdateRollback on the stack.
- **C.** Delete the stack with the retain resources option for the database, and create the stack again from the template.
- **D.** Run drift detection on the stack, and then run a stack update with the previous template to restore the queue.

## D2A-005 (Dominio 2, task 2.1)

A company uses AWS Organizations with all features enabled. A security team must deploy a CloudFormation template that creates an IAM role and an AWS Config rule in every member account of two OUs. Accounts that are added to these OUs in the future must receive the same resources automatically. The solution must require the least operational effort. Which solution meets these requirements?

- **A.** Create a stack set with service-managed permissions, target the two OUs, and enable automatic deployment.
- **B.** Create a stack set with self-managed permissions, and add stack instances from a Lambda function that runs when an account is created.
- **C.** Create a Service Catalog product from the template, and share its portfolio with the two OUs through AWS Organizations.
- **D.** Create a pipeline in CodePipeline with one cross-account CloudFormation action for each account in the two OUs.

## D2A-006 (Dominio 2, task 2.1)

A platform team uses a stack set with self-managed permissions to deploy a logging template. After the team adds a new account as a target, the stack instances for that account show the OUTDATED status, and the operation reports that the account should have an execution role with a trust relationship. Deployments to all other accounts succeed. Which action resolves the issue?

- **A.** Activate trusted access for StackSets from the management account of the organization, and retry the operation on the new account.
- **B.** Create the AWSCloudFormationStackSetAdministrationRole role in the new account, and trust the CloudFormation service principal.
- **C.** Create the AWSCloudFormationStackSetExecutionRole role in the new account, and trust the administrator account.
- **D.** Increase the failure tolerance of the stack set so that the operation continues when the new account fails.

## D2A-007 (Dominio 2, task 2.1)

A network team manages a VPC in one CloudFormation stack. Five application teams deploy their own stacks to the same account and Region and need the subnet IDs of the VPC. Each team has its own release schedule. The network team must be prevented from deleting or changing a subnet ID output while an application stack still uses it. Which approach meets these requirements?

- **A.** Create a root stack that contains the VPC template and the five application templates as nested stacks.
- **B.** Write the subnet IDs to Parameter Store, and reference them in the application templates with SSM parameter types.
- **C.** Copy the subnet IDs into a mapping in each application template, and enable termination protection on the VPC stack.
- **D.** Export the subnet IDs from the VPC stack, and read them in the application stacks with Fn::ImportValue.

## D2A-008 (Dominio 2, task 2.1)

Developers in a company must deploy application stacks that create EC2 instances, RDS databases, and security groups. A security policy states that developers must not have permissions to call the EC2 or RDS APIs directly. The developers currently have permissions only to CloudFormation actions, and their stack creations fail with authorization errors. What should a DevOps engineer do to meet these requirements?

- **A.** Add the CAPABILITY_NAMED_IAM capability to the stack creation commands that the developers run.
- **B.** Create an IAM service role for CloudFormation with the required permissions, and allow developers to pass that role.
- **C.** Create a stack policy that allows all update actions on EC2 and RDS resources for the developer principals.
- **D.** Attach a permissions boundary to the developers that allows EC2 and RDS actions when the request comes from CloudFormation.

## D2A-009 (Dominio 2, task 2.1)

A stack includes a Lambda-backed custom resource. The Lambda function runs in private subnets of a VPC that has no NAT gateway and no VPC endpoints. When the stack is created, the function logs show that the code completes without errors, but the custom resource stays in CREATE_IN_PROGRESS for about one hour and then fails. What is the MOST likely cause?

- **A.** The function cannot reach the presigned Amazon S3 URL to which it must send its response.
- **B.** The function returned a different physical resource ID from the one that CloudFormation expected.
- **C.** The function execution role does not have permission to call cloudformation:SignalResource for the stack.
- **D.** The function finished before CloudFormation had created the wait condition handle for the custom resource.

## D2A-010 (Dominio 2, task 2.1)

An operations team suspects that engineers modify stack-managed security groups in the console. The company needs a continuous check across all stacks in an account that reports any stack whose resources differ from the template. The team must receive a notification when a stack is noncompliant. The solution must use the least custom code. Which solution meets these requirements?

- **A.** Create a scheduled Lambda function that creates a change set for each stack from the current template and publishes any differences to an SNS topic.
- **B.** Enable the cloudformation-stack-drift-detection-check AWS Config managed rule, and route compliance changes through EventBridge to an SNS topic.
- **C.** Apply a stack policy that denies all update actions on security groups, and subscribe an SNS topic to the stack notifications.
- **D.** Create an EventBridge rule for CloudFormation stack status changes, and send the matching events to an SNS topic.

## D2A-011 (Dominio 2, task 2.1)

A company created a DynamoDB table manually two years ago. The table holds production data and receives constant traffic. The company now wants to manage the table in an existing CloudFormation stack without downtime or data movement. What should a DevOps engineer do?

- **A.** Add the table to the template with the same table name, and run a stack update so that CloudFormation adopts the existing table.
- **B.** Create a new table in the stack, export the data from the existing table to Amazon S3, and import the data into the new table.
- **C.** Add the table to the template with a DeletionPolicy attribute, and execute a change set of type IMPORT with the table name as the identifier.
- **D.** Create a custom resource that calls DescribeTable, and return the table ARN to the stack as the physical resource ID.

## D2A-012 (Dominio 2, task 2.1)

A stack update deploys a new application configuration to a production environment. The company wants CloudFormation to revert the entire update automatically if the HTTP 5xx rate of the load balancer is too high during the update or in the 20 minutes after the resources are updated. A CloudWatch alarm already tracks the 5xx rate. Which solution meets these requirements with the LEAST effort?

- **A.** Add a WaitCondition with a timeout of 1,200 seconds, and signal success from a script that checks the alarm.
- **B.** Create an EventBridge rule that invokes a Lambda function to call CancelUpdateStack when the alarm changes state.
- **C.** Create a stack policy that denies updates while the alarm is in the ALARM state.
- **D.** Specify the alarm as a rollback trigger for the operation, and set the monitoring time to 20 minutes.

## D2A-013 (Dominio 2, task 2.1)

A company stores the master password of an Amazon RDS database in AWS Secrets Manager. A CloudFormation template must create the database with that password. The password must not appear in the template, in the stack parameters, or in the output of CloudFormation API calls. Which approach meets these requirements?

- **A.** Define a String parameter with NoEcho set to true, and have the deployment pipeline pass the password to the stack at creation time.
- **B.** Set MasterUserPassword to a secretsmanager dynamic reference that names the secret and the JSON key.
- **C.** Define a parameter of type AWS::SSM::Parameter::Value<String> that refers to the name of the secret.
- **D.** Read the secret in a macro, and insert the password into the template before the deployment starts.

## D2A-014 (Dominio 2, task 2.1)

A company has a policy that no S3 bucket can be created without encryption settings through CloudFormation in any account of its organization. Application teams use their own pipelines, and some teams deploy from their laptops. The policy must be enforced before resources are provisioned, and teams must not be able to bypass it. Which solution meets these requirements?

- **A.** Add a cfn-guard validation step to a shared CodeBuild project, and require all teams to call that project.
- **B.** Enable an AWS Config rule in all accounts that detects unencrypted buckets, and remediate them automatically.
- **C.** Deploy a CloudFormation Hook in FAIL mode with Guard rules to all accounts by using StackSets.
- **D.** Publish a CloudFormation module with an encrypted bucket, and register the module in every account.

## D2A-015 (Dominio 2, task 2.1)

A CloudFormation template uses an EC2 instance with AWS::CloudFormation::Init metadata to configure a web server. When the team changes a configuration file in the metadata and updates the stack, the update completes, but the running instance keeps the old file. The team must apply metadata changes to running instances without replacing them. What should the team do?

- **A.** Configure the cfn-hup daemon on the instance with a post.update hook that runs cfn-init for the resource.
- **B.** Move the configuration file into the user data script so that the script runs again after each stack update.
- **C.** Add an UpdatePolicy attribute with WaitOnResourceSignals to the instance so that it reloads its metadata.
- **D.** Run cfn-signal at the end of the user data script to request the new metadata from CloudFormation.

## D2A-016 (Dominio 2, task 2.1)

A company uses a stack set to deploy a baseline to 100 accounts in one Region. The operation is configured with a maximum concurrency of 50 accounts and a failure tolerance of 0. The team observes that accounts are updated one at a time. The team wants up to 50 accounts to be updated at once and accepts that more accounts can fail before the operation stops. Which change should the team make?

- **A.** Change the Region concurrency type of the operation from SEQUENTIAL to PARALLEL.
- **B.** Turn on managed execution for the stack set so that the operations run at the same time.
- **C.** Change the maximum concurrency from a count of 50 accounts to a percentage of 100.
- **D.** Change the concurrency mode of the operation to SOFT_FAILURE_TOLERANCE.

## D2A-017 (Dominio 2, task 2.1)

A company deploys the same CloudFormation template to several Regions. The template must always launch EC2 instances from the most recent Amazon Linux 2023 AMI at the time of each stack operation. The team does not want to maintain AMI IDs or write custom code. Which solution meets these requirements?

- **A.** Create a mapping of Regions to AMI IDs, and select the ID with Fn::FindInMap and the AWS::Region pseudo parameter.
- **B.** Define a parameter of type AWS::SSM::Parameter::Value<AWS::EC2::Image::Id> that defaults to the public AMI parameter.
- **C.** Define a parameter of type AWS::EC2::Image::Id, and set its default value to the name of the public AMI parameter.
- **D.** Create a Lambda-backed custom resource that calls DescribeImages and returns the ID of the newest image.

## D2A-018 (Dominio 2, task 2.1)

A stack contains a production database and several stateless resources. Deployment engineers must be able to update the stateless resources, but no stack update may replace or delete the database. Once a year, an approved change to the database requires a one-time exception that must not permanently weaken the protection. Which solution meets these requirements?

- **A.** Enable termination protection on the stack, and disable it only during the approved yearly change to the database.
- **B.** Set the DeletionPolicy attribute of the database to Retain, and set it to Delete during the approved yearly change.
- **C.** Set a stack policy that denies Update:Replace and Update:Delete on the database, and supply a temporary policy for the approved update.
- **D.** Move the database to a nested stack, and grant the deployment engineers permissions only on the root stack.

## D2A-019 (Dominio 2, task 2.1)

A CloudFormation template defines two security groups. The application group must allow outbound traffic to the database group, and the database group must allow inbound traffic from the application group. The rules are defined inline in both groups. Stack creation fails validation with a circular dependency error. How should a DevOps engineer resolve the error?

- **A.** Add a DependsOn attribute to the database security group that references the application security group.
- **B.** Replace the Ref functions in both security groups with Fn::GetAtt functions that return the GroupId attribute.
- **C.** Place each security group in its own nested stack, and pass each group ID to the other stack as a parameter.
- **D.** Define the rules as separate AWS::EC2::SecurityGroupIngress and AWS::EC2::SecurityGroupEgress resources.

## D2A-020 (Dominio 2, task 2.1)

A team uses CodePipeline to deploy a CloudFormation stack to production. Auditors require that an approver sees exactly which resources will be added, modified, or replaced before the deployment, and that only the reviewed changes are applied. Which pipeline design meets these requirements?

- **A.** An action that uses CHANGE_SET_REPLACE, a manual approval action, and an action that uses CHANGE_SET_EXECUTE.
- **B.** An action that uses CREATE_UPDATE on a test stack, a manual approval action, and an action that uses CREATE_UPDATE on production.
- **C.** A manual approval action that links to the template diff, followed by an action that uses REPLACE_ON_FAILURE.
- **D.** An action that runs drift detection on the production stack, a manual approval action, and an action that uses CREATE_UPDATE.

## D2A-021 (Dominio 2, task 2.1)

A company defines an Auto Scaling group in CloudFormation. During the last deployment, a rolling update replaced every instance with a version that failed to start, and the stack still reported UPDATE_COMPLETE. In addition, a scheduled scaling action changed the group capacity in the middle of the update. The company must make updates stop and roll back when new instances are not ready, and must avoid interference from scaling activities. Which combination of actions should a DevOps engineer take? (Choose two.)

- **A.** Set WaitOnResourceSignals to true in the rolling update policy, and send cfn-signal from each instance after a health check.
- **B.** Increase MaxBatchSize in the rolling update policy to the maximum size of the Auto Scaling group.
- **C.** Add ScheduledActions, AlarmNotification, and AZRebalance to SuspendProcesses in the rolling update policy.
- **D.** Add a DeletionPolicy attribute with a value of Retain to the launch template of the group.
- **E.** Add a DependsOn attribute from the group to the target group of the load balancer.

## D2A-022 (Dominio 2, task 2.1)

A company plans to deploy a security baseline with CloudFormation StackSets that use service-managed permissions. A central security account, which is not the management account, must administer the stack sets. The baseline must also exist in the management account of the organization. Which combination of steps should a DevOps engineer take? (Choose three.)

- **A.** Create the AWSCloudFormationStackSetExecutionRole role in every member account of the organization.
- **B.** Activate trusted access between StackSets and AWS Organizations from the management account.
- **C.** Export the baseline outputs from the security account, and import them in each member account.
- **D.** Register the security account as a delegated administrator for StackSets.
- **E.** Deploy the baseline to the management account by using a separate stack.
- **F.** Add the management account ID to the account filter of the service-managed stack set.

## D2A-023 (Dominio 2, task 2.1)

A stack with a Lambda-backed custom resource is stuck in DELETE_IN_PROGRESS. The function code handles only Create requests and raises an exception for any other request type. The function logs each incoming event to CloudWatch Logs. The team needs to unblock the current deletion quickly and prevent the problem in future stacks. Which combination of actions should the team take? (Choose two.)

- **A.** Update the stack to raise the ServiceTimeout property of the custom resource to 3,600 seconds.
- **B.** Delete the Lambda function so that CloudFormation skips the custom resource during the deletion.
- **C.** Add a stack policy that allows the Update:Delete action on the custom resource.
- **D.** Send a SUCCESS response to the ResponseURL value from the logged Delete event.
- **E.** Change the function to handle Delete requests and to always send a response, even when an error occurs.

## D2A-024 (Dominio 2, task 2.1)

A company is refactoring a CloudFormation template so that one file can be deployed to development and production accounts in several Regions. Production requires Multi-AZ databases and larger instances. Development must not create a read replica at all. The template must not contain account IDs or Region names. Which combination of template features should a DevOps engineer use? (Choose three.)

- **A.** Conditions that compare an environment parameter and control whether the read replica resource is created.
- **B.** Fixed physical names for all resources so that the names are identical in every account and Region.
- **C.** A mapping that is keyed by environment and that returns the instance class through Fn::FindInMap.
- **D.** Exports in the production stack that the development stack reads with Fn::ImportValue.
- **E.** Pseudo parameters such as AWS::Region, AWS::AccountId, and AWS::Partition to build ARNs.
- **F.** Fn::GetAtt inside the Conditions section to check whether the database is Multi-AZ.

## D2A-025 (Dominio 2, task 2.1)

A single CloudFormation stack has grown to 480 resources and includes a VPC, a database, and three applications. One team owns everything, and all components are released together. The team wants to add 100 more resources, reuse a standard load balancer definition for each application, and keep a single deployment operation that rolls back as a unit. Which combination of actions should the team take? (Choose two.)

- **A.** Split the template into a root stack with nested stacks for the network, the database, and each application.
- **B.** Upload the template to Amazon S3 so that the resource quota for the template increases to 1,000.
- **C.** Store the load balancer template in Amazon S3, and reference it from each application stack through TemplateURL.
- **D.** Move each application to an independent stack, and share values with Fn::ImportValue.
- **E.** Convert the template to a stack set, and deploy each application as a stack instance.

## D2A-026 (Dominio 2, task 2.1)

A stack creates an IAM role with a custom name and uses a company macro that adds mandatory tags. A pipeline runs the aws cloudformation create-stack command directly and fails with an InsufficientCapabilities error. In addition, the resulting tags must be reviewable before resources are created in production. Which combination of actions should a DevOps engineer take? (Choose two.)

- **A.** Attach the AdministratorAccess managed policy to the role that the pipeline uses.
- **B.** Specify CAPABILITY_NAMED_IAM and CAPABILITY_AUTO_EXPAND for the stack creation in the pipeline.
- **C.** Replace the macro with a custom resource that adds the tags when the stack is created.
- **D.** For production, create a change set and review the processed template before executing it.
- **E.** Set the NoEcho property on the template parameters that the macro reads.

## D2A-027 (Dominio 2, task 2.1)

A company wants to detect and correct manual changes to resources that CloudFormation manages. Drift detection reports that a security group is MODIFIED because an engineer opened a port in the console. The port must be closed. The team ran a stack update with the unchanged template, and nothing happened. Which combination of statements explains the behavior and leads to a correct fix? (Choose two.)

- **A.** Drift detection corrects the resource automatically after the next successful stack update.
- **B.** The security group must be deleted from the stack because drifted resources cannot be updated.
- **C.** A standard update compares the new template with the previous template, so an unchanged template produces no change.
- **D.** The stack must be placed in UPDATE_ROLLBACK_FAILED before the original rules can be restored.
- **E.** The team can remove the rule manually, or use a drift-aware change set that reverts the resource to the template.

## D2A-028 (Dominio 2, task 2.1)

A stack launches an EC2 instance in a private subnet that has no route to the internet. User data runs cfn-init and then cfn-signal with the correct stack, resource, and Region options. All packages come from an internal repository. Stack creation always fails because CloudFormation does not receive the resource signal in time, and the rollback terminates the instance before anyone can read its logs. Which combination of actions will help the team confirm the cause and fix the problem? (Choose two.)

- **A.** Create an S3 gateway endpoint, and configure cfn-signal to upload its result to a bucket in the account.
- **B.** Preserve successfully provisioned resources on failure, and read the cloud-init and cfn-init logs on the instance.
- **C.** Attach an instance profile that allows the cloudformation:CreateStack action to the instance.
- **D.** Create an interface VPC endpoint for CloudFormation that the instance can reach over HTTPS.
- **E.** Replace the CreationPolicy attribute with a DependsOn attribute that references the private subnet.
