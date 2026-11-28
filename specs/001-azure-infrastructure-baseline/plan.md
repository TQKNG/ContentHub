# Plan: Azure infrastructure baseline

Specification: [spec.md](spec.md), accepted by the owner on 2026-11-28 in its revised form (AC1-AC16).

## Summary

This plan was written after implementation, so it records what was built and the work still open.
`AGENTS.md` requires a plan before implementation, so later specifications should be planned first.
The implementation defines one non-production environment in Bicep and validates it locally with static tests and the Bicep linter.
No cloud resource exists, and nothing in this plan authorizes creating one.

## Files that change

- `infra/main.bicep`: composes the modules and declares the four secure parameters.
- `infra/main.bicepparam`: non-secret values only.
- `infra/modules/monitoring.bicep`: Log Analytics workspace with 30-day retention.
- `infra/modules/network.bicep`: virtual network with two subnets, SQL private DNS zone and its network link.
- `infra/modules/database.bicep`: SQL server and Basic database with public access disabled, private endpoint, and DNS zone group.
- `infra/modules/storage.bicep`: Standard LRS account with public blob access disabled and one private `assets` container.
- `infra/modules/app.bicep`: Container Apps environment and the Directus container app.
- `infra/infra.test.mjs`: static checks for the acceptance criteria.
- `infra/COST.md`: cost estimate template, not yet reviewed.
- `.github/scripts/check-baseline.sh`: runs the infrastructure tests and the Bicep lint.
- `AGENTS.md` and `README.md`: record the commands, layout, and conventions.

## Order of work

Steps 1-7 are done.

1. Write the specification and get it accepted.
2. Define the modules and `main.bicep`.
3. Add the parameter file with non-secret values only.
4. Add static tests, one per acceptance criterion.
5. Add the lint to the baseline check and record the commands.
6. Add the cost template.
7. Update `README.md` and `AGENTS.md`.

Steps 8-14 are open.

8. **Owner:** fill in `infra/COST.md` from the Azure pricing calculator for Canada Central, including the virtual network, private endpoint, and private DNS zone.
   Record the reviewer, date, and calculator link.
9. **Owner:** confirm from the Directus releases page that the pinned `directusVersion` is the latest stable release and supports SQL Server.
   Confirm the license environment variable name from the Directus grant instructions, because `app.bicep` currently assumes `LICENSE_KEY`.
10. Check Microsoft's Container Apps networking documentation for the infrastructure subnet size.
    The subnet is `10.20.0.0/27`.
11. Tighten the tag test so resources with a `parent:` are checked too, skipping only types that do not support tags: the blob service, the blob container, and the DNS zone group.
12. **Owner decision:** amend the specification to name the two Directus signing secrets that the template already requires, and to say how AC7's "same resource group" condition is met.
    The accepted specification must not change without approval.
13. Run the verifier in a fresh session.
14. Open the pull request.

## Risks

- **Static tests prove text, not validity.**
  Lint passes locally, but only a real deployment proves the templates provision and Directus starts.
  Criteria that need a deployment stay UNPROVEN.
- **License variable name is assumed.**
  An incorrect name leaves the license inactive, so AC10 cannot pass until step 9 and a deployment.
- **The SQL administrator login is the application login.**
  The Directus container connects as the server administrator, not a least-privilege user.
  Creating a limited database user is outside this specification and is a follow-up.
- **Storage account key is read at deployment time.**
  The key is set as a Container App secret, and the storage account has no network restriction beyond disabled public blob access.
  Managed-identity access and storage network rules are outside this specification.
- **Subnet size is unchecked.**
  A subnet that is too small would fail at deployment, so step 10 comes before any deployment.
- **Cost is unreviewed.**
  AC16 requires a reviewed estimate before the first provisioning, so no deployment may start until step 8 is done.
- **Basic database limits.**
  The 2 GB cap and 5 DTUs may be too small for Directus, and the guide documents a limit of three concurrent connections.
  Scaling the tier is a later change.

## Proof by acceptance criterion

"Static" means the test in `infra/infra.test.mjs` passes on the text of the definitions.

| Criterion | Proof | Status |
| --- | --- | --- |
| AC1 | `az bicep lint --file infra/main.bicep` ran locally with no findings, and the baseline check passes. | Passed locally; the hosted runner run is unproven until the pull request. |
| AC2 | Static test "AC2". | Static pass. |
| AC3 | Static test "AC3". | Static pass. |
| AC4 | Static test "AC4". | Static pass. |
| AC5 | Static test "AC5" proves a pinned version and no floating tag. | Pinning passes; "latest stable at planning time" is unproven until step 9. |
| AC6 | Static test "AC6". | Static pass. |
| AC7 | Static test "AC7" proves public access is disabled and no firewall rules exist. | Static pass; "only the same resource group" is unproven until a deployment and step 12. |
| AC8 | Static test "AC8". | Static pass. |
| AC9 | Static test "AC9/AC11" proves four secure parameters with no defaults and the secret settings in the app. | Static pass; values reaching the running app are unproven until a deployment. |
| AC10 | A fresh deployment that reports an active license. | Unproven until step 9 and a deployment. |
| AC11 | Static test "AC11", plus a search of `infra/` for secret values, which found none. | Static pass. |
| AC12 | Static test "AC9/AC11" proves the parameter file holds none of the four secret names. | Static pass. |
| AC13 | Static test "AC13" checks tagging of top-level resources. | Partial; step 11 closes the gap for resources with a parent. |
| AC14 | Static test "AC14". | Static pass. |
| AC15 | Static test "AC15". | Static pass. |
| AC16 | Static test "AC16" proves only that `COST.md` exists. | Open: the estimate is blank, so this is a gate before the first provisioning, not before merge. |

## Validation

- Baseline: `bash .github/scripts/check-baseline.sh`.
- Tests: `node --test .claude/hooks/*.test.mjs infra/*.test.mjs`.
- Lint: `az bicep lint --file infra/main.bicep`.
- Compile check without writing a file: `az bicep build --file infra/main.bicep --stdout`.
- Final review: run the `verifier` agent in a fresh session on `specs/001-azure-infrastructure-baseline`.
