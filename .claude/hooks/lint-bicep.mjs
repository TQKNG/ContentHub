import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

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
    process.stderr.write("Bicep lint hook could not read its hook input.\n");
    process.exitCode = 2;
    return;
  }
  if (!hookInput || !["Edit", "Write"].includes(hookInput.tool_name)) {
    return;
  }

  const filePath = hookInput.tool_input?.file_path;
  if (typeof filePath !== "string" || typeof hookInput.cwd !== "string") {
    process.stderr.write("Bicep lint hook requires a file path and working directory.\n");
    process.exitCode = 2;
    return;
  }

  const cwd = resolve(hookInput.cwd);
  const projectRoot = getProjectRoot(cwd);
  const targetPath = resolve(cwd, filePath);
  const relativePath = relative(projectRoot, targetPath);
  if (!relativePath.startsWith(`infra${sep}`) || !relativePath.endsWith(".bicep") || isAbsolute(relativePath)) {
    return;
  }

  const result = spawnSync("az", ["bicep", "lint", "--file", targetPath, "--no-restore"], {
    cwd: projectRoot,
    encoding: "utf8",
    timeout: 60000
  });
  const diagnostics = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n").trim();
  if (result.status !== 0) {
    process.stderr.write(`Bicep lint failed for ${relativePath}${diagnostics ? `:\n${diagnostics}` : "."}\n`);
    process.exitCode = 2;
    return;
  }
  if (diagnostics) {
    process.stdout.write(`Bicep lint for ${relativePath}:\n${diagnostics}\n`);
  }
}

try {
  main();
} catch {
  process.stderr.write("Bicep lint hook failed unexpectedly.\n");
  process.exitCode = 2;
}
