// A minimal Directus REST client. The address and the administrator token come only from the environment.

export class DirectusError extends Error {
  constructor(method, path, status, code, detail) {
    super(`${method} ${path} failed with ${status}${code ? ` ${code}` : ""}${detail ? `: ${detail}` : ""}`);
    this.status = status;
    this.code = code;
  }
}

export function createClient({ url, token, fetchImpl = fetch }) {
  const base = url.replace(/\/+$/, "");
  const redact = (text) => (token ? String(text).split(token).join("[redacted]") : String(text));

  async function request(method, path, { query = [], body } = {}) {
    const search = new URLSearchParams(query).toString();
    const headers = token ? { authorization: `Bearer ${token}` } : {};
    let payload = body;
    if (body !== undefined && !(body instanceof FormData)) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    // Redirects are refused so the token is never forwarded to another address.
    const response = await fetchImpl(`${base}${path}${search ? `?${search}` : ""}`, { method, headers, body: payload, redirect: "error" });
    const text = await response.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    if (!response.ok) {
      const first = parsed?.errors?.[0];
      throw new DirectusError(method, path, response.status, first?.extensions?.code, first?.message && redact(first.message));
    }
    return parsed?.data;
  }

  return {
    request,
    get: (path, query) => request("GET", path, { query }),
    post: (path, body, query) => request("POST", path, { body, query }),
    patch: (path, body) => request("PATCH", path, { body })
  };
}

export function readEnvironment(env) {
  const url = env.DIRECTUS_URL;
  const token = env.DIRECTUS_ADMIN_TOKEN?.trim();
  if (!url) throw new Error("Set DIRECTUS_URL to the address of the instance.");
  if (!token) throw new Error("Set DIRECTUS_ADMIN_TOKEN to the token of the dedicated administrator account. Do not store it in a file.");
  // A broken token would otherwise be quoted back in the error about an invalid header.
  if (/\s/.test(token)) throw new Error("DIRECTUS_ADMIN_TOKEN contains whitespace. Set it again.");
  const parsed = new URL(url);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !local) throw new Error("DIRECTUS_URL must use https unless it is a local instance.");
  return { url, token };
}

export function clientFromEnv(env = process.env) {
  return createClient(readEnvironment(env));
}
