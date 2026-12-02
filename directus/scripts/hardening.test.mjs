// Regression tests for the findings of the independent verification of specs/005-content-model-and-access.
import assert from "node:assert/strict";
import test from "node:test";
import { apply } from "./apply.mjs";
import { createFakeDirectus } from "./fake-directus.mjs";
import { createClient, readEnvironment } from "./lib/client.mjs";
import { loadDefinitions } from "./lib/definitions.mjs";
import { assertSafeDiff } from "./lib/diff-guard.mjs";
import { verifyLive } from "./verify-live.mjs";

const definitions = loadDefinitions();
const quiet = () => {};

function setup() {
  const server = createFakeDirectus();
  const connect = (token) => createClient({ url: "http://127.0.0.1:1", token, fetchImpl: server.fetch });
  return { server, connect, client: connect("fake-admin") };
}

// Writing filename_disk on one's own file makes Directus delete every stored object that shares the old name's prefix.
test("editors cannot choose where a file is stored or rewrite who uploaded it", () => {
  const editor = definitions.access.policies.find((item) => item.name === "app-editor");
  const fieldsFor = (action) => editor.permissions.find((item) => item.collection === "directus_files" && item.action === action).fields;
  const never = ["*", "id", "filename_disk", "uploaded_by", "uploaded_on", "created_on", "modified_by", "modified_on", "filesize", "tus_id", "tus_data"];
  for (const action of ["create", "update"]) {
    for (const field of never) assert.ok(!fieldsFor(action).includes(field), `${action} ${field}`);
    for (const field of ["title", "description", "folder", "app"]) assert.ok(fieldsFor(action).includes(field), `${action} ${field}`);
  }
  // An upload sends these with the editor's own permissions.
  for (const field of ["storage", "filename_download", "type"]) assert.ok(fieldsFor("create").includes(field), field);
  assert.ok(!fieldsFor("update").includes("storage"));
});

test("the live check tries to rename a stored object and to change another application's file", async () => {
  const { server, client, connect } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  server.requests.length = 0;
  await verifyLive({ client, connect, definitions, write: true, log: quiet });
  assert.ok(server.requests.some((request) => request.method === "PATCH" && request.path.startsWith("/files/") && request.body?.filename_disk));
});

test("a dry run with a pending schema change does not offer to recreate what exists", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  server.state.fields.splice(server.state.fields.findIndex((item) => item.collection === "posts" && item.field === "summary"), 1);
  const { changes } = await apply({ client, definitions, log: quiet });
  assert.deepEqual(changes, ["schema: create field posts.summary"]);
});

test("apply warns before it widens what an existing role or folder allows", async () => {
  const { server, client } = setup();
  server.state.roles.push({ id: "own-role", name: "Editor" });
  server.state.access.push({ id: "own-access", role: "own-role", user: null, policy: "own-policy" });
  server.state.folders.push({ id: "own-folder", name: "public", parent: null });
  const { warnings } = await apply({ client, definitions, log: quiet });
  assert.ok(warnings.some((warning) => /role Editor already exists/.test(warning)), "existing role");
  assert.ok(warnings.some((warning) => /role Editor also has another policy/.test(warning)), "other policy");
  assert.ok(warnings.some((warning) => /folder public already exists/.test(warning)), "existing folder");
});

test("a fresh apply and a repeated apply raise none of those warnings", async () => {
  const { client } = setup();
  assert.deepEqual((await apply({ client, definitions, write: true, log: quiet })).warnings, []);
  assert.deepEqual((await apply({ client, definitions, write: true, log: quiet })).warnings, []);
});

test("a token with stray whitespace is trimmed or refused without being printed", () => {
  const url = "http://127.0.0.1:8055";
  assert.equal(readEnvironment({ DIRECTUS_URL: url, DIRECTUS_ADMIN_TOKEN: "abc\r\n" }).token, "abc");
  assert.throws(() => readEnvironment({ DIRECTUS_URL: url, DIRECTUS_ADMIN_TOKEN: "private-one\nprivate-two" }), (error) => /whitespace/.test(error.message) && !error.message.includes("private"));
});

test("the guard refuses to repoint an existing relation or change what a deletion does", () => {
  const managed = { collections: new Set(["posts"]), systemFields: new Set() };
  const change = (part, path) => () => assertSafeDiff({ [part]: [{ collection: "posts", field: "app", diff: [{ kind: "E", path, lhs: "NO ACTION", rhs: "CASCADE" }] }] }, managed);
  assert.throws(change("relations", ["schema", "on_delete"]), /relation posts\.app/);
  assert.throws(change("relations", ["schema", "foreign_key_table"]), /relation posts\.app/);
  assert.throws(change("fields", ["schema", "foreign_key_table"]), /field posts\.app/);
  assert.doesNotThrow(change("relations", ["meta", "one_deselect_action"]));
});
