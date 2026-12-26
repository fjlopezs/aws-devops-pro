# Preguntas D1A

Respuestas en `d1a-respuestas.md`.

## D1A-001 (Dominio 1, task 1.1)

A company runs a CodePipeline pipeline in a tooling account. A new stage must deploy a CloudFormation stack into a separate production account. The team created a cross-account role in the production account, allowed the pipeline service role to assume it, and updated the artifact bucket policy. The deploy action fails with an AccessDenied error when it reads the input artifact. The artifact bucket uses the default encryption that the CodePipeline console configured. What should a DevOps engineer do to resolve the error?

- **A.** Add kms:Decrypt for the aws/s3 key to the identity policy of the production role, and grant the production account read access to every object through the bucket ACL.
- **B.** Re-encrypt the bucket with a customer managed key, grant the production role use of the key in its key policy and identity policy, and set the key ARN in the pipeline.
- **C.** Enable S3 Cross-Region Replication to a bucket in the production account, and configure the deploy action to read the replicated artifact.
- **D.** Edit the key policy of the aws/s3 key to allow the production account, add the aws/s3 key alias to the artifact store definition, and run the pipeline again from the source stage.

## D1A-002 (Dominio 1, task 1.1)

A company keeps 12 microservices in one GitHub repository. Each microservice has its own directory and its own CodePipeline pipeline, connected through AWS CodeConnections. Every push to the main branch currently starts all 12 pipelines, which increases cost and delays releases. The company wants each pipeline to start only when files in its own directory change, with the LEAST operational overhead. Which solution meets these requirements?

- **A.** Create a GitHub webhook that calls an API Gateway endpoint, and use a Lambda function to compare the changed files and start the correct pipeline.
- **B.** Add a Lambda invoke action as the first action of every pipeline to inspect the commit and stop the execution if no relevant file changed.
- **C.** Split the repository into 12 repositories, and connect each pipeline to its own repository by using a separate connection.
- **D.** Use V2 type pipelines, and configure a push trigger on each pipeline with a branch filter and a file path filter for its directory.

## D1A-003 (Dominio 1, task 1.1)

A financial company must deploy every merged change to production individually and in order so that auditors can match each release to one change. The company uses a CodePipeline pipeline with a long-running integration test stage. The team notices that when several changes are merged within an hour, some executions show a status of Superseded and never reach production. Which change meets the requirement?

- **A.** Change the pipeline execution mode to QUEUED.
- **B.** Change the pipeline execution mode to PARALLEL.
- **C.** Add a manual approval action before the integration test stage.
- **D.** Disable the inbound transition to the production stage while tests run.

## D1A-004 (Dominio 1, task 1.1)

A CodeBuild project builds a container image and pushes it to Amazon ECR. The buildspec runs unit tests and docker build in the build phase, and runs docker push in the post_build phase. A developer reports that an image was published to ECR even though the unit tests failed and the build was marked as failed. Which TWO changes would each prevent this problem? (Choose two.)

- **A.** Move the docker push command into the finally block of the build phase.
- **B.** Set on-failure to CONTINUE for the build phase.
- **C.** Set on-failure to ABORT for the build phase.
- **D.** Enable privileged mode in the build project environment.
- **E.** In post_build, run docker push only when CODEBUILD_BUILD_SUCCEEDING equals 1.

## D1A-005 (Dominio 1, task 1.1)

A company uses GitHub Actions to deploy to AWS. The workflow uses the access keys of an IAM user, which are stored as GitHub secrets. A security review requires the removal of long-lived credentials and requires that only the main branch of one specific repository can deploy. The company has already created an IAM OIDC identity provider for GitHub in the AWS account. Which TWO additional steps meet these requirements? (Choose two.)

- **A.** Store the access keys in AWS Secrets Manager with automatic rotation, and have the workflow read the secret at the start of each run.
- **B.** Create an IAM role whose trust policy checks only that the aud claim of the token equals sts.amazonaws.com.
- **C.** Create an IAM role whose trust policy checks the aud claim and a sub claim for that repository and branch.
- **D.** Create an IAM role that trusts the AWS account of GitHub, and require an external ID in the trust policy.
- **E.** Grant the id-token: write permission to the workflow, and configure it to assume the IAM role.

## D1A-006 (Dominio 1, task 1.1)

A CodePipeline pipeline uses a Lambda invoke action to validate the configuration of an environment. The CloudWatch logs show that the function finishes without errors in 5 seconds. However, the action stays in the In progress state and eventually fails with a timeout. What is the MOST likely cause?

- **A.** The Lambda function returns a value that is not valid JSON, so CodePipeline cannot parse the response.
- **B.** The Lambda function does not call PutJobSuccessResult or PutJobFailureResult with the job ID.
- **C.** The pipeline service role does not have the lambda:InvokeFunction permission for the function.
- **D.** The Lambda function timeout is lower than the timeout of the pipeline action.

## D1A-007 (Dominio 1, task 1.1)

A company deploys an application to us-east-1 and eu-west-1 from one CodePipeline pipeline in us-east-1. The pipeline is defined in CloudFormation. A DevOps engineer must add a CloudFormation deploy action that runs in eu-west-1. The artifacts must be encrypted with customer managed keys. Which TWO steps are required? (Choose two.)

- **A.** Replace artifactStore with artifactStores, and define an artifact bucket and a KMS key for each Region.
- **B.** Configure S3 Cross-Region Replication from the us-east-1 bucket to the eu-west-1 bucket.
- **C.** Create a second pipeline in eu-west-1 that uses the us-east-1 artifact bucket as its source.
- **D.** Set the region field of the new deploy action to eu-west-1.
- **E.** Add a second source action that runs in eu-west-1 and downloads the same repository.

## D1A-008 (Dominio 1, task 1.1)

A company uses CodeCommit. Developers have the AWSCodeCommitPowerUser managed policy. The company wants all changes to the main branch of its 40 repositories to go through a pull request that has at least two approvals. New repositories are added every month. Which combination of steps meets these requirements with the LEAST ongoing effort? (Choose two.)

- **A.** Create an approval rule manually on every pull request that targets the main branch.
- **B.** Create a repository trigger that invokes a Lambda function to revert direct pushes to the main branch.
- **C.** Create an approval rule template that requires two approvals for the main branch, and associate it with the repositories.
- **D.** Attach a resource-based policy to each repository that denies codecommit:GitPush to the main branch.
- **E.** Attach an IAM policy to the developers that denies pushes and direct changes when codecommit:References is refs/heads/main.

## D1A-009 (Dominio 1, task 1.1)

After moving a CodeBuild project into a VPC so that it can reach a private Amazon RDS database, a team finds that builds time out while downloading packages from a public registry. The project uses two public subnets whose route table sends 0.0.0.0/0 to an internet gateway. The security group allows all outbound traffic. Which change resolves the issue?

- **A.** Enable auto-assign public IPv4 addresses on both public subnets.
- **B.** Add an inbound rule to the project security group that allows HTTPS return traffic from 0.0.0.0/0.
- **C.** Enable privileged mode so that the build container can use the host network.
- **D.** Move the project to private subnets whose route table sends 0.0.0.0/0 to a NAT gateway.

## D1A-010 (Dominio 1, task 1.1)

A company uses a V2 type pipeline that deploys to production with CloudFormation. After each deployment, the company wants to watch a CloudWatch alarm for 30 minutes. If the alarm enters the ALARM state, the production stage must return to the last successful version without human intervention. The company wants to minimize custom code. Which solution meets these requirements?

- **A.** Configure an on success condition on the production stage with a CloudWatchAlarm rule, a wait time of 30 minutes, and a rollback result.
- **B.** Add a manual approval action after the deployment, and send the alarm notification to the approvers by using Amazon SNS so that they can reject the release.
- **C.** Add a Lambda invoke action that polls the alarm for 30 minutes and calls the CloudFormation API to restore the earlier template.
- **D.** Configure an entry condition on the production stage with a CloudWatchAlarm rule, a wait time of 30 minutes, and a skip result.

## D1A-011 (Dominio 1, task 1.1)

A DevOps engineer creates a pipeline with CloudFormation. The template includes an AWS::CodeConnections::Connection resource for a GitHub organization and a source action that uses it. The stack is created successfully, but the source action fails and reports that the connection is not available. What should the engineer do?

- **A.** Add a DependsOn attribute so that the pipeline is created after the connection resource.
- **B.** Store a GitHub personal access token in Secrets Manager and reference it in the connection resource.
- **C.** Complete the pending connection in the AWS console by authorizing it with GitHub, and then run the pipeline again.
- **D.** Change the source action provider from CodeStarSourceConnection to CodeConnections in the pipeline definition, and update the stack.

## D1A-012 (Dominio 1, task 1.1)

A CodeBuild project must read a database password that is stored in AWS Secrets Manager in a different AWS account. The secret is encrypted with the aws/secretsmanager key. The CodeBuild service role already has the secretsmanager:GetSecretValue permission for the secret ARN. The build fails with an access error. Which TWO actions are required to grant access? (Choose two.)

- **A.** Replicate the secret to the CodeBuild account by using the multi-Region replication feature.
- **B.** Encrypt the secret with a customer managed key, and allow the CodeBuild role to decrypt with that key in the key policy and in the role's policy.
- **C.** Copy the secret value to a PLAINTEXT environment variable in the CodeBuild project.
- **D.** Attach a resource policy to the secret that allows the CodeBuild service role to call secretsmanager:GetSecretValue.
- **E.** Edit the key policy of the aws/secretsmanager key to allow the CodeBuild account.

## D1A-013 (Dominio 1, task 1.1)

A pipeline builds a container image with CodeBuild and performs a blue/green deployment with the Amazon ECS (blue/green) CodeDeployToECS action. The action fails because the input artifact is larger than the allowed size. The input artifact is the complete source repository, which contains large media files. The media files must stay in the repository. What is the MOST appropriate solution?

- **A.** Request a quota increase for the maximum artifact size of the CodeDeployToECS action.
- **B.** Have CodeBuild output an artifact that contains only taskdef.json, appspec.yaml, and imageDetail.json, and use it as the input of the deploy action.
- **C.** Change the output format of the source action to CODEBUILD_CLONE_REF so that the deploy action performs a full Git clone instead of downloading the artifact.
- **D.** Replace the deploy action with a CodeDeploy EC2/On-Premises action, which accepts larger artifacts.

## D1A-014 (Dominio 1, task 1.1)

A company has an on-premises code signing system that must sign artifacts as part of a CodePipeline pipeline. The corporate firewall blocks all inbound connections, but on-premises servers can make outbound HTTPS requests to AWS. There is no VPN or Direct Connect connection. Which solution integrates the signing step into the pipeline?

- **A.** Add a Lambda invoke action that calls the private API of the signing system from a function attached to a VPC.
- **B.** Add a CodeBuild action that connects to the signing system over SSH by using a private key that is stored in Secrets Manager.
- **C.** Add a webhook to the pipeline that the signing system exposes through its public IP address.
- **D.** Create a custom action type, and run an on-premises job worker that polls CodePipeline for jobs and reports the result.

## D1A-015 (Dominio 1, task 1.1)

A company defines a pipeline in CloudFormation with a CodeCommit source action and an EventBridge rule that starts the pipeline on changes to the main branch. After deployment, every commit starts two executions of the pipeline. The company wants one execution for each commit and wants to keep event-based detection. What should a DevOps engineer do?

- **A.** Set PollForSourceChanges to false in the configuration of the source action.
- **B.** Delete the EventBridge rule and rely on the default behavior of the source action.
- **C.** Change the pipeline execution mode to QUEUED so that duplicate executions are merged.
- **D.** Remove the codepipeline:StartPipelineExecution permission from the role that the EventBridge rule uses.

## D1A-016 (Dominio 1, task 1.1)

A team wants a CodeBuild stage that builds container images for x86 and ARM in parallel after unit tests pass, and then publishes one multi-architecture manifest. The three steps must run in one CodePipeline action. Which solution meets these requirements?

- **A.** Configure a batch build that uses build-matrix with both architectures, and publish the manifest in the post_build phase of each build.
- **B.** Configure a batch build that uses build-fanout with a parallelism value of 2, and publish the manifest from the first build.
- **C.** Configure a batch build that uses build-graph with dependencies between the tests, the two image builds, and the manifest build.
- **D.** Configure a batch build that uses build-list with four builds, and set fast-fail to true to enforce the order.

## D1A-017 (Dominio 1, task 1.1)

An operations team must be able to approve releases in the Prod stage of a pipeline named orders. The team must not be able to edit the pipeline or approve actions in other stages. The approval action is named ApproveRelease. Which IAM configuration follows the principle of least privilege?

- **A.** Attach the AWSCodePipeline_FullAccess managed policy, and add an explicit deny for codepipeline:UpdatePipeline.
- **B.** Allow codepipeline:PutApprovalResult on the ARN that ends in orders/Prod/ApproveRelease, and allow read actions on the pipeline.
- **C.** Allow codepipeline:PutJobSuccessResult on the ARN that ends in orders/Prod, and allow read actions on the pipeline.
- **D.** Allow codepipeline:PutApprovalResult on all resources, and add a condition to the statement that matches the name of the production stage.

## D1A-018 (Dominio 1, task 1.1)

A CodePipeline deploy action in account A deploys a CloudFormation stack to account B. The action declares roleArn with a cross-account role in account B and specifies a CloudFormation execution role, also in account B, in the RoleArn configuration property. The action fails with the message 'is not authorized to perform: iam:PassRole'. Artifacts are read successfully. What should a DevOps engineer change?

- **A.** Add iam:PassRole for the cross-account role to the policy of the CloudFormation execution role in account B.
- **B.** Add account A as a trusted principal in the trust policy of the CloudFormation execution role.
- **C.** Add sts:AssumeRole for the CloudFormation execution role to the pipeline service role in account A.
- **D.** Add iam:PassRole for the CloudFormation execution role to the policy of the cross-account role in account B.

## D1A-019 (Dominio 1, task 1.1)

A company builds a Java application with CodeBuild. Builds start once or twice each day and spend 6 minutes downloading the same Maven dependencies. The project runs in a VPC because the integration tests use a private database. The company wants to reduce the build time without provisioning permanent capacity. Which solution should a DevOps engineer implement?

- **A.** Enable local caching with the custom cache mode for the Maven repository directory, and keep the current VPC configuration.
- **B.** Create a reserved capacity fleet with one instance, and assign the project to the fleet.
- **C.** Configure an Amazon S3 cache for the Maven repository directory, with a cache key based on a hash of the pom.xml file.
- **D.** Enable local caching with the Docker layer cache mode, and enable privileged mode.

## D1A-020 (Dominio 1, task 1.1)

A company runs a V2 type pipeline in SUPERSEDED mode. A deployment to the Prod stage succeeded yesterday, but today's deployment introduced a defect that alarms did not detect. An engineer wants to use CodePipeline stage rollback to return Prod to yesterday's execution. Which TWO conditions must be true for the rollback to work? (Choose two.)

- **A.** Yesterday's execution completed successfully in the Prod stage.
- **B.** The source repository still has yesterday's commit at the head of the main branch.
- **C.** The Prod stage contains a manual approval action that can reject the current execution.
- **D.** The pipeline is changed to PARALLEL mode before the rollback starts.
- **E.** Yesterday's execution ran on the current version of the pipeline structure.

## D1A-021 (Dominio 1, task 1.2)

A company stores its code in CodeCommit. The company wants CodeBuild to run unit tests automatically whenever a pull request that targets the main branch is created or updated. The build must test the code of the source branch. Which solution meets these requirements?

- **A.** Create a CodeCommit repository trigger for pull request events that invokes the CodeBuild project directly.
- **B.** Create an EventBridge rule for CodeCommit pull request state changes that targets CodeBuild and passes the source commit as sourceVersion.
- **C.** Enable a CodeBuild webhook with PULL_REQUEST_CREATED and PULL_REQUEST_UPDATED event filters for the repository.
- **D.** Create an EventBridge rule for CodeCommit referenceUpdated events on the main branch that targets CodeBuild and passes the new commit ID.

## D1A-022 (Dominio 1, task 1.2)

A CodeBuild project runs the command 'npm test | tee test.log' in the build phase. The test report in the CodeBuild console shows 4 failed test cases, but the build succeeds and CodePipeline deploys the application. The company wants failed tests to stop the pipeline and wants to keep the log file. What should a DevOps engineer do?

- **A.** Add a manual approval action after the build so that a reviewer can check the test report.
- **B.** Configure the report group to export the raw test results to Amazon S3.
- **C.** Set on-failure to ABORT for the build phase of the buildspec.
- **D.** Use bash as the shell, and run set -o pipefail in the same command block before the tests.

## D1A-023 (Dominio 1, task 1.2)

A company uses CodePipeline to build container images, push them to Amazon ECR, and deploy them to Amazon ECS. A new policy states that images with any critical vulnerability must not be deployed. ECR scan on push is enabled, but images with critical findings are still being deployed. The company wants the solution with the LEAST custom code. What should a DevOps engineer do?

- **A.** Add an InspectorScan action in ECRImageScan mode before the deploy action, and set the critical threshold to 0.
- **B.** Change the ECR registry to enhanced scanning with continuous scan so that ECR rejects vulnerable images.
- **C.** Create an EventBridge rule for scan findings that sends a notification to the security team through an Amazon SNS topic.
- **D.** Add a CodeBuild action that runs a script to wait for the scan, read the findings, and exit with an error code.

## D1A-024 (Dominio 1, task 1.2)

A team uses CodeDeploy to run blue/green deployments for an Amazon ECS service behind an Application Load Balancer. The team wants automated API tests to run against the new task set before any production traffic reaches it. If the tests fail, the deployment must roll back. Which TWO steps should the team take? (Choose two.)

- **A.** Add a ValidateService hook to the AppSpec file that runs a shell script on the container instances.
- **B.** Configure a test listener on the load balancer in the CodeDeploy deployment group.
- **C.** Run the tests from a Lambda function in the AfterAllowTraffic hook, and return an error if a test fails.
- **D.** Run the tests from a Lambda function in the AfterAllowTestTraffic hook that calls PutLifecycleEventHookExecutionStatus.
- **E.** Add a manual approval action to the pipeline after the CodeDeploy action finishes.

## D1A-025 (Dominio 1, task 1.2)

A mobile company releases an Android application. Customers report defects that appear only on certain device models and OS versions. The company uses CodePipeline and has an existing Appium test suite. The company wants to run the suite on real devices for every release and to stop the release if tests fail. Which solution requires the LEAST operational effort?

- **A.** Run Android emulators in a CodeBuild project with privileged mode, and execute the Appium suite for each OS version.
- **B.** Create CloudWatch Synthetics canaries that run the Appium suite on a schedule and raise an alarm on failures.
- **C.** Add an AWS Device Farm test action to the pipeline, with a device pool that contains the affected models and versions.
- **D.** Launch Amazon EC2 instances with physical devices attached, and use a Step Functions state machine to run the Appium suite.

## D1A-026 (Dominio 1, task 1.2)

A company's unit test suite contains 3,000 independent test files and takes 55 minutes in one CodeBuild build. Increasing the compute size did not reduce the time because the tests are single-threaded. The company wants results in about 10 minutes, with test files staying on the same shard when new files are added. Which solution meets these requirements?

- **A.** Use a batch build with build-matrix, and define one environment variable for each group of tests.
- **B.** Use a batch build with build-fanout, and run codebuild-tests-run with the stability sharding strategy.
- **C.** Use a batch build with build-fanout, and run codebuild-tests-run with the equal-distribution sharding strategy.
- **D.** Use a pipeline in PARALLEL mode, and start one execution for each directory of tests.

## D1A-027 (Dominio 1, task 1.2)

A retail company must confirm before each major release that its application supports 50,000 concurrent users from three AWS Regions. A single CodeBuild project that runs JMeter reaches its CPU limit at 3,000 users. The company wants to keep the existing JMeter scripts and avoid building its own load generation platform. Which solution meets these requirements?

- **A.** Deploy the Distributed Load Testing on AWS solution, configure task counts in the three Regions, and start the tests from the pipeline.
- **B.** Create CloudWatch Synthetics canaries in the three Regions, and increase the run frequency and the number of canaries until the target load is reached.
- **C.** Use AWS Fault Injection Service to add CPU stress to the application instances while CodeBuild runs the JMeter scripts.
- **D.** Use an AWS Device Farm device pool in each Region to run the JMeter scripts from real devices at the same time.

## D1A-028 (Dominio 1, task 1.2)

A platform team wants to give developers fast feedback on CloudFormation templates in every build. The build must fail when a template contains an invalid resource property, and it must also fail when a template violates company rules, such as unencrypted S3 buckets. No resources can be created during these checks. Which TWO actions should the team add to the CodeBuild project? (Choose two.)

- **A.** Deploy each template to a sandbox account, and use AWS Config rules to evaluate the resources.
- **B.** Run cfn-guard validate with rules that express the company requirements.
- **C.** Run Amazon Inspector enhanced scanning on the repository that stores the templates.
- **D.** Run cfn-lint against the templates to check them against the resource specifications.
- **E.** Create a change set for each template, and execute it with rollback on failure enabled.

## D1A-029 (Dominio 1, task 1.2)

A pipeline must run a system test workflow after each deployment to staging. The workflow starts a data load, waits up to 40 minutes for it to finish, runs three validations in parallel, and retries failed validations. The pipeline must stop if the workflow fails. The company wants to minimize custom orchestration code. Which solution meets these requirements?

- **A.** Add a Lambda invoke action that runs the complete workflow in one function with the maximum timeout.
- **B.** Add a CodePipeline Step Functions action that starts an Express state machine that implements the workflow.
- **C.** Add an EventBridge rule that starts a Step Functions state machine when the staging stage succeeds.
- **D.** Add a CodePipeline Step Functions action that starts a Standard state machine that implements the workflow.

## D1A-030 (Dominio 1, task 1.2)

A company wants to verify in its staging pipeline that an application keeps serving requests when Amazon EC2 instances in the Auto Scaling group are stopped. The check must run automatically after each staging deployment, must end immediately if the error rate exceeds a threshold, and must fail the pipeline in that case. Which THREE steps should a DevOps engineer take? (Choose three.)

- **A.** Create an AWS FIS experiment template that stops a percentage of the instances that have a staging tag.
- **B.** Create a CloudWatch Synthetics canary with visual monitoring, and compare screenshots before and after the deployment.
- **C.** Configure a CloudWatch alarm on the error rate as a stop condition of the experiment template.
- **D.** Add an AWS FIS deploy action to the pipeline, and set the experiment template as its input artifact.
- **E.** Add a CodeBuild action that starts the experiment, polls its state, and exits with a nonzero code if the state is stopped or failed.
- **F.** Configure a stop condition that resumes the experiment when the CloudWatch alarm returns to the OK state.
