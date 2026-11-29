import { readFileSync } from "node:fs";

const SAFE_COMMANDS = [
  /^az\s+--version(?:\s|$)/,
  /^az\s+version(?:\s|$)/,
  /^az\s+account\s+(?:show|list)(?:\s|$)/,
  /^az\s+group\s+(?:show|list)(?:\s|$)/,
  /^az\s+resource\s+(?:show|list)(?:\s|$)/,
  /^az\s+storage\s+account\s+(?:show|list)(?:\s|$)/,
  /^az\s+bicep\s+lint(?:\s|$)/,
  /^az\s+bicep\s+version(?:\s|$)/,
  /^az\s+bicep\s+build(?=\s)(?=.*\s--stdout(?:\s|$))/,
  // build-params reads the deployment secrets from the environment, so only the four known names with plain placeholder values may prefix it.
  /^(?:(?:SQL_ADMIN_PASSWORD|DIRECTUS_KEY|DIRECTUS_SECRET|LICENSE_KEY)=[A-Za-z0-9._-]+\s+)*az\s+bicep\s+build-params(?=\s)(?=.*\s--stdout(?:\s|$))/,
  /^(?:which|command\s+-v|type)\s+[A-Za-z0-9._-]+(?:\s+[A-Za-z0-9._-]+)*$/
];
const SHELL_OPERATORS = /[;&|()<>`$\r\n]/;
const SAFE_ENV_FILES = new Set([".env.example", ".env.sample", ".env.template"]);

function main() {
  let hookInput;
  try {
    hookInput = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    process.stderr.write("Azure command check could not read its hook input.\n");
    process.exitCode = 2;
    return;
  }

  if (hookInput?.tool_name !== "Bash") {
    return;
  }
  const command = hookInput.tool_input?.command;
  if (typeof command !== "string") {
    process.stderr.write("Azure command check requires a Bash command.\n");
    process.exitCode = 2;
    return;
  }
  const environmentFiles = command.match(/(?<![A-Za-z0-9_])\.env(?:\.[A-Za-z0-9_-]+)*/g) ?? [];
  if (environmentFiles.some((fileName) => !SAFE_ENV_FILES.has(fileName))) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "Bash access to secret-bearing .env files is blocked because shell commands can modify secrets. Use a safe example file instead."
      }
    }));
    return;
  }
  if (!/\baz\b/i.test(command)) {
    return;
  }

  const trimmedCommand = command.trim().replace(/\s2>&1(?=\s|$)/g, "");
  const isSafe = !SHELL_OPERATORS.test(trimmedCommand) && SAFE_COMMANDS.some((pattern) => pattern.test(trimmedCommand));
  if (!isSafe) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "Azure-changing or unrecognized az commands are blocked. Use a reviewed, read-only az command instead."
      }
    }));
  }
}

try {
  main();
} catch {
  process.stderr.write("Azure command check failed; the Bash call was blocked.\n");
  process.exitCode = 2;
}
