// Reads the content structure from an instance and rewrites directus/schema.json in normalized form.
// Usage: node directus/scripts/export-schema.mjs [--include=<collection> ...] [--include=<directus_collection>.<field> ...]
// It only reads from the instance. Use --include to start managing something new, then review the diff.

import { writeFileSync } from "node:fs";
import { clientFromEnv } from "./lib/client.mjs";
import { isMain, loadDefinitions, SCHEMA_PATH } from "./lib/definitions.mjs";
import { normalizeSnapshot, stringify } from "./lib/normalize.mjs";
import { fetchSnapshot, managedBy } from "./lib/schema.mjs";

export async function exportSchema({ client, definitions, include = [] }) {
  const managed = managedBy(definitions.schema);
  for (const name of include) (name.includes(".") ? managed.systemFields : managed.collections).add(name);
  const systemCollections = [...managed.systemFields].map((name) => name.split(".")[0]);
  const snapshot = await fetchSnapshot(client, [...new Set([...managed.collections, ...systemCollections])].sort());
  const keep = (item) => managed.collections.has(item.collection) || managed.systemFields.has(`${item.collection}.${item.field}`);
  const kept = {
    collections: snapshot.collections.filter((item) => managed.collections.has(item.collection)),
    fields: snapshot.fields.filter(keep),
    relations: snapshot.relations.filter(keep)
  };
  const present = new Set([...kept.collections.map((item) => item.collection), ...kept.fields.map((item) => `${item.collection}.${item.field}`)]);
  const missing = [...managed.collections, ...managed.systemFields].filter((name) => !present.has(name));
  if (missing.length > 0) throw new Error(`The instance does not have: ${missing.join(", ")}. Nothing was written.`);
  return stringify(normalizeSnapshot(kept));
}

if (isMain(import.meta.url)) {
  try {
    const unknown = process.argv.slice(2).filter((argument) => !argument.startsWith("--include="));
    if (unknown.length > 0) throw new Error(`Unknown argument: ${unknown.join(" ")}`);
    const include = process.argv.slice(2).map((argument) => argument.slice("--include=".length));
    writeFileSync(SCHEMA_PATH, await exportSchema({ client: clientFromEnv(), definitions: loadDefinitions(), include }));
    console.log("Wrote directus/schema.json. Review the diff before committing it.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
