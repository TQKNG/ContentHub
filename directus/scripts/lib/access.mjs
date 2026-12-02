import { isDeepStrictEqual } from "node:util";
import { isPlainObject, sortKeys } from "./normalize.mjs";

const LIMIT = ["limit", "-1"];

export const isPending = (id) => String(id).startsWith("<new ");

// Finds a folder by name and parent, and creates it when it is missing.
export async function ensureFolder(context, folders, name, parent, label) {
  const found = folders.find((folder) => folder.name === name && (folder.parent ?? null) === parent);
  if (found) return found.id;
  context.change(`folder: create ${label}`);
  const created = context.write ? await context.client.post("/folders", { name, parent }) : { id: `<new folder ${label}>` };
  folders.push({ id: created.id, name, parent });
  return created.id;
}

export const listFolders = (client) => client.get("/folders", [LIMIT, ["fields", "id,name,parent"]]);

// On a dry run the collection or field a query needs may not exist yet; Directus answers that with 403.
export async function readIfPresent(context, path, query) {
  try {
    return await context.client.get(path, query);
  } catch (error) {
    if (context.schemaPending && !context.write && error.status === 403) return [];
    throw error;
  }
}

function resolvePlaceholders(value, folderIds) {
  if (typeof value === "string" && value.startsWith("$folder:")) return folderIds[value.slice("$folder:".length)];
  if (Array.isArray(value)) return value.map((item) => resolvePlaceholders(item, folderIds));
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolvePlaceholders(item, folderIds)]));
  return value;
}

function comparable(permission) {
  const filter = (value) => (value && Object.keys(value).length > 0 ? sortKeys(value) : null);
  return {
    fields: [...(permission.fields ?? [])].sort(),
    permissions: filter(permission.permissions),
    validation: filter(permission.validation),
    presets: filter(permission.presets)
  };
}

async function writePermission(context, send) {
  try {
    await send();
  } catch (error) {
    if (error.code === "RESOURCE_RESTRICTED") {
      throw new Error("The Directus license of this instance does not allow custom access rules. Check Settings > License, then run again.", { cause: error });
    }
    throw error;
  }
}

async function applyPermissions(context, { policyId, label, desired, folderIds, reportExtra }) {
  const existing = isPending(policyId)
    ? []
    : (await context.client.get("/permissions", [LIMIT, ["filter[policy][_eq]", policyId]])).filter((permission) => !permission.system);
  const matched = new Set();
  for (const definition of desired) {
    const { collection, action } = definition;
    const wanted = { policy: policyId, collection, action, fields: definition.fields, permissions: resolvePlaceholders(definition.permissions ?? null, folderIds), validation: resolvePlaceholders(definition.validation ?? null, folderIds), presets: null };
    const current = existing.find((permission) => permission.collection === collection && permission.action === action);
    if (!current) {
      context.change(`access: create ${label} ${action} on ${collection}`);
      if (context.write) await writePermission(context, () => context.client.post("/permissions", wanted));
      continue;
    }
    matched.add(current.id);
    if (!isDeepStrictEqual(comparable(current), comparable(wanted))) {
      context.change(`access: update ${label} ${action} on ${collection}`);
      if (context.write) await writePermission(context, () => context.client.patch(`/permissions/${current.id}`, wanted));
    }
  }
  if (!reportExtra) return;
  for (const permission of existing.filter((item) => !matched.has(item.id))) {
    context.warn(`${label} also allows ${permission.action} on ${permission.collection}, which the repository does not declare. Review it in the studio.`);
  }
}

async function ensurePolicy(context, policies, definition) {
  const { name, description, app_access, admin_access } = definition;
  const wanted = { name, description, app_access, admin_access };
  const found = policies.filter((policy) => policy.name === name);
  if (found.length > 1) throw new Error(`There are ${found.length} policies named ${name}. Keep one.`);
  if (found.length === 0) {
    context.change(`access: create policy ${name}`);
    return context.write ? (await context.client.post("/policies", wanted)).id : `<new policy ${name}>`;
  }
  const [current] = found;
  if (["description", "app_access", "admin_access"].some((key) => current[key] !== wanted[key])) {
    context.change(`access: update policy ${name}`);
    if (context.write) await context.client.patch(`/policies/${current.id}`, wanted);
  }
  return current.id;
}

async function ensureRole(context, roles, definition, policyId) {
  const found = roles.filter((role) => role.name === definition.name);
  if (found.length > 1) throw new Error(`There are ${found.length} roles named ${definition.name}. Keep one.`);
  let roleId = found[0]?.id;
  if (!roleId) {
    context.change(`access: create role ${definition.name}`);
    roleId = context.write ? (await context.client.post("/roles", { name: definition.name, description: definition.description })).id : `<new role ${definition.name}>`;
  }
  const attached = isPending(roleId) ? [] : await context.client.get("/access", [LIMIT, ["filter[role][_eq]", roleId], ["fields", "policy"]]);
  const missing = !attached.some((row) => row.policy === policyId);
  if (found.length > 0 && missing) context.warn(`role ${definition.name} already exists; everyone who holds it gets the policy ${definition.policy}.`);
  if (attached.some((row) => row.policy !== policyId)) context.warn(`role ${definition.name} also has another policy, which the repository does not declare. Review it in the studio.`);
  if (missing) {
    context.change(`access: give role ${definition.name} the policy ${definition.policy}`);
    if (context.write) await context.client.patch(`/roles/${roleId}`, { policies: { create: [{ policy: policyId }] } });
  }
}

export async function applyAccess(context) {
  const { client, definitions: { access } } = context;
  const folders = await listFolders(client);
  const adopted = access.folders.filter((name) => folders.some((folder) => folder.name === name && !folder.parent));
  const folderIds = {};
  for (const name of access.folders) folderIds[name] = await ensureFolder(context, folders, name, null, name);

  const policies = await client.get("/policies", [LIMIT, ["fields", "id,name,description,app_access,admin_access"]]);
  const policyIds = {};
  for (const definition of access.policies) {
    policyIds[definition.name] = await ensurePolicy(context, policies, definition);
    await applyPermissions(context, { policyId: policyIds[definition.name], label: definition.name, desired: definition.permissions, folderIds, reportExtra: true });
  }

  // The public policy is the one attached to neither a role nor a user.
  const publicRows = await client.get("/access", [LIMIT, ["filter[role][_null]", "true"], ["filter[user][_null]", "true"], ["fields", "policy"]]);
  if (publicRows.length !== 1) throw new Error(`Expected one public policy and found ${publicRows.length}.`);
  const publicPolicy = publicRows[0].policy;
  const publicRules = await client.get("/permissions", [LIMIT, ["filter[policy][_eq]", publicPolicy]]);
  if (adopted.includes("public") && !publicRules.some((rule) => rule.collection === "directus_files" && rule.action === "read")) {
    context.warn("folder public already exists; every file already in it becomes loadable without signing in.");
  }
  await applyPermissions(context, { policyId: publicPolicy, label: "public", desired: access.public, folderIds, reportExtra: true });

  const roles = await client.get("/roles", [LIMIT, ["fields", "id,name"]]);
  for (const definition of access.roles) await ensureRole(context, roles, definition, policyIds[definition.policy]);
}
