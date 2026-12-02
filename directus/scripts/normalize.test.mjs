import assert from "node:assert/strict";
import test from "node:test";
import { loadDefinitions } from "./lib/definitions.mjs";
import { normalizeSnapshot } from "./lib/normalize.mjs";

// Found by exporting from a PostgreSQL-backed instance: the sequence name of an auto-increment column leaked into the file.
test("an export drops the database's own default of an auto-increment column", () => {
  const { fields } = normalizeSnapshot({ fields: [{ collection: "users_apps", field: "id", type: "integer", meta: { id: 7, sort: 1 }, schema: { name: "id", table: "users_apps", is_primary_key: true, has_auto_increment: true, default_value: "nextval('users_apps_id_seq'::regclass)", data_type: "integer" } }] });
  assert.deepEqual(fields[0].schema, { has_auto_increment: true, is_primary_key: true, name: "id", table: "users_apps" });
});

test("the committed schema holds no database-specific default", () => {
  assert.doesNotMatch(loadDefinitions().schemaText, /nextval|::regclass|\(\(0\)\)/);
});
