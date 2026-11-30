import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { describeResource, summarize } from "./summarize-whatif.mjs";

const SCRIPT_PATH = fileURLToPath(new URL("./summarize-whatif.mjs", import.meta.url));
const SUBSCRIPTION = "00000000-1111-2222-3333-444444444444";
const GROUP = `/subscriptions/${SUBSCRIPTION}/resourceGroups/rg-tqkng-contenthub-cms-nonprod`;

const fixture = {
  status: "Succeeded",
  changes: [
    {
      resourceId: GROUP,
      changeType: "Create",
      after: { location: "canadacentral", tags: { owner: "tqkng" } }
    },
    {
      resourceId: `${GROUP}/providers/Microsoft.Sql/servers/contenthub-sql-abc/databases/contenthub`,
      changeType: "Create",
      after: { properties: { administratorLoginPassword: "SECRET-PASSWORD-VALUE" } }
    },
    {
      resourceId: `${GROUP}/providers/Microsoft.App/containerApps/contenthub-directus`,
      changeType: "Modify",
      before: { properties: { configuration: { secrets: [{ name: "license", value: "LICENSE-KEY-VALUE" }] } } },
      delta: [{ path: "properties.template.containers[0].env[0].value", propertyChangeType: "Modify", before: "old-value", after: "new-value" }]
    },
    { resourceId: `${GROUP}/providers/Microsoft.Network/virtualNetworks/contenthub-vnet`, changeType: "NoChange" }
  ]
};

test("describeResource returns the resource type and name for top-level, child, and group resources", () => {
  assert.deepEqual(describeResource(GROUP), { type: "Microsoft.Resources/resourceGroups", name: "rg-tqkng-contenthub-cms-nonprod" });
  assert.deepEqual(describeResource(`${GROUP}/providers/Microsoft.App/containerApps/app`), { type: "Microsoft.App/containerApps", name: "app" });
  assert.deepEqual(describeResource(`${GROUP}/providers/Microsoft.Sql/servers/srv/databases/db`), { type: "Microsoft.Sql/servers/databases", name: "srv/db" });
});

test("describeResource never echoes an unparsable resource identifier", () => {
  assert.deepEqual(describeResource(`/subscriptions/${SUBSCRIPTION}`), { type: "unknown", name: "unknown" });
});

test("AC11: summary lists change type, resource type, and name only", () => {
  const summary = summarize(fixture);
  assert.match(summary, /\| Create \| Microsoft\.Resources\/resourceGroups \| rg-tqkng-contenthub-cms-nonprod \|/);
  assert.match(summary, /\| Create \| Microsoft\.Sql\/servers\/databases \| contenthub-sql-abc\/contenthub \|/);
  assert.match(summary, /\| Modify \| Microsoft\.App\/containerApps \| contenthub-directus \|/);
  assert.match(summary, /Create: 2/);
  assert.match(summary, /Modify: 1/);
});

test("AC10/AC11: summary contains no property values, subscription identifier, or secret lookalike", () => {
  const summary = summarize(fixture);
  for (const forbidden of ["SECRET-PASSWORD-VALUE", "LICENSE-KEY-VALUE", "old-value", "new-value", SUBSCRIPTION, "canadacentral", "administratorLoginPassword"]) {
    assert.ok(!summary.includes(forbidden), `summary leaks ${forbidden}`);
  }
});

test("summary omits unchanged resources from the table but still reports an empty change set", () => {
  const unchanged = summarize({ changes: [{ resourceId: `${GROUP}/providers/Microsoft.Network/virtualNetworks/v`, changeType: "NoChange" }] });
  assert.ok(!unchanged.includes("virtualNetworks"));
  assert.match(unchanged, /No changes/);
});

test("summary accepts the changes list under properties", () => {
  const summary = summarize({ properties: { changes: [{ resourceId: GROUP, changeType: "Create" }] } });
  assert.match(summary, /\| Create \| Microsoft\.Resources\/resourceGroups \|/);
});

test("summary escapes table breaking characters in names", () => {
  const summary = summarize({ changes: [{ resourceId: `${GROUP}/providers/Microsoft.App/containerApps/a|b\`c`, changeType: "Create" }] });
  assert.ok(!/a\|b/.test(summary));
  assert.ok(!summary.includes("`"));
});

test("a result without a changes list is an error, not an empty summary", () => {
  assert.throws(() => summarize({ status: "Failed" }), /no changes list/);
  assert.throws(() => summarize(null), /no changes list/);
});

test("command line prints the summary and fails visibly on bad input", () => {
  const directory = mkdtempSync(join(tmpdir(), "whatif-"));
  const goodPath = join(directory, "good.json");
  const badPath = join(directory, "bad.json");
  writeFileSync(goodPath, JSON.stringify(fixture));
  writeFileSync(badPath, "not json");

  const good = spawnSync(process.execPath, [SCRIPT_PATH, goodPath], { encoding: "utf8" });
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /Change preview/);

  const bad = spawnSync(process.execPath, [SCRIPT_PATH, badPath], { encoding: "utf8" });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /could not summarize/i);

  const missing = spawnSync(process.execPath, [SCRIPT_PATH], { encoding: "utf8" });
  assert.notEqual(missing.status, 0);
});
