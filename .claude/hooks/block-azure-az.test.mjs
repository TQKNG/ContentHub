import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const HOOK_PATH = fileURLToPath(new URL("./block-azure-az.mjs", import.meta.url));

function runHook(command) {
  const result = spawnSync(process.execPath, [HOOK_PATH], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } }),
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

test("allows ordinary Bash and simple read-only Azure commands", () => {
  for (const command of ["git status --short", "az --version", "az account show", "az group list -o table", "az resource show --ids example", "az bicep lint --file infra/main.bicep --no-restore", "az bicep lint --file infra/main.bicep 2>&1", "az bicep build --file infra/main.bicep --stdout", "az bicep build-params --file infra/deploy.bicepparam --stdout", "SQL_ADMIN_PASSWORD=placeholder DIRECTUS_KEY=placeholder DIRECTUS_SECRET=placeholder LICENSE_KEY=placeholder az bicep build-params --file infra/deploy.bicepparam --stdout", "az bicep version", "which rg bicep az node", "command -v az"]) {
    assert.equal(runHook(command), null, command);
  }
});

test("still blocks bicep commands that write files or chain other commands", () => {
  for (const command of ["az bicep build --file infra/main.bicep", "az bicep build-params --file infra/deploy.bicepparam", "AZURE_CONFIG_DIR=placeholder az bicep build-params --file infra/deploy.bicepparam --stdout", "SQL_ADMIN_PASSWORD=$(cat secret.txt) az bicep build-params --file infra/deploy.bicepparam --stdout", "az bicep install", "az bicep lint --file infra/main.bicep > out.txt", "az bicep lint --file infra/main.bicep 2>&1; az group create --name example", "which az; az login", "command -v az && az group delete --name example"]) {
    assert.equal(runHook(command).permissionDecision, "deny", command);
  }
});

test("blocks Azure changes and unrecognized Azure commands", () => {
  for (const command of ["az group create --name example", "az storage blob upload --file example", "az rest --method PATCH --url example", "az login"]) {
    assert.equal(runHook(command).permissionDecision, "deny", command);
  }
});

test("blocks compound commands and shell wrappers containing az", () => {
  for (const command of ["az group list; az group create --name example", "bash -c 'az group delete --name example'", "echo $(az group create --name example)"]) {
    assert.equal(runHook(command).permissionDecision, "deny", command);
  }
});

test("blocks Bash access to secret-bearing environment files", () => {
  for (const command of ["printf placeholder > .env", "bash -c 'echo placeholder > .env.production'", "cat .env"]) {
    const decision = runHook(command);
    assert.equal(decision.permissionDecision, "deny", command);
    assert.match(decision.permissionDecisionReason, /blocked.*secrets/i, command);
  }
  assert.equal(runHook("cat .env.example"), null);
});

test("fails closed on malformed hook input", () => {
  const result = spawnSync(process.execPath, [HOOK_PATH], { input: "not json", encoding: "utf8" });
  assert.equal(result.status, 2);
});
