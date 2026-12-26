# Preguntas D2B

Respuestas en `d2b-respuestas.md`.

## D2B-001 (Dominio 2, task 2.2)

A company uses AWS Organizations with all features enabled. The Workloads OU has the FullAWSAccess SCP attached. A platform engineer removes FullAWSAccess from the child Prod OU and attaches a single custom SCP that denies ec2:TerminateInstances. Immediately afterward, administrators in every account of the Prod OU receive AccessDenied errors for all API calls, even though their IAM roles have AdministratorAccess. The company must restore access while still blocking instance termination. What should the engineer do?

- **A.** Attach the FullAWSAccess SCP directly to each member account in the Prod OU and keep only the deny SCP on the OU.
- **B.** Attach the FullAWSAccess SCP to the Prod OU again and keep the custom deny SCP attached to the same OU.
- **C.** Add an inline IAM policy that allows all actions to the administrator role in each account of the Prod OU.
- **D.** Move the deny SCP to the organization root so that the Prod OU inherits FullAWSAccess from the Workloads OU.

## D2B-002 (Dominio 2, task 2.2)

A company stores sensitive data in Amazon S3 buckets that are spread across 150 member accounts in AWS Organizations. Application teams own their bucket policies and occasionally grant access to external AWS accounts by mistake. The security team must guarantee that no principal outside the organization can read objects, regardless of what the bucket policies allow. AWS services that write logs to the buckets must continue to work, and the solution must not require editing each bucket policy. Which solution meets these requirements?

- **A.** Create a service control policy that denies S3 actions when aws:PrincipalOrgID does not match the organization, and attach it to the root.
- **B.** Create an organization AWS Config rule that detects buckets shared externally and starts an Automation runbook to remove the statement.
- **C.** Create an IAM Access Analyzer analyzer with the organization as the zone of trust, and send its external access findings to the security team.
- **D.** Create a resource control policy that denies S3 actions to callers outside the organization, except for AWS service principals.

## D2B-003 (Dominio 2, task 2.2)

A company creates AWS accounts with AWS Control Tower Account Factory. After each account is fully provisioned, an internal system must register the account ID in a CMDB and start a Step Functions workflow that configures third-party monitoring. The integration must start only after Control Tower has finished applying its baseline. The team wants an event-driven solution with the least custom code. Which solution meets these requirements?

- **A.** In the management account home Region, create an EventBridge rule for successful CreateManagedAccount events.
- **B.** Create an EventBridge rule in us-east-1 that matches the Organizations CreateAccountResult event with a SUCCEEDED state.
- **C.** Create a scheduled Lambda function that calls ListAccounts every 5 minutes and compares the result with a DynamoDB table.
- **D.** Create an EventBridge rule in the log archive account that matches AWS Config compliance change events from new accounts.

## D2B-004 (Dominio 2, task 2.2)

A company requires that every Amazon EC2 instance be launched with a CostCenter tag and that the tag value come from an approved list. The company created a tag policy with the approved values and enabled enforcement for ec2:instance. Audits show that developers can still launch instances that have no CostCenter tag at all. The company must prevent those launches in all member accounts. What should a DevOps engineer do?

- **A.** Add the CostCenter key to the tag policy at the root and set the @@assign operator for every member account.
- **B.** Enable the required-tags AWS Config managed rule in all accounts by using an organization Config rule.
- **C.** Attach an SCP that denies ec2:RunInstances when the aws:RequestTag/CostCenter key is null.
- **D.** Activate CostCenter as a cost allocation tag in the management account and create a budget for untagged usage.

## D2B-005 (Dominio 2, task 2.2)

A security team must deploy an IAM audit role to all 300 member accounts of an organization. The role must also be created automatically in any account that is added to the organization later, and it must be removed when an account leaves. The team works from a dedicated security account and must not use the management account for daily operations. Which solution requires the LEAST operational effort?

- **A.** Create a self-managed stack set in the security account and create the administration and execution roles in every member account.
- **B.** Make the security account a StackSets delegated administrator, and use a service-managed stack set with automatic deployment.
- **C.** Create a CodePipeline pipeline in the security account that assumes OrganizationAccountAccessRole and deploys a stack to each account.
- **D.** Share the CloudFormation template with the organization through AWS RAM and require each account owner to create the stack.

## D2B-006 (Dominio 2, task 2.2)

A company has 80 accounts in AWS Organizations and wants to deploy the same set of 25 AWS Config rules with remediation actions to every account. Member accounts must not be able to modify or delete the rules. New accounts must receive the rules automatically. AWS Config recording is already enabled everywhere by a separate process. A dedicated compliance account must manage the solution. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create an organization aggregator in the compliance account and add the 25 rules and their remediation actions to the aggregator.
- **B.** Create the rules in the compliance account and use AWS RAM to share them with the root of the organization.
- **C.** Create a Lambda function in the compliance account that assumes a role in each account and calls PutConfigRule on a schedule.
- **D.** Register the compliance account as a delegated administrator for AWS Config and deploy an organization conformance pack from it.

## D2B-007 (Dominio 2, task 2.2)

A company manages its infrastructure with Terraform and stores all code in Git. It runs AWS Control Tower and wants developers to request new AWS accounts by opening a pull request. After approval, the account must be created, enrolled in Control Tower, and configured with a global Terraform baseline plus account-specific Terraform modules. The company wants an AWS-supported solution rather than custom orchestration. Which solution meets these requirements?

- **A.** Deploy Account Factory for Terraform in a dedicated AFT management account and use its account request and customization repositories.
- **B.** Deploy Customizations for AWS Control Tower and define the accounts and Terraform modules in the manifest.yaml file.
- **C.** Use Account Factory Customization with one CloudFormation blueprint for each pull request in a Service Catalog hub account.
- **D.** Use a CodeBuild project that runs Terraform to call the Organizations CreateAccount API and then applies the baseline modules.

## D2B-008 (Dominio 2, task 2.2)

A company operates in eu-west-1 and us-east-1 and uses AWS Organizations with 120 accounts. The security team designated a delegated administrator for Amazon GuardDuty in eu-west-1 and set the organization auto-enable setting to NEW. An audit finds that 90 older accounts do not have GuardDuty enabled in eu-west-1 and that no account has it enabled in us-east-1. All current and future accounts must be protected in both Regions. What should the security team do?

- **A.** Keep the setting as NEW, enable cross-Region aggregation in GuardDuty in eu-west-1, and link us-east-1 to that Region.
- **B.** Attach an SCP to the root that denies guardduty:DeleteDetector and guardduty:DisassociateFromAdministratorAccount in both Regions.
- **C.** Designate the delegated administrator in us-east-1 too, and set organization auto-enable to ALL in both Regions.
- **D.** Create an AWS Config organization aggregator in both Regions and enable the guardduty-enabled-centralized rule in the aggregator.

## D2B-009 (Dominio 2, task 2.2)

A software vendor needs read-only access to a company's AWS account to analyze costs. The vendor serves hundreds of customers from a single AWS account and assumes a role in each customer account. The company's security policy forbids long-term credentials and requires protection against another vendor customer tricking the vendor into accessing the company's account. Which solution meets these requirements?

- **A.** Create an IAM role that trusts the vendor's account and requires the aws:PrincipalOrgID condition to match the company's organization ID.
- **B.** Create an IAM role that trusts the vendor's account and requires a unique external ID, supplied by the vendor, in the sts:ExternalId condition.
- **C.** Create an IAM user for the vendor with a read-only policy, require MFA for the console, and rotate the access keys every 30 days.
- **D.** Create an IAM role that trusts all AWS principals and restricts access with an aws:SourceIp condition for the vendor's IP address range.

## D2B-010 (Dominio 2, task 2.2)

A company wants every Application Load Balancer in all accounts of its organization to be associated with the same AWS WAF web ACL. The association must be applied automatically to load balancers that are created in the future and to accounts that join later. If someone removes the association, it must be restored without manual work. AWS Config is enabled in all accounts. Which solution meets these requirements with the LEAST operational effort?

- **A.** Create the web ACL in a central account, share it through AWS RAM, and require the web ACL ARN in every CloudFormation template.
- **B.** Create an organization AWS Config rule that marks ALBs without a web ACL as noncompliant and notifies the security team through SNS.
- **C.** Create a service-managed stack set that deploys the web ACL to every account and associates it with the ALBs listed as parameters.
- **D.** Designate a Firewall Manager administrator and create an organization-wide AWS WAF policy with automatic remediation.

## D2B-011 (Dominio 2, task 2.2)

A company is moving 40 existing AWS accounts, which are already members of its organization, under AWS Control Tower governance. The accounts are in an OU that is not registered. Several accounts already have an AWS Config configuration recorder that must keep its history. A test that enrolled one of those accounts failed because of the existing recorder. The company wants to enroll the accounts with minimal manual work per account. Which combination of steps should a DevOps engineer take? (Choose two.)

- **A.** Ask AWS to add the accounts that have existing AWS Config resources to the Control Tower allow list, and adapt those resources before enrollment.
- **B.** Move the accounts that have an existing recorder into a registered OU and let account auto-enrollment replace the recorder.
- **C.** Create new accounts with Account Factory and use AWS Application Migration Service to copy the configuration of the old accounts.
- **D.** Register the OU that contains the accounts with AWS Control Tower so that all of its accounts are enrolled together.
- **E.** Attach the Control Tower guardrail SCPs manually to the OU from the AWS Organizations console before enrolling each account.

## D2B-012 (Dominio 2, task 2.2)

A company wants to use an AWS Organizations backup policy to protect Amazon RDS databases in all accounts of its Production OU. The policy references a backup vault named org-vault and an IAM role named org-backup-role. After the policy is attached, backup plans appear in the member accounts, but every backup job fails. The company also wants the backup team to manage backup policies without signing in to the management account. Which combination of actions meets these requirements? (Choose two.)

- **A.** Attach an SCP to the Production OU that allows backup:StartBackupJob and iam:PassRole for the AWS Backup service principal.
- **B.** Deploy the org-vault backup vault and the org-backup-role IAM role to each member account and Region by using a service-managed stack set.
- **C.** Create the org-vault backup vault in the management account and share it with the Production OU through AWS RAM.
- **D.** Replace the backup policy with an AWS Config conformance pack that contains the rds-in-backup-plan managed rule.
- **E.** Register the backup team's account as an AWS Backup delegated administrator and delegate backup policy management through an Organizations resource-based policy.

## D2B-013 (Dominio 2, task 2.2)

A company needs a tamper-resistant audit trail for its organization of 200 accounts. All management events from every current and future account must be delivered to an S3 bucket in a dedicated log archive account. Administrators of member accounts must not be able to stop the logging or read the central logs. The solution must require no per-account configuration. Which combination of actions meets these requirements? (Choose two.)

- **A.** Create a trail in each member account with a service-managed stack set and grant each account write access to the central bucket.
- **B.** Create an EventBridge rule in each member account that forwards API call events to a central event bus in the log archive account.
- **C.** Create a multi-Region organization trail in AWS CloudTrail that delivers log files to the S3 bucket in the log archive account.
- **D.** Configure the bucket policy to allow only the CloudTrail service principal to write, with an aws:SourceArn condition for the trail.
- **E.** Add a bucket policy statement that allows s3:GetObject to all principals with the company's aws:PrincipalOrgID value.

## D2B-014 (Dominio 2, task 2.2)

A company does not use AWS Control Tower. It wants to automate account creation from an internal portal. The workflow must create the account in AWS Organizations, wait until the account is ready, place it in the correct OU, and ensure that a baseline of IAM roles and an enabled AWS Config recorder exists in the account. The company wants to minimize custom code and avoid maintaining account lists. Which combination of actions meets these requirements? (Choose three.)

- **A.** Create a Step Functions workflow in the management account that calls CreateAccount and polls DescribeCreateAccountStatus until it returns SUCCEEDED.
- **B.** Create a Step Functions workflow in a member account that is registered as a CloudFormation delegated administrator and calls CreateAccount.
- **C.** Add a workflow task that calls the MoveAccount API to move the new account from the organization root to the target OU.
- **D.** Create an AWS Config organization aggregator in the management account so that the recorder is enabled in every new account.
- **E.** Attach an SCP to the target OU that allows iam:CreateRole and config:StartConfigurationRecorder in the new accounts.
- **F.** Create a service-managed stack set with automatic deployment that targets the OU and contains the IAM roles and the AWS Config recorder.

## D2B-015 (Dominio 2, task 2.3)

A company runs hundreds of Amazon EC2 instances with the tag Environment=Production in one Region. A security agent must be installed on all of these instances, and it must also be installed automatically on instances that are launched later with the same tag. If the agent is removed from an instance, it must be reinstalled within one day. The company also needs a compliance report. Which solution meets these requirements with the LEAST operational effort?

- **A.** Package the agent with Distributor and use Run Command to run AWS-ConfigureAWSPackage once against all instances with the tag.
- **B.** Create an EventBridge rule for instance launches that starts a Lambda function, which installs the agent through Run Command.
- **C.** Package the agent with Distributor and run AWS-ConfigureAWSPackage from a daily State Manager association for the tag.
- **D.** Create an Automation runbook that installs the agent and associate it with the tag through a State Manager association.

## D2B-016 (Dominio 2, task 2.3)

A company runs EC2 instances in private subnets of a VPC that has no internet gateway or NAT gateway. The VPC has interface endpoints for ssm, ssmmessages, and ec2messages with private DNS enabled. Engineers can open Session Manager sessions to the Amazon Linux instances, but every AWS-RunPatchBaseline operation fails with connection timeouts. The company must fix patching without adding internet access. What should a DevOps engineer do?

- **A.** Create a gateway VPC endpoint for Amazon S3 and associate it with the private subnet route tables.
- **B.** Create an interface VPC endpoint for Amazon EC2 and allow inbound traffic on port 443 from the Systems Manager service.
- **C.** Attach the AmazonSSMPatchAssociation policy to the instance profile and restart SSM Agent on every one of the instances.
- **D.** Enable Default Host Management Configuration in the Region so that Patch Manager uses the service-managed network path.

## D2B-017 (Dominio 2, task 2.3)

A company must patch all EC2 instances in 60 accounts and three Regions that belong to its organization. Scans must run daily and installations must run every Sunday. New accounts in the targeted OUs must be included automatically. The central operations team does not want to manage patch group tags or maintenance windows in each account. Which solution meets these requirements with the LEAST operational overhead?

- **A.** Create a maintenance window in the management account and register the instances of all 60 accounts as targets of the patching task.
- **B.** Create a custom patch baseline in each account with a stack set and assign the instances through the Patch Group tag key.
- **C.** Create a Lambda function that assumes a role in each account every Sunday and runs AWS-RunPatchBaseline with Run Command.
- **D.** Create a patch policy in Systems Manager Quick Setup that targets the OUs and Regions and defines the scan and install schedules.

## D2B-018 (Dominio 2, task 2.3)

A company's instances run in an Auto Scaling group that uses a launch template. Patch Manager patches the running instances every week, but a security scan repeatedly finds missing patches on instances that were launched during scale-out events. The application is stateless. The company wants every instance, including newly launched ones, to be patched, and wants the ability to roll back a bad patch set quickly. Which solution meets these requirements?

- **A.** Increase the Patch Manager schedule to run every hour and set the RebootOption parameter to RebootIfNeeded for the group.
- **B.** Build patched AMIs on a schedule with EC2 Image Builder, update the launch template, and start an instance refresh.
- **C.** Create a State Manager association that runs AWS-RunPatchBaseline on new instances and set the health check grace period to one hour.
- **D.** Store the latest AMI ID in Parameter Store, reference it in the launch template, and let the running instances update themselves.

## D2B-019 (Dominio 2, task 2.3)

A help desk team must be able to restart specific EC2 instances that are tagged Support=Allowed. Company policy forbids granting the help desk any direct Amazon EC2 permissions. Every restart must be logged, and the same tested procedure must be used each time. The solution must avoid custom application code and must enforce the tag restriction. Which solution meets these requirements?

- **A.** Create a Run Command document that reboots the operating system, and allow the help desk to call SendCommand on all of the instances.
- **B.** Create a Lambda function with the EC2 permissions, and give the help desk a script that invokes the function with an instance ID.
- **C.** Create an Automation runbook that uses an assume role with the EC2 permissions, and allow the help desk to run only that runbook.
- **D.** Create an IAM role with ec2:RebootInstances limited by the Support tag, and allow the help desk to assume that role when needed.

## D2B-020 (Dominio 2, task 2.3)

A company builds a provisioning workflow in AWS Step Functions. One step sends a request to an external approval system through Amazon SQS, and a person can take up to five days to respond. The workflow must pause until the answer arrives, must not pay for compute while waiting, and must fail if no answer arrives within seven days. Which solution meets these requirements?

- **A.** Use a Standard workflow with the SQS sendMessage.waitForTaskToken integration and set the TimeoutSeconds value to seven days.
- **B.** Use an Express workflow with the SQS sendMessage.waitForTaskToken integration and set the HeartbeatSeconds value to seven days.
- **C.** Use a Standard workflow with the SQS sendMessage.sync integration and add a Catch block for the States.Timeout error after seven days.
- **D.** Use a Standard workflow with a Lambda task that polls the approval system every minute and retries up to 10,080 times in seven days.

## D2B-021 (Dominio 2, task 2.3)

A company has an S3 bucket that contains 4 million small JSON files. A DevOps engineer must run a short, idempotent validation on each file as fast as possible. An existing Step Functions Standard workflow lists the files and uses an inline Map state, but it fails with an execution history error and never runs more than 40 validations at the same time. Which change will resolve these problems with the LEAST operational effort?

- **A.** Keep the inline Map state and increase the MaxConcurrency value to 10,000 after requesting a Step Functions quota increase.
- **B.** Convert the whole workflow to an Express workflow so that the history limit no longer applies to the inline Map state.
- **C.** Split the file list into 100 parts and use a Parallel state with 100 branches that each contain a separate inline Map state.
- **D.** Use distributed mode for the Map state, read the object list from S3, and run Express child executions.

## D2B-022 (Dominio 2, task 2.3)

A Lambda function is invoked by an EventBridge rule to remediate noncompliant resources. The function occasionally fails after all retries because a downstream API is unavailable. The operations team needs to capture each failed event together with the error message and stack trace so that it can be analyzed and replayed. The team wants to avoid changing the function code. What should a DevOps engineer do?

- **A.** Configure a dead-letter queue on the function, and use an SQS queue to store the original event and the complete error stack trace.
- **B.** Configure an on-failure destination for asynchronous invocations on the function, and send the invocation records to an SQS queue.
- **C.** Configure an on-success destination for asynchronous invocations on the function, and filter the records that contain an error.
- **D.** Configure a dead-letter queue on the EventBridge rule target, and send the events that the function failed to process to that queue.

## D2B-023 (Dominio 2, task 2.3)

A company must be able to answer, by using SQL, which version of a given software package is installed on every managed node across 45 accounts and four Regions. The data must include on-premises servers that are registered with Systems Manager. The data must be refreshed at least daily and be stored centrally. Which solution meets these requirements with the LEAST operational effort?

- **A.** Collect data with Amazon Inspector, export the software findings from every account to a central S3 bucket, and query them with Athena.
- **B.** Collect data with AWS Config in every account, create an organization aggregator, and query the results with Athena federated queries.
- **C.** Collect data with Systems Manager Inventory, create resource data syncs to a central S3 bucket, and query the data with Amazon Athena.
- **D.** Collect data with a Run Command script that lists packages in every account, write the output to a central S3 bucket, and query it with Athena.

## D2B-024 (Dominio 2, task 2.3)

A platform team created a custom Systems Manager Automation runbook in a central account. The runbook must run on tagged EC2 instances in 30 member accounts and two Regions. The team deployed the AWS-SystemsManager-AutomationExecutionRole role to every member account with a stack set and created the administration role in the central account. When the team starts the automation with target locations, the executions in the member accounts fail because the document cannot be found. What should the team do?

- **A.** Share the custom runbook with the member accounts and reference the runbook by its full ARN when starting the automation.
- **B.** Register the central account as a delegated administrator for AWS Config and start the automation again from that account.
- **C.** Rename the execution role to AWS-SystemsManager-AutomationAdministrationRole in each member account and redeploy the stack set.
- **D.** Add an aws:approve step to the runbook so that an administrator of each member account can authorize the use of the document.

## D2B-025 (Dominio 2, task 2.3)

A company wants to replace SSH bastion hosts with AWS Systems Manager Session Manager for its Linux instances in private subnets. The security team requires that all commands typed by engineers and their output be stored centrally for one year, that session data be encrypted with a customer managed KMS key, and that no inbound ports be open. Which combination of actions meets these requirements? (Choose two.)

- **A.** Require engineers to connect by tunneling SSH through Session Manager so that the commands are recorded in the session logs.
- **B.** Configure the Session Manager preferences to use the KMS key, and grant key permissions to both the engineers and the instance roles.
- **C.** Enable AWS CloudTrail data events for Systems Manager so that the commands and their output are stored in the trail bucket.
- **D.** Configure the Session Manager preferences to send session logs to CloudWatch Logs, and set a one-year retention on the log group.
- **E.** Allow inbound port 443 from the Systems Manager service prefix list in the security group that is attached to each instance.

## D2B-026 (Dominio 2, task 2.3)

A company uses an AWS Config managed rule to detect S3 buckets that do not have versioning enabled. Noncompliant buckets must be corrected automatically by an AWS-provided procedure and without custom code. If the correction fails several times for a bucket, the operations team wants to investigate the cause and then allow automatic correction of that bucket again. Which combination of actions meets these requirements? (Choose two.)

- **A.** Associate the AWS-ConfigureS3BucketVersioning Automation runbook with the rule as an automatic remediation action that uses an automation assume role.
- **B.** Associate a Lambda function with the rule as an automatic remediation action, and set its reserved concurrency to a value of 1.
- **C.** Create a State Manager association that targets the noncompliant buckets by tag and runs the AWS-RunShellScript document daily.
- **D.** After fixing the cause of the failures, delete the AWS Config configuration recorder and create it again to restart the evaluation.
- **E.** After fixing the cause of the failures, delete the remediation exception that AWS Config created for the affected bucket.

## D2B-027 (Dominio 2, task 2.3)

A DevOps engineer writes a Lambda function that is triggered by EventBridge and tags every untagged EC2 instance in 100 accounts. In testing, the function tags only some of the instances in large accounts, sometimes fails with ThrottlingException errors, and occasionally performs the same work twice for one event. The engineer must make the function reliable. Which combination of changes addresses the partial results and the duplicate processing? (Choose two.)

- **A.** Increase the function memory to the maximum value so that each describe call returns the complete list of instances.
- **B.** Set the reserved concurrency of the function to 1 so that EventBridge delivers each event exactly one time.
- **C.** Use the SDK paginators for the describe calls so that the function processes every page of results in each account.
- **D.** Set the maximum retry attempts for asynchronous invocation to 0 so that duplicate events can no longer be delivered.
- **E.** Record the event ID in a DynamoDB table with a conditional write, and skip events that have already been completed.

## D2B-028 (Dominio 2, task 2.3)

A company runs a clustered application on EC2 instances behind an Application Load Balancer. Patching must take place only on Sundays between 02:00 and 06:00 local time, and no new patching task may start in the last hour. Each node must be removed from the load balancer before patching and returned after it is healthy. No more than 10% of the nodes may be patched at the same time. Which combination of actions meets these requirements? (Choose three.)

- **A.** Create a State Manager association with a cron schedule for Sundays at 02:00 and enable the ApplyOnlyAtCronInterval option.
- **B.** Create a maintenance window with a duration of 4 hours, a cutoff of 1 hour, and a schedule that uses the local time zone.
- **C.** Register a Run Command task that uses the AWS-RunPatchBaselineWithHooks document with the Operation parameter set to Install.
- **D.** Register a Run Command task that uses the AWS-RunPatchBaseline document with the RebootOption parameter set to NoReboot.
- **E.** Set the patch baseline auto-approval delay to 7 days so that nodes are patched in several groups over the following week.
- **F.** Set the maximum concurrency of the task to 10% and set an error threshold so that the rollout stops if nodes fail.
