// An in-memory stand-in for the parts of the Directus REST interface that the scripts use. For tests only.
// It enforces no permissions and no uniqueness: only a real instance can prove those.

import { isDeepStrictEqual } from "node:util";
import { isPlainObject } from "./lib/normalize.mjs";

const PARTS = ["collections", "fields", "relations"];
const keyOf = (part, item) => (part === "collections" ? item.collection : `${item.collection}.${item.field}`);

function differences(current, wanted, path = []) {
  if (isDeepStrictEqual(current, wanted)) return [];
  if (isPlainObject(current) && isPlainObject(wanted)) {
    return [...new Set([...Object.keys(current), ...Object.keys(wanted)])].flatMap((key) => {
      if (!(key in wanted)) return [{ kind: "D", path: [...path, key], lhs: current[key] }];
      if (!(key in current)) return [{ kind: "N", path: [...path, key], rhs: wanted[key] }];
      return differences(current[key], wanted[key], [...path, key]);
    });
  }
  return [{ kind: "E", path, lhs: current, rhs: wanted }];
}

export function createFakeDirectus() {
  const state = {
    collections: {},
    fields: [],
    relations: [],
    folders: [],
    policies: [{ id: "public-policy", name: "$t:public_label" }],
    permissions: [],
    roles: [],
    access: [{ id: "public-access", policy: "public-policy", role: null, user: null }],
    users: [],
    files: [],
    items: {}
  };
  const options = { customRules: true };
  const requests = [];
  let counter = 0;
  const nextId = (kind) => `${kind}-${++counter}`;

  const partItems = (part) => (part === "collections" ? Object.values(state.collections) : state[part]);

  function snapshot(scope) {
    const pick = (part) => structuredClone(partItems(part).filter((item) => scope.includes(item.collection)));
    return { version: 2, directus: "fake", vendor: "fake", collections: pick("collections"), fields: pick("fields"), relations: pick("relations"), systemFields: [] };
  }

  function diff(target) {
    const current = snapshot([...new Set(PARTS.flatMap((part) => target[part].map((item) => item.collection)))]);
    const result = { collections: [], fields: [], relations: [], systemFields: [] };
    for (const part of PARTS) {
      for (const wanted of target[part]) {
        const found = current[part].find((item) => keyOf(part, item) === keyOf(part, wanted));
        const changes = found ? differences(found, wanted) : [{ kind: "N", rhs: wanted }];
        if (changes.length > 0) result[part].push({ collection: wanted.collection, ...(part === "collections" ? {} : { field: wanted.field }), diff: changes });
      }
    }
    return PARTS.some((part) => result[part].length > 0) ? { hash: "fake-hash", diff: result } : undefined;
  }

  function applyDiff({ diff: changes }) {
    for (const part of PARTS) {
      for (const entry of changes[part]) {
        for (const change of entry.diff) {
          if (change.kind === "N" && !change.path) {
            if (part === "collections") state.collections[entry.collection] = structuredClone(change.rhs);
            else state[part].push(structuredClone(change.rhs));
            if (part === "collections") state.items[entry.collection] ??= [];
            continue;
          }
          const item = partItems(part).find((candidate) => keyOf(part, candidate) === keyOf(part, entry));
          const target = change.path.slice(0, -1).reduce((node, key) => node[key], item);
          target[change.path.at(-1)] = structuredClone(change.rhs);
        }
      }
    }
  }

  function filtered(rows, params) {
    let result = rows;
    for (const [name, value] of params) {
      const match = name.match(/^filter\[(\w+)\]\[(_eq|_null)\]$/);
      if (!match) continue;
      const [, field, operator] = match;
      result = result.filter((row) => (operator === "_null" ? (row[field] ?? null) === null : row[field] === value));
    }
    return result;
  }

  const reply = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify({ data }), { status });
  const failure = (status, code) => new Response(JSON.stringify({ errors: [{ message: code, extensions: { code } }] }), { status });

  const isCustom = (permission) => !permission.fields?.includes("*") || Boolean(permission.permissions) || Boolean(permission.validation);

  function listFor(root, collection) {
    if (root !== "items") return state[root];
    return state.collections[collection] ? (state.items[collection] ??= []) : undefined;
  }

  async function handle(method, url, body) {
    const path = url.pathname;
    const [root, second, third] = path.slice(1).split("/");
    if (path === "/schema/snapshot") return reply(snapshot(url.searchParams.getAll("includeCollections")));
    if (path === "/schema/diff") {
      const result = diff(body);
      return result ? reply(result) : reply(undefined, 204);
    }
    if (path === "/schema/apply") {
      applyDiff(body);
      return reply(undefined, 204);
    }
    if (root === "assets") return state.files.some((file) => file.id === second) ? new Response("bytes") : failure(403, "FORBIDDEN");

    const isItem = root === "items";
    const list = listFor(root, second);
    if (!list) return failure(403, "FORBIDDEN");
    const id = isItem ? third : second;

    if (isItem && second === "profile" && method === "GET") return reply(list[0] ?? {});
    if (method === "GET") {
      if (!id) return reply(filtered(list, url.searchParams));
      const found = list.find((row) => String(row.id) === id);
      return found ? reply(found) : failure(403, "FORBIDDEN");
    }
    if (method === "POST") {
      if (root === "permissions" && !options.customRules && isCustom(body)) return failure(403, "RESOURCE_RESTRICTED");
      // Directus 12.7.0 refuses addresses whose top-level domain is not a real or documentation one.
      if (root === "users" && body.email?.endsWith(".invalid")) return failure(400, "FAILED_VALIDATION");
      const record = body instanceof FormData ? Object.fromEntries([...body.entries()].filter(([name]) => name !== "file")) : structuredClone(body);
      if (root === "files") record.storage = "azure";
      record.id = root === "permissions" ? ++counter : nextId(isItem ? second : root);
      list.push(record);
      return reply(record);
    }
    const index = list.findIndex((row) => String(row.id) === id);
    if (index < 0) return failure(404, "ROUTE_NOT_FOUND");
    if (method === "PATCH") {
      if (root === "roles" && body.policies) {
        for (const row of body.policies.create) state.access.push({ id: nextId("access"), role: list[index].id, user: null, policy: row.policy });
      } else {
        Object.assign(list[index], structuredClone(body));
      }
      return reply(list[index]);
    }
    if (method === "DELETE") {
      list.splice(index, 1);
      return reply(undefined, 204);
    }
    return failure(405, "METHOD_NOT_ALLOWED");
  }

  return {
    state,
    options,
    requests,
    dump: () => structuredClone(state),
    async fetch(address, init) {
      const url = new URL(address);
      const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
      requests.push({ method: init.method, path: url.pathname, body: body instanceof FormData ? Object.fromEntries(body.entries()) : body });
      return handle(init.method, url, body);
    }
  };
}
