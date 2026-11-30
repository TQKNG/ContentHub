import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Breaks a copy of the deployment workflow in known ways and checks that infra/deploy.test.mjs fails each time.
// Nothing in the repository is changed. Run it by hand after editing the workflow or its tests: node infra/scripts/mutate-workflow.mjs

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const mutations = [
  ["pull_request trigger added", (text) => text.replace("on:\n  push:", "on:\n  pull_request:\n  push:")],
  ["pull_request_target trigger added", (text) => text.replace("on:\n  push:", "on:\n  pull_request_target:\n  push:")],
  ["schedule trigger added", (text) => text.replace("  workflow_dispatch:\n    inputs:", "  schedule:\n    - cron: '0 0 * * *'\n  workflow_dispatch:\n    inputs:")],
  ["tags trigger added to the push", (text) => text.replace("      - 'infra/scripts/check-service.mjs'\n", "      - 'infra/scripts/check-service.mjs'\n    tags:\n      - '*'\n")],
  ["push paths widened to all of infra", (text) => text.replace("      - 'infra/modules/**'", "      - 'infra/**'")],
  ["push branch filter widened", (text) => text.replace("    branches:\n      - main\n", "    branches:\n      - '**'\n")],
  ["push branch filter removed", (text) => text.replace("    branches:\n      - main\n", "")],
  ["unpinned action", (text) => text.replace(/actions\/checkout@[0-9a-f]{40} # v7\.0\.1/, "actions/checkout@v4")],
  ["continue-on-error", (text) => text.replace("runs-on: ubuntu-latest", "runs-on: ubuntu-latest\n    continue-on-error: true")],
  ["owner check weakened", (text) => text.replace(/\$TRIGGERING_ACTOR" != "\$REPOSITORY_OWNER"/, '$TRIGGERING_ACTOR" != "someone"')],
  ["owner check skippable", (text) => text.replace("      - name: Refuse anyone but the repository owner\n", "      - name: Refuse anyone but the repository owner\n        if: false\n")],
  ["branch check skippable", (text) => text.replace("      - name: Refuse any branch but the default branch\n", "      - name: Refuse any branch but the default branch\n        if: false\n")],
  ["extra permission", (text) => text.replace("  id-token: write", "  id-token: write\n  pull-requests: write")],
  ["secret in a run block", (text) => text.replace('run: node infra/scripts/check-service.mjs "$SERVICE_HOST"', 'run: echo "${{ secrets.LICENSE_KEY }}"')],
  ["apply gate removed", (text) => text.replace(/(name: Apply the changes\n\s+id: apply\n)\s+if: inputs\.mode != 'preview'\n/, "$1")],
  ["push no longer applies", (text) => text.replace(/(name: Apply the changes\n\s+id: apply\n\s+if: )inputs\.mode != 'preview'/, "$1inputs.mode == 'apply'")],
  ["cloud command before sign-in", (text) => text.replace("      - uses: actions/checkout", "      - name: Early\n        run: az account show\n      - uses: actions/checkout")],
  ["fixed deployment name", (text) => text.replace('--name "contenthub-nonprod-$GITHUB_RUN_ID"', "--name contenthub-nonprod")],
  ["running deployment may be cancelled", (text) => text.replace("cancel-in-progress: false", "cancel-in-progress: true")],
  ["every run shares the preview group", (text) => text.replace(/^ {2}group: .*$/m, "  group: deploy-preview")]
];

let survivors = 0;
for (const [label, mutate] of mutations) {
  const work = mkdtempSync(join(tmpdir(), "mutate-"));
  try {
    cpSync(join(root, "infra"), join(work, "infra"), { recursive: true });
    cpSync(join(root, ".github"), join(work, ".github"), { recursive: true });
    const path = join(work, ".github", "workflows", "deploy.yml");
    const before = readFileSync(path, "utf8");
    const after = mutate(before);
    if (after === before) {
      console.log(`${label}: the mutation did not apply (update this script)`);
      survivors += 1;
      continue;
    }
    writeFileSync(path, after);
    const result = spawnSync(process.execPath, ["--test", join(work, "infra", "deploy.test.mjs")], { encoding: "utf8" });
    const caught = result.status !== 0;
    survivors += caught ? 0 : 1;
    console.log(`${label}: ${caught ? "caught" : "NOT caught"}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
console.log(survivors === 0 ? `All ${mutations.length} mutations were caught.` : `${survivors} mutation(s) were not caught.`);
process.exitCode = survivors === 0 ? 0 : 1;
