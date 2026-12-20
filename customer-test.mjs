import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { connect } from "./db.mjs";
import { app } from "./server.mjs";
const close = await connect(true);
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1366, height: 920 },
    reducedMotion: "reduce",
  });
  const base = "http://127.0.0.1:" + server.address().port;
  p.setDefaultTimeout(7000);
  const click = (name, scope = p) =>
    scope.getByRole("button", { name, exact: true }).click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "/signup");
  await p.getByPlaceholder("Full name").fill("Test Founder");
  await p.getByPlaceholder("Business or project name").fill("Fresh Studio");
  await p.getByPlaceholder("Email address").fill("test@sample.org");
  await p.locator("[name=password]").fill("example-only-password");
  await click("Create account");
  await p.getByText("0 of 4 complete").waitFor();
  await p.waitForTimeout(400);
  await p.screenshot({ path: "preview-first.png" });
  await click("Quick add");
  await click("Add a task", p.locator(".quick"));
  await p.getByPlaceholder("Title").fill("Send proposal");
  p.once("dialog", (d) => d.dismiss());
  await p.keyboard.press("Escape");
  assert.equal(await p.getByPlaceholder("Title").inputValue(), "Send proposal");
  await click("Save");
  await p.getByText("1 of 4 complete").waitFor();
  await p.locator(".editor").waitFor({ state: "detached" });
  await p.keyboard.press("Control+k");
  await p.keyboard.type("Send proposal");
  await p.keyboard.press("Enter");
  await click("Close", p.getByRole("dialog"));
  await p.locator(".editor").waitFor({ state: "detached" });
  await click("Notifications");
  await p.locator(".reminders").getByText("Due today").click();
  assert.equal(await p.getByPlaceholder("Title").inputValue(), "Send proposal");
  await click("Close");
  await click("Tasks", p.locator("aside"));
  await p.getByLabel("Task focus").selectOption("today");
  await click("Mark done");
  await p.getByText("0 of 1 tasks").waitFor();
  await click("Clear filters");
  await click("Reopen");
  await click("Overview", p.locator("aside"));
  await p.getByLabel("Time period").selectOption("90");
  await p.locator(".metric").first().click();
  assert.equal(await p.getByLabel("Transaction period").inputValue(), "90");
  await click("Import CSV");
  const upload = (csv) =>
    p.getByLabel("Transaction CSV").setInputFiles({
      name: "sales.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("Date,Title,Type,Amount,Notes\n" + csv),
    });
  await upload(
    "2024-02-31,Invalid date,Expense,3,\n2024-02-01,Sale,Revenue,4,",
  );
  await p.getByRole("alert").waitFor();
  assert.equal(await p.getByText("Confirm import").isDisabled(), true);
  const csv =
    '2024-02-01,"Pots, plants",Revenue,"1,200.50",invoice\n2024-02-02,Rent,Expense,300,=X\n2024-02-02,Rent,Expense,300,=X';
  await upload(csv);
  await p.getByText("2 new · 1 duplicates skipped").waitFor();
  await click("Confirm import");
  await p.getByText("₹900.50").waitFor();
  await p.reload();
  await click("Show all");
  await p.getByText("₹900.50").waitFor();
  await click("Import CSV");
  await upload(csv);
  await p.getByText("0 new · 3 duplicates skipped").waitFor();
  await click("Cancel import");
  await p.getByLabel("Transaction type").selectOption("Expense");
  const download = p.waitForEvent("download");
  await click("Export CSV");
  const text = await readFile(await (await download).path(), "utf8");
  assert.match(text, /Rent/);
  assert.match(text, /'=X/);
  assert.ok(!text.includes("Pots"));
  await click("Prepare financial report");
  await p.getByRole("dialog").getByText(/Rent/).waitFor();
  await click("Save");
  await click("Reports", p.locator("aside"));
  await p.getByText(/Financial report ·/).waitFor();
  await click("Documents", p.locator("aside"));
  const input = p.locator('input[type="file"]');
  await input.setInputFiles({
    name: "proof.txt",
    mimeType: "text/plain",
    buffer: Buffer.alloc(0),
  });
  await p.getByText(/Choose a nonempty/).waitFor();
  assert.equal(await input.inputValue(), "");
  await p.locator('input[type="file"]').setInputFiles({
    name: "proof.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("QA test file"),
  });
  await p.getByText("proof.txt", { exact: true }).last().waitFor();
  await p.reload();
  await p.getByText("proof.txt", { exact: true }).last().click();
  const fileDownload = p.waitForEvent("download");
  await click("Export", p.getByRole("dialog"));
  assert.equal(
    await readFile(await (await fileDownload).path(), "utf8"),
    "QA test file",
  );
  p.once("dialog", (d) => d.accept());
  await click("Delete", p.getByRole("dialog"));
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  await p
    .getByText("proof.txt", { exact: true })
    .last()
    .waitFor({ state: "detached" });
  await click("Log out", p.locator(".sub"));
  await p.locator("h1").waitFor();
  await p.goto(base + "/login");
  await p.getByPlaceholder("Email address").fill("test@sample.org");
  await p.locator("[name=password]").fill("example-only-password");
  await click("Log in");
  await p.getByText(/Welcome( back)?,/).waitFor();
  await click("Reports", p.locator("aside"));
  await p
    .getByRole("heading", { name: "Reports", exact: true, level: 2 })
    .waitFor();
  const savedReports = p
    .locator("button.record")
    .filter({ hasText: "Financial report ·" });
  await savedReports.waitFor();
  assert.equal(await savedReports.count(), 1);
  await click("Business Planner", p.locator("aside"));
  await p.getByLabel("Business Planner brief").waitFor();
  await click("Overview", p.locator("aside"));
  await p.locator(".metric").first().click();
  await p.getByLabel("Transaction period").waitFor();
  await p.goBack();
  await p.getByText(/Welcome( back)?,/).waitFor();
  await p.goBack();
  assert.equal(await p.getByLabel("Business Planner brief").inputValue(), "");
  const other = await b.newContext();
  const owner = await other.request.post(base + "/api/signup", {
    data: {
      name: "Owner",
      business: "Shared Studio",
      email: "owner@sample.org",
      password: "test-workspace-owner",
    },
  });
  assert.ok(owner.ok(), await owner.text());
  const changeMembership = async (remove) => {
    const response = await other.request.post(base + "/api/team", {
      data: { email: "test@sample.org", remove },
    });
    assert.ok(response.ok(), await response.text());
  };
  await changeMembership(false);
  await p.reload();
  const workspace = p.locator(".sub select");
  await workspace.selectOption({ label: "Shared Studio" });
  await p.getByText(/Welcome( back)?,/).waitFor();
  await p.reload();
  assert.equal(
    await workspace.locator("option:checked").innerText(),
    "Shared Studio",
  );
  await click("Settings", p.locator("aside"));
  await p.getByText("Workspace members").waitFor();
  assert.equal(await p.getByText("Save settings").count(), 0);
  assert.equal(await p.getByText("Add member").count(), 0);
  await changeMembership(true);
  await p.reload();
  assert.equal(
    await workspace.locator("option:checked").innerText(),
    "Fresh Studio",
  );
  assert.equal(await workspace.locator("option").count(), 1);
  await other.close();
  assert.deepEqual(errors, []);
  console.log(
    "Passed setup, quick add, unsaved changes, reminders, completion, date handoff, validated CSV import, duplicate detection, reload, export, report, document round trip, login, workspace switching and revocation",
  );
} finally {
  await b.close();
  server.close();
  await close();
}
