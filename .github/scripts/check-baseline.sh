#!/usr/bin/env bash
set -euo pipefail
for file in README.md LICENSE CONTRIBUTING.md AGENTS.md CLAUDE.md .github/copilot-instructions.md .github/pull_request_template.md .github/ISSUE_TEMPLATE/bug_report.md .github/ISSUE_TEMPLATE/feature_request.md .github/workflows/ci.yml .github/workflows/release.yml .github/release-please-config.json .github/.release-please-manifest.json .github/RELEASING.md; do
  test -s "$file" || { echo "Missing or empty: $file"; exit 1; }
done
status=0
grep -rnE '\{\{[A-Z0-9_]+\}\}' README.md LICENSE CONTRIBUTING.md AGENTS.md CLAUDE.md .github || status=$?
if [ "$status" -eq 0 ]; then
  echo 'Unresolved scaffold placeholders found.'
  exit 1
elif [ "$status" -ne 1 ]; then
  echo "Placeholder scan failed to run (grep exit $status)."
  exit "$status"
fi
node --test .claude/hooks/*.test.mjs infra/*.test.mjs infra/scripts/*.test.mjs directus/*.test.mjs directus/scripts/*.test.mjs
az bicep lint --file infra/main.bicep
az bicep lint --file infra/deploy.bicep
