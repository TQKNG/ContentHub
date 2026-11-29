# Plan: Azure deployment pipeline

Specification: [spec.md](spec.md), accepted by the owner on 2026-11-29 (AC1-AC22).

## Summary

The plan adds one manual, owner-only workflow that signs in with a short-lived federated identity, previews, optionally applies, creates the resource group itself, and then checks the service.
It was written before implementation, as `AGENTS.md` requires.
No cloud resource exists, and nothing in this plan authorizes the agent to create one.

Constraints that shape the design:

- The agent never runs cloud or repository-settings commands and never sees a secret.
  The guard hook `block-azure-az.mjs` also blocks `az` except lint, version, and `build --stdout`.
- Everything checkable offline (static tests, Bicep lint and build, script tests with fixtures) is done in the repository.
  Everything that needs the real subscription, the real environment, or a second account stays UNPROVEN.
- The Microsoft documentation lookups were declined during planning, so the cloud-behavior items below are marked for the offline spike or the first real run and are not assumed.

## Files that change

| File | Purpose |
| --- | --- |
| `infra/deploy.bicep` | `targetScope = 'subscription'`. Creates the one resource group (convention name, Canada Central, owner, environment, and purpose tags) and deploys `main.bicep` as a module scoped to it. Forwards the four secure parameters and the `serviceHostname` output. |
| `infra/deploy.bicepparam` | Non-secret values, plus the four secure parameters read from process environment variables, so no secret is in any file. |
| `infra/scripts/summarize-whatif.mjs` | Reads what-if JSON and writes only change type, resource type, and resource name to the run summary. |
| `infra/scripts/check-service.mjs` | Requests the root path of the service address, accepts 2xx or 3xx without following redirects, and retries until a deadline. |
| `.github/workflows/deploy.yml` | The only workflow with cloud access. |
| `infra/SETUP.md` | The reviewable one-time owner steps and checklist. |
| `infra/deploy.test.mjs`, `infra/scripts/*.test.mjs` | Static and fixture tests. The test glob in `check-baseline.sh` and `AGENTS.md` widens to `infra/**/*.test.mjs`. |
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

- Trigger: `workflow_dispatch` only, with a `mode` input (`preview` by default, or `apply`). No `push`, `pull_request`, or `schedule` key.
- Permissions: `contents: read` and `id-token: write` only.
  Concurrency group `deploy` without cancellation.
- One job bound to the `nonprod` environment, whose deployment-branch rule allows only `main`.
  A run from another branch stops before secrets load, and an explicit check also compares the ref to the default branch.
- Step order: pinned checkout, guard, sign-in, validate, what-if, summarize, apply (only when `mode` is `apply`), service check.
  The guard fails unless the triggering actor equals the repository owner and runs before sign-in, so a refused run touches no cloud.
- Sign-in uses the pinned login action with client, tenant, and subscription identifiers from the environment's secrets. No stored credential field is used.
- Secrets arrive as step environment variables read by `deploy.bicepparam`. No shell tracing, no debug flags, and the deployment output is limited to `serviceHostname`.
- Every third-party `uses:` is pinned to a full commit SHA.
  The SHAs are resolved read-only at implementation time and never invented.
- No `continue-on-error` and no fallback branch; a failure stops the run with a visible message.
- The service check runs only after a successful apply, takes the host from the deployment output, and gives up after 10 minutes with 15-second intervals, to cover a cold start and image pull.

**One-time owner steps (`infra/SETUP.md`), run by the owner only.** The file holds commands to review first; no agent runs them.

1. Review `infra/COST.md` in the pricing calculator and fill its Review fields (the spec 001 AC16 gate).
2. Create an Entra app registration and service principal named by the convention.
3. Add a federated credential with subject `repo:TQKNG/ContentHub:environment:nonprod`, the GitHub token issuer, and the standard audience.
4. Assign Contributor to that principal on the subscription.
5. Create the `nonprod` environment with a custom branch policy allowing `main` only.
6. Set the environment secrets: tenant, client, and subscription identifiers, and the four deployment secrets, entered at a prompt so values never reach shell history or an agent. Generate the random values locally.
7. Confirm in the repository's collaborator settings that the owner is the only writer.

## Order of work

0. Done: rename the unpushed branch to `feat/azure-deployment-pipeline`.
1. Spike, offline only: compile a subscription-scope wrapper with the Bicep linter and `build --stdout`, and check that the environment-variable parameter file builds with dummy values.
   Choose the secrets-passing mechanism from the result; the fallback is a parameter file generated at run time in the runner's temp directory.
   Record the result in this plan.
2. Extend the guard hook allow-list and its tests.
3. Write `deploy.bicep` and `deploy.bicepparam`; add the lint to `check-baseline.sh`.
4. Write `summarize-whatif.mjs` and `check-service.mjs`, tests first: fixture what-if JSON with property values and secret lookalikes, and a local HTTP server for 200, 302, 500, and slow-start cases.
5. Write `deploy.yml` and `deploy.test.mjs`.
6. Write `SETUP.md`; update `AGENTS.md` and `README.md`.
7. Run `bash .github/scripts/check-baseline.sh`, then the `verifier` agent in a fresh session. Commit in logical pieces without agent attribution and open the pull request.
8. Owner: run the setup, then one preview run, then one apply run. Record the results here.

## Risks

- **Spec gap, AC8.** It says the non-secret values come from the environment's variables, but the plan reads them from the committed parameter file, which `AGENTS.md` and spec 001 already require for non-secrets.
  Proposed amendment: AC8 says non-secret values come from the committed parameter file, and the environment holds only identifiers and secrets.
  The owner must approve it before implementation.
- **What-if before the resource group exists** may list the group but not every nested resource.
  If so, a first show-only run is weaker than AC4 and the spec needs a note. This is verified in the first real preview, not assumed.
- **Passing four secrets.** Environment-variable references in `deploy.bicepparam` hold only variable names, not values.
  Read literally, spec 001's rule that parameter files contain no secret settings still holds; a test and a note record this, and `main.bicepparam` stays unchanged.
- **Contributor on a shared subscription** is accepted.
  AC21's static check guarantees the template, not the role.
- **Root path returns a redirect**, which the check accepts.
  If a healthy service ever returns 4xx at the root, switch to its ping path.
- **Pinning covers only the new workflow.**
  `ci.yml` and `release.yml` keep their tags until a separate change.
- **Unproven until a real run:** AC2 (a second account), AC3, AC6, AC7, AC20, and the spec 001 items (Directus on Azure SQL, license activation, and reachability through the private endpoint).

## Proof by acceptance criterion

"Static" means a text test on the committed files. "Fixture" means a script test with sample data.

| Criterion | Proof offline | Needs the real environment |
| --- | --- | --- |
| AC1 | Static: only `workflow_dispatch` | No |
| AC2 | Static: the guard compares the triggering actor and precedes sign-in | A refused attempt by a second account |
| AC3 | Static: an explicit ref check precedes sign-in | The environment's branch rule |
| AC4, AC5 | Static: validate, what-if, and summary precede apply; apply is gated on `mode` | A real preview and a failing-validation run |
| AC6 | None | Contributor works; granting access is denied |
| AC7 | Static: the trust subject is documented in `SETUP.md` | A token from another branch is rejected |
| AC8 | Static: `secrets.` and `vars.` appear only in `deploy.yml` | The branch-limited environment |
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
| AC20 | None | A full run on an empty subscription |
| AC21 | Static: the wrapper has one resource group and one module scoped to it | The what-if listing in a populated subscription |
| AC22 | Verifier report | Items above stay UNPROVEN |

## Validation

- Baseline: `bash .github/scripts/check-baseline.sh`, which lints `main.bicep` and `deploy.bicep` and runs every test file.
- Tests: `node --test .claude/hooks/*.test.mjs infra/**/*.test.mjs`.
- Compile check without writing a file: `az bicep build --file infra/deploy.bicep --stdout`.
- Negative tests: a copy of `deploy.yml` with `push:` added, an unpinned `uses:`, and a `continue-on-error` each fail the matching test.
- Final review: run the `verifier` agent in a fresh session on `specs/002-azure-deployment-pipeline`.
