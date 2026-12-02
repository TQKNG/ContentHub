import assert from "node:assert/strict";
import test from "node:test";
import { apply } from "./apply.mjs";
import { createFakeDirectus } from "./fake-directus.mjs";
import { createClient } from "./lib/client.mjs";
import { loadDefinitions } from "./lib/definitions.mjs";
import { verifyLive } from "./verify-live.mjs";

const definitions = loadDefinitions();
const quiet = () => {};

async function setup() {
  const server = createFakeDirectus();
  const connect = (token) => createClient({ url: "http://127.0.0.1:1", token, fetchImpl: server.fetch });
  const client = connect("fake-admin");
  await apply({ client, definitions, write: true, log: quiet });
  server.requests.length = 0;
  return { server, client, connect };
}

const criteria = Array.from({ length: 15 }, (_, index) => `AC${index + 1}`);

test("without --write the live check changes nothing and proves nothing that needs writes", async () => {
  const { server, client, connect } = await setup();
  const results = await verifyLive({ client, connect, definitions, log: quiet });
  assert.deepEqual(server.requests.filter((request) => request.method !== "GET" && !request.path.startsWith("/schema/diff")), []);
  assert.deepEqual(results.map((item) => item.id), criteria);
  for (const id of ["AC3", "AC4", "AC5", "AC9", "AC10"]) assert.equal(results.find((item) => item.id === id).status, "UNPROVEN", id);
});

test("with --write it removes everything it created, even when checks fail", async () => {
  // The fake does not enforce permissions, so the access checks must fail rather than pass.
  const { server, client, connect } = await setup();
  const before = server.dump();
  const results = await verifyLive({ client, connect, definitions, write: true, log: quiet });
  assert.deepEqual(server.dump(), before);
  for (const id of ["AC5", "AC6", "AC7", "AC8", "AC9", "AC10"]) assert.equal(results.find((item) => item.id === id).status, "FAIL", id);
  assert.equal(results.find((item) => item.id === "AC15").status, "UNPROVEN");
  assert.deepEqual(results.map((item) => item.id), criteria);
});

test("it deletes only records it created itself", async () => {
  const { server, client, connect } = await setup();
  server.state.items.posts = [{ id: "existing-post", title: "kept", app: server.state.items.apps[0].id, status: "published" }];
  const existing = new Set(JSON.stringify(server.dump()).match(/"id":"[^"]+"/g));
  await verifyLive({ client, connect, definitions, write: true, log: quiet });
  for (const request of server.requests.filter((item) => item.method === "DELETE")) {
    const id = request.path.split("/").at(-1);
    assert.ok(!existing.has(`"id":"${id}"`), request.path);
  }
  assert.equal(server.state.items.posts.length, 1);
});

test("the report never contains a temporary token", async () => {
  const { server, client, connect } = await setup();
  const lines = [];
  const results = await verifyLive({ client, connect, definitions, write: true, log: (line) => lines.push(line) });
  const tokens = server.requests.map((request) => request.body?.token).filter(Boolean);
  assert.ok(tokens.length >= 5);
  const report = JSON.stringify(results) + lines.join("\n");
  for (const token of tokens) assert.ok(!report.includes(token));
});
