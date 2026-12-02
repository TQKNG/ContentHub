// Applies the repository's content structure and access rules to a Directus instance.
// Usage: node directus/scripts/apply.mjs            (dry run)
//        node directus/scripts/apply.mjs --write    (change the instance)
// It only creates and updates. It never deletes.

import { applyAccess } from "./lib/access.mjs";
import { clientFromEnv } from "./lib/client.mjs";
import { isMain, loadDefinitions } from "./lib/definitions.mjs";
import { applyRegistry } from "./lib/registry.mjs";
import { planSchema } from "./lib/schema.mjs";

export async function apply({ client, definitions, write = false, log = console.log }) {
  const changes = [];
  const warnings = [];
  const context = {
    client,
    definitions,
    write,
    change(message) {
      changes.push(message);
      log(`${write ? "" : "would "}${message}`);
    },
    warn(message) {
      warnings.push(message);
      log(`warning: ${message}`);
    }
  };
  const schema = await planSchema(client, definitions.schema);
  context.schemaPending = schema.changes.length > 0;
  for (const message of schema.changes) context.change(message);
  if (write && schema.payload) await client.post("/schema/apply", schema.payload);
  await applyAccess(context);
  await applyRegistry(context);
  log(changes.length === 0 ? "No changes." : `${changes.length} change(s)${write ? " applied" : " pending; run again with --write to apply them"}.`);
  return { changes, warnings };
}

if (isMain(import.meta.url)) {
  try {
    const unknown = process.argv.slice(2).filter((argument) => argument !== "--write");
    if (unknown.length > 0) throw new Error(`Unknown argument: ${unknown.join(" ")}`);
    await apply({ client: clientFromEnv(), definitions: loadDefinitions(), write: process.argv.includes("--write") });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
