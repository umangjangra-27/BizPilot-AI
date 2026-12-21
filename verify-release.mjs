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
if (config.api) {
  const auth = new URL(config.auth);
  assert.equal(auth.protocol, "https:");
  assert.ok(auth.hostname.endsWith(".supabase.co"));
  const callback = origin + "/connected";
  // Exercise Supabase's actual redirect policy without sending mail, consuming
  // an account link, or following the redirect to a misconfigured destination.
  for (const type of ["signup", "recovery"]) {
    const url = new URL("/auth/v1/verify", auth);
    url.search = new URLSearchParams({
      type,
      token: "deliberately-invalid-bizpilot-redirect-test",
      redirect_to: callback,
    });
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    assert.ok(
      [302, 303].includes(response.status),
      `${type} HTTP ${response.status}`,
    );
    const target = new URL(response.headers.get("location"));
    assert.equal(
      target.origin + target.pathname,
      callback,
      `Check Supabase Site URL and Redirect URLs for ${type}`,
    );
  }
  console.log("Signup and password recovery redirect to", callback);
}
console.log(
  "Verified",
  origin,
  commit,
  "Database configured",
  health.database_configured,
  "Workspace configured",
  Boolean(config.api),
);
