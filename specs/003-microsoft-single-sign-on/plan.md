# Plan: Microsoft single sign-on (specs/003-microsoft-single-sign-on)

## Context

Directus (12.7.0, Azure Container App) only has local email/password login. Spec 003 adds Microsoft sign-in restricted to the owner's tenant, for pre-created users only, keeping local login, returning only to the service's own address. The client secret follows the existing secret path (GitHub environment secret -> env var -> `@secure()` param -> Container App secret). Non-secret IDs live in the parameter files. The repo is IaC only, so the "implementation" is app env vars, two parameters, one secret, tests, and owner setup docs.

Per `AGENTS.md`: this plan goes in `specs/003-microsoft-single-sign-on/plan.md` first (copy of this file, committed with the spec revision), then implement. The change touches `infra/modules/**` and `deploy.yml` inputs, so merging it triggers a deployment: **needs the owner's explicit approval before merge, and the owner's Entra setup (SETUP step) must be finished first**, or the deploy fails at parameter read (safe: nothing changes, email login keeps working - AC10).

## Design

Directus OpenID driver named `microsoft` (env names to confirm against the Directus 12.7 docs during implementation; mark any unconfirmed UNPROVEN):

| Env var on the app | Value |
| --- | --- |
| `AUTH_PROVIDERS` | `microsoft` (local login is not a provider; it stays on) |
| `AUTH_MICROSOFT_DRIVER` | `openid` |
| `AUTH_MICROSOFT_CLIENT_ID` | param `microsoftClientId` (non-secret) |
| `AUTH_MICROSOFT_CLIENT_SECRET` | secretRef `microsoft-client-secret` |
| `AUTH_MICROSOFT_ISSUER_URL` | `https://login.microsoftonline.com/${microsoftTenantId}/v2.0/.well-known/openid-configuration` (tenant-specific issuer = single tenant, AC4) |
| `AUTH_MICROSOFT_SCOPE` | `openid profile email` |
| `AUTH_MICROSOFT_IDENTIFIER_KEY` | `email` (match existing user by email, AC2/AC3) |
| `AUTH_MICROSOFT_ALLOW_PUBLIC_REGISTRATION` | `false` (no user creation, AC3/AC5) |
| `AUTH_MICROSOFT_DEFAULT_ROLE_ID` | not set (no roles granted, AC5) |
| `AUTH_MICROSOFT_REDIRECT_ALLOW_LIST` | not set / own address only (AC7); `PUBLIC_URL` already set |

Entra side (owner, by hand, in SETUP.md): single-tenant app registration, web redirect URI `https://<serviceHostname>/auth/login/microsoft/callback`, `email` optional claim, client secret. The tenant ID is already a GitHub secret (`AZURE_TENANT_ID`) but the deploy needs it as a plain param, so it goes in the parameter files (non-secret, AC9).

## Files

- `infra/modules/app.bicep`: add params `microsoftTenantId`, `microsoftClientId`, `@secure() microsoftClientSecret`; secret `microsoft-client-secret`; env vars above.
- `infra/main.bicep`, `infra/deploy.bicep`: add and forward the three params (secret stays `@secure()`, no output exposes it).
- `infra/main.bicepparam`, `infra/deploy.bicepparam`: add tenant and client ID values (owner supplies real IDs; placeholder scan in `check-baseline.sh` must not be tripped - confirm what it forbids before choosing the committed value); `deploy.bicepparam` adds `microsoftClientSecret = readEnvironmentVariable('MICROSOFT_CLIENT_SECRET')`.
- `.github/workflows/deploy.yml`: add `MICROSOFT_CLIENT_SECRET: ${{ secrets.MICROSOFT_CLIENT_SECRET }}` to the three steps that already carry the four secrets (validate, preview, apply).
- `infra/deploy.test.mjs`, `infra/infra.test.mjs`, `infra/scripts/mutate-workflow.mjs`: extend `SECRET_NAMES`/`SECRET_PARAMS` with the new secret; add tests: provider env set and uses `openid` + tenant-specific issuer; identifier key `email`; public registration `false`; no default role; secret only via secretRef; local login not disabled (no `AUTH_DISABLE_DEFAULT`); tenant/client IDs identical in both param files.
- `infra/SETUP.md`: new reviewable steps (create registration, redirect URI from deployed hostname, secret, `gh secret set MICROSOFT_CLIENT_SECRET --env nonprod`); add to the secrets list/checklist. Note the ordering catch: the redirect URI needs the hostname, so the owner reads it from the current deployment's output before the first SSO deploy.
- `README.md`/`AGENTS.md`: update "Authentication model" line (Microsoft SSO, tenant-only, no auto-create) and the secrets mention if listed.
- Not changed: hooks, `ci.yml`.

## Spec open questions handled

- Return address: derived from the service's address; documented as a setup step that must be redone if the environment is recreated.
- Email case, claim stability, secret rotation: record as documented limitations in SETUP.md (match is by email; rotation = new secret, `gh secret set`, redeploy); do not resolve beyond the spec.

## Verification

1. `node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs` (new tests first, see them fail, then pass).
2. `az bicep lint --file infra/main.bicep` and `--file infra/deploy.bicep`; `az bicep build --stdout` allowed only for compile check.
3. `node infra/scripts/mutate-workflow.mjs` after the workflow/test edits: every mutation caught.
4. `bash .github/scripts/check-baseline.sh`.
5. Fresh-session `verifier` agent, then PR using the template, listing commands and results.
6. UNPROVEN until a live deployment: AC2-AC5, AC7, AC10, AC11 (need a real tenant and Directus). Owner checks after deploy: sign in as an existing user (works), as an unknown tenant user (refused), a user with no Directus record (refused), and local login.
