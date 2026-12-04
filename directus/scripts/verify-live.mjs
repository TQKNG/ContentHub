// Checks the acceptance criteria of specs/005-content-model-and-access against a running instance.
// Usage: node directus/scripts/verify-live.mjs            (read-only checks)
//        node directus/scripts/verify-live.mjs --write    (all checks)
// With --write it creates two temporary applications with accounts and content, and removes everything it created.
// Temporary tokens exist only in memory while it runs, and are never printed.

import { randomBytes } from "node:crypto";
import { apply } from "./apply.mjs";
import { listFolders } from "./lib/access.mjs";
import { clientFromEnv, createClient, readEnvironment } from "./lib/client.mjs";
import { ACCOUNT_DOMAIN, EDITOR_POLICY, isMain, loadDefinitions, PREVIEW_POLICY, READ_POLICY, roleName } from "./lib/definitions.mjs";
import { planSchema } from "./lib/schema.mjs";

const CRITERIA = Array.from({ length: 15 }, (_, index) => `AC${index + 1}`);
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

// True when the instance refuses the request. Any other failure is a real error.
async function refused(promise) {
  try {
    await promise;
    return false;
  } catch (error) {
    if ([400, 401, 403].includes(error.status)) return true;
    throw error;
  }
}

const list = (client, collection, fields = "id,app,status") => client.get(`/items/${collection}`, [["limit", "-1"], ["fields", fields]]);
const sameIds = (rows, expected) => rows.length === expected.length && expected.every((item) => rows.some((row) => row.id === item.id));

async function createFixtures({ client, connect, definitions, created }) {
  const suffix = randomBytes(4).toString("hex");
  const make = async (path, body, using = client) => {
    const record = await using.post(path, body);
    created.push(`${path}/${record.id}`);
    return record;
  };
  const [roles, folders, portfolio] = await Promise.all([
    client.get("/roles", [["limit", "-1"], ["fields", "id,name"]]),
    listFolders(client),
    client.get("/items/apps", [["filter[slug][_eq]", "portfolio"]])
  ]);
  expect(portfolio.length === 1, "the Portfolio is not in the registry; run apply.mjs --write first");
  const root = (name) => {
    const found = folders.find((folder) => folder.name === name && !folder.parent);
    expect(found, `the ${name} folder is missing; run apply.mjs --write first`);
    return found.id;
  };

  const makeApp = async (letter) => {
    const slug = `verify-${letter}-${suffix}`;
    const app = await make("/items/apps", { name: slug, slug, status: "active", rebuild_url: "https://example.invalid/rebuild" });
    app.publicFolder = (await make("/folders", { name: slug, parent: root("public") })).id;
    app.privateFolder = (await make("/folders", { name: slug, parent: root("private") })).id;
    return app;
  };
  const a = await makeApp("a");
  const b = await makeApp("b");

  const account = async (name, policy, apps) => {
    const role = roles.find((item) => item.name === roleName(definitions, policy));
    expect(role, `the role for ${policy} is missing; run apply.mjs --write first`);
    const token = randomBytes(32).toString("hex");
    const user = await make("/users", { email: `verify-${name}-${suffix}@${ACCOUNT_DOMAIN}`, first_name: `verify ${name}`, role: role.id, status: "active", token });
    for (const app of apps) await make("/items/users_apps", { directus_users_id: user.id, apps_id: app.id });
    return { id: user.id, client: connect(token) };
  };
  const accounts = {
    readA: await account("read-a", READ_POLICY, [a]),
    readB: await account("read-b", READ_POLICY, [b]),
    previewA: await account("preview-a", PREVIEW_POLICY, [a]),
    readPortfolio: await account("read-portfolio", READ_POLICY, portfolio),
    editorA: await account("editor-a", EDITOR_POLICY, [a]),
    editorBoth: await account("editor-both", EDITOR_POLICY, [a, b])
  };

  const item = (collection, app, status) => make(`/items/${collection}`, { app: app.id, status, title: `verify ${status}`, slug: `verify-${status}` });
  const posts = { a: [], b: [] };
  for (const status of ["published", "draft", "ready", "archived"]) posts.a.push(await item("posts", a, status));
  for (const status of ["published", "draft"]) posts.b.push(await item("posts", b, status));
  const projects = { a: [await item("projects", a, "published"), await item("projects", a, "draft")], b: [await item("projects", b, "published")] };

  const platform = await make("/items/platforms", { name: `verify ${suffix}`, slug: `verify-${suffix}` });
  const schedule = await make("/items/schedules", { name: `verify ${suffix}`, publish_at: "2030-01-01T00:00:00Z", status: "pending" });
  const publicationBody = { content_collection: "posts", content_item: posts.a[0].id, platform: platform.id, schedule: schedule.id, status: "pending", attempts: 0 };
  await make("/items/publications", publicationBody);

  const upload = async (app, folder, using = client) => {
    const form = new FormData();
    form.append("app", app.id);
    form.append("folder", folder);
    form.append("title", `verify ${suffix}`);
    form.append("file", new Blob([PIXEL], { type: "image/png" }), "verify.png");
    return make("/files", form, using);
  };
  const files = { publicA: await upload(a, a.publicFolder), privateA: await upload(a, a.privateFolder), privateB: await upload(b, b.privateFolder) };

  return { suffix, make, upload, a, b, portfolio: portfolio[0], accounts, posts, projects, publicationBody, files };
}

async function seesOnly(account, collection, expected) {
  const rows = await list(account.client, collection);
  expect(sameIds(rows, expected), `${collection}: expected ${expected.length} item(s) and saw ${rows.length}`);
}

function checks(fixtures, { client, connect, definitions }) {
  const { a, b, accounts, posts, projects, files, make } = fixtures;
  return {
    async AC2() {
      const editor = accounts.editorA;
      const post = await make("/items/posts", { app: a.id, status: "draft", title: "verify record", slug: "verify-record" }, editor.client);
      const created = await client.get(`/items/posts/${post.id}`);
      expect(created.user_created === editor.id && created.date_created, "creation was not recorded");
      await editor.client.patch(`/items/posts/${post.id}`, { title: "verify record changed" });
      const updated = await client.get(`/items/posts/${post.id}`);
      expect(updated.user_updated === editor.id && updated.date_updated, "the change was not recorded");
      for (const field of ["user_created", "date_created", "user_updated", "date_updated"]) {
        const value = field.startsWith("user") ? accounts.editorBoth.id : "2000-01-01T00:00:00Z";
        expect(await refused(editor.client.patch(`/items/posts/${post.id}`, { [field]: value })), `an editor could set ${field}`);
      }
    },
    async AC3() {
      const body = { status: "draft", title: "verify same address", slug: "verify-same" };
      await make("/items/posts", { ...body, app: a.id });
      await make("/items/posts", { ...body, app: b.id });
      expect(await refused(make("/items/posts", { ...body, app: a.id })), "a repeated address name was accepted; run sql/unique-indexes.sql");
      await make("/items/projects", { ...body, app: a.id });
      expect(await refused(make("/items/projects", { ...body, app: a.id })), "a repeated project address name was accepted; run sql/unique-indexes.sql");
    },
    async AC4() {
      expect(await refused(make("/items/publications", fixtures.publicationBody)), "a second publication was accepted; run sql/unique-indexes.sql");
    },
    async AC5() {
      await seesOnly(accounts.readA, "posts", [posts.a[0]]);
      await seesOnly(accounts.readA, "projects", [projects.a[0]]);
      for (const collection of ["posts", "projects"]) {
        const rows = await list(accounts.readPortfolio.client, collection);
        expect(rows.every((row) => row.app === fixtures.portfolio.id && row.status === "published"), `the Portfolio account saw other ${collection}`);
      }
      await accounts.readPortfolio.client.get("/items/profile");
    },
    async AC6() {
      await seesOnly(accounts.readB, "posts", [posts.b[0]]);
      await seesOnly(accounts.readB, "projects", [projects.b[0]]);
      const rows = await list(accounts.readPortfolio.client, "posts");
      expect(!rows.some((row) => row.app === a.id || row.app === b.id), "the Portfolio account saw a test application");
    },
    async AC7() {
      const reader = accounts.readA.client;
      for (const collection of ["apps", "platforms", "schedules", "publications"]) {
        expect(await refused(reader.get(`/items/${collection}`)), `a read account could read ${collection}`);
      }
      expect(await refused(reader.get("/items/posts", [["fields", "app.rebuild_url"]])), "a read account could follow a post to the rebuild address");
    },
    async AC8() {
      for (const collection of ["posts", "projects"]) {
        const own = await client.get(`/items/${collection}`, [["limit", "-1"], ["filter[app][_eq]", a.id], ["fields", "id,status"]]);
        expect(own.some((row) => row.status === "draft"), `there is no draft in ${collection} to check`);
        await seesOnly(accounts.previewA, collection, own);
      }
      expect(await refused(accounts.previewA.client.patch(`/items/posts/${posts.a[0].id}`, { title: "no" })), "a preview account could change content");
    },
    async AC9() {
      const { editorA, editorBoth } = accounts;
      const body = { status: "draft", title: "verify editor" };
      // A single rename of the editor's own temporary file is harmless; a second one would delete other stored objects.
      const own = await fixtures.upload(a, a.privateFolder, editorA.client);
      expect(await refused(editorA.client.patch(`/files/${own.id}`, { filename_disk: `verify-probe-${fixtures.suffix}.png` })), "an editor could choose where a file is stored");
      expect(await refused(editorA.client.patch(`/files/${files.privateB.id}`, { title: "no" })), "an editor could change another application's file");
      const mine = await make("/items/posts", { ...body, app: a.id, slug: "verify-editor-a" }, editorA.client);
      await editorA.client.patch(`/items/posts/${mine.id}`, { status: "ready" });
      expect(await refused(make("/items/posts", { ...body, app: b.id, slug: "verify-editor-no" }, editorA.client)), "an editor could create in another application");
      expect(await refused(editorA.client.patch(`/items/posts/${posts.b[0].id}`, { title: "no" })), "an editor could change another application");
      expect(await refused(editorA.client.patch(`/items/posts/${mine.id}`, { app: b.id })), "an editor could move content to another application");
      const seen = await list(editorA.client, "posts");
      expect(!seen.some((row) => row.app !== a.id), "an editor saw another application's posts");
      const seenFiles = await editorA.client.get("/files", [["limit", "-1"], ["fields", "id,app"]]);
      expect(seenFiles.some((file) => file.id === files.privateA.id) && !seenFiles.some((file) => file.id === files.privateB.id), "an editor's file list is wrong");
      expect(await refused(fixtures.upload(b, b.privateFolder, editorA.client)), "an editor could upload into another application");
      expect(await refused(make("/items/users_apps", { directus_users_id: editorA.id, apps_id: b.id }, editorA.client)), "an editor could assign themselves to another application");
      expect(await refused(editorA.client.patch("/users/me", { apps: { create: [{ apps_id: b.id }] } })), "an editor could change their own assignments");
      for (const app of [a, b]) await make("/items/posts", { ...body, app: app.id, slug: "verify-editor-both" }, editorBoth.client);
    },
    async AC10() {
      const anonymous = connect(undefined);
      for (const { collection } of definitions.schema.collections) {
        expect(await refused(anonymous.get(`/items/${collection}`)), `an unsigned request could read ${collection}`);
      }
      await anonymous.get(`/assets/${files.publicA.id}`);
      expect(await refused(anonymous.get(`/assets/${files.privateA.id}`)), "an unsigned request could load a private file");
      expect(await refused(accounts.readA.client.get(`/assets/${files.privateB.id}`)), "a read account could load a private file");
      await accounts.previewA.client.get(`/assets/${files.privateA.id}`);
    },
    async AC11() {
      await client.patch(`/items/posts/${posts.a[0].id}`, { cover_image: files.publicA.id, cover_alt: "verify" });
      const post = await client.get(`/items/posts/${posts.a[0].id}`, [["fields", "cover_image.id,cover_image.storage"]]);
      expect(post.cover_image?.id === files.publicA.id, "the cover image is not referenced as a file");
      expect(post.cover_image.storage === "azure", `the file is stored in "${post.cover_image.storage}", not the central storage`);
    }
  };
}

export async function verifyLive({ client, connect, definitions, write = false, log = console.log }) {
  const results = new Map();
  const record = (id, status, detail = "") => results.set(id, { id, status, detail });
  const run = async (id, check) => {
    try {
      await check();
      record(id, "PASS");
    } catch (error) {
      record(id, "FAIL", error.message);
    }
  };

  await run("AC1", async () => {
    const { changes } = await planSchema(client, definitions.schema);
    expect(changes.length === 0, `the instance differs from schema.json: ${changes.join("; ")}`);
  });
  await run("AC13", async () => {
    const { changes } = await apply({ client, definitions, log: () => {} });
    expect(changes.length === 0, `applying again would change: ${changes.join("; ")}`);
  });

  if (write) {
    const created = [];
    try {
      const fixtures = await createFixtures({ client, connect, definitions, created });
      for (const [id, check] of Object.entries(checks(fixtures, { client, connect, definitions }))) await run(id, check);
      const isolated = ["AC6", "AC8", "AC9"].every((id) => results.get(id).status === "PASS");
      record("AC12", isolated ? "PASS" : "FAIL", isolated ? "two applications were added with data only" : "the temporary applications were not isolated");
    } catch (error) {
      for (const id of CRITERIA.slice(1, 12)) if (!results.has(id)) record(id, "FAIL", `could not set up the check: ${error.message}`);
    } finally {
      const left = [];
      // Newest first, so records go before whatever they refer to.
      for (const path of created.reverse()) {
        try {
          await client.request("DELETE", path);
        } catch (error) {
          if (error.status !== 404) left.push(`${path} (${error.status ?? error.message})`);
        }
      }
      if (left.length > 0) log(`warning: remove these temporary records by hand:\n- ${left.join("\n- ")}`);
    }
  }

  const manual = {
    AC14: "revoke the administrator token, confirm it is refused and that other accounts still work",
    AC15: "compare the users and their sign-in methods with how they were before; nothing under infra/ changed",
    AC16: "checked offline by directus/directus.test.mjs",
    AC17: "checked offline by the repository checks"
  };
  const ordered = CRITERIA.map((id) => results.get(id) ?? { id, status: "UNPROVEN", detail: manual[id] ?? "run again with --write" });
  for (const { id, status, detail } of ordered) log(`${id} ${status}${detail ? ` - ${detail}` : ""}`);
  return ordered;
}

if (isMain(import.meta.url)) {
  try {
    const unknown = process.argv.slice(2).filter((argument) => argument !== "--write");
    if (unknown.length > 0) throw new Error(`Unknown argument: ${unknown.join(" ")}`);
    const { url } = readEnvironment(process.env);
    const results = await verifyLive({ client: clientFromEnv(), connect: (token) => createClient({ url, token }), definitions: loadDefinitions(), write: process.argv.includes("--write") });
    if (results.some((result) => result.status === "FAIL")) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
