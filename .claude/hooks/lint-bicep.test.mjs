import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const HOOK_PATH = fileURLToPath(new URL("./lint-bicep.mjs", import.meta.url));

function makeFixture() {
  const cwd = mkdtempSync(join(tmpdir(), "contenthub-bicep-hook-"));
  const binaryDirectory = join(cwd, "bin");
  mkdirSync(binaryDirectory);
  mkdirSync(join(cwd, "infra"));
  const fakeAzPath = join(binaryDirectory, "az");
  writeFileSync(fakeAzPath, "#!/usr/bin/env sh\nprintf '%s\\n' \"$@\" > \"$HOOK_ARGS_FILE\"\nif [ \"$HOOK_FAIL\" = 1 ]; then echo BCP999-test-error >&2; exit 1; fi\n");
  chmodSync(fakeAzPath, 0o755);
  return { cwd, binaryDirectory, argsPath: join(cwd, "args.txt") };
}

function runHook(fixture, filePath, fail = false) {
  return spawnSync(process.execPath, [HOOK_PATH], {
    input: JSON.stringify({ cwd: fixture.cwd, hook_event_name: "PostToolUse", tool_name: "Write", tool_input: { file_path: filePath } }),
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fixture.binaryDirectory}:${process.env.PATH ?? ""}`,
      HOOK_ARGS_FILE: fixture.argsPath,
      HOOK_FAIL: fail ? "1" : "0"
    }
  });
}

test("runs lint only for Bicep files under infra", () => {
  const fixture = makeFixture();
  try {
    const targetPath = join(fixture.cwd, "infra", "main.bicep");
    assert.equal(runHook(fixture, "README.md").status, 0);
    assert.equal(runHook(fixture, "elsewhere/main.bicep").status, 0);
    assert.equal(existsSync(fixture.argsPath), false);

    const result = runHook(fixture, targetPath);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readFileSync(fixture.argsPath, "utf8").trim().split("\n"), ["bicep", "lint", "--file", targetPath, "--no-restore"]);
  } finally {
    rmSync(fixture.cwd, { recursive: true, force: true });
  }
});

test("reports lint errors after an edit", () => {
  const fixture = makeFixture();
  try {
    const result = runHook(fixture, "infra/main.bicep", true);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Bicep lint failed.*BCP999-test-error/s);
  } finally {
    rmSync(fixture.cwd, { recursive: true, force: true });
  }
});

test("rejects malformed hook input", () => {
  const result = spawnSync(process.execPath, [HOOK_PATH], { input: "not json", encoding: "utf8" });
  assert.equal(result.status, 2);
});
