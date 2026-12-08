# Plan: visual editing

Specification: [spec.md](spec.md). It is a draft; the owner has not yet accepted it, and the "assumed" defaults in it are still open.
Written before implementation, as `AGENTS.md` requires. No agent runs a cloud or repository-settings command.

## Summary

Add one environment variable to the Directus container, `CONTENT_SECURITY_POLICY_DIRECTIVES__FRAME_SRC`, and document the owner's studio steps.
Everything checkable offline is a static test; the live behavior stays UNPROVEN until a real deployment.

## Research findings (Directus source at `v12.7.0`, read 2026-12-08)

| Finding | Effect |
| --- | --- |
| `api/src/app.ts` builds the policy with `helmet.contentSecurityPolicy(merge({ useDefaults: true, directives: { ... } }, getConfigFromEnv('CONTENT_SECURITY_POLICY_')))`. | An env variable adds or replaces one directive; the others keep their defaults. |
| The defaults set `childSrc: ["'self'", 'blob:']` and no `frameSrc`, so frames today fall back to `'self' blob:`. | A `frame-src` directive replaces that fallback for frames, so it lists `'self'` and `blob:` to keep today's behavior. |
| `packages/env/src/utils/guess-type.ts` treats a value that contains a comma as an array. | Write the value comma-separated, so helmet receives one source per entry. |
| The defaults also set `scriptSrc`, `workerSrc`, `connectSrc`, `imgSrc`, `mediaSrc`, and helmet's `frame-ancestors 'self'`. | Untouched by this change (AC4). |
| The Portfolio preview reads content through its own `/api/directus` proxy, and `@directus/visual-editing` talks to the studio with `postMessage`. | No CORS change. |
| The Portfolio preview runs on `https://staging.khanhng.com`, and its Vite development server on port 8080. | The two allowed addresses. |

## Design

**`modules/app.bicep`.** One entry in the container's `env` list, after the Microsoft sign-in block, with a comment:

```bicep
{ name: 'CONTENT_SECURITY_POLICY_DIRECTIVES__FRAME_SRC', value: '\'self\',blob:,https://staging.khanhng.com,http://localhost:8080' }
```

The addresses are literals in the module, like the Microsoft scope, because they are fixed policy, not per-environment configuration.
A parameter would only add plumbing through `main.bicep`, `deploy.bicep` and both parameter files.

**`directus/SETUP.md`.** A new section, "Visual editing", after "Adding an application": enable the Visual Editor module, add the two addresses, and set the Portfolio's public and preview addresses on its registry entry, in that order, with the header check.

**Not changed:** CORS, `deploy.yml`, the scripts, the parameter files, secrets, `apps.json`.

## Files that change

| File | Change |
| --- | --- |
| `infra/modules/app.bicep` | The `frame-src` variable. |
| `infra/infra.test.mjs` | Static tests below. |
| `directus/SETUP.md` | The owner's Visual Editor steps. |
| `directus/directus.test.mjs` | A static test that the steps are present and in order. |
| `README.md` | The project tree lists `specs/006-visual-editing/`. |

## Steps

1. Write the failing tests:
   - the frame variable lists exactly `'self'`, `blob:`, `https://staging.khanhng.com` and `http://localhost:8080`;
   - no other `CONTENT_SECURITY_POLICY_` variable and no `CORS_` variable is set;
   - the setup steps name the Visual Editor, both addresses and the registry entry, in order.
2. Add the variable and the setup section until the tests pass.
3. Run the verification commands below, then the `verifier` agent in a fresh session, then open the pull request.

## Order for the owner (also goes in `directus/SETUP.md`)

1. Merge. The run restarts Directus with the new policy.
2. Check the header: `curl -sI https://cms.khanhng.com/admin | grep -i content-security-policy`.
3. In the studio, enable the Visual Editor module and add both addresses.
4. Set the Portfolio's public address to `https://www.khanhng.com` and its preview address to `https://staging.khanhng.com` on its registry entry.

Merging this change deploys it and needs the owner's explicit approval.

## Verification

- `node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs directus/*.test.mjs directus/scripts/*.test.mjs`
- `az bicep lint --file infra/main.bicep` and `az bicep lint --file infra/deploy.bicep`
- `bash .github/scripts/check-baseline.sh`
- UNPROVEN until a live deployment: AC3, AC4, AC5, AC6.
