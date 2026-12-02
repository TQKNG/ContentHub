import { isDeepStrictEqual } from "node:util";
import { ensureFolder, isPending, listFolders, readIfPresent } from "./access.mjs";
import { ACCOUNT_DOMAIN, PREVIEW_POLICY, READ_POLICY, roleName } from "./definitions.mjs";

const ACCOUNTS = [
  { suffix: "read", label: "read account", policy: READ_POLICY },
  { suffix: "preview", label: "preview account", policy: PREVIEW_POLICY }
];

async function ensureApp(context, definition) {
  const found = await readIfPresent(context, "/items/apps", [["filter[slug][_eq]", definition.slug]]);
  if (found.length === 0) {
    context.change(`registry: create application ${definition.slug}`);
    return context.write ? (await context.client.post("/items/apps", definition)).id : `<new application ${definition.slug}>`;
  }
  // The registry file only seeds. What the owner changes in the studio is never overwritten.
  const different = Object.keys(definition).filter((key) => !isDeepStrictEqual(found[0][key], definition[key]));
  if (different.length > 0) context.warn(`application ${definition.slug} differs from apps.json in ${different.join(", ")}; the instance is left as it is.`);
  return found[0].id;
}

async function ensureAccount(context, app, appId, account, roleId) {
  const email = `${app.slug}-${account.suffix}@${ACCOUNT_DOMAIN}`;
  const [found] = await context.client.get("/users", [["filter[email][_eq]", email], ["fields", "id,role"]]);
  let userId = found?.id;
  if (!userId) {
    // No password and no token: the owner creates the token in the studio.
    context.change(`account: create ${email}`);
    userId = context.write ? (await context.client.post("/users", { email, first_name: app.name, last_name: account.label, role: roleId, status: "active" })).id : `<new account ${email}>`;
  } else if (found.role !== roleId) {
    context.change(`account: correct the role of ${email}`);
    if (context.write) await context.client.patch(`/users/${userId}`, { role: roleId });
  }
  const links = isPending(userId) || isPending(appId) ? [] : await readIfPresent(context, "/items/users_apps", [["limit", "-1"], ["filter[directus_users_id][_eq]", userId]]);
  if (!links.some((link) => link.apps_id === appId)) {
    context.change(`account: assign ${email} to ${app.slug}`);
    if (context.write) await context.client.post("/items/users_apps", { directus_users_id: userId, apps_id: appId });
  }
  if (links.some((link) => link.apps_id !== appId)) context.warn(`${email} is also assigned to another application, so it can read that application too.`);
}

export async function applyRegistry(context) {
  const { client, definitions } = context;
  const folders = await listFolders(client);
  const roles = await client.get("/roles", [["limit", "-1"], ["fields", "id,name"]]);
  for (const app of definitions.apps) {
    const appId = await ensureApp(context, app);
    for (const root of definitions.access.folders) {
      const rootId = folders.find((folder) => folder.name === root && !folder.parent)?.id ?? `<new folder ${root}>`;
      await ensureFolder(context, folders, app.slug, rootId, `${root}/${app.slug}`);
    }
    for (const account of ACCOUNTS) {
      const name = roleName(definitions, account.policy);
      const roleId = roles.find((role) => role.name === name)?.id ?? `<new role ${name}>`;
      await ensureAccount(context, app, appId, account, roleId);
    }
  }
}
