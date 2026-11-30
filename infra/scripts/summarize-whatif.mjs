import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SHOWN_CHANGES = ["Create", "Modify", "Delete", "Deploy"];

// Returns only the resource type and name; an identifier that cannot be parsed is never echoed back, because it holds the subscription identifier.
export function describeResource(resourceId) {
  const groupMatch = /^\/subscriptions\/[^/]+\/resourceGroups\/([^/]+)$/i.exec(resourceId);
  if (groupMatch) {
    return { type: "Microsoft.Resources/resourceGroups", name: groupMatch[1] };
  }
  const providerParts = resourceId.split(/\/providers\//i);
  if (providerParts.length < 2) {
    return { type: "unknown", name: "unknown" };
  }
  const [namespace, ...segments] = providerParts.at(-1).split("/");
  if (!namespace || segments.length < 2 || segments.length % 2 !== 0) {
    return { type: "unknown", name: "unknown" };
  }
  const types = segments.filter((_, index) => index % 2 === 0);
  const names = segments.filter((_, index) => index % 2 === 1);
  return { type: `${namespace}/${types.join("/")}`, name: names.join("/") };
}

function cell(value) {
  return String(value).replace(/[|`\r\n]/g, " ");
}

export function summarize(result) {
  const changes = result?.changes ?? result?.properties?.changes;
  if (!Array.isArray(changes)) {
    throw new Error("what-if output has no changes list");
  }
  const rows = changes
    .map((change) => ({ change: String(change.changeType ?? "Unknown"), ...describeResource(String(change.resourceId ?? "")) }))
    .filter((row) => SHOWN_CHANGES.includes(row.change))
    .sort((a, b) => SHOWN_CHANGES.indexOf(a.change) - SHOWN_CHANGES.indexOf(b.change) || a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

  const lines = ["### Change preview", ""];
  if (rows.length === 0) {
    lines.push("No changes.");
    return `${lines.join("\n")}\n`;
  }
  lines.push("| Change | Resource type | Name |", "| --- | --- | --- |");
  for (const row of rows) {
    lines.push(`| ${cell(row.change)} | ${cell(row.type)} | ${cell(row.name)} |`);
  }
  const counts = SHOWN_CHANGES.map((name) => [name, rows.filter((row) => row.change === name).length]).filter(([, count]) => count > 0);
  lines.push("", counts.map(([name, count]) => `${name}: ${count}`).join(", "));
  return `${lines.join("\n")}\n`;
}

function main() {
  const path = process.argv[2];
  if (!path) {
    process.stderr.write("Usage: summarize-whatif.mjs <what-if-json-file>\n");
    process.exitCode = 2;
    return;
  }
  try {
    process.stdout.write(summarize(JSON.parse(readFileSync(path, "utf8"))));
  } catch (error) {
    // A parse error can quote part of the file, which holds property values, so it is never printed.
    const reason = error instanceof SyntaxError ? "the file is not valid JSON" : error.message;
    process.stderr.write(`Could not summarize the what-if result: ${reason}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
