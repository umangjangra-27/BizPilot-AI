import test from "node:test";
import assert from "node:assert/strict";
import { connect } from "./db.mjs";
import { app } from "./server.mjs";
import { generate } from "./ai.mjs";
test("research requires multiple web citations", async (t) => {
  const candidate = {
    finishReason: "STOP",
    content: { parts: [{ text: "Finding." }] },
  };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ candidates: [candidate] }),
  );
  const run = () => generate("Smart Research", "Question", "Business", [], []);
  await assert.rejects(run, /Insufficient sources/);
  candidate.groundingMetadata = {
    groundingChunks: [
      { web: { uri: "https://example.org" } },
      { web: { uri: "https://example.com" } },
    ],
    groundingSupports: [
      { segment: { text: "Finding." }, groundingChunkIndices: [0, 1] },
    ],
  };
  const report = await run();
  assert.equal(report.sources.length, 2);
  assert.match(report.body, /example.org/);
});
test("authentication, tenant isolation, documents, team access and revocation", async (t) => {
  const close = await connect(true);
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await close();
  });
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const request = async (
    path,
    body,
    cookie = "",
    workspace = "",
    status = 200,
    method = body ? "POST" : "GET",
  ) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie, workspace, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const value = await res.text();
    assert.equal(res.status, status, path + " " + value.slice(0, 100));
    if (path === "signup" || path === "login")
      return res.headers.get("set-cookie")?.split(";")[0];
    return path.startsWith("files") ? value : JSON.parse(value);
  };
  const account = {
    email: "one@example.org",
    password: "only-for-tests",
    name: "One",
    business: "Test",
  };
  await request("state", undefined, "", "", 401);
  const a = await request("signup", account);
  await request("signup", account, "", "", 400);
  const b = await request("signup", { ...account, email: "two@example.org" });
  const owner = (await request("state", undefined, a)).me;
  const entry = {
    kind: "Finance",
    title: "Income",
    date: "2025-01-01",
    status: "Revenue",
    amount: 100.5,
  };
  await request("items", { ...entry, amount: -1 }, a, "", 400);
  const { _id } = await request("items", entry, a);
  await request("items", { ...entry, _id, amount: 300 }, b, "", 404);
  await request("state", undefined, b, owner, 403);
  assert.equal((await request("state", undefined, b)).items.length, 0);
  const file = await request(
    "items",
    {
      kind: "Documents",
      title: "proof.txt",
      mime: "text/plain",
      file: Buffer.from("proof").toString("base64"),
    },
    a,
  );
  assert.equal(await request("files/" + file._id, undefined, a), "proof");
  for (const [title, mime, raw] of [
    ["../notes.txt", "text/plain", "notes"],
    ["unsafe.exe", "text/plain", "test"],
    ["bad.txt", "text/plain", "ab\x00cd"],
    ["missing.pdf", "application/pdf", "invalid file"],
    ["empty.txt", "text/plain", ""],
    ["large.txt", "text/plain", "b".repeat(5000001)],
  ]) {
    await request(
      "items",
      {
        kind: "Documents",
        title,
        mime,
        file: Buffer.from(raw).toString("base64"),
      },
      a,
      "",
      400,
    );
  }
  await request("items/" + file._id, undefined, b, "", 404, "DELETE");
  assert.equal(await request("files/" + file._id, undefined, a), "proof");
  await request("files/" + file._id, undefined, b, "", 404);
  await request("team", { email: "two@example.org" }, a);
  await request("team", { email: "two@example.org" }, a, "", 409);
  const state = await request("state", undefined, b, owner);
  const project = await request(
    "items",
    { kind: "Projects", title: "Team launch" },
    a,
  );
  const task = {
    kind: "Tasks",
    title: "Review",
    status: "To do",
    project: project._id,
    assignee: state.me,
  };
  await request("items", task, b, "", 400);
  await request("items", { ...task, assignee: file._id }, b, owner, 400);
  await request(
    "batch",
    { rows: [task, { ...task, project: file._id }] },
    b,
    owner,
    400,
  );
  await request(
    "batch",
    { rows: [{ ...task, status: "Expense" }] },
    b,
    owner,
    400,
  );
  const savedTask = await request("items", task, b, owner);
  await request("items/" + project._id, undefined, a, "", 200, "DELETE");
  const readTask = async () =>
    (await request("state", undefined, a)).items.find(
      (row) => row._id === savedTask._id,
    );
  assert.equal((await readTask()).project, undefined);
  assert.equal((await readTask()).assignee, state.me);
  assert.equal(state.items.find((x) => x._id === _id).amount, 100.5);
  assert.ok(!JSON.stringify(state).includes("password"));
  await request(
    "settings",
    { name: "Bad", business: "Change", budget: 9 },
    b,
    owner,
    403,
  );
  await request("team", { email: "two@example.org", remove: true }, a);
  assert.equal((await readTask()).assignee, undefined);
  await request("items/" + savedTask._id, undefined, a, "", 200, "DELETE");
  await request("state", undefined, b, owner, 403);
  await request("logout", {}, a);
  await request("state", undefined, a, "", 401);
  const again = await request("login", account);
  await request("items/" + _id, undefined, again, "", 200, "DELETE");
  assert.equal((await request("state", undefined, again)).items.length, 1);
  const csv = {
    rows: [
      entry,
      {
        ...entry,
        status: "Expense",
        amount: 20.35,
        title: "Delivery",
        body: "Invoice 9",
      },
    ],
  };
  await request(
    "import",
    { rows: [entry, { ...entry, status: "Done" }] },
    again,
    "",
    400,
  );
  assert.equal((await request("state", undefined, again)).items.length, 1);
  await request("import", csv, b, owner, 403);
  assert.equal((await request("import", csv, again)).added, 2);
  assert.equal((await request("import", csv, again)).added, 0);
  assert.equal((await request("state", undefined, again)).items.length, 3);
  assert.equal((await request("state", undefined, b)).items.length, 0);
});
