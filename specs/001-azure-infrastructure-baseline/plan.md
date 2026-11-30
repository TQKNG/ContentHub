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
- `infra/COST.md`: cost estimate drafted from public list prices, not yet reviewed by the owner.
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

8. **Owner:** review the drafted estimate in `infra/COST.md` against the Azure pricing calculator for Canada East.
   The draft uses Azure Retail Prices API figures from 2026-11-28 and totals 22.02 to 32.34 USD per month under stated assumptions.
   Confirm the "Environment Management Hour" meter before relying on it, then record the reviewer, date, and calculator link.
9. Done on 2026-11-28: `directusVersion` 12.7.0 is the latest stable release (18 Nov 2026), and the image tag `directus/directus:12.7.0` exists on Docker Hub.
   The Directus docs name `LICENSE_KEY` as the license variable, so `app.bicep` is correct.
   Directus documents `mssql` as a `DB_CLIENT` value, but the page does not name Azure SQL.
10. Done on 2026-11-28: Microsoft's Container Apps networking page states a minimum subnet of `/27` for a workload profiles environment, which the `10.20.0.0/27` subnet meets.
11. Tighten the tag test so resources with a `parent:` are checked too, skipping only types that do not support tags: the blob service, the blob container, and the DNS zone group.
12. Done on 2026-11-28 (`8465de2`): the owner approved three spec amendments.
    AC9 names the two Directus signing secrets, AC7 replaces the "same resource group" condition with a rule that no firewall rule or other access grant exists outside the private network, and AC14 limits the Canada Central rule to regional resources because private DNS resources are global.
13. Run the verifier in a fresh session.
14. Open the pull request.
15. Done on 2026-11-30: the owner moved the environment from Canada Central to Canada East after Azure refused to create the SQL server in Canada Central for this subscription (`ProvisioningDisabled`, first deployment of spec 002).
    AC14 and the matching behavior now name Canada East; the allowed value, both parameter files, the deployment commands, and the tests changed with it. The earlier amendment note above, which says Canada Central, is kept as history.
    The cost estimate was drafted for Canada Central and must be re-checked for Canada East.

## Risks

- **Static tests prove text, not validity.**
  Lint passes locally, but only a real deployment proves the templates provision and Directus starts.
  Criteria that need a deployment stay UNPROVEN.
- **The license is bound to `PUBLIC_URL`.**
  The Directus docs require `PUBLIC_URL` to be a valid absolute URL before a license is applied, and the license binds to that value.
  The template derives `PUBLIC_URL` from the Container Apps default domain, so adding a custom domain later changes it and requires re-applying the license.
  Each Open Innovation Grant key has 5 activations, and the grant requires telemetry to stay on.
  Directus runs without a key on its core tier, so a missing or inactive key does not stop the service from starting.
- **The SQL administrator login is the application login.**
  The Directus container connects as the server administrator, not a least-privilege user.
  Creating a limited database user is outside this specification and is a follow-up.
- **Storage account key is read at deployment time.**
  The key is set as a Container App secret, and the storage account has no network restriction beyond disabled public blob access.
  Managed-identity access and storage network rules are outside this specification.
- **Subnet headroom is unknown.**
  The `/27` subnet meets Microsoft's stated minimum, but the page gives no guidance on growth.
- **Cost is drafted but unreviewed.**
  AC16 requires a reviewed estimate before the first provisioning, so no deployment may start until step 8 is done.
  One Container Apps meter could add about 73 USD per month if it applies.
- **Some static tests are looser than their criteria.**
  The verifier found that AC3, AC4, AC6, AC8 and AC15 match text across all modules combined, that AC9 does not prove each secret is read through a secret reference, that AC13 skips resources with a parent, and that AC16 checks only for the words "Canada Central".
  Step 11 and a wider test rewrite remain open; until then these criteria are static passes of limited strength.
- **Directus on Azure SQL: the database path is now shown to work, the rest is not.**
  Console output from the first running container (2026-11-30, run 46356272866) shows that Directus 12.7.0 connected to the Azure SQL database through the private endpoint with the `DB_OPTIONS__*` settings used here, ran its migrations ("Database already initialized, skipping install", "Running migrations... Done"), loaded extensions, and started on port 8055.
  This is evidence for the database connection and the private endpoint (part of AC7), not a proof of AC10 (license activation) or of the storage settings, which that output does not show.
  The Directus docs said an unauthenticated `GET /server/health` returns a status, but this version answered it with 403, which made the HTTP probe restart a healthy container; the probes are now TCP probes on the service port.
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
| AC5 | Static test "AC5" proves a pinned version and no floating tag; the Directus releases page and Docker Hub show 12.7.0 as the latest stable release and an existing image tag on 2026-11-28. | Pass. |
| AC6 | Static test "AC6". | Static pass. |
| AC7 | Static test "AC7" proves public access is disabled and no firewall rules exist. | Static pass for disabled public access and no firewall rule or other access grant; reachability through the private endpoint is unproven until a deployment. |
| AC8 | Static test "AC8". | Static pass. |
| AC9 | Static test "AC9/AC11" proves four secure parameters with no defaults and the secret settings in the app. | Static pass; values reaching the running app are unproven until a deployment. |
| AC10 | A fresh deployment that reports an active license; the variable name `LICENSE_KEY` is confirmed in the Directus docs. | Unproven until a deployment. |
| AC11 | Static test "AC11", plus a search of `infra/` for secret values, which found none. | Static pass. |
| AC12 | Static test "AC9/AC11" proves the parameter file holds none of the four secret names. | Static pass. |
| AC13 | Static test "AC13" checks tagging of top-level resources. | Partial; step 11 closes the gap for resources with a parent. |
| AC14 | Static test "AC14" checks the parameter file and that no other region is named; the private DNS zone and its link use the global location, which the amended spec exempts. | Static pass; the test does not check every resource's location. |
| AC15 | Static test "AC15". | Static pass. |
| AC16 | Static test "AC16" proves only that `COST.md` exists and names Canada East. | Open: the estimate is drafted but not reviewed by the owner, so this is a gate before the first provisioning, not before merge. |

## Validation

- Baseline: `bash .github/scripts/check-baseline.sh`.
- Tests: `node --test .claude/hooks/*.test.mjs infra/*.test.mjs`.
- Lint: `az bicep lint --file infra/main.bicep`.
- Compile check without writing a file: `az bicep build --file infra/main.bicep --stdout`.
- Final review: run the `verifier` agent in a fresh session on `specs/001-azure-infrastructure-baseline`.
