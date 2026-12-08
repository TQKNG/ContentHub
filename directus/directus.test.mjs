import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const readJson = (path) => JSON.parse(read(path));

const schema = readJson("directus/schema.json");
const access = readJson("directus/access.json");
const apps = readJson("directus/apps.json");

const RECORD_FIELDS = {
  user_created: "user-created",
  date_created: "date-created",
  user_updated: "user-updated",
  date_updated: "date-updated"
};
const EXPECTED_FIELDS = {
  apps: ["name", "slug", "public_url", "preview_url", "rebuild_url", "settings", "status"],
  platforms: ["name", "slug", "settings"],
  posts: ["app", "status", "title", "slug", "summary", "body", "cover_image", "cover_alt", "category", "tags", "dev_tags", "series", "publication_date"],
  profile: ["name", "headline", "bio", "avatar", "email", "location", "links"],
  projects: ["app", "status", "sort", "title", "subtitle", "slug", "year", "role", "hero_image", "body", "technologies", "links"],
  publications: ["content_collection", "content_item", "platform", "schedule", "status", "external_id", "external_url", "attempts", "last_error"],
  schedules: ["name", "publish_at", "status"],
  users_apps: ["directus_users_id", "apps_id"]
};
const OWN_APPS = "$CURRENT_USER.apps.apps_id";

const fieldsOf = (collection) => schema.fields.filter((item) => item.collection === collection);
const fieldOf = (collection, name) => fieldsOf(collection).find((item) => item.field === name);
const policy = (name) => access.policies.find((item) => item.name === name);
const permissionsOf = (name, collection, action) => policy(name).permissions.filter((item) => item.collection === collection && item.action === action);

test("the schema lists every collection and field with the four record-keeping fields", () => {
  assert.deepEqual(schema.collections.map((item) => item.collection), Object.keys(EXPECTED_FIELDS).sort());
  for (const [collection, expected] of Object.entries(EXPECTED_FIELDS)) {
    const names = fieldsOf(collection).map((item) => item.field);
    assert.deepEqual([...names].sort(), ["id", ...expected, ...Object.keys(RECORD_FIELDS)].sort(), collection);
    for (const [name, special] of Object.entries(RECORD_FIELDS)) {
      const meta = fieldOf(collection, name).meta;
      assert.ok(meta.special.includes(special), `${collection}.${name} is filled in automatically`);
      assert.equal(meta.readonly, true, `${collection}.${name} is read-only`);
      assert.equal(meta.hidden, true, `${collection}.${name} is hidden`);
    }
  }
});

test("the schema is normalized and holds nothing tied to one instance or database", () => {
  const text = read("directus/schema.json");
  for (const key of ["\"vendor\"", "\"directus\"", "\"version\"", "\"data_type\"", "\"constraint_name\""]) {
    assert.ok(!text.includes(`${key}:`), key);
  }
  assert.ok(schema.fields.every((item) => item.meta?.id === undefined));
});

test("custom fields assign accounts and files to applications", () => {
  assert.deepEqual(schema.fields.filter((item) => item.collection.startsWith("directus_")).map((item) => `${item.collection}.${item.field}`), ["directus_files.app", "directus_users.apps"]);
  assert.equal(fieldOf("directus_users", "apps").type, "alias");
  const related = (collection, field) => schema.relations.find((item) => item.collection === collection && item.field === field);
  assert.equal(related("directus_files", "app").related_collection, "apps");
  assert.equal(related("users_apps", "directus_users_id").meta.one_field, "apps");
  assert.equal(related("users_apps", "apps_id").related_collection, "apps");
});

test("posts and projects belong to exactly one application and use files for media", () => {
  for (const [collection, image] of [["posts", "cover_image"], ["projects", "hero_image"]]) {
    const owner = fieldOf(collection, "app");
    assert.equal(owner.schema.is_nullable, false);
    assert.equal(owner.meta.required, true);
    assert.equal(schema.relations.find((item) => item.collection === collection && item.field === "app").related_collection, "apps");
    assert.equal(schema.relations.find((item) => item.collection === collection && item.field === image).related_collection, "directus_files");
    assert.deepEqual(fieldOf(collection, "status").meta.options.choices.map((item) => item.value), ["draft", "ready", "published", "archived"]);
  }
  assert.equal(fieldOf("apps", "slug").schema.is_unique, true);
  assert.equal(schema.collections.find((item) => item.collection === "profile").meta.singleton, true);
});

test("up to four DEV tags are accepted and a fifth is refused", () => {
  const rule = fieldOf("posts", "dev_tags").meta.validation._or.find((item) => item.dev_tags._regex);
  const pattern = new RegExp(rule.dev_tags._regex);
  assert.match("azure, cms, node, devops", pattern);
  assert.match("azure", pattern);
  assert.doesNotMatch("azure, cms, node, devops, bicep", pattern);
  assert.doesNotMatch("Azure CMS", pattern);
});

test("the SQL enforces the three composite uniqueness rules and can be run twice", () => {
  const sql = read("directus/sql/unique-indexes.sql").replace(/\s+/g, " ");
  assert.match(sql, /CREATE UNIQUE INDEX \[?\w+\]? ON \[dbo\]\.\[posts\] \(\[app\], \[slug\]\)/i);
  assert.match(sql, /CREATE UNIQUE INDEX \[?\w+\]? ON \[dbo\]\.\[projects\] \(\[app\], \[slug\]\)/i);
  assert.match(sql, /CREATE UNIQUE INDEX \[?\w+\]? ON \[dbo\]\.\[publications\] \(\[content_collection\], \[content_item\], \[platform\]\)/i);
  assert.equal(sql.match(/IF NOT EXISTS/gi).length, 3);
  assert.doesNotMatch(sql, /\b(DROP|DELETE|TRUNCATE|ALTER|UPDATE)\b/i);
});

test("the access file defines the policies, roles, folders and public file rule", () => {
  assert.deepEqual(access.policies.map((item) => item.name).sort(), ["app-editor", "app-preview", "app-read"]);
  assert.deepEqual(access.roles.map((item) => item.policy).sort(), ["app-editor", "app-preview", "app-read"]);
  assert.deepEqual(access.folders, ["public", "private"]);
  assert.equal(policy("app-editor").app_access, true);
  assert.equal(policy("app-read").app_access, false);
  assert.equal(policy("app-preview").app_access, false);
  assert.ok(access.policies.every((item) => item.admin_access === false));
  assert.deepEqual(access.public.map((item) => `${item.collection}:${item.action}`), ["directus_files:read"]);
  const publicRule = JSON.stringify(access.public[0].permissions);
  assert.ok(publicRule.includes("$folder:public"));
  assert.ok(!publicRule.includes("$folder:private"));
});

test("the read account can read only its own published content, the profile and public files", () => {
  assert.deepEqual(policy("app-read").permissions.map((item) => `${item.collection}:${item.action}`).sort(), ["directus_files:read", "posts:read", "profile:read", "projects:read"]);
  for (const collection of ["posts", "projects"]) {
    const [permission] = permissionsOf("app-read", collection, "read");
    assert.deepEqual(permission.permissions, { _and: [{ app: { _in: [OWN_APPS] } }, { status: { _eq: "published" } }] });
  }
  assert.deepEqual(permissionsOf("app-read", "directus_files", "read")[0].permissions, access.public[0].permissions);
});

test("the preview account adds its own drafts and files and nothing else", () => {
  assert.deepEqual(policy("app-preview").permissions.map((item) => `${item.collection}:${item.action}`).sort(), ["directus_files:read", "posts:read", "profile:read", "projects:read"]);
  for (const collection of ["posts", "projects"]) {
    assert.deepEqual(permissionsOf("app-preview", collection, "read")[0].permissions, { app: { _in: [OWN_APPS] } });
  }
  const files = permissionsOf("app-preview", "directus_files", "read")[0].permissions;
  assert.deepEqual(files._or, [{ app: { _in: [OWN_APPS] } }, ...access.public[0].permissions._or]);
});

test("editors work only in assigned applications and cannot change the record-keeping fields", () => {
  const editor = policy("app-editor");
  assert.ok(editor.permissions.every((item) => item.action !== "delete"));
  for (const collection of ["posts", "projects"]) {
    const writable = fieldsOf(collection).map((item) => item.field).filter((name) => name !== "id" && !(name in RECORD_FIELDS)).sort();
    for (const action of ["create", "update"]) {
      const [permission] = permissionsOf("app-editor", collection, action);
      assert.deepEqual([...permission.fields].sort(), writable, `${collection} ${action} fields`);
      assert.deepEqual(permission.validation, { app: { _in: [OWN_APPS] } });
    }
    for (const action of ["read", "update"]) {
      assert.deepEqual(permissionsOf("app-editor", collection, action)[0].permissions, { app: { _in: [OWN_APPS] } });
    }
  }
  for (const action of ["create", "update"]) {
    assert.deepEqual(permissionsOf("app-editor", "directus_files", action)[0].validation, { app: { _in: [OWN_APPS] } });
  }
  // A file without an application is visible only to the editor who uploaded it.
  assert.deepEqual(permissionsOf("app-editor", "directus_files", "read")[0].permissions, { _or: [{ app: { _in: [OWN_APPS] } }, { _and: [{ app: { _null: true } }, { uploaded_by: { _eq: "$CURRENT_USER" } }] }] });
  const written = editor.permissions.filter((item) => item.action !== "read").map((item) => item.collection);
  assert.deepEqual([...new Set(written)].sort(), ["directus_files", "posts", "projects"]);
});

test("no account can read the rebuild address, places, schedules or publications", () => {
  for (const item of access.policies) {
    for (const permission of item.permissions) {
      assert.ok(!["platforms", "schedules", "publications", "users_apps"].includes(permission.collection), `${item.name} ${permission.collection}`);
      if (permission.collection === "apps") {
        assert.equal(item.name, "app-editor");
        assert.ok(!permission.fields.includes("*") && !permission.fields.includes("rebuild_url"));
      }
    }
  }
});

test("access is shared by every application, so adding one needs only data", () => {
  const text = read("directus/access.json").toLowerCase();
  for (const app of apps) assert.ok(!text.includes(app.slug), app.slug);
});

test("the registry seeds the Portfolio without a rebuild address", () => {
  assert.deepEqual(apps.map((item) => item.slug), ["portfolio"]);
  for (const app of apps) {
    assert.equal(app.rebuild_url, undefined);
    assert.ok(Object.keys(app).every((key) => ["name", "slug", "public_url", "preview_url", "settings", "status"].includes(key)));
  }
});

test("no secret, token or key is stored in the definitions", () => {
  const files = readdirSync(join(ROOT, "directus"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith(".test.mjs"))
    .map((entry) => join(entry.parentPath, entry.name));
  assert.ok(files.length > 5);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, file);
    assert.doesNotMatch(text, /\b(password|token|secret|api_?key)["']?\s*[:=]\s*["'][A-Za-z0-9+/_=.-]{8,}["']/i, file);
    assert.doesNotMatch(text, /AccountKey=|BEGIN [A-Z ]*PRIVATE KEY/, file);
  }
  assert.doesNotMatch(read("directus/apps.json"), /rebuild|token|password/i);
});

test("the scripts take the address and token only from the environment", () => {
  const client = read("directus/scripts/lib/client.mjs");
  assert.match(client, /DIRECTUS_URL/);
  assert.match(client, /DIRECTUS_ADMIN_TOKEN/);
  for (const name of ["apply.mjs", "export-schema.mjs", "verify-live.mjs"]) {
    const text = read(`directus/scripts/${name}`);
    assert.match(text, /clientFromEnv/, name);
    assert.doesNotMatch(text, /--token|--password/, name);
  }
});

test("the setup steps name every step in order", () => {
  const setup = read("directus/SETUP.md");
  const steps = [/approve/i, /administrator account/i, /DIRECTUS_ADMIN_TOKEN/, /apply\.mjs\b/, /apply\.mjs --write/, /unique-indexes\.sql/, /read and preview tokens/i, /assign editors/i, /verify-live\.mjs --write/, /revoke/i];
  let position = 0;
  for (const step of steps) {
    const found = setup.slice(position).search(step);
    assert.ok(found >= 0, `missing or out of order: ${step}`);
    position += found;
  }
});

test("spec 006: the Visual Editor steps name the module, both addresses and the registry entry, in order", () => {
  const setup = read("directus/SETUP.md");
  assert.ok(setup.includes("## Visual editing"), "missing section");
  const section = setup.slice(setup.indexOf("## Visual editing"));
  const steps = [/content-security-policy/i, /Visual Editor module/, /https:\/\/staging\.khanhng\.com/, /http:\/\/localhost:8080/, /public address/i, /preview address/i];
  let position = 0;
  for (const step of steps) {
    const found = section.slice(position).search(step);
    assert.ok(found >= 0, `missing or out of order: ${step}`);
    position += found;
  }
});

test("the project instructions, README and baseline check name the new paths", () => {
  const agents = read("AGENTS.md");
  assert.doesNotMatch(agents, /Directus owns its schema/);
  assert.doesNotMatch(agents, /this repository has no migrations/);
  for (const text of ["directus/schema.json", "directus/access.json", "directus/scripts/apply.mjs", "directus/scripts/export-schema.mjs", "directus/*.test.mjs", "directus/scripts/*.test.mjs"]) {
    assert.ok(agents.includes(text), text);
  }
  assert.match(agents, /session the owner starts/i);
  assert.ok(read("README.md").includes("directus/SETUP.md"));
  const baseline = read(".github/scripts/check-baseline.sh");
  assert.ok(baseline.includes("directus/*.test.mjs") && baseline.includes("directus/scripts/*.test.mjs"));
});
