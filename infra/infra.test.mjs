import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const infraDir = dirname(fileURLToPath(import.meta.url));
const modulesDir = join(infraDir, "modules");
const SECRET_PARAMS = ["sqlAdminPassword", "directusKey", "directusSecret", "licenseKey", "microsoftClientSecret"];

function read(path) {
  return readFileSync(path, "utf8");
}

const moduleFiles = readdirSync(modulesDir).filter((name) => name.endsWith(".bicep"));
const sources = {
  "main.bicep": read(join(infraDir, "main.bicep")),
  ...Object.fromEntries(moduleFiles.map((name) => [`modules/${name}`, read(join(modulesDir, name))]))
};
const allBicep = Object.values(sources).join("\n");
const params = read(join(infraDir, "main.bicepparam"));

test("AC2: definition declares each required component", () => {
  for (const expected of [
    "Microsoft.OperationalInsights/workspaces",
    "Microsoft.App/managedEnvironments",
    "Microsoft.App/containerApps",
    "Microsoft.Sql/servers",
    "Microsoft.Sql/servers/databases",
    "Microsoft.Storage/storageAccounts",
    "Microsoft.Network/virtualNetworks",
    "Microsoft.Network/privateEndpoints",
    "Microsoft.Network/privateDnsZones"
  ]) {
    assert.ok(allBicep.includes(expected), `missing ${expected}`);
  }
});

test("AC3: service size and replica limits", () => {
  assert.match(allBicep, /cpu:\s*json\('1(?:\.0)?'\)/);
  assert.match(allBicep, /memory:\s*'2Gi'/);
  assert.match(allBicep, /minReplicas:\s*0\b/);
  assert.match(allBicep, /maxReplicas:\s*1\b/);
});

test("AC4: ingress is external, encrypted-only, on the service port", () => {
  assert.match(allBicep, /external:\s*true/);
  assert.match(allBicep, /allowInsecure:\s*false/);
  assert.match(allBicep, /targetPort:\s*8055\b/);
});

test("probes: startup and liveness use TCP on the service port, not an HTTP path that answers 403", () => {
  const app = sources["modules/app.bicep"];
  const probes = app.slice(app.indexOf("probes: ["));
  assert.match(probes, /type: 'Startup'\n\s+tcpSocket: \{\n\s+port: 8055\n\s+\}/);
  assert.match(probes, /type: 'Liveness'\n\s+tcpSocket: \{\n\s+port: 8055\n\s+\}/);
  assert.ok(!/httpGet|\/server\/health/.test(probes), "an HTTP probe is configured");
});

test("AC5: image is pinned to an explicit version", () => {
  const images = [...allBicep.matchAll(/image:\s*([^\n]+)/g)].map((match) => match[1]);
  assert.ok(images.length > 0, "no image reference found");
  assert.ok(!/latest/i.test(allBicep + params), "floating tag found");
  assert.match(params, /param directusVersion = '\d+\.\d+\.\d+'/);
});

test("AC6: database is Basic, 2 GB, encrypted only", () => {
  assert.match(allBicep, /name:\s*'Basic'/);
  assert.match(allBicep, /maxSizeBytes:\s*2147483648\b/);
  assert.match(allBicep, /minimalTlsVersion:\s*'1\.2'/);
  assert.match(allBicep, /DB_OPTIONS__ENCRYPT/);
  assert.match(allBicep, /DB_OPTIONS__TRUST_SERVER_CERTIFICATE[\s\S]{0,40}'false'/);
});

test("AC7: database has no public access and no firewall rules", () => {
  assert.match(allBicep, /publicNetworkAccess:\s*'Disabled'/);
  assert.ok(!/firewallRules/i.test(allBicep), "firewall rule resource found");
  assert.ok(!/startIpAddress|endIpAddress/i.test(allBicep), "firewall address range found");
  assert.match(allBicep, /privatelink\$\{environment\(\)\.suffixes\.sqlServerHostname\}/);
});

test("AC8: object storage is private and secure-transfer only", () => {
  assert.match(allBicep, /allowBlobPublicAccess:\s*false/);
  assert.match(allBicep, /supportsHttpsTrafficOnly:\s*true/);
  assert.match(allBicep, /publicAccess:\s*'None'/);
  assert.match(allBicep, /name:\s*'Standard_LRS'/);
  assert.equal((allBicep.match(/blobServices\/containers@/g) ?? []).length, 1);
});

test("AC9/AC11: secrets are secure parameters without defaults and not in the parameter file", () => {
  for (const name of SECRET_PARAMS) {
    assert.match(sources["main.bicep"], new RegExp(`@secure\\(\\)\\s*\\nparam ${name} string\\s*\\n`), `${name} must be @secure with no default`);
    assert.ok(!params.includes(name), `${name} must not appear in the parameter file`);
  }
  assert.match(allBicep, /listKeys\(/);
  assert.match(allBicep, /LICENSE_KEY/);
});

test("AC11: no outputs expose secrets", () => {
  const outputs = [...allBicep.matchAll(/^output\s+(\w+)/gm)].map((match) => match[1]);
  for (const name of outputs) {
    assert.ok(!/key|secret|password|license/i.test(name), `output ${name} may expose a secret`);
  }
});

test("AC13: every taggable top-level resource is tagged with owner, environment and purpose", () => {
  for (const [file, source] of Object.entries(sources)) {
    const blocks = source.split(/^resource\s/m).slice(1);
    for (const block of blocks) {
      if (/^\w+\s+'[^']+'\s+existing\s*=/.test(block)) {
        continue;
      }
      if (/^\w+\s+'[^']+'\s*=\s*\{[\s\S]*?\n {2}parent:/.test(block.split(/\n}\n/)[0] + "\n}")) {
        continue;
      }
      assert.match(block.split(/\n}\n/)[0], /\n {2}tags:\s*tags\b/, `${file}: resource ${block.split(" ")[0]} lacks tags`);
    }
  }
  assert.match(sources["main.bicep"], /owner/);
  assert.match(sources["main.bicep"], /environment/);
  assert.match(sources["main.bicep"], /purpose/);
});

test("AC14: everything is placed in Canada East", () => {
  assert.match(params, /param location = 'canadaeast'/);
  assert.ok(!/'(?:eastus|westus|centralus|canadacentral|westeurope)\w*'/i.test(allBicep + params), "another region is named");
});

test("AC15: log retention is 30 days", () => {
  assert.match(allBicep, /retentionInDays:\s*30\b/);
});

test("AC16: a cost estimate document exists", () => {
  const cost = read(join(infraDir, "COST.md"));
  assert.match(cost, /Canada East/);
});

test("spec 003: Microsoft sign-in is a tenant-only provider that matches existing users and keeps local login", () => {
  const app = sources["modules/app.bicep"];
  const env = (name) => app.match(new RegExp(`\\{ name: '${name}', (?:value|secretRef): (.+?) \\}\\n`))?.[1];
  assert.equal(env("AUTH_PROVIDERS"), "'microsoft'");
  assert.equal(env("AUTH_MICROSOFT_DRIVER"), "'openid'");
  assert.equal(env("AUTH_MICROSOFT_CLIENT_ID"), "microsoftClientId");
  assert.equal(env("AUTH_MICROSOFT_CLIENT_SECRET"), "'microsoft-client-secret'");
  assert.equal(env("AUTH_MICROSOFT_ISSUER_URL"), "'${environment().authentication.loginEndpoint}${microsoftTenantId}/v2.0/.well-known/openid-configuration'");
  assert.equal(env("AUTH_MICROSOFT_IDENTIFIER_KEY"), "'email'");
  assert.equal(env("AUTH_MICROSOFT_ALLOW_PUBLIC_REGISTRATION"), "'false'");
  assert.match(app, /name: 'microsoft-client-secret'\n\s+value: microsoftClientSecret/);
  for (const forbidden of [/AUTH_MICROSOFT_DEFAULT_ROLE_ID/, /AUTH_DISABLE_DEFAULT/, /common|organizations|consumers/]) {
    assert.ok(!forbidden.test(app), `${forbidden} must not appear in the app definition`);
  }
});

test("spec 003: the tenant and client identifiers are non-secret GUIDs kept in the parameter file", () => {
  for (const name of ["microsoftTenantId", "microsoftClientId"]) {
    assert.match(params, new RegExp(`^param ${name} = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'$`, "m"), `${name} must be a GUID`);
  }
});

test("spec 004: the custom domain is declared with a managed certificate, bound by SNI, and PUBLIC_URL follows it", () => {
  const app = sources["modules/app.bicep"];
  assert.match(app, /@allowed\(\[\n\s+'Disabled'\n\s+'SniEnabled'\n\]\)\nparam customDomainBinding string/);
  assert.match(app, /^param customDomain string$/m);
  assert.match(app, /resource managedCertificate 'Microsoft\.App\/managedEnvironments\/managedCertificates@[\d-]+' = if \(customDomainBinding == 'SniEnabled' && empty\(existingCertificateName\)\) \{/);
  assert.match(app, /resource existingCertificate 'Microsoft\.App\/managedEnvironments\/managedCertificates@[\d-]+' existing = if \(customDomainBinding == 'SniEnabled' && !empty\(existingCertificateName\)\) \{/);
  assert.match(app, /parent: containerEnvironment/);
  assert.match(app, /subjectName: customDomain\n\s+domainControlValidation: 'CNAME'/);
  assert.match(app, /customDomains: \[\n\s+\{\n\s+name: customDomain\n\s+bindingType: customDomainBinding\n\s+certificateId: customDomainBinding == 'SniEnabled' \? \(empty\(existingCertificateName\) \? managedCertificate\.id : existingCertificate\.id\) : null/);
  assert.match(app, /\{ name: 'PUBLIC_URL', value: 'https:\/\/\$\{customDomain\}' \}/);
  assert.ok(!/defaultDomain/.test(app.slice(app.indexOf("env: ["))), "PUBLIC_URL must not use the generated domain");
  assert.match(app, /^output serviceHostname string = customDomain$/m);
});

test("spec 004: the domain settings are non-secret literals in the parameter file, not secrets or certificate values", () => {
  assert.match(params, /^param customDomain = 'cms\.khanhng\.com'$/m);
  assert.match(params, /^param customDomainBinding = '(?:Disabled|SniEnabled)'$/m);
  assert.ok(!/BEGIN [A-Z ]*CERTIFICATE|pfx|thumbprint/i.test(allBicep + params), "a certificate value is in the definitions");
});

test("spec 006: the studio may frame the Portfolio preview and the local server, besides what it framed before", () => {
  const app = sources["modules/app.bicep"];
  const value = app.match(/\{ name: 'CONTENT_SECURITY_POLICY_DIRECTIVES__FRAME_SRC', value: '(.+?)' \}\n/)?.[1];
  assert.ok(value, "the frame-src variable is missing");
  assert.deepEqual(value.replaceAll(String.raw`\'`, "'").split(","), ["'self'", "blob:", "https://staging.khanhng.com", "http://localhost:8080"]);
});

test("spec 006: no other security policy directive or cross-origin rule is set", () => {
  const app = sources["modules/app.bicep"];
  const policy = [...app.matchAll(/name: '(CONTENT_SECURITY_POLICY_\w*)'/g)].map((match) => match[1]);
  assert.deepEqual(policy, ["CONTENT_SECURITY_POLICY_DIRECTIVES__FRAME_SRC"]);
  assert.ok(!/name: 'CORS_/.test(app), "a CORS variable is set");
});
