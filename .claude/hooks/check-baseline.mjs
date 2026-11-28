import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function getProjectRoot(cwd) {
  try {
    return resolve(execFileSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim());
  } catch {
    return cwd;
  }
}

function main() {
  let hookInput;
  try {
    hookInput = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    process.stderr.write("Stop check could not read its hook input.\n");
    process.exitCode = 2;
    return;
  }
  if (hookInput?.hook_event_name !== "Stop" || typeof hookInput.cwd !== "string") {
    process.stderr.write("Stop check requires a Stop event and working directory.\n");
    process.exitCode = 2;
    return;
  }

  const projectRoot = getProjectRoot(resolve(hookInput.cwd));
  const result = spawnSync("bash", [".github/scripts/check-baseline.sh"], {
    cwd: projectRoot,
    encoding: "utf8",
    timeout: 120000
  });
  if (result.status === 0) {
    return;
  }

  const checkOutput = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n").trim();
  const reason = `Repository baseline check failed${checkOutput ? `:\n${checkOutput.slice(-4000)}` : "."}`;
  if (hookInput.stop_hook_active === true) {
    process.stdout.write(JSON.stringify({
      systemMessage: `${reason}\nThe Stop hook will not block again. Report the failure rather than claiming verification passed.`
    }));
    return;
  }

  process.stderr.write(`${reason}\n`);
  process.exitCode = 2;
}

try {
  main();
} catch {
  process.stderr.write("Stop check failed unexpectedly; completion was blocked.\n");
  process.exitCode = 2;
}
