# Azure deployment pipeline

Source: the Notion guide "Deployment Path — Azure Container Apps (Planned)", section 8, narrowed by the owner to a deployment that only the owner's merged changes can start, and that needs no manual start. The guide is a plan, not a record of tested behavior.
A change preview on pull requests was considered and deferred to a later specification.

## Problem

The infrastructure is defined and validated on a computer, but nothing can deploy it except manual commands on the owner's computer.
The repository is public, so any cloud access given to automation must resist misuse by outside contributors, must not rely on a stored long-lived cloud credential, and must never expose a real secret to pull request runs.
The owner needs a deployment that runs through repository automation without a manual start, deploys only changes the owner has merged, shows what it would change before it applies them, and reads its secrets and cloud identifiers from repository settings that only the owner can access and its other non-secret values from the reviewed parameter file.

## Behavior

- A deployment starts automatically when a change that touches the infrastructure definitions, the parameter file, or the deployment automation reaches the default branch; a change that touches none of them starts nothing.
  No pull request, fork, schedule, or other event starts one, and the owner needs no manual action.
- The owner may also start a run by hand, either to show the changes without applying them or to repeat a run; this is optional.
- Only the repository owner's changes deploy, enforced twice: repository access gives no other account the right to change the default branch or start a run, and the run itself checks that the account that caused it is the owner.
  A run caused by any other account is refused before any cloud sign-in and changes nothing.
- A deployment uses only definitions from the default branch; a manual start from any other branch is refused before any cloud sign-in, and a change on another branch starts no deployment.
- An automatic run always applies its changes.
  A run started by hand may instead only show what it would change; that run ends after the preview and changes nothing in the cloud environment.
- Because a merge deploys, nothing previews a change before it is merged; the owner accepts that until a pull request preview exists.
- A run first checks that the definitions are valid and shows the resulting changes in the run summary; if the check fails, nothing in the cloud environment changes.
- A run that applies changes does so only after that check and preview succeed.
- The deployment signs in with a short-lived federated identity issued for each run; no long-lived cloud password, key, secret, or certificate is stored in the repository or its settings.
- The identity is trusted only for runs of this repository that deploy from the default branch, and a token from any other repository, branch, or context is rejected.
- The identity holds the built-in contributor rights on the subscription, which let it create the non-production resource group and deploy the defined resources but give it no right to grant access to anyone.
  The subscription is shared with other resources and the owner accepts that for now, so narrowing these rights is deferred.
- To limit that exposure, a run changes only the resource group named by the convention and the resources inside it, and never reads or changes any other resource in the subscription.
- When the resource group named by the convention does not exist, an applying run creates it in Canada Central with the owner, environment, and purpose tags before deploying; a show-only run creates nothing and shows the group and every resource as new.
- The real values of the four secure parameters and the tenant, subscription, and client identifiers are read from the secret settings of a repository environment for the non-production environment, so they are masked.
  The other non-secret values the deployment needs are read from the committed parameter file, which is reviewed with the code, so no non-secret value is kept in two places.
  Only the owner can read or change those settings, because the owner is the only account with write or administrative access to the repository.
- The environment is limited to the default branch, so those settings are available only to runs on it; no pull request run, fork, or other branch can read them.
- The resource group and the identity are named by one convention built from the owner, environment, and purpose values already in the parameter file, so no name is chosen by hand or recorded in a second place.
- The show-only run and the applying run use the same identity and rights, and only the owner can cause either.
- Real secret values never appear in source files, parameter files, outputs, logs, or run summaries.
- The run summary lists each change's type, resource type, and resource name, and the public address of the content service; it lists no property values.
- After applying, the run succeeds only when the deployment itself completed successfully and the content service then answers a request to the root path of its public address with a success or redirect response; the run retries for a bounded time to allow the service to start from zero instances.
- Only one deployment runs at a time; a run caused while another is running waits for it.
- A run caused before the owner's one-time setup is finished fails visibly at sign-in and changes nothing in the cloud environment.
- A run that fails reports a visible reason, leaves the environment as it is, and never falls back to a stored credential.
- The automation may only read repository content and request an identity token; it cannot write to the repository, pull requests, or releases.
- Every third-party step the deployment uses is pinned to an immutable version.
- The existing baseline check continues to run without any cloud sign-in and does not depend on the deployment.
- The owner creates the identity, its trust relationship, its role assignment, and the repository environment with its secret settings once, by documented steps that can be reviewed before they are run.
  The steps include recording the owner's review of the cost estimate, and they are finished before the first deployment-starting change is merged, because that merge deploys.
  No agent runs a command that changes the cloud environment or repository settings, and no agent sees a real secret value.
- The owner records in the repository only non-secret identifiers that the automation needs.

## Acceptance criteria

- AC1: A deployment starts automatically when a change touching the infrastructure definitions, the parameter file, or the deployment automation reaches the default branch, and a change touching none of them starts none; no pull request, fork, schedule, or other event starts one, and a start by hand is available but not required.
- AC2: A run caused by any account other than the repository owner, by a change reaching the default branch or by a manual start, is refused before any cloud sign-in and changes nothing.
- AC3: A manual start from any branch other than the default branch is refused before any cloud sign-in and changes nothing, and a change on another branch starts no deployment.
- AC4: A run started by hand in show-only mode lists the resources to be created, changed, or deleted in its run summary and changes nothing in the cloud environment.
- AC5: Every automatic run, and every manual run in applying mode, shows the changes in its summary before applying them, and when the validity check fails, no resource in the cloud environment changes.
- AC6: The identity can create the non-production resource group, with its tags and region, and deploy the defined resources, and an attempt to grant access to anyone is denied.
- AC7: The trust relationship accepts identity tokens only from this repository's default-branch deployments, and a token from another repository, branch, or context is rejected.
- AC8: The real values of the four secure parameters and the tenant, subscription, and client identifiers are read only from the secret settings of the non-production repository environment, the other non-secret values only from the committed parameter file, and the environment is limited to the default branch, so the secret settings are unavailable to pull request runs, forks, and other branches.
- AC9: Only the repository owner has write or administrative access to the repository, so only the owner can read or change its secret settings.
- AC10: No real secret value appears in source files, parameter files, outputs, logs, or run summaries, and a search of the repository and of a deployment run's output finds none.
- AC11: The run summary lists only each change's type, resource type, and resource name, and the public address of the content service, with no property values.
- AC12: An applying run succeeds only when the deployment completed successfully and the content service answers a request to the root path of its public address with a success or redirect response within a bounded time, and a failed answer is visible as a failed run that leaves the environment as it is.
- AC13: Two deployments caused together do not run at the same time, and the later one waits.
- AC14: Cloud sign-in uses a short-lived federated identity, and the repository and its settings contain no long-lived cloud password, key, secret, or certificate.
- AC15: The workflow's permissions are limited to reading repository content and requesting an identity token.
- AC16: Every third-party step in the deployment is pinned to an immutable version.
- AC17: When cloud sign-in or a deployment fails, the run fails with a visible reason and does not retry with a stored credential.
- AC18: The baseline check runs and reports its result without any cloud sign-in, whether or not a deployment runs or fails.
- AC19: Documented one-time steps create the identity under the name given by the naming convention, its trust relationship and role assignment, and the repository environment with its secret settings including the subscription, and record the cost estimate review, all before the first deployment-starting change is merged; the resource group is created by an applying run under the same convention; they can be reviewed before being run, and no agent runs them or sees a real secret value.
- AC20: Following the documented steps on an empty subscription, then merging as the owner a change that touches the infrastructure definitions, yields the deployed environment with no further manual step, and a show-only run started by hand also works.
- AC21: In a subscription that holds other resources, a show-only run and an applying run list and change only the convention-named resource group and its contents, and every other resource in the subscription is unchanged.
- AC22: A change that reaches the default branch before the one-time steps are finished produces a run that fails visibly at sign-in and changes nothing in the cloud environment.
- AC23: The independent verifier reports pass, fail, or unproven for each criterion; criteria that need a real cloud environment or real repository settings are reported as unproven and are not inferred.

## Out of scope

- A change preview on pull requests, a second read-only identity, and placeholder secret values for pull request runs; these are deferred to a later specification.
- A separate approval step for deployments; the owner's merge to the default branch is the gate.
- Narrowing the deployment identity's rights below the built-in contributor rights on the subscription.
- Scheduled deployment, automatic restore after a failed health check, teardown of the environment, and restoring database contents.
- Automated checking of the cost estimate review; the owner records it in the one-time steps.
- Turning on the repository setting that requires pinned third-party steps, and pinning the steps in existing workflows.
- Generating and rotating secret values.
- A dedicated secret store; the owner intends to move secrets there in a later change.
- Detection and upgrade of new service releases.
- Frontend hosting, custom domain, DNS for the public service name, and cross-origin settings.
- Backup, restore, and recovery rehearsal.
- A production environment or any second environment.
- Closing the weak-test findings and other gaps left in the infrastructure baseline.

## Open questions

- A merge now creates and changes cloud resources, and nothing previews the change first. Is that acceptable until the pull request preview exists, or should that preview come before the first deployment?
- Should the optional manual start stay, for a show-only run and a repeat after a failure, or be removed so that merging is the only way to deploy?

The time limit and retry interval for the root-path request, and the exact list of changes that count as deployment-starting, are set by the plan.
