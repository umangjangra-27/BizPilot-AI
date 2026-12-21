import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const origin = "https://bizpilot-ai-pearl.vercel.app";
const commit =
  process.argv[2] ||
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
assert.match(commit, /^[a-f0-9]{40}$/);
async function check(path, status, format) {
  const response = await fetch(origin + path, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    cache: "no-store",
  });
  assert.equal(response.status, status, path);
  assert.ok(response.headers.get("Content-Type")?.includes(format), path);
  return response;
}
for (const path of ["/", "/demo/overview", "/connected"]) {
  const html = await (await check(path, 200, "text/html")).text();
  const deployed = html.match(
    /<meta name="bizpilot-commit" content="([a-f0-9]{40})"/,
  )?.[1];
  assert.equal(deployed, commit, `Unexpected deployment for ${path}`);
}
const health = await (await check("/health", 200, "application/json")).json();
assert.equal(health.status, "running");
const config = await (
  await check("/api/connected/config", 200, "application/json")
).json();
assert.ok(config.configured === false || config.api === "/api/v1");
await check("/api/v1/finance/transactions", 401, "application/json");
console.log(
  "Verified",
  origin,
  commit,
  "Database configured",
  health.database_configured,
  "Workspace configured",
  Boolean(config.api),
);
