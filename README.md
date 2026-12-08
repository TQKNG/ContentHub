<h1 align="center">ContentHub</h1>

<p align="center">
  <a href="https://github.com/TQKNG/ContentHub/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/TQKNG/ContentHub/ci.yml?style=flat-square&label=ci" /></a>
  <a href="https://github.com/TQKNG/ContentHub/releases"><img alt="Version" src="https://img.shields.io/github/v/release/TQKNG/ContentHub?style=flat-square" /></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/TQKNG/ContentHub?style=flat-square" /></a>
</p>

<h3 align="center">Infrastructure for a personal Directus CMS on Azure.</h3>

## Overview

ContentHub defines the infrastructure for a personal Directus content service.
It uses Bicep to describe one non-production environment on Azure Container Apps in Canada East.
The environment has a Directus container, an Azure SQL database behind a private endpoint, and private blob storage.
Monitoring runs through Log Analytics with 30-day retention.

The repository also holds the content structure and access rules of the service in `directus/`.
One instance serves several applications, and each reads only its own published content.
Merging them changes nothing on the live instance; the owner applies them as described in [directus/SETUP.md](directus/SETUP.md).

Nothing is deployed yet.
The cost estimate in [infra/COST.md](infra/COST.md) is not reviewed.
An owner-only `Deploy` workflow deploys when a change to the infrastructure definitions is merged to `main`, but it has never run; the owner prepares Azure and GitHub once with [infra/SETUP.md](infra/SETUP.md) before such a merge.
The accepted specification is [specs/001-azure-infrastructure-baseline/spec.md](specs/001-azure-infrastructure-baseline/spec.md).

## Quick Start

You need Git, Node.js, and the Azure CLI with Bicep.
Install Bicep with `az bicep install`.
Checking the repository does not require an Azure login and changes no cloud resources.

```sh
git clone https://github.com/TQKNG/ContentHub.git
cd ContentHub
bash .github/scripts/check-baseline.sh
```

The check scans for unresolved placeholders, runs the tests, and lints the Bicep templates.

## Project Structure

```text
.
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── AGENTS.md
├── CLAUDE.md
├── .gitignore
├── .claude/
│   ├── settings.json
│   ├── agents/
│   │   └── verifier.md
│   ├── skills/
│   │   └── spec/
│   │       └── SKILL.md
│   └── hooks/
│       ├── block-azure-az.mjs
│       ├── block-azure-az.test.mjs
│       ├── check-baseline.mjs
│       ├── check-baseline.test.mjs
│       ├── lint-bicep.mjs
│       ├── lint-bicep.test.mjs
│       ├── protect-paths.mjs
│       └── protect-paths.test.mjs
├── specs/
│   ├── 001-azure-infrastructure-baseline/
│   │   ├── spec.md
│   │   └── plan.md
│   ├── 002-azure-deployment-pipeline/
│   │   ├── spec.md
│   │   └── plan.md
│   ├── 003-microsoft-single-sign-on/
│   │   ├── spec.md
│   │   └── plan.md
│   ├── 004-custom-domain/
│   │   ├── spec.md
│   │   └── plan.md
│   ├── 005-content-model-and-access/
│   │   ├── spec.md
│   │   └── plan.md
│   └── 006-visual-editing/
│       ├── spec.md
│       └── plan.md
├── directus/
│   ├── SETUP.md
│   ├── schema.json
│   ├── access.json
│   ├── apps.json
│   ├── directus.test.mjs
│   ├── sql/
│   │   └── unique-indexes.sql
│   └── scripts/
│       ├── apply.mjs
│       ├── apply.test.mjs
│       ├── export-schema.mjs
│       ├── fake-directus.mjs
│       ├── hardening.test.mjs
│       ├── normalize.test.mjs
│       ├── verify-live.mjs
│       ├── verify-live.test.mjs
│       └── lib/
│           ├── access.mjs
│           ├── client.mjs
│           ├── definitions.mjs
│           ├── diff-guard.mjs
│           ├── normalize.mjs
│           ├── registry.mjs
│           └── schema.mjs
├── infra/
│   ├── main.bicep
│   ├── main.bicepparam
│   ├── deploy.bicep
│   ├── deploy.bicepparam
│   ├── COST.md
│   ├── SETUP.md
│   ├── infra.test.mjs
│   ├── deploy.test.mjs
│   ├── modules/
│   │   ├── app.bicep
│   │   ├── database.bicep
│   │   ├── monitoring.bicep
│   │   ├── network.bicep
│   │   └── storage.bicep
│   └── scripts/
│       ├── check-service.mjs
│       ├── check-service.test.mjs
│       ├── mutate-workflow.mjs
│       ├── summarize-whatif.mjs
│       └── summarize-whatif.test.mjs
└── .github/
    ├── .release-please-manifest.json
    ├── RELEASING.md
    ├── release-please-config.json
    ├── copilot-instructions.md
    ├── pull_request_template.md
    ├── ISSUE_TEMPLATE/
    │   ├── bug_report.md
    │   └── feature_request.md
    ├── scripts/
    │   └── check-baseline.sh
    └── workflows/
        ├── ci.yml
        ├── deploy.yml
        └── release.yml
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidance.

## Releases

See the [release guide](.github/RELEASING.md) for automated release setup.

## License

This project is licensed under the [MIT License](LICENSE).
