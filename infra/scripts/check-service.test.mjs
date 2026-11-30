import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkService } from "./check-service.mjs";

const SCRIPT_PATH = fileURLToPath(new URL("./check-service.mjs", import.meta.url));

async function withServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/`);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

const fast = { timeoutMs: 2000, intervalMs: 20, requestTimeoutMs: 500 };

test("AC12: a 200 answer passes", async () => {
  await withServer((request, response) => response.end("ok"), async (url) => {
    assert.deepEqual(await checkService({ url, ...fast }), { ok: true, status: 200 });
  });
});

test("AC12: a redirect answer passes without following it", async () => {
  let followed = false;
  await withServer((request, response) => {
    if (request.url !== "/") {
      followed = true;
    }
    response.writeHead(302, { location: "/admin" }).end();
  }, async (url) => {
    assert.deepEqual(await checkService({ url, ...fast }), { ok: true, status: 302 });
  });
  assert.equal(followed, false);
});

test("AC12: a server error that never clears fails with the last status", async () => {
  await withServer((request, response) => response.writeHead(500).end(), async (url) => {
    const result = await checkService({ url, timeoutMs: 200, intervalMs: 20, requestTimeoutMs: 500 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /500/);
  });
});

test("AC12: a client error at the root fails", async () => {
  await withServer((request, response) => response.writeHead(404).end(), async (url) => {
    const result = await checkService({ url, timeoutMs: 100, intervalMs: 20, requestTimeoutMs: 500 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /404/);
  });
});

test("AC12: a slow start is retried until the service answers", async () => {
  let calls = 0;
  await withServer((request, response) => {
    calls += 1;
    response.writeHead(calls < 3 ? 503 : 200).end();
  }, async (url) => {
    const result = await checkService({ url, ...fast });
    assert.equal(result.ok, true);
    assert.equal(calls, 3);
  });
});

test("AC12: an unresponsive server times out and fails", async () => {
  await withServer(() => {}, async (url) => {
    const result = await checkService({ url, timeoutMs: 300, intervalMs: 20, requestTimeoutMs: 100 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /timed out/);
  });
});

test("AC12: a refused connection fails without leaking details", async () => {
  const result = await checkService({ url: "http://127.0.0.1:1/", timeoutMs: 100, intervalMs: 20, requestTimeoutMs: 100 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /request failed/);
});

test("command line rejects a missing or malformed host before any request", () => {
  for (const args of [[], ["bad host"], ["https://example.com/path"], ["host;rm"], ["None"], ["localhost"], ["example..com"], ["-bad.example.com"]]) {
    const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], { encoding: "utf8" });
    assert.notEqual(result.status, 0, args.join(" "));
    assert.match(result.stderr, /host/i);
  }
});
