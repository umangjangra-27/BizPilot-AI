import test from "node:test";
import assert from "node:assert/strict";
import { createV1Client } from "./src/api/v1.ts";
test("v1 client isolates credentials and clears sessions on logout and unauthorized requests", async (t) => {
  let cleared = 0;
  const client = createV1Client({
    accessToken: async () => "mock",
    clearSession: async () => {
      cleared++;
    },
  });
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.headers.get("authorization"), "Bearer mock");
    if (url.endsWith("/projects")) {
      assert.equal(opts.headers.get("x-workspace-id"), "chosen");
      assert.equal(opts.headers.get("idempotency-key"), "retry-key");
      return Response.json({ id: 1 });
    }
    if (url.endsWith("/auth/logout"))
      return new Response(null, { status: 204 });
    return Response.json(
      { error: "Sign in required", request_id: "id" },
      { status: 401 },
    );
  });
  await client.request("/projects", {
    body: { title: "Test" },
    workspace: "chosen",
    idempotencyKey: "retry-key",
  });
  await assert.rejects(client.me(), { status: 401, requestId: "id" });
  await client.logout();
  assert.equal(cleared, 2);
});
