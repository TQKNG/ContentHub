import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const HOOK_PATH = fileURLToPath(new URL("./check-baseline.mjs", import.meta.url));

function runHook(cwd, stopHookActive = false) {
  return spawnSync(process.execPath, [HOOK_PATH], {
    input: JSON.stringify({ cwd, hook_event_name: "Stop", stop_hook_active: stopHookActive }),
    encoding: "utf8"
  });
}

test("passes a successful baseline and limits repeated failures", () => {
  const cwd = mkdtempSync(join(tmpdir(), "contenthub-stop-"));
  try {
    const scriptDirectory = join(cwd, ".github", "scripts");
    mkdirSync(scriptDirectory, { recursive: true });
    const scriptPath = join(scriptDirectory, "check-baseline.sh");
    writeFileSync(scriptPath, "#!/usr/bin/env bash\nexit 0\n");
    chmodSync(scriptPath, 0o755);
    assert.equal(runHook(cwd).status, 0);

    writeFileSync(scriptPath, "#!/usr/bin/env bash\necho fixture-failure >&2\nexit 1\n");
    const firstFailure = runHook(cwd);
    assert.equal(firstFailure.status, 2);
    assert.match(firstFailure.stderr, /fixture-failure/);

    const repeatedFailure = runHook(cwd, true);
    assert.equal(repeatedFailure.status, 0);
    assert.match(JSON.parse(repeatedFailure.stdout).systemMessage, /Report the failure/);

    writeFileSync(scriptPath, "#!/usr/bin/env bash\nexit 0\n");
    assert.equal(runHook(cwd, true).status, 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("blocks malformed Stop input", () => {
  const result = spawnSync(process.execPath, [HOOK_PATH], { input: "not json", encoding: "utf8" });
  assert.equal(result.status, 2);
});
