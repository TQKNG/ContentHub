// Turns a Directus schema snapshot into the reviewable form kept in directus/schema.json.
// Versions, instance ids, empty values and database-specific details are dropped, so the same file applies to any database.

const SCHEMA_KEYS = ["name", "table", "column", "foreign_key_table", "foreign_key_column", "on_delete", "is_nullable", "is_unique", "is_primary_key", "has_auto_increment", "default_value", "max_length"];

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
}

function withoutEmpty(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== null && value !== undefined));
}

function normalizeSchema(schema, type) {
  if (!schema) return null;
  const kept = Object.fromEntries(SCHEMA_KEYS.filter((key) => key in schema).map((key) => [key, schema[key]]));
  // Only string columns have a length worth declaring; for other types the value differs between databases.
  if (type !== undefined && type !== "string") delete kept.max_length;
  if (kept.is_primary_key !== true) delete kept.is_primary_key;
  if (kept.has_auto_increment !== true) delete kept.has_auto_increment;
  // The default of an auto-increment column names a sequence that only one kind of database has.
  else delete kept.default_value;
  if (kept.is_unique !== true) delete kept.is_unique;
  // "NO ACTION" is what a database does when nothing is declared.
  if (kept.on_delete === "NO ACTION") delete kept.on_delete;
  return withoutEmpty(kept);
}

function normalizeMeta(meta) {
  if (!meta) return null;
  const { id, ...rest } = meta;
  return withoutEmpty(rest);
}

function compare(...keys) {
  return (left, right) => {
    for (const key of keys) {
      const a = key(left);
      const b = key(right);
      if (a !== b) return a < b ? -1 : 1;
    }
    return 0;
  };
}

export function normalizeSnapshot(snapshot) {
  const collections = (snapshot.collections ?? []).map((item) => ({
    collection: item.collection,
    meta: normalizeMeta(item.meta),
    schema: item.schema ? { name: item.schema.name } : null
  }));
  const fields = (snapshot.fields ?? []).map((item) => ({
    collection: item.collection,
    field: item.field,
    type: item.type,
    meta: normalizeMeta(item.meta),
    schema: normalizeSchema(item.schema, item.type)
  }));
  const relations = (snapshot.relations ?? []).map((item) => ({
    collection: item.collection,
    field: item.field,
    related_collection: item.related_collection,
    meta: normalizeMeta(item.meta),
    schema: normalizeSchema(item.schema)
  }));
  collections.sort(compare((item) => item.collection));
  fields.sort(compare((item) => item.collection, (item) => item.meta?.sort ?? 0, (item) => item.field));
  relations.sort(compare((item) => item.collection, (item) => item.field));
  return sortKeys({ collections, fields, relations });
}

export function stringify(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}
