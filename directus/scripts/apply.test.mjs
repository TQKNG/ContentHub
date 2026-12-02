import assert from "node:assert/strict";
import test from "node:test";
import { apply } from "./apply.mjs";
import { exportSchema } from "./export-schema.mjs";
import { createFakeDirectus } from "./fake-directus.mjs";
import { clientFromEnv, createClient } from "./lib/client.mjs";
import { loadDefinitions } from "./lib/definitions.mjs";
import { assertSafeDiff } from "./lib/diff-guard.mjs";

const definitions = loadDefinitions();
const quiet = () => {};
const writes = (server) => server.requests.filter((request) => request.method !== "GET" && !request.path.startsWith("/schema/diff"));

function setup() {
  const server = createFakeDirectus();
  const client = createClient({ url: "http://127.0.0.1:1", token: "fake-admin", fetchImpl: server.fetch });
  return { server, client };
}

test("a dry run reports the changes and changes nothing", async () => {
  const { server, client } = setup();
  const before = server.dump();
  const result = await apply({ client, definitions, log: quiet });
  assert.ok(result.changes.length > 0);
  assert.deepEqual(writes(server), []);
  assert.deepEqual(server.dump(), before);
});

test("applying to an empty instance creates the schema, access, registry, folders and accounts", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  const state = server.state;
  assert.deepEqual(Object.keys(state.collections).sort(), definitions.schema.collections.map((item) => item.collection));
  assert.deepEqual(state.policies.map((item) => item.name).filter((name) => name.startsWith("app-")).sort(), ["app-editor", "app-preview", "app-read"]);
  assert.equal(state.roles.length, 3);
  assert.equal(state.access.filter((item) => item.role).length, 3);
  assert.equal(state.items.apps.length, 1);
  const publicFolder = state.folders.find((item) => item.name === "public" && item.parent === null);
  const privateFolder = state.folders.find((item) => item.name === "private" && item.parent === null);
  assert.deepEqual(state.folders.filter((item) => item.name === "portfolio").map((item) => item.parent).sort(), [publicFolder.id, privateFolder.id].sort());
  assert.deepEqual(state.users.map((item) => item.email).sort(), ["portfolio-preview@contenthub.example.com", "portfolio-read@contenthub.example.com"]);
  assert.ok(state.users.every((item) => item.token === undefined && item.password === undefined));
  assert.equal(state.items.users_apps.length, 2);
  const stored = JSON.stringify(state.permissions);
  assert.ok(stored.includes(publicFolder.id) && !stored.includes("$folder:"));
});

test("a second apply changes nothing and leaves content untouched", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  server.state.items.posts = [{ id: "post-1", title: "kept" }];
  const before = server.dump();
  server.requests.length = 0;
  const result = await apply({ client, definitions, write: true, log: quiet });
  assert.deepEqual(result.changes, []);
  assert.deepEqual(writes(server), []);
  assert.deepEqual(server.dump(), before);
});

test("apply never deletes", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  server.state.fields.push({ collection: "posts", field: "owner_added", type: "string", meta: { sort: 99 }, schema: { name: "owner_added", table: "posts" } });
  server.state.permissions.push({ id: 999, policy: server.state.policies.find((item) => item.name === "app-read").id, collection: "platforms", action: "read", permissions: null, validation: null, presets: null, fields: ["*"] });
  const result = await apply({ client, definitions, write: true, log: quiet });
  assert.ok(server.requests.every((request) => request.method !== "DELETE"));
  assert.ok(server.state.fields.some((item) => item.field === "owner_added"));
  assert.ok(result.warnings.some((warning) => warning.includes("platforms")), "an extra permission is reported");
});

test("apply restores drift in the access rules and leaves registry edits alone", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  const read = server.state.policies.find((item) => item.name === "app-read");
  const permission = server.state.permissions.find((item) => item.policy === read.id && item.collection === "posts");
  permission.permissions = null;
  server.state.items.apps[0].name = "Renamed in the studio";
  server.state.items.apps[0].rebuild_url = "https://example.invalid/hook";
  const result = await apply({ client, definitions, write: true, log: quiet });
  assert.equal(result.changes.length, 1);
  assert.ok(permission.permissions || server.state.permissions.find((item) => item.id === permission.id).permissions);
  assert.equal(server.state.items.apps[0].name, "Renamed in the studio");
  assert.equal(server.state.items.apps[0].rebuild_url, "https://example.invalid/hook");
});

test("apply stops with a clear message when the license does not allow custom access rules", async () => {
  const { server, client } = setup();
  server.options.customRules = false;
  await assert.rejects(apply({ client, definitions, write: true, log: quiet }), /license/i);
});

test("apply refuses a schema change that would remove or retype anything", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  server.state.fields.find((item) => item.collection === "posts" && item.field === "summary").type = "integer";
  server.requests.length = 0;
  await assert.rejects(apply({ client, definitions, write: true, log: quiet }), /posts\.summary/);
  assert.deepEqual(writes(server), []);
});

test("the guard refuses removals, collections outside the list and changes of type", () => {
  const managed = { collections: new Set(["posts"]), systemFields: new Set(["directus_files.app"]) };
  const empty = { collections: [], fields: [], relations: [], systemFields: [] };
  const check = (part) => () => assertSafeDiff({ ...empty, ...part }, managed);
  assert.doesNotThrow(check({ fields: [{ collection: "posts", field: "title", diff: [{ kind: "N", rhs: {} }] }] }));
  assert.doesNotThrow(check({ fields: [{ collection: "directus_files", field: "app", diff: [{ kind: "E", path: ["meta", "note"], lhs: "a", rhs: "b" }] }] }));
  assert.throws(check({ collections: [{ collection: "posts", diff: [{ kind: "D", lhs: {} }] }] }), /remove/i);
  assert.throws(check({ fields: [{ collection: "posts", field: "title", diff: [{ kind: "D", lhs: {} }] }] }), /remove/i);
  assert.throws(check({ relations: [{ collection: "posts", field: "app", diff: [{ kind: "D", lhs: {} }] }] }), /remove/i);
  assert.throws(check({ fields: [{ collection: "posts", field: "title", diff: [{ kind: "D", path: ["meta"], lhs: {} }] }] }), /remove/i);
  assert.throws(check({ collections: [{ collection: "directus_users", diff: [{ kind: "N", rhs: {} }] }] }), /outside/i);
  assert.throws(check({ fields: [{ collection: "directus_users", field: "email", diff: [{ kind: "E", path: ["meta", "note"], lhs: "a", rhs: "b" }] }] }), /outside/i);
  assert.throws(check({ fields: [{ collection: "other", field: "x", diff: [{ kind: "N", rhs: {} }] }] }), /outside/i);
  assert.throws(check({ fields: [{ collection: "posts", field: "title", diff: [{ kind: "E", path: ["type"], lhs: "string", rhs: "integer" }] }] }), /type/i);
  assert.throws(check({ systemFields: [{ collection: "directus_activity", field: "timestamp", diff: [{ kind: "E", path: ["schema", "is_indexed"], lhs: true, rhs: false }] }] }), /outside/i);
});

test("export reproduces the committed schema from an applied instance", async () => {
  const { server, client } = setup();
  await apply({ client, definitions, write: true, log: quiet });
  server.requests.length = 0;
  assert.equal(await exportSchema({ client, definitions }), definitions.schemaText);
  assert.ok(server.requests.every((request) => request.method === "GET"));
});

test("the address and token come from the environment and are never echoed", async () => {
  assert.throws(() => clientFromEnv({}), /DIRECTUS_URL/);
  assert.throws(() => clientFromEnv({ DIRECTUS_URL: "https://cms.example.invalid" }), /DIRECTUS_ADMIN_TOKEN/);
  assert.throws(() => clientFromEnv({ DIRECTUS_URL: "http://cms.example.invalid", DIRECTUS_ADMIN_TOKEN: "abc" }), /https/);
  assert.ok(clientFromEnv({ DIRECTUS_URL: "http://127.0.0.1:8055", DIRECTUS_ADMIN_TOKEN: "abc" }));
  const client = createClient({ url: "http://127.0.0.1:1", token: "very-private-value", fetchImpl: async () => new Response(JSON.stringify({ errors: [{ message: "nope very-private-value", extensions: { code: "FORBIDDEN" } }] }), { status: 403 }) });
  await assert.rejects(client.get("/users"), (error) => !error.message.includes("very-private-value") && error.status === 403 && error.code === "FORBIDDEN");
});
