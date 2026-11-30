# Plan: Azure deployment pipeline

Specification: [spec.md](spec.md), accepted by the owner on 2026-11-29 (AC1-AC23), then amended the same day so that a merge to the default branch deploys automatically.

## Summary

The plan adds one owner-only workflow, started by a merge to the default branch or by hand, that signs in with a short-lived federated identity, previews, optionally applies, creates the resource group itself, and then checks the service.
It was written before implementation, as `AGENTS.md` requires.
No cloud resource exists, and nothing in this plan authorizes the agent to create one.

Constraints that shape the design:

- The agent never runs cloud or repository-settings commands and never sees a secret.
  The guard hook `block-azure-az.mjs` also blocks `az` except lint, version, and `build --stdout`.
- Everything checkable offline (static tests, Bicep lint and build, script tests with fixtures) is done in the repository.
  Everything that needs the real subscription, the real environment, or a second account stays UNPROVEN.
- The cloud behavior was researched in the Microsoft Learn and GitHub documentation on 2026-11-29 (findings below); items the documentation does not settle stay marked for the offline spike or the first real run.

## Research findings

| Finding | Source | Effect on the plan |
| --- | --- | --- |
| A subscription-scope file can create a resource group and deploy a module scoped to the new group; this is the documented pattern. | Bicep modules and subscription deployments pages | Confirms the `deploy.bicep` wrapper. |
| What-if is supported at subscription scope, and it needs the same permissions as the deployment itself (write access to the resources and all `Microsoft.Resources/deployments` operations). | ARM what-if page | A read-only identity cannot preview, so the show-only run uses the deployment identity, as the spec says. A read-only pull request preview is a harder follow-up and needs a custom role. |
| What-if behavior for a group that does not exist yet is not documented in the pages read. | Same | Stays unproven until the first real preview. |
| A `.bicepparam` file may read environment variables with `readEnvironmentVariable`. With a `.bicepparam` file the CLI needs no template file argument (adding one is an error), and the file argument may be given only once. It needs Azure CLI 2.53.0 or later. | Parameter files and Bicep CLI deployment pages | Settles the secrets-passing mechanism: no generated file is needed. Commands omit the template file. |
| What-if JSON is available through `--no-pretty-print`. | What-if page | Input for `summarize-whatif.mjs`. |
| The federated credential's subject must match the token's subject exactly, pattern matching is not supported, and a mismatch fails silently. The job must declare the environment and `id-token: write`, or GitHub issues a branch or pull request subject that is refused. | Entra federated credential pages | The subject format below is critical. |
| For repositories created after 15 July 2026 the subject is `repo:<OWNER>@<OWNER-ID>/<REPO>@<REPO-ID>:...`. This repository was created on 2026-11-27, and its settings report the immutable format with prefix `repo:TQKNG@83807651/ContentHub@1473937520`. The environment form is therefore `repo:TQKNG@83807651/ContentHub@1473937520:environment:nonprod`. | GitHub OIDC reference, repository settings read on 2026-11-29, Microsoft Learn | Replaces the name-based subject in the earlier draft. Owner and repository IDs survive a rename. |
| Either an Entra app registration or a user-assigned managed identity can hold the federated credential; each app or identity allows 20 credentials with unique issuer and subject pairs. | Azure login with OIDC page | An app registration is kept, because a managed identity needs a resource group that does not exist before the first run. |
| Microsoft's own pipeline guide stores the three identifiers as secrets and recommends limiting the environment to the main branch. | Deploy to Azure infrastructure with GitHub Actions | Matches the plan. |

## Files that change

| File | Purpose |
| --- | --- |
| `infra/deploy.bicep` | `targetScope = 'subscription'`. Creates the one resource group (convention name, Canada East, owner, environment, and purpose tags) and deploys `main.bicep` as a module scoped to it. Forwards the four secure parameters and the `serviceHostname` output. |
| `infra/deploy.bicepparam` | Non-secret values, plus the four secure parameters read from process environment variables, so no secret is in any file. |
| `infra/scripts/summarize-whatif.mjs` | Reads what-if JSON and writes only change type, resource type, and resource name to the run summary. |
| `infra/scripts/check-service.mjs` | Requests the root path of the service address, accepts 2xx or 3xx without following redirects, and retries until a deadline. |
| `.github/workflows/deploy.yml` | The only workflow with cloud access. |
| `infra/SETUP.md` | The reviewable one-time owner steps and checklist. |
| `infra/deploy.test.mjs`, `infra/scripts/*.test.mjs` | Static and fixture tests. The test command in `check-baseline.sh` and `AGENTS.md` gains `infra/scripts/*.test.mjs`; the shell does not expand `**` recursively, so the glob is listed explicitly. |
| `.github/scripts/check-baseline.sh` | Also lints `infra/deploy.bicep`. |
| `.claude/hooks/block-azure-az.mjs` and its test | Allows `az bicep build-params --stdout` so parameter files can be checked offline. |
| `AGENTS.md`, `README.md` | Commands, layout, and the tree entries. |

Unchanged: `infra/main.bicep`, `infra/main.bicepparam`, and `.github/workflows/ci.yml`, which stays the only required check.

## Design

**Subscription-scope wrapper.** The run must create the resource group, and a show-only run must work before the group exists.
A wrapper at subscription scope lets both what-if and apply run from one template.
AC21 becomes checkable: the wrapper declares exactly one resource group and one module, both inside it.
`main.bicep` is untouched, so the 001 tests and proofs are not disturbed.

**Naming convention, in one place (`deploy.bicep`).** `rg-<owner>-<purpose>-<environment>`, giving `rg-tqkng-contenthub-cms-nonprod`.
The identity follows the same pattern, `id-<owner>-<purpose>-<environment>-deploy`, and `SETUP.md` derives it from the same three values.

**Workflow `deploy.yml`.**

- Triggers: a `push` to `main` that touches one of eight listed deployment inputs (`.github/workflows/deploy.yml`, `infra/main.bicep`, `infra/main.bicepparam`, `infra/deploy.bicep`, `infra/deploy.bicepparam`, `infra/modules/**`, and the two deployment scripts), and `workflow_dispatch` with a `mode` input (`preview` by default, or `apply`).
  Tests, documents, and specifications are not in the list, so they start nothing. No `pull_request`, `pull_request_target`, or `schedule` key exists, and a test pins the exact path list.
- A push has no `mode` input, so the apply and service-check steps run unless a manual start chose `preview` (`if: inputs.mode != 'preview'`).
- Permissions: `contents: read` and `id-token: write` only.
  Concurrency group `deploy` without cancellation.
- One job bound to the `nonprod` environment, whose deployment-branch rule allows only `main`.
  A run from another branch stops before secrets load, and an explicit check also compares the ref to the default branch.
- Step order: owner check, branch check, pinned checkout, sign-in, validate, what-if, summarize, apply (unless a manual start chose `preview`), service check.
  The owner check fails unless the triggering actor equals the repository owner, and both checks run before checkout and sign-in, so a refused run touches no cloud.
- The apply step stops with an error when the deployment returns an empty or `None` service address, and the service check accepts only a host name that contains a dot.
- Sign-in uses the pinned login action with client, tenant, and subscription identifiers from the environment's secrets. No stored credential field is used.
- Commands are `az deployment sub validate`, `az deployment sub what-if --no-pretty-print`, and `az deployment sub create`, each with `--location canadaeast --parameters infra/deploy.bicepparam` and no template file argument.
- Secrets arrive as step environment variables read by `deploy.bicepparam`. No shell tracing, no debug flags, and the deployment output is limited to `serviceHostname`.
- Every third-party `uses:` is pinned to a full commit SHA.
  The SHAs are resolved read-only at implementation time and never invented.
- No `continue-on-error` and no fallback branch; a failure stops the run with a visible message.
- The service check runs only after a successful apply, takes the host from the deployment output, and gives up after 10 minutes with 15-second intervals, to cover a cold start and image pull.

**One-time owner steps (`infra/SETUP.md`), run by the owner only.** The file holds commands to review first; no agent runs them.

1. Review `infra/COST.md` in the pricing calculator and fill its Review fields (the spec 001 AC16 gate).
2. Create an Entra app registration and service principal named by the convention.
3. Add a federated credential with the GitHub token issuer (`https://token.actions.githubusercontent.com`), the audience `api://AzureADTokenExchange`, and the subject `<prefix>:environment:nonprod`, where `<prefix>` is read from the repository's OIDC settings (`sub_claim_prefix`, currently `repo:TQKNG@83807651/ContentHub@1473937520`) rather than typed from memory.
   A subject mismatch fails silently, so the steps also tell the owner how to read the subject from a failed sign-in.
4. Assign Contributor to that principal on the subscription.
5. Create the `nonprod` environment with a custom branch policy allowing `main` only, and read the policy back to confirm it lists only `main`.
   The trust accepts any run that uses the environment, so this rule is what limits sign-in to the default branch.
6. Set the environment secrets: tenant, client, and subscription identifiers, and the four deployment secrets, entered at a prompt so values never reach shell history or an agent. Generate the random values locally.
7. Confirm in the repository's collaborator settings that the owner is the only writer.

## Order of work

0. Done: rename the unpushed branch to `feat/azure-deployment-pipeline`.
1. Spike, offline only: compile a subscription-scope wrapper with the Bicep linter and `build --stdout`, and check that `deploy.bicepparam` builds with placeholder environment variables.
   Environment-variable parameters are documented, so the generated-file fallback is used only if the build fails.
   Result on 2026-11-29: `az bicep lint --file infra/deploy.bicep` reports nothing, and `az bicep build-params --stdout` (Bicep 0.49.2) builds `deploy.bicepparam` with placeholder variables and resolves all ten parameters. The fallback is not needed.
   The build output echoes the variable values, so it is run only with placeholders and never in the workflow.
2. Done: extend the guard hook allow-list and its tests.
   `az bicep build-params --stdout` is allowed, optionally prefixed by the four known deployment variable names with plain placeholder values; writing a file or any other prefix is still denied.
3. Done: write `deploy.bicep` and `deploy.bicepparam`; add the lint to `check-baseline.sh`.
4. Done: write `summarize-whatif.mjs` and `check-service.mjs`, tests first: fixture what-if JSON with property values and secret lookalikes, and a local HTTP server for 200, 302, 500, and slow-start cases.
5. Done: write `deploy.yml` and `deploy.test.mjs`.
6. Done: write `SETUP.md`; update `AGENTS.md` and `README.md`.
7. Done: run `bash .github/scripts/check-baseline.sh`, then the `verifier` agent in a fresh session, then fix its findings (see "Verifier findings and resolutions"). The pull request is opened only after the owner confirms.
8. Owner: run the setup, then one preview run, then one apply run. Record the results here.

## Risks

- **Spec amendment, AC8 (approved by the owner on 2026-11-29).** Non-secret values come from the committed parameter file, and the environment holds only the secrets and the three cloud identifiers.
  This matches `AGENTS.md` and spec 001, which require parameter files for non-secrets, and keeps each value in one place.
- **A silent trust failure.** The subject uses the immutable format with numeric owner and repository IDs.
  A wrong subject gives no error, only a refused sign-in, so `SETUP.md` reads the prefix from the repository's settings and a test checks that the documented format matches the one in the plan.
- **What-if before the resource group exists** is not documented in the pages read.
  If a first show-only run lists the group but not every nested resource, it is weaker than AC4 and the spec needs a note. This is verified in the first real preview, not assumed.
- **A read-only preview is not possible.** What-if needs the same permissions as the deployment, so the pull request preview deferred to a later specification will need a custom role rather than Reader.
- **Passing four secrets.** Environment-variable references in `deploy.bicepparam` hold only variable names, not values.
  Read literally, spec 001's rule that parameter files contain no secret settings still holds; a test and a note record this, and `main.bicepparam` stays unchanged.
- **A merge deploys, with no preview before it.** The owner accepted this on 2026-11-29 until a pull request preview exists.
  The only safeguards are the owner's review of the diff, the validate and what-if steps inside the run, and the health check; a bad merge deploys immediately and is fixed forward.
- **The first deployment-starting merge is the first deployment.** The merge that brings this workflow to `main` touches `deploy.yml` and `infra/`, so it runs the workflow.
  The owner finishes `infra/SETUP.md` (including the cost review) first, or accepts one run that fails visibly at sign-in. GitHub may create an empty `nonprod` environment on that run; the setup steps update it.
- **The push actor.** The owner check compares the account that caused the run to the repository owner, which for a squash merge through the page is the account that merged; a merge by another account or a bot is refused.
- **Contributor on a shared subscription** is accepted.
  AC21's static check guarantees the template, not the role.
- **Root path returns a redirect**, which the check accepts.
  If a healthy service ever returns 4xx at the root, switch to its ping path.
- **Local Node is older than CI.** This computer runs Node 16.20.2, which has no global `fetch`, so `check-service.mjs` uses the built-in `http` and `https` modules and the tests pass on both Node 16 and the runner's newer version.
  The Node 16 runner reports results per file, so the mutation checks listed under Validation were run to confirm the tests can fail.
- **Pinned versions.** `actions/checkout` v7.0.1 (`3d3c42e…`, 2026-07-17) and `azure/login` v3.1.0 (`a641126…`, 2026-09-10) were resolved from the GitHub API on 2026-11-29, and their `action.yml` files confirm the inputs used.
- **Pinning covers only the new workflow.**
  `ci.yml` and `release.yml` keep their tags until a separate change.
- **Unproven until a real run:** AC2 (a second account), AC3, AC6, AC7, AC20, and the spec 001 items (Directus on Azure SQL, license activation, and reachability through the private endpoint).

## Proof by acceptance criterion

"Static" means a text test on the committed files. "Fixture" means a script test with sample data.

| Criterion | Proof offline | Needs the real environment |
| --- | --- | --- |
| AC1 | Static: only `push` to `main` with the exact path list, and `workflow_dispatch`; seven mutations of the trigger are caught by the mutation script | A real merge that touches a listed path, and one that touches none |
| AC2 | Static: the guard compares the triggering actor and precedes sign-in | A refused attempt by a second account |
| AC3 | Static: an explicit ref check precedes sign-in | The environment's branch rule |
| AC4, AC5 | Static: validate, what-if, and summary precede apply; apply runs unless a manual start chose `preview` | A real preview and a failing-validation run |
| AC6 | None | Contributor works; granting access is denied |
| AC7 | Static: `SETUP.md` documents the environment subject in the immutable format, and the workflow declares the `nonprod` environment | A token from another branch is rejected |
| AC8 | Static: only the seven expected `secrets.` names appear, only in `deploy.yml` and never in a shell command, and no `vars.` is read | The branch-limited environment |
| AC9 | Checklist step | Collaborator settings |
| AC10 | Static: no secret echo or debug flags; repository search | Real run output |
| AC11 | Fixture: the summary has type, resource type, and name only | No |
| AC12 | Fixture: 2xx and 3xx pass, 5xx and timeout fail | The real service on a cold start |
| AC13 | Static: concurrency block | Two simultaneous runs |
| AC14 | Static: the login step has no stored credential fields | Real sign-in |
| AC15 | Static: the exact permissions set | No |
| AC16 | Static: every `uses:` is a 40-character SHA | No |
| AC17 | Static: no `continue-on-error` or fallback | A forced failure run |
| AC18 | Static: `ci.yml` and the baseline script have no sign-in | No |
| AC19 | Static: `SETUP.md` covers each step and the cost review, with no secret values | No |
| AC20 | None | A merge on an empty subscription after the setup |
| AC21 | Static: the wrapper has one resource group and one module scoped to it | The what-if listing in a populated subscription |
| AC22 | Static: no step before sign-in reads a secret or runs a cloud command | A run before the setup fails at sign-in |
| AC23 | Verifier report | Items above stay UNPROVEN |

## Validation

- Baseline: `bash .github/scripts/check-baseline.sh`, which lints `main.bicep` and `deploy.bicep` and runs every test file.
- Tests: `node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs`.
- Compile check without writing a file: `az bicep build --file infra/deploy.bicep --stdout`.
- Mutation check: `node infra/scripts/mutate-workflow.mjs` breaks a copy of `deploy.yml` in 19 known ways (extra triggers, widened paths or branches, unpinned action, `continue-on-error`, weakened or skippable guards, extra permission, secret in a shell command, removed or inverted apply gate, a cloud command before sign-in, a cancelling or shared concurrency group) and fails if `infra/deploy.test.mjs` still passes.
  It changes nothing in the repository, is not part of the baseline check, and caught all 19 on 2026-11-29.
- Final review: run the `verifier` agent in a fresh session on `specs/002-azure-deployment-pipeline`.

## Verifier findings and resolutions

The verifier ran in a fresh context on commits 7bba998..5e9cd8f, found no failing criterion, and listed what stays unproven.

| Finding | Resolution |
| --- | --- |
| Empty or `None` service address would wait 10 minutes before failing | The apply step fails at once, and the host pattern requires a dot. Tests added. |
| No test for AC7 | A test checks the documented command, subject format, issuer, audience, immutable prefix, and that exactly one trust is created. |
| AC19 test only matched words | A naming test ties the `SETUP.md` values to the parameter file, the workflow environment, and the wrapper's group name. |
| AC8 test did not forbid `vars.` | A test forbids it. |
| Service address line untested | A test checks the exact line and that only two summary writes exist. |
| `SETUP.md` did not guard an empty subject prefix | It tells the owner to stop if the prefix is empty or not `repo:`. |
| Trust accepts any run using the environment, so the branch rule is the only limit to `main` | `SETUP.md` reads the rule back, and the plan states the dependency. |
| Plan wording drift (step order, test glob) | Corrected in this file. |

Left open on purpose:

- The pinned SHAs were resolved from the GitHub API and the verifier could not independently confirm the version labels.
- AC9 stays a checklist step, and AC10 for real run output, AC12 for a real cold start, AC13, AC14 for real settings, and AC17 for a forced failure need a real run.
- `ci.yml` and `release.yml` stay unpinned, which the spec places out of scope.

Unproven until a real run: AC1 (a real merge), AC2, AC3, AC4 and AC5 (live), AC6, AC7, AC9, AC12, AC13, AC14, AC17, AC20, AC21 in a populated subscription, and AC22.

## Spec change after the first verification

The owner then asked for no manual start, and the spec was amended (commit `0de5838`) so that a merge to the default branch deploys.
The verifier report above covers the manual-only version.
The trigger, the apply condition, the setup guide, and the tests changed afterwards (see the second verification below), so a second verifier run on this branch was made before the pull request was opened.

## Second verification (commit a72155a)

The verifier found no failing criterion and the same unproven set as before, plus AC1 and AC22 live. It confirmed that no pull request, fork, schedule, or tag event can reach sign-in, that the path list is complete and not too wide, and that a push leaves `inputs` empty so the apply runs.

| Finding | Resolution |
| --- | --- |
| Medium: a preview shared the concurrency group with applies, and GitHub replaces a pending run in a group even when cancelling is off, so a preview could knock out a pending merge-triggered apply | Previews have their own group (`deploy-preview`); every run that can change the cloud shares `deploy`. A test pins the group and the mutation script covers it. |
| Low: `SETUP.md` still called the manual start the gate | Reworded: the owner's merge is the gate. |
| Low: the guard-step tests passed if a guard got an `if:`, and the push test passed with a `tags:` key | Both are tested, and the mutation script covers them. |
| Low: re-running an old run redeploys that run's older commit, which can undo a newer change | `SETUP.md` tells the owner to start a new run from `main` instead of re-running. Not enforced by the workflow: a check against the latest commit would also block a queued run whose later commits touched only documents. Left as a known limit. |
| Info: a JSON parse error message could quote part of the what-if file | The summarizer prints a fixed message for a parse error. |
| The mutation counts in the plan could not be reproduced | The mutation script is committed and the plan cites it. |

Still unproven until real runs: the same list as above, plus the behavior of a real merge, queueing under a real concurrency group, and `azure/login` with empty inputs.

## First deployment (2026-11-30, run 46352382165, commit 8c837c2)

Merging the pull request started the workflow as designed. Evidence from the run:

- Passed: the owner check, the default-branch check, checkout, `azure/login` (so the federated credential, the immutable subject, and the `nonprod` environment secrets work), validate, and preview. The identity's Contributor role was enough to create the resource group and start the deployment.
- Failed at "Apply the changes", with the service check skipped: Azure refused to create the SQL server in Canada Central with `ProvisioningDisabled: Provisioning is restricted in this region`. This is a subscription limit, not a defect of the definitions.
- Left behind, read-only listing of the group: the storage account, the Log Analytics workspace, the virtual network, and the private DNS zone with its link. No database, private endpoint, Container Apps environment, or Directus.

Decision (owner, 2026-11-30): move to Canada East instead of requesting SQL access in Canada Central. The change touches spec 001 (AC14 and its behavior line), spec 002 (the group's region), the allowed value in `main.bicep` and `deploy.bicep`, both parameter files, the three deployment commands, the tests, and the documents.

Consequences:
- A resource group cannot change region, so the old group in Canada Central must be deleted by the owner before the first deployment to Canada East (documented in `infra/SETUP.md`). No agent deletes cloud resources.
- The cost estimate was queried for Canada Central and is unconfirmed for Canada East.
- Canada East may carry the same SQL restriction; only a run shows it.
- Merging this change starts a deployment, because `deploy.bicep` and the parameter files are deployment inputs.

## Second deployment (2026-11-30, run 46353300644, commit 1a08c09)

After the region change and the owner's deletion of the old group, the run passed the same steps and failed at apply again, with a different error: `InvalidDeploymentLocation: The deployment 'CONTENTHUB-NONPROD' already exists in location 'canadacentral'`.
Azure keeps a subscription-level deployment record under its name in the region it was first created in, and the apply used the fixed name `contenthub-nonprod`. This was a defect in the workflow, not a limit of the subscription, and no test could have shown it because it needs a region change.
Fix: the apply names each deployment `contenthub-nonprod-$GITHUB_RUN_ID`, so a new region never meets an old record and each record traces to its run. A test pins the name and the mutation script covers it.

## Later runs and the first running container (2026-11-30)

Runs 3 to 5 each failed in a different module with `ResourceNotFound` or `ParentResourceNotFound` for resources that existed. The workspace's modified time fell inside the failed run, so Azure had applied the change and the deployment service's follow-up read returned 404 (a read-after-write flake after the group was deleted and recreated in another region). Fresh runs by hand converged, and run 6 applied every resource.
Run 6 failed only at the service check. The container console output showed Directus starting normally (database connected, migrations run, server started) while the platform's probe called `GET /server/health` every 10 seconds and received 403, so Container Apps kept restarting a working container and reported it as crashing.
Fix: the startup and liveness probes are TCP probes on port 8055, with a test. A later change can return to an HTTP probe once the endpoints' behavior is known from the running app.
The workflow still checks the root path of the public address, which will show whether HTTP requests reach Directus through the ingress.

Now proven by the real run of the first deployment: the sign-in path (AC7 partly, AC14), the owner and branch checks passing for the owner (AC2 and AC3 partly), the environment secrets reaching the run (AC8 partly), and the push trigger (AC1 partly). Not yet proven: a refusal of a second account, the apply and the service check (AC12, AC20), and everything about the content service itself.
