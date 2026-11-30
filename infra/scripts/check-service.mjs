import { get as httpGet } from "node:http";
import { get as httpsGet } from "node:https";
import { pathToFileURL } from "node:url";

// A deployed address always has a dot, which also rejects the word "None" that the Azure CLI prints for a missing output.
const HOST_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_INTERVAL_MS = 15 * 1000;

// The http modules never follow redirects, so a redirect answer is reported as is.
function requestOnce(url, requestTimeoutMs) {
  const get = new URL(url).protocol === "https:" ? httpsGet : httpGet;
  return new Promise((resolve) => {
    const request = get(url, (response) => {
      response.resume();
      resolve({ status: response.statusCode });
    });
    request.setTimeout(requestTimeoutMs, () => {
      resolve({ reason: "request timed out" });
      request.destroy();
    });
    request.on("error", (error) => resolve({ reason: `request failed (${error.code ?? "unknown"})` }));
  });
}

export async function checkService({
  url,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  intervalMs = DEFAULT_INTERVAL_MS,
  requestTimeoutMs = 10 * 1000
}) {
  const deadline = Date.now() + timeoutMs;
  let lastReason = "no response";
  for (;;) {
    const answer = await requestOnce(url, requestTimeoutMs);
    if (answer.status >= 200 && answer.status < 400) {
      return { ok: true, status: answer.status };
    }
    lastReason = answer.reason ?? `status ${answer.status}`;
    if (Date.now() + intervalMs > deadline) {
      return { ok: false, reason: lastReason };
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

async function main() {
  const host = process.argv[2];
  if (!host || !HOST_PATTERN.test(host)) {
    process.stderr.write("Usage: check-service.mjs <host>; the host must be a plain host name.\n");
    process.exitCode = 2;
    return;
  }
  const result = await checkService({ url: `https://${host}/` });
  if (result.ok) {
    process.stdout.write(`The service answered with status ${result.status}.\n`);
    return;
  }
  process.stderr.write(`The service did not answer in time: ${result.reason}.\n`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
