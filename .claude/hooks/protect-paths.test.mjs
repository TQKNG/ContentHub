import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const HOOK_PATH = fileURLToPath(new URL("./protect-paths.mjs", import.meta.url));
const EXISTING_TEST_PATH = fileURLToPath(import.meta.url);
const CWD = process.cwd();

function runHook(filePath, toolName = "Edit", cwd = CWD) {
  const result = spawnSync(process.execPath, [HOOK_PATH], {
    input: JSON.stringify({ cwd, hook_event_name: "PreToolUse", tool_name: toolName, tool_input: { file_path: filePath } }),
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

test("allows an ordinary file and a new regression check", () => {
  assert.equal(runHook("README.md"), null);
  assert.equal(runHook("../README.md", "Edit", join(CWD, ".claude")), null);
  assert.equal(runHook("tests/new-behavior.test.ts"), null);
});

test("blocks edits to secret-bearing files with a clear reason", () => {
  for (const filePath of [".env", ".env.production", "private/key.pem"]) {
    const decision = runHook(filePath);
    assert.equal(decision.permissionDecision, "deny", filePath);
    assert.match(decision.permissionDecisionReason, /blocked.*secrets/i, filePath);
  }
  assert.equal(runHook(".env.example"), null);
});

test("asks before editing generated output and lockfiles", () => {
  for (const filePath of ["dist/output.js", "pnpm-lock.yaml"]) {
    const decision = runHook(filePath);
    assert.equal(decision.permissionDecision, "ask", filePath);
    assert.match(decision.permissionDecisionReason, /explicit approval/, filePath);
  }
});

test("asks before changing an existing test but allows a new one", () => {
  assert.equal(runHook(EXISTING_TEST_PATH).permissionDecision, "ask");
  assert.equal(runHook("tests/new-behavior.test.ts"), null);
});

test("asks for an edit outside the project and ignores other tools", () => {
  assert.equal(runHook("../outside.txt").permissionDecision, "ask");
  assert.equal(runHook(".env", "Read"), null);
});

test("asks when a new file reaches generated output through a symlink", () => {
  const cwd = mkdtempSync(join(tmpdir(), "contenthub-guard-"));
  try {
    mkdirSync(join(cwd, "dist"));
    symlinkSync(join(cwd, "dist"), join(cwd, "alias"));
    assert.equal(runHook("alias/new.js", "Write", cwd).permissionDecision, "ask");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("blocks malformed hook input", () => {
  const result = spawnSync(process.execPath, [HOOK_PATH], { input: "not json", encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /could not read its hook input/);
});
