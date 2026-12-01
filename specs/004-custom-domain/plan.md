# Plan: custom domain

Specification: [spec.md](spec.md). It is a draft; the owner has not yet accepted it, and the "assumed" defaults in it are still open.
Written before implementation, as `AGENTS.md` requires. No agent runs a cloud or repository-settings command.

## Summary

Declare `cms.khanhng.com` on the Container App in Bicep with a free managed certificate, make `PUBLIC_URL` follow it, and document the owner's manual steps (Entra return address, license re-link, DNS check).
Everything checkable offline is a static test; the live behavior stays UNPROVEN until a real deployment.

## Research findings (Microsoft Learn, read 2026-11-30)

| Finding | Effect |
| --- | --- |
| A managed certificate lives on the Container Apps environment and is bound per app; the app's ingress lists `customDomains` with `name`, `bindingType` and `certificateId`. | Declare a managed certificate under the environment and reference it from the app. |
| `bindingType` is `Disabled`, `Auto` or `SniEnabled`; `SniEnabled` needs a certificate, `Auto` attaches a managed certificate only if one already exists, and the managed certificate id has the form `.../managedEnvironments/<env>/managedCertificates/<name>`. | Use `SniEnabled` with the certificate id. |
| The documented CLI flow adds the hostname to the app first, then creates the certificate and binds it. For a subdomain the DNS needs a CNAME to the app address and a TXT `asuid.<sub>` with the app's `customDomainVerificationId`. | The certificate probably cannot be created before the hostname is on the app, so a first deployment may need two passes. Not confirmed for ARM/Bicep; stays an open risk. |
| Managed certificates need the app reachable from the DigiCert addresses and, for CNAME validation, the CNAME resolving to the app. | Keep Cloudflare DNS-only. |
| Directus: a license is bound to `PUBLIC_URL`; changing it needs a restart and the license re-applied. | Manual owner step, as in the spec. |

## Design

**Parameters.** One non-secret value, `customDomain`, in both parameter files (`cms.khanhng.com`); it flows `deploy.bicep` -> `main.bicep` -> `modules/app.bicep`.
A second non-secret value, `customDomainBinding` (`'Disabled'` or `'SniEnabled'`, default none), selects the pass: `'Disabled'` adds the hostname with no certificate, `'SniEnabled'` also creates the managed certificate and binds it.
The live environment already has the hostname and a portal-made certificate, so it starts at `'SniEnabled'`; a fresh environment starts at `'Disabled'`, then moves to `'SniEnabled'` in a second merge.

**`modules/app.bicep`.**
- A managed certificate resource under `containerEnvironment` for `customDomain` with CNAME validation, created only when `customDomainBinding == 'SniEnabled'`.
- `ingress.customDomains` lists the domain with the binding type and, for `SniEnabled`, the certificate id.
- `PUBLIC_URL` becomes `https://${customDomain}`.
- Output `serviceHostname` becomes the custom domain, so the workflow summary and `check-service.mjs` use it with no script change.
- The app resource keeps its generated address, which keeps answering (AC7).

**Name collision with the portal-made certificate.** The portal already created a managed certificate and binding for `cms.khanhng.com`. Declaring another certificate for the same name may be refused.
Risk handled by an owner step before the first deploy: look up the certificate name in the portal and use it as the Bicep certificate's name; if the deployment still refuses, the owner removes the portal-made binding and certificate first and the deployment recreates them. Mark UNPROVEN.

**Not changed:** `deploy.yml`, `check-service.mjs`, `summarize-whatif.mjs`, secrets, the DNS records (stay with the owner), hooks.

## Files that change

| File | Change |
| --- | --- |
| `infra/modules/app.bicep` | New params, managed certificate, `customDomains`, `PUBLIC_URL`, output. |
| `infra/main.bicep`, `infra/deploy.bicep` | Forward `customDomain` and `customDomainBinding`. |
| `infra/main.bicepparam`, `infra/deploy.bicepparam` | The two non-secret values. |
| `infra/infra.test.mjs`, `infra/deploy.test.mjs` | Static tests below. |
| `infra/SETUP.md` | New step: DNS check, Entra return address, certificate-name lookup, license re-link, order. |
| `AGENTS.md`, `README.md` | Only if the project tree or authentication note changes. |

## Steps

1. Owner accepts the spec and settles its open questions; revise the spec first if any answer changes.
2. Write the failing tests: the app declares the domain with `SniEnabled` and the certificate id; `PUBLIC_URL` is built from `customDomain`; the managed certificate uses CNAME validation; `customDomain` is a non-secret value equal in both parameter files; no secret or certificate value is added; the output is the custom domain; the generated address is not removed.
3. Implement the Bicep and parameter changes until the tests pass.
4. Add the `SETUP.md` step and a static test that it covers the DNS records, return address, certificate name, license re-link and the order.
5. Run the verification commands below, then the `verifier` agent in a fresh session, then open the pull request.

## Order for the owner (also goes in `SETUP.md`)

1. Confirm the `cms` CNAME and the `asuid.cms` TXT resolve (`dig`).
2. Add `https://cms.khanhng.com/auth/login/microsoft/callback` to the Microsoft app registration; keep the old one.
3. Note the name of the portal-made certificate.
4. Merge. The run changes `PUBLIC_URL`, so the Directus license shows a mismatch until step 5.
5. Restart the app, confirm Settings > License is active, then test sign-in on the custom address.

Merging this change deploys it and needs the owner's explicit approval.

## Verification

- `node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs`
- `az bicep lint --file infra/main.bicep` and `az bicep lint --file infra/deploy.bicep`
- `bash .github/scripts/check-baseline.sh`
- `node infra/scripts/mutate-workflow.mjs` only if `deploy.yml` or `deploy.test.mjs` changes.
- UNPROVEN until a live deployment: AC1, AC3, AC4, AC6, AC7, AC9, AC10, and whether the certificate can be created in the same deployment as the hostname.
