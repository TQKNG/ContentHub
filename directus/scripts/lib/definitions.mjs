import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFINITIONS_DIRECTORY = fileURLToPath(new URL("../../", import.meta.url));
export const SCHEMA_PATH = resolve(DEFINITIONS_DIRECTORY, "schema.json");
// A documentation domain: Directus accepts it, and no mail or Microsoft sign-in can ever match it.
export const ACCOUNT_DOMAIN = "contenthub.example.com";
export const READ_POLICY = "app-read";
export const PREVIEW_POLICY = "app-preview";
export const EDITOR_POLICY = "app-editor";

export function loadDefinitions(directory = DEFINITIONS_DIRECTORY) {
  const read = (name) => readFileSync(resolve(directory, name), "utf8").replaceAll("\r\n", "\n");
  const schemaText = read("schema.json");
  return { schemaText, schema: JSON.parse(schemaText), access: JSON.parse(read("access.json")), apps: JSON.parse(read("apps.json")) };
}

export function roleName(definitions, policy) {
  return definitions.access.roles.find((role) => role.policy === policy).name;
}

export function isMain(moduleUrl) {
  return process.argv[1] !== undefined && moduleUrl === pathToFileURL(resolve(process.argv[1])).href;
}
