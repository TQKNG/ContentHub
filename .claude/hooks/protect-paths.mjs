import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";

const GENERATED_DIRECTORIES = new Set([".cache", ".next", ".turbo", "build", "coverage", "dist", "generated", "node_modules", "out"]);
const LOCKFILES = new Set(["bun.lock", "bun.lockb", "Cargo.lock", "Gemfile.lock", "npm-shrinkwrap.json", "package-lock.json", "Pipfile.lock", "pnpm-lock.yaml", "poetry.lock", "yarn.lock"]);
const SECRET_FILES = new Set(["credentials.json", "id_ed25519", "id_rsa"]);
const SAFE_ENV_FILES = new Set([".env.example", ".env.sample", ".env.template"]);
const BLOCKED_REASONS = new Set(["a secret-bearing environment file", "a credential or private-key file"]);

function classifyPath(filePath, cwd) {
  const relativePath = relative(cwd, filePath);
  if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    return "a path outside the current project directory";
  }

  const segments = relativePath.split(sep);
  const fileName = basename(filePath);
  if ((fileName === ".env" || fileName.startsWith(".env.")) && !SAFE_ENV_FILES.has(fileName)) {
    return "a secret-bearing environment file";
  }
  if (SECRET_FILES.has(fileName) || /\.(?:key|p12|pem|pfx)$/i.test(fileName)) {
    return "a credential or private-key file";
  }
  if (segments.some((segment) => GENERATED_DIRECTORIES.has(segment))) {
    return "generated output";
  }
  if (LOCKFILES.has(fileName)) {
    return "a lockfile";
  }
  const isTestFile = /\.(?:test|spec)\.(?:[cm]?[jt]sx?|py)$/i.test(fileName);
  const isTestDirectory = segments.some((segment) => ["test", "tests", "__tests__"].includes(segment));
  if ((isTestFile || isTestDirectory) && existsSync(filePath)) {
    return "an existing test or regression check";
  }
  return null;
}

function resolveThroughExistingParent(filePath) {
  let existingPath = filePath;
  const missingSegments = [];
  while (!existsSync(existingPath)) {
    const parentPath = dirname(existingPath);
    if (parentPath === existingPath) {
      return filePath;
    }
    missingSegments.unshift(basename(existingPath));
    existingPath = parentPath;
  }
  return resolve(realpathSync(existingPath), ...missingSegments);
}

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
    process.stderr.write("Protected-path check could not read its hook input.\n");
    process.exitCode = 2;
    return;
  }

  if (!hookInput || !["Edit", "Write"].includes(hookInput.tool_name)) {
    return;
  }
  const filePath = hookInput.tool_input?.file_path;
  if (typeof filePath !== "string" || filePath.length === 0 || typeof hookInput.cwd !== "string") {
    process.stderr.write("Protected-path check requires a file path and working directory.\n");
    process.exitCode = 2;
    return;
  }

  const cwd = resolve(hookInput.cwd);
  const projectRoot = getProjectRoot(cwd);
  const targetPath = resolve(cwd, filePath);
  const paths = [targetPath, resolveThroughExistingParent(targetPath)];
  const reason = paths.map((path) => classifyPath(path, projectRoot)).find(Boolean);
  if (reason) {
    const isBlocked = BLOCKED_REASONS.has(reason);
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: isBlocked ? "deny" : "ask",
        permissionDecisionReason: isBlocked
          ? `Editing ${reason} is blocked because it may contain secrets. Ask the owner to make the change outside Claude Code.`
          : `Editing ${reason} requires your explicit approval. Record the exception and reason in the pull request review notes.`
      }
    }));
  }
}

try {
  main();
} catch {
  process.stderr.write("Protected-path check failed; the edit was blocked.\n");
  process.exitCode = 2;
}
