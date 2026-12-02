# Project: ContentHub

## Purpose

- Project summary: Infrastructure as code for a personal Directus content service on Azure Container Apps, with its content structure and access rules.
- Primary users: The repository owner; this is a single-maintainer personal project.
- Main outcome: A reviewable, repeatable non-production environment, specified in `specs/001-azure-infrastructure-baseline/spec.md`.
- Repository type: infrastructure.
- Supported runtime or platform: Azure in Canada East, defined in Bicep; Directus runs from its container image. Node.js runs local tests, agent hooks and the scripts in `directus/scripts/`.
- Current default branch: `main`.

## Instruction precedence

- Follow this file for project-specific agent instructions.
- Follow more specific `AGENTS.md` files in nested directories when they apply.
- Follow `CONTRIBUTING.md` for contribution and pull request requirements.
- Follow `README.md` for project setup and user-facing behavior.
- Use `.github/pull_request_template.md` when preparing a pull request.
- Use `.github/workflows/ci.yml` to identify automated checks.
- Preserve existing conventions unless the requested change requires a change.
- Ask before changing externally visible behavior beyond the requested scope.

## Commands

- Install: `Not configured` (no dependencies; tests use the Node.js built-in runner).
- Test: `node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs directus/*.test.mjs directus/scripts/*.test.mjs` (must pass before any task is done; if unavailable, document the alternative verification).
- Lint: `az bicep lint --file infra/main.bicep` and `az bicep lint --file infra/deploy.bicep` (requires the Azure CLI with Bicep).
- Build: `Not configured` (no build artifact; lint compiles the templates).
- Single test: `node --test infra/infra.test.mjs`.
- Workflow mutation check: `node infra/scripts/mutate-workflow.mjs` (run after editing `deploy.yml` or `infra/deploy.test.mjs`; it must report that every mutation was caught).
- Apply the content structure and access rules: `node directus/scripts/apply.mjs` is a dry run; add `--write` to change the instance. Run either against the live instance only in a session the owner starts for that purpose.
- Export the content structure: `node directus/scripts/export-schema.mjs` (reads an instance and rewrites `directus/schema.json`; never export from SQLite).
- Live content check: `node directus/scripts/verify-live.mjs --write` (creates and removes temporary records; same session rule as applying).
- Type check: `Not configured` (no typed source code).
- Format check: `Not configured` (no formatter selected).
- Format files: `Not configured` (no formatter selected).
- Run locally: `Not configured` (no local Directus setup).
- Start required services: `Not configured` (no local services).
- Stop required services: `Not configured` (no local services).
- Database migration: `Not configured` (no versioned migrations; the content structure is applied with `directus/scripts/apply.mjs`, and the owner runs `directus/sql/unique-indexes.sql`).
- Database reset: `Not configured` (no local database).
- Package or artifact check: `Not configured` (nothing is packaged).
- Documentation check: `bash .github/scripts/check-baseline.sh`.
- Full local verification: `bash .github/scripts/check-baseline.sh` (runs the placeholder scan, the tests, and the Bicep lint).
- Do not run Azure CLI commands that change resources; only the approved deployment workflow deploys.
- Do not read or write `.env` files other than an example file.
- Use `Not configured` when the repository has no command for a listed task.
- Do not replace a missing command with a guessed command.
- Do not report a command as passing unless it completed successfully.
- If a command cannot run, report the command and the reason.

## Completion requirements

- Read the relevant project instructions before changing files.
- Inspect the current branch and working tree before editing.
- Understand the affected code and its callers before changing behavior.
- Keep the change within the requested scope.
- Add or update tests for behavior changes when the repository supports tests.
- Run the applicable test command before considering implementation complete.
- Review the final diff for unrelated changes and accidental generated files.
- Check that no credentials or private data appear in the diff.
- List every verification command and its result in the pull request.
- Explain any check that could not be run.

## Workflow

- Non-trivial changes: write or read the spec in `specs/<NNN-name>/spec.md`.
- Non-trivial changes: plan the implementation before editing project files.
- Non-trivial changes: use plan mode when the working environment supports it.
- Non-trivial changes: implement only after the plan matches the requested outcome.
- If implementation drifts from `plan.md`, update `plan.md` in the same commit.
- Bug fixes: reproduce the bug or identify a reliable failing case first.
- Bug fixes: write a failing regression test before changing implementation when feasible.
- Bug fixes: do not edit a test merely to make the implementation pass.
- Refactors: preserve observable behavior unless behavior change is requested.
- Keep diffs small and focused.
- Make one concern per commit.
- Do not combine unrelated cleanup with a requested fix.
- Do not revert or overwrite user changes.
- Write specifications with the `/spec` skill in `.claude/skills/spec/SKILL.md`.
- Do not change an accepted specification without the owner's approval; commit an approved revision on its own.
- After implementation, run the `verifier` agent in `.claude/agents/verifier.md` in a fresh session before opening a pull request.
- Use one branch per specification and do not run two sessions on the same files.

## Specifications and plans

- Spec root: `specs/`.
- Spec file pattern: `specs/<NNN-name>/spec.md`, numbered in sequence; never reuse or overwrite a number.
- Plan file pattern: `specs/<NNN-name>/plan.md`.
- Keep implementation plans aligned with the approved spec.
- Break plans into reviewable steps.
- Include validation commands in implementation plans.
- Keep plans current when implementation changes materially.

## Testing rules

- Test framework: Node.js built-in test runner (`node:test`).
- Unit test location: `infra/infra.test.mjs` and `infra/deploy.test.mjs` for the infrastructure definitions and the deployment workflow, `infra/scripts/*.test.mjs` for the deployment scripts, `directus/*.test.mjs` and `directus/scripts/*.test.mjs` for the content definitions and their scripts, and `.claude/hooks/*.test.mjs` for the agent guards.
- Integration test location: `directus/scripts/verify-live.mjs` checks a running instance in an owner-started session; the other tests use a fake Directus server.
- Use the narrowest useful test while developing.
- Run the broader relevant suite before reporting completion.
- Prefer tests that assert externally observable behavior.
- Add a regression test for each reproducible bug fix when feasible.
- Include boundary cases when they affect correctness.
- Include failure cases for validation and error-handling changes.
- Update snapshots only after reviewing the intended output change.
- Do not weaken assertions to make a failing test pass.
- Record the exact test command and result in the pull request.
- Test exclusions or unavailable services: the infrastructure tests are static checks and do not prove a deployment works; mark live-Azure criteria UNPROVEN until a real deployment.

## Build and quality checks

- Linter: Bicep linter through `az bicep lint --file infra/main.bicep` and `az bicep lint --file infra/deploy.bicep`.
- Formatter: Not configured - no formatter selected.
- Type checker: Not configured - no typed source code.
- Build system: Not configured - no build artifact; Bicep compiles during lint.
- Required CI workflow: `.github/workflows/ci.yml`. The `Deploy` workflow (`.github/workflows/deploy.yml`) is owner-only, not a required check, and deploys when a change to the deployment inputs is merged to the default branch (or is started by hand); no agent runs it or the commands in `infra/SETUP.md`, and a change that touches a deployment input needs the owner's explicit approval before it is merged.
- Required CI status check: `repository-baseline`.
- Run formatting checks without rewriting unrelated files.
- Fix new warnings introduced by the change.
- Do not commit generated output unless repository policy requires it.
- Generated file policy: do not commit compiled templates; compile with `az bicep build --stdout` so no file is written.
- CI-specific limitations: the CI check does not deploy, so it cannot prove live-Azure behavior.

## Repository layout

- Application entrypoint: `infra/main.bicep`.
- Main source directory: `infra/`, with one module per concern in `infra/modules/`, the subscription-scope wrapper `infra/deploy.bicep`, and the deployment scripts in `infra/scripts/`; `directus/` holds the content structure, access rules and the scripts that apply them.
- Test directory: `infra/`, `directus/` and `.claude/hooks/`, next to the code they check.
- Configuration directory: `.claude/` for agent skills, agents, hooks and settings; `infra/main.bicepparam` for non-secret deployment parameters.
- Documentation directory: `specs/` for specifications and plans; `infra/COST.md` for cost review; `infra/SETUP.md` for the owner's one-time deployment setup; `directus/SETUP.md` for applying the content structure and access rules.
- Keep code in the directory that owns its behavior.
- Avoid introducing a second location for an existing responsibility.
- Keep private implementation details out of public interfaces.
- Do not create empty directories or placeholder modules without a requirement.
- Add new top-level directories only when they have a clear project purpose.
- Update the README project tree when the repository structure changes.
- Do not list files in the README that are absent from the repository.

## Conventions

- Record only verified project conventions in this section.
- Replace each convention placeholder with a rule confirmed by repository evidence.
- Mark convention slots without a verified rule as `Not configured`.
- Error handling: Not configured - no application code.
- Naming: resources use the `contenthub` prefix; globally unique names append `uniqueString(resourceGroup().id)`.
- Folder layout: `infra/main.bicep` composes one module per concern in `infra/modules/`.
- Logging: send logs to one Log Analytics workspace with 30-day retention.
- Configuration: non-secret values live in `infra/main.bicepparam`; secrets are `@secure()` parameters supplied at deployment time.
- API or interface design: Not configured - this repository defines no API.
- Content definitions: `directus/schema.json` is a normalized export, `directus/access.json` names policies, roles and folders, and `directus/apps.json` only seeds applications.
- Access rules are shared by every application and never name one; adding an application needs only data.
- Tag every resource with `owner`, `environment` and `purpose`, and deploy only to `canadaeast`.
- Pin the Directus image through the `directusVersion` parameter; never use `latest`.

## Architecture boundaries

- Architecture overview: `infra/main.bicep` composes five modules into one non-production environment in a single resource group.
- Main components: monitoring, network, database, storage, and the Container Apps environment with the Directus app.
- Component ownership: Khanh Nguyen owns every component.
- Dependency direction: `main.bicep` calls the modules and passes one module's outputs to another as parameters; modules do not call `main.bicep`.
- Public boundaries: the Container App's HTTPS ingress on port 8055 is the public entry point; SQL public network access is disabled and the database is reached through a private endpoint.
- External systems: Azure, the Directus image on Docker Hub, GitHub, and a planned Vercel frontend that is not in this repository.
- Keep dependencies moving in the documented direction.
- Avoid circular imports or service dependencies.
- Keep domain rules out of transport and presentation layers.
- Update architecture documentation when a component boundary changes.
- Identify affected callers before changing a shared interface.
- Confirm compatibility before changing a public package or API.
- Known architectural constraints: Azure SQL Basic has a 2 GB cap and 5 DTUs, and Directus may exceed them; the app runs at most one replica.

## API and user-facing behavior

- API contract location: Not configured - Directus provides the API; this repository defines none.
- Route or command conventions: Not configured - no routes or commands are defined here.
- Authentication model: Directus keeps its local email and password login; Microsoft sign-in (OpenID, one tenant, users matched by email, none created, no role granted) is specified in `specs/003-microsoft-single-sign-on/spec.md`.
- Authorization model: `directus/access.json` defines the read, preview and editor policies and the public file rule, as specified in `specs/005-content-model-and-access/spec.md`; custom rules need a Directus license that allows them.
- Error response format: Not configured - this repository defines no API.
- Versioning policy: Not configured - releases use Conventional Commits through release-please.
- Validate untrusted input at the established boundary.
- Keep response and error shapes compatible unless a breaking change is approved.
- Do not expose internal errors, stack traces, or secrets to callers.
- Preserve authentication and authorization checks on every affected path.
- Test both allowed and denied access when authorization changes.
- Document public API changes in the canonical contract.

## Data and persistence

- Primary data stores: Azure SQL Database (Basic) and the private `assets` blob container.
- Schema location: `directus/schema.json` holds the content collections and the custom fields on users and files; Directus owns its system tables.
- Migration location: Not configured - no versioned migrations; applying only creates and updates, and composite unique indexes are in `directus/sql/unique-indexes.sql`.
- Live changes: an agent applies to the live instance only in a session the owner starts for that purpose, through a dedicated account the owner revokes afterwards, and only after the owner approves the change. Tokens come from the environment and are never stored.
- Data access boundary: Directus is the only intended database client, reached through the private endpoint; the exception is the owner running the reviewed index script.
- Transaction convention: Not configured - no application code.
- Retention policy: Not configured - backup retention is not set; Log Analytics keeps logs for 30 days.
- Treat persisted data as durable and potentially sensitive.
- Validate data before writing it to persistent storage.
- Preserve existing records during schema changes.
- Make migrations reversible when the storage system supports it.
- Never edit an applied migration unless project policy explicitly allows it.
- Add a new migration for changes to an already released schema.
- Include upgrade and rollback considerations in migration plans.
- Do not log secrets or unnecessary personal data from records.
- Do not use production data in local fixtures or tests.

## Security and privacy

- Secret storage method: Container App secrets set at deployment from `@secure()` parameters; a dedicated secret store is a later change.
- Identity provider: Not configured - GitHub OIDC with Microsoft Entra is planned for deployment and does not exist yet.
- Security policy location: Not configured - no `SECURITY.md`.
- Hooks in `.claude/hooks/` block `.env` files, Azure-changing CLI commands, and edits to lockfiles and generated paths in Claude sessions; CI and the `Protect main` ruleset apply to every agent.
- Treat user input, files, and external responses as untrusted.
- Keep credentials out of source code, logs, tests, and documentation.
- Use environment or managed secret stores according to project policy.
- Do not weaken authentication, authorization, or input validation to make a test pass.
- Use least privilege for application identities and automation tokens.
- Do not expose personal, confidential, or customer data in diagnostics.
- Sanitize data before rendering it in HTML, logs, or command output.
- Report a discovered security issue through the repository's private process.
- Security-sensitive changes require: Not configured - only the required pull request and `repository-baseline` check apply.
- Privacy requirements: Not configured - none recorded.

## Dependencies and configuration

- Package manager: Not configured - there are no packages.
- Dependency manifest: Not configured - there are no packages.
- Lockfile: Not configured - there are no packages.
- Runtime version source: the Directus version is `directusVersion` in `infra/main.bicepparam`; the Node.js version is not pinned.
- Environment configuration source: `infra/main.bicepparam` for non-secret values; secrets are supplied at deployment time.
- Prefer existing dependencies over adding overlapping libraries.
- Pin or constrain versions according to repository policy.
- Keep lockfiles synchronized with manifest changes.
- Never commit local secrets or machine-specific configuration.
- Document required environment variables in the approved example file.
- Keep defaults safe for local development and production.

## Documentation

- Canonical user documentation: `README.md`.
- Canonical API documentation: Not configured - Directus provides the API.
- Operational documentation: `.github/RELEASING.md` for releases; `infra/COST.md` for the cost review, which is not yet reviewed.
- Update documentation when setup, behavior, or operations change.
- Keep examples executable or label them clearly as illustrative.
- Use real project paths and commands in documentation.
- Remove stale instructions when the implementation changes.
- Do not claim unsupported features, integrations, or guarantees.

## Git and pull requests

- Branch naming policy: Not configured - recent branches use `feat/` and `docs/` prefixes, but this is not enforced.
- Commit convention: Conventional Commits for release automation.
- Merge strategy: Squash.
- Pull request review policy: Pull request required; no approval count.
- The `Protect main` ruleset enforces squash-only merges, a pull request, a passing and up-to-date `repository-baseline` check, and no force-push or deletion.
- Keep each change focused and reviewable.
- Use `.github/pull_request_template.md` for every pull request.
- Link the issue or specification when one exists.
- Describe behavior changes, migrations, and operational impact.
- Include verification commands and their actual results.
- Remove credentials, customer data, and personal information from examples and screenshots.
- Do not force-push shared branches unless repository policy permits it.
- Do not rewrite commits authored by another contributor without coordination.
- Do not create commits unless the task or established workflow calls for them.
- Never include agent attribution in commit messages.

## Things Claude gets wrong here

- Add an entry only after the same mistake has happened at least twice.
- State the observed mistake and the correct project-specific behavior.
- Keep each entry short, factual, and actionable.
- Do not list one-time mistakes or general advice.
- Do not duplicate a rule already stated above.
- Known repeated mistake 1: Not configured - no mistake has repeated yet.
- Correct behavior 1: Not configured - no mistake has repeated yet.
- Known repeated mistake 2: Not configured - no mistake has repeated yet.
- Correct behavior 2: Not configured - no mistake has repeated yet.
- Known repeated mistake 3: Not configured - no mistake has repeated yet.
- Correct behavior 3: Not configured - no mistake has repeated yet.

## Maintenance

- Owner of these instructions: Khanh Nguyen.
- Review trigger: Not configured - no review cadence agreed.
- Update this file when commands, architecture, or verified conventions change.
- Keep placeholders out of the project-level copy after scaffolding is complete.
- Keep every section; mark values that do not apply as `Not configured`.
- Add a short reason to each `Not configured` value when it helps.
- Keep the file aligned with `CLAUDE.md` and `.github/copilot-instructions.md` entrypoints.
- Keep shared agent rules in this file rather than duplicating them in tool-specific files.
- Last reviewed: 2026-12-02.
