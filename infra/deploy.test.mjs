import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const infraDir = dirname(fileURLToPath(import.meta.url));
const rootDir = join(infraDir, "..");
const workflowsDir = join(rootDir, ".github", "workflows");
const SECRET_NAMES = ["SQL_ADMIN_PASSWORD", "DIRECTUS_KEY", "DIRECTUS_SECRET", "LICENSE_KEY", "MICROSOFT_CLIENT_SECRET"];
const SECRET_PARAMS = { sqlAdminPassword: "SQL_ADMIN_PASSWORD", directusKey: "DIRECTUS_KEY", directusSecret: "DIRECTUS_SECRET", licenseKey: "LICENSE_KEY", microsoftClientSecret: "MICROSOFT_CLIENT_SECRET" };

function read(...parts) {
  return readFileSync(join(...parts), "utf8");
}

const workflow = read(workflowsDir, "deploy.yml");
const deployBicep = read(infraDir, "deploy.bicep");
const deployParams = read(infraDir, "deploy.bicepparam");
const mainBicep = read(infraDir, "main.bicep");
const mainParams = read(infraDir, "main.bicepparam");
const steps = workflow.slice(workflow.indexOf("\njobs:")).split(/^ {6}- /m).slice(1);
const stepIndex = (marker) => steps.findIndex((step) => step.includes(marker));
const runText = (step) => (step.includes("run:") ? step.slice(step.indexOf("run:")) : "");

function literalParams(source) {
  return Object.fromEntries([...source.matchAll(/^param (\w+) = '([^']*)'$/gm)].map((match) => [match[1], match[2]]));
}

test("AC1: only a push to the default branch that touches deployment inputs, or a manual start, starts a deployment", () => {
  const onBlock = workflow.match(/^on:\n([\s\S]*?)^\S/m)[1];
  const events = [...onBlock.matchAll(/^ {2}([a-z_]+):/gm)].map((match) => match[1]);
  assert.deepEqual(events, ["push", "workflow_dispatch"]);
  const pushBlock = onBlock.match(/^ {2}push:\n([\s\S]*?)^ {2}workflow_dispatch:/m)[1];
  assert.deepEqual([...pushBlock.matchAll(/^ {4}([a-z-]+):/gm)].map((match) => match[1]), ["branches", "paths"], "the push trigger has a key other than branches and paths");
  const [branchPart, pathPart] = pushBlock.split(/^ {4}paths:\n/m);
  assert.deepEqual([...branchPart.matchAll(/^ {6}- (\S+)$/gm)].map((match) => match[1]), ["main"]);
  const paths = [...pathPart.matchAll(/^ {6}- '([^']+)'$/gm)].map((match) => match[1]).sort();
  assert.deepEqual(paths, [
    ".github/workflows/deploy.yml",
    "infra/deploy.bicep",
    "infra/deploy.bicepparam",
    "infra/main.bicep",
    "infra/main.bicepparam",
    "infra/modules/**",
    "infra/scripts/check-service.mjs",
    "infra/scripts/summarize-whatif.mjs"
  ]);
  assert.ok(!paths.some((path) => /test|\.md$|specs|\*\*$/.test(path) && path !== "infra/modules/**"), "a path would deploy for tests or documents");
  assert.match(onBlock, /options:\n\s+- preview\n\s+- apply/);
  assert.match(onBlock, /default: preview/);
});

test("AC22: nothing before sign-in reads a secret or runs a cloud command", () => {
  const login = stepIndex("azure/login@");
  assert.ok(login > 0);
  for (const step of steps.slice(0, login)) {
    assert.ok(!step.includes("secrets."), "a step before sign-in reads a secret");
    assert.ok(!/\baz /.test(step), "a step before sign-in runs a cloud command");
  }
});

test("AC2: the owner check fails the run before any sign-in", () => {
  const guard = stepIndex("github.triggering_actor");
  const login = stepIndex("azure/login@");
  assert.ok(guard >= 0 && login >= 0 && guard < login, "owner check must come before sign-in");
  assert.match(steps[guard], /github\.repository_owner/);
  assert.match(steps[guard], /!= "\$REPOSITORY_OWNER"/);
  assert.match(steps[guard], /exit 1/);
  assert.ok(!/^ {8}if:/m.test(steps[guard]), "the owner check must not be skippable");
});

test("AC3: a run from another branch fails before any sign-in, and the environment is the protected one", () => {
  const guard = stepIndex("github.event.repository.default_branch");
  const login = stepIndex("azure/login@");
  assert.ok(guard >= 0 && guard < login, "branch check must come before sign-in");
  assert.match(steps[guard], /refs\/heads\/\$DEFAULT_BRANCH/);
  assert.match(steps[guard], /exit 1/);
  assert.ok(!/^ {8}if:/m.test(steps[guard]), "the branch check must not be skippable");
  assert.match(workflow, /^ {4}environment: nonprod$/m);
});

test("AC4/AC5: validate, preview, and summary come before apply, and only apply changes anything", () => {
  const validate = stepIndex("az deployment sub validate");
  const preview = stepIndex("az deployment sub what-if");
  const apply = stepIndex("az deployment sub create");
  assert.ok(validate >= 0 && validate < preview && preview < apply, "step order must be validate, preview, apply");
  assert.match(steps[preview], /--no-pretty-print/);
  assert.match(steps[preview], /summarize-whatif\.mjs/);
  assert.match(steps[preview], /\$GITHUB_STEP_SUMMARY/);
  assert.equal((workflow.match(/az deployment sub create/g) ?? []).length, 1);
  // Azure keeps a subscription-level deployment record under its name in one region, so a fixed name fails after a region change.
  assert.match(steps[apply], /az deployment sub create --name "contenthub-nonprod-\$GITHUB_RUN_ID" --location /);
  for (const index of [validate, preview]) {
    assert.ok(!/^ {8}if:/m.test(steps[index]), "validate and preview always run");
  }
  // A push has no mode input, so only an explicit preview from a manual start skips the apply.
  assert.match(steps[apply], /^ {8}if: inputs\.mode != 'preview'$/m);
  assert.match(steps[stepIndex("check-service.mjs")], /^ {8}if: inputs\.mode != 'preview'$/m);
});

test("AC8: secrets are used only by the deployment workflow, in env and with blocks, never in a shell command", () => {
  const referenced = new Set([...workflow.matchAll(/secrets\.(\w+)/g)].map((match) => match[1]));
  assert.deepEqual([...referenced].sort(), ["AZURE_CLIENT_ID", "AZURE_SUBSCRIPTION_ID", "AZURE_TENANT_ID", ...SECRET_NAMES].sort());
  for (const step of steps) {
    const run = runText(step);
    assert.ok(!run.includes("${{"), `a run block uses an expression: ${run.slice(0, 60)}`);
    for (const name of SECRET_NAMES) {
      assert.ok(!run.includes(name), `a run block names ${name}`);
    }
  }
  for (const name of readdirSync(workflowsDir).filter((file) => file !== "deploy.yml")) {
    assert.ok(!/secrets\.(?:AZURE|SQL|DIRECTUS|LICENSE)/.test(read(workflowsDir, name)), `${name} reads a deployment secret`);
  }
});

test("AC8: only the steps that need the four deployment secrets receive them", () => {
  for (const step of steps) {
    const receives = SECRET_NAMES.some((name) => step.includes(`secrets.${name}`));
    const usesAzure = /az deployment sub (?:validate|what-if|create)/.test(step);
    assert.equal(receives, usesAzure, `secret exposure mismatch in step: ${step.slice(0, 50)}`);
    if (receives) {
      for (const name of SECRET_NAMES) {
        assert.match(step, new RegExp(`${name}: \\$\\{\\{ secrets\\.${name} \\}\\}`));
      }
    }
  }
});

test("AC8: the workflow reads no repository variables and no settings outside the environment secrets", () => {
  assert.ok(!/\bvars\./.test(workflow), "a repository variable is read");
});

test("the apply step stops on a missing service address before handing it on", () => {
  const apply = steps[stepIndex("az deployment sub create")];
  assert.ok(apply.indexOf('case "$hostname" in') >= 0 && apply.indexOf('case "$hostname" in') < apply.indexOf("GITHUB_OUTPUT"));
  assert.match(apply, /""\|None\)/);
  assert.match(apply, /exit 1/);
  assert.match(apply, /echo "Service address: https:\/\/\$hostname\/" >> "\$GITHUB_STEP_SUMMARY"/);
});

test("AC10: no summary line other than the change table and the service address is written", () => {
  const writes = [...workflow.matchAll(/>> "\$GITHUB_STEP_SUMMARY"/g)];
  assert.equal(writes.length, 2);
});

test("AC10: no tracing, debug flag, or echo that could print a secret", () => {
  for (const forbidden of [/set -x/, /--debug/, /--verbose/, /ACTIONS_STEP_DEBUG/, /ACTIONS_RUNNER_DEBUG/, /echo[^\n]*(?:PASSWORD|KEY|SECRET)/]) {
    assert.ok(!forbidden.test(workflow), `forbidden pattern ${forbidden}`);
  }
});

test("AC13: runs that can change the cloud share one group and are never cancelled midway; only a preview has its own", () => {
  assert.match(workflow, /^concurrency:\n {2}group: \$\{\{ inputs\.mode == 'preview' && 'deploy-preview' \|\| 'deploy' \}\}\n {2}cancel-in-progress: false$/m);
  assert.equal((workflow.match(/^concurrency:/gm) ?? []).length, 1);
  assert.ok(!/cancel-in-progress: true/.test(workflow));
});

test("AC14: sign-in passes only identifiers, with no stored credential", () => {
  const login = steps[stepIndex("azure/login@")];
  const keys = [...login.matchAll(/^ {10}([a-z-]+):/gm)].map((match) => match[1]);
  assert.deepEqual(keys, ["client-id", "tenant-id", "subscription-id"]);
  for (const forbidden of [/creds:/, /client-secret/i, /AZURE_CREDENTIALS/, /^\s+password:/im, /publish-profile/]) {
    assert.ok(!forbidden.test(workflow), `forbidden pattern ${forbidden}`);
  }
});

test("AC15: permissions are exactly read contents and request an identity token", () => {
  assert.equal((workflow.match(/permissions:/g) ?? []).length, 1);
  assert.match(workflow, /^permissions:\n {2}contents: read\n {2}id-token: write\n\n/m);
});

test("AC16: every third-party step is pinned to a full commit", () => {
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
  assert.ok(uses.length >= 2, "expected the checkout and sign-in steps");
  for (const reference of uses) {
    assert.match(reference, /^[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40}$/, `${reference} is not pinned`);
  }
});

test("AC17: nothing hides a failure or falls back", () => {
  const withoutGroup = workflow.replace(/^ {2}group: .*$/m, "");
  for (const forbidden of [/continue-on-error/, /\|\|/, /set \+e/, /if: always\(\)/, /if: failure\(\)/]) {
    assert.ok(!forbidden.test(withoutGroup), `forbidden pattern ${forbidden}`);
  }
});

test("AC18: the baseline check and its workflow never sign in to the cloud", () => {
  const ci = read(workflowsDir, "ci.yml");
  const baseline = read(rootDir, ".github", "scripts", "check-baseline.sh");
  for (const source of [ci, baseline]) {
    assert.ok(!/azure\/login|az login|az deployment|id-token|environment:/.test(source));
  }
  for (const name of readdirSync(workflowsDir).filter((file) => file !== "deploy.yml")) {
    assert.ok(!/id-token/.test(read(workflowsDir, name)), `${name} requests an identity token`);
  }
  assert.match(baseline, /az bicep lint --file infra\/deploy\.bicep/);
  assert.match(baseline, /infra\/scripts\/\*\.test\.mjs/);
});

test("AC21: the wrapper declares one resource group and one module scoped to it", () => {
  assert.match(deployBicep, /^targetScope = 'subscription'$/m);
  const resources = [...deployBicep.matchAll(/^resource (\w+) '([^']+)'/gm)];
  assert.equal(resources.length, 1);
  assert.match(resources[0][2], /^Microsoft\.Resources\/resourceGroups@/);
  assert.ok(!/\bexisting\b/.test(deployBicep), "an existing resource is referenced");
  const modules = [...deployBicep.matchAll(/^module (\w+) '([^']+)'/gm)];
  assert.equal(modules.length, 1);
  assert.equal(modules[0][2], "main.bicep");
  assert.equal((deployBicep.match(/scope:/g) ?? []).length, 1);
  assert.match(deployBicep, new RegExp(`scope: ${resources[0][1]}\\b`));
});

test("naming: the resource group name is built from owner, purpose, and environment, and it is tagged and regional", () => {
  assert.match(deployBicep, /name: 'rg-\$\{owner\}-\$\{purpose\}-\$\{environmentName\}'/);
  assert.match(deployBicep, /^ {2}location: location$/m);
  assert.match(deployBicep, /^ {2}tags: tags$/m);
  assert.match(deployBicep, /owner: owner\n\s+environment: environmentName\n\s+purpose: purpose/);
  assert.match(deployBicep, /@allowed\(\[\n\s+'canadaeast'\n\]\)\nparam location string/);
});

test("the wrapper passes every required parameter of main.bicep and keeps the secrets secure", () => {
  const required = [...mainBicep.matchAll(/^param (\w+) (?:string|int|bool)\s*$/gm)].map((match) => match[1]);
  const moduleBlock = deployBicep.slice(deployBicep.indexOf("module main"));
  for (const name of required) {
    assert.match(moduleBlock, new RegExp(`^ {4}${name}: ${name}$`, "m"), `${name} is not passed to main.bicep`);
    assert.match(deployBicep, new RegExp(`^param ${name} string\\s*$`, "m"), `${name} is not a parameter without a default`);
  }
  for (const name of Object.keys(SECRET_PARAMS)) {
    assert.match(deployBicep, new RegExp(`@secure\\(\\)\\nparam ${name} string\\n`), `${name} must be secure with no default`);
  }
});

test("no output of the wrapper can expose a secret", () => {
  for (const match of deployBicep.matchAll(/^output\s+(\w+)/gm)) {
    assert.ok(!/key|secret|password|license/i.test(match[1]), `output ${match[1]} may expose a secret`);
  }
  assert.match(deployBicep, /^output serviceHostname string = main\.outputs\.serviceHostname$/m);
});

test("the parameter file repeats no non-secret value differently from main.bicepparam and holds no secret literal", () => {
  const main = literalParams(mainParams);
  const deploy = literalParams(deployParams);
  for (const [name, value] of Object.entries(main)) {
    if (name in deploy) {
      assert.equal(deploy[name], value, `${name} differs between the parameter files`);
    }
  }
  for (const name of ["location", "owner", "environmentName", "purpose", "directusVersion", "sqlAdminLogin", "microsoftTenantId", "microsoftClientId", "customDomain", "customDomainBinding"]) {
    assert.equal(deploy[name], main[name], `${name} is missing or differs`);
  }
  assert.ok(!/latest/i.test(deployParams), "floating version found");
});

test("the four secure parameters are read only from the matching environment variables used by the workflow", () => {
  for (const [param, variable] of Object.entries(SECRET_PARAMS)) {
    assert.match(deployParams, new RegExp(`^param ${param} = readEnvironmentVariable\\('${variable}'\\)$`, "m"));
    assert.match(workflow, new RegExp(`${variable}: \\$\\{\\{ secrets\\.${variable} \\}\\}`));
  }
  assert.ok(!/readEnvironmentVariable\('[A-Z_]+',/.test(deployParams), "a default value is supplied for a secret");
});

test("AC7: the documented trust accepts only the nonprod environment of this repository, in the immutable subject format", () => {
  const setup = read(infraDir, "SETUP.md");
  assert.match(setup, /^PREFIX=\$\(gh api "repos\/\$\{REPO\}\/actions\/oidc\/customization\/sub" --jq \.sub_claim_prefix\)$/m);
  assert.match(setup, /\\"subject\\":\\"\$\{PREFIX\}:environment:\$\{ENVIRONMENT\}\\"/);
  assert.match(setup, /\\"issuer\\":\\"https:\/\/token\.actions\.githubusercontent\.com\\"/);
  assert.match(setup, /\\"audiences\\":\[\\"api:\/\/AzureADTokenExchange\\"\]/);
  assert.match(setup, /`repo:[A-Za-z]+@\d+\/[A-Za-z]+@\d+`/, "the immutable prefix with owner and repository identifiers is documented");
  assert.equal((setup.match(/federated-credential create/g) ?? []).length, 1, "exactly one trust is created");
});

test("naming: the setup values match the parameter file and the workflow's environment", () => {
  const setup = read(infraDir, "SETUP.md");
  const values = literalParams(deployParams);
  const assigned = (name) => setup.match(new RegExp(`^${name}=(\\S+)$`, "m"))?.[1];
  assert.equal(assigned("OWNER"), values.owner);
  assert.equal(assigned("PURPOSE"), values.purpose);
  assert.equal(assigned("ENVIRONMENT"), values.environmentName);
  assert.match(workflow, new RegExp(`^ {4}environment: ${values.environmentName}$`, "m"));
  assert.match(setup, /^IDENTITY_NAME="id-\$\{OWNER\}-\$\{PURPOSE\}-\$\{ENVIRONMENT\}-deploy"$/m);
  assert.match(setup, /rg-\$\{OWNER\}-\$\{PURPOSE\}-\$\{ENVIRONMENT\}/);
  assert.match(deployBicep, /'rg-\$\{owner\}-\$\{purpose\}-\$\{environmentName\}'/);
});

test("AC19: the setup steps cover the identity, trust, role, environment, settings, and cost review", () => {
  const setup = read(infraDir, "SETUP.md");
  for (const expected of [
    "COST.md",
    "api://AzureADTokenExchange",
    "https://token.actions.githubusercontent.com",
    "sub_claim_prefix",
    ":environment:nonprod",
    "Contributor",
    "deployment-branch-policies",
    "AZURE_TENANT_ID",
    "AZURE_CLIENT_ID",
    "AZURE_SUBSCRIPTION_ID",
    ...SECRET_NAMES,
    "collaborators"
  ]) {
    assert.ok(setup.includes(expected), `SETUP.md does not mention ${expected}`);
  }
  assert.ok(!/BEGIN [A-Z ]*PRIVATE KEY|password\s*[:=]\s*['"][^'"\s]+['"]/i.test(setup), "SETUP.md holds a secret-looking value");
});

test("spec 004: the setup steps cover the DNS records, return address, certificate name, license re-link, and their order", () => {
  const setup = read(infraDir, "SETUP.md");
  const section = setup.slice(setup.indexOf("## 6c."), setup.indexOf("## 7."));
  assert.ok(section.length > 0, "SETUP.md has no step 6c");
  for (const expected of ["cms.khanhng.com", "asuid.cms", "CNAME", "DNS only", "/auth/login/microsoft/callback", "managedCertificates", "customDomainBinding", "Settings > License", "LICENSE_KEY"]) {
    assert.ok(section.includes(expected), `step 6c does not mention ${expected}`);
  }
  const order = ["asuid.cms", "/auth/login/microsoft/callback", "managedCertificates", "Merge", "Settings > License"].map((text) => section.indexOf(text));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "step 6c is out of order");
  assert.ok(!/BEGIN [A-Z ]*PRIVATE KEY|password\s*[:=]\s*['"][^'"\s]+['"]/i.test(section), "step 6c holds a secret-looking value");
});
