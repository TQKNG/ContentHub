import { assertSafeDiff } from "./diff-guard.mjs";

const isSystem = (collection) => collection.startsWith("directus_");
const keyOf = {
  collections: (item) => item.collection,
  fields: (item) => `${item.collection}.${item.field}`,
  relations: (item) => `${item.collection}.${item.field}`
};

export function managedBy(schema) {
  return {
    collections: new Set(schema.collections.map((item) => item.collection)),
    systemFields: new Set(schema.fields.filter((item) => isSystem(item.collection)).map(keyOf.fields))
  };
}

export function scopeOf(schema) {
  return [...new Set([...schema.collections, ...schema.fields].map((item) => item.collection))].sort();
}

export function fetchSnapshot(client, collections) {
  return client.get("/schema/snapshot", collections.map((collection) => ["includeCollections", collection]));
}

// Lays the declared values over what the instance already has, so settings the file does not mention are kept.
function overlay(current, desired) {
  if (!current) return desired;
  const merged = { ...current, ...desired };
  for (const block of ["meta", "schema"]) {
    if (block in desired || block in current) {
      merged[block] = desired[block] ? { ...current[block], ...desired[block] } : current[block] ?? desired[block];
    }
  }
  return merged;
}

export function buildTarget(current, desired) {
  const target = { version: current.version, directus: current.directus, vendor: current.vendor, systemFields: [] };
  for (const [part, key] of Object.entries(keyOf)) {
    const existing = new Map((current[part] ?? []).map((item) => [key(item), item]));
    target[part] = desired[part].map((item) => overlay(existing.get(key(item)), item));
  }
  return target;
}

function describe(diff) {
  const verb = (entry) => (entry.diff?.[0]?.kind === "N" ? "create" : "update");
  return [
    ...(diff.collections ?? []).map((entry) => `schema: ${verb(entry)} collection ${entry.collection}`),
    ...(diff.fields ?? []).map((entry) => `schema: ${verb(entry)} field ${entry.collection}.${entry.field}`),
    ...(diff.relations ?? []).map((entry) => `schema: ${verb(entry)} relation ${entry.collection}.${entry.field}`)
  ];
}

// Returns the pending change without applying it. Only reads: the diff endpoint changes nothing.
export async function planSchema(client, schema) {
  const current = await fetchSnapshot(client, scopeOf(schema));
  // "merge" keeps everything the instance has that the file does not mention.
  const result = await client.post("/schema/diff", buildTarget(current, schema), [["mode", "merge"]]);
  if (!result) return { changes: [] };
  assertSafeDiff(result.diff, managedBy(schema));
  return { changes: describe(result.diff), payload: { hash: result.hash, diff: result.diff } };
}
