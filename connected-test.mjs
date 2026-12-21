import { chromium } from "@playwright/test";
import { app } from "./server.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
const { TEST_PORT, TEST_TOKEN, TEST_USER, FRONTEND_ORIGIN } = process.env;
assert.ok(
  TEST_TOKEN &&
    TEST_USER &&
    TEST_PORT &&
    process.env.SUPABASE_URL === "https://auth.example.invalid",
);
const server = app.listen(Number(TEST_PORT), "127.0.0.1");
await once(server, "listening");
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1220, height: 900 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400)
      console.log("HTTP", r.status(), new URL(r.url()).pathname);
  });
  p.setDefaultTimeout(13000);
  await p.route("https://auth.example.invalid/**", (route) => {
    const headers = {
      "access-control-allow-origin": FRONTEND_ORIGIN,
      "access-control-allow-methods": "POST, GET, OPTIONS",
      "access-control-allow-headers":
        route.request().headers()["access-control-request-headers"] || "*",
    };
    if (
      route.request().method() === "OPTIONS" ||
      route.request().url().includes("logout")
    )
      return route.fulfill({ status: 204, headers });
    return route.fulfill({
      headers,
      json: {
        access_token: TEST_TOKEN,
        token_type: "bearer",
        expires_in: 3600,
        refresh_token: "local-only",
        user: {
          id: TEST_USER,
          email: "test@example.invalid",
          role: "authenticated",
          app_metadata: {},
          user_metadata: {},
        },
      },
    });
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const text = (s, timeout = 13000) =>
    p.getByText(s, { exact: true }).first().waitFor({ timeout });
  const fill = (s, value) =>
    p.getByLabel(s, { exact: true }).first().fill(value);
  const step = (s) => console.log(s, Math.round(performance.now()), "ms");
  const exportFile = async (expected) => {
    const wait = p.waitForEvent("download");
    await click("Export");
    assert.ok(
      (await readFile(await (await wait).path(), "utf8")).includes(expected),
    );
  };
  try {
    await p.goto(FRONTEND_ORIGIN + "/connected");
    await click("Create account");
    await fill("Email", "test@example.invalid");
    await fill("Password", "sample-password");
    await click("Register");
    await fill("Full name", "Test User");
    await fill("Workspace name", "QA Studio");
    await click("Create workspace");
    await text("Completed");
    step("Profile and dashboard");
    await click("Projects");
    await fill("Title", "Launch");
    await click("Save");
    await text("Launch");
    await click("Tasks");
    await fill("Title", "Design brief");
    await click("Save");
    await click("Mark done");
    await text("done");
    await click("Overview");
    await text("Completed");
    assert.match(
      await p.locator(".cloud-metrics").innerText(),
      /Completed\s+1/,
    );
    await click("Finance");
    await p.locator("input[name=title]").fill("Sale");
    await p.locator("input[type=number]").fill("62.50");
    await click("Save");
    await text("Sale");
    await click("Edit");
    await p.locator("input[type=number]").fill("87.25");
    await click("Save changes");
    await text("87.2500");
    await p.reload();
    await text("INR 87.2500");
    await click("Finance");
    p.once("dialog", (d) => d.accept());
    await click("Delete");
    await text("No saved records on this page.");
    step("Projects and ledger");
    await click("Business plans");
    await fill("Plan title", "Stationery");
    await fill("Business idea", "A stationery subscription for small offices");
    await click("Create plan");
    await fill("Business name", "Stationery");
    await fill("Target customers", "small offices");
    await p.getByLabel("Business stage").selectOption("Planning");
    const saved = () =>
      p
        .locator(".bp-saved")
        .filter({ hasText: /^Saved/ })
        .waitFor();
    await saved();
    if (process.env.PLAN_QA === "1") {
      p.on("response", async (r) => {
        if (r.url().endsWith("/generate"))
          console.log(
            "Plan preview",
            r.status(),
            r.ok() ? "validated" : (await r.json()).error,
          );
      });
      await click("Generate plan");
      await p
        .getByText("Review AI suggestions", { exact: true })
        .or(p.getByRole("alert"))
        .first()
        .waitFor({ timeout: 515000 });
      await text("Review AI suggestions");
      await click("Apply all 15 sections");
      await saved();
      await text("15 of 15 sections");
      step("Generated all sections");
      await click("Next section");
      const untouched = await p.getByLabel("Section content").inputValue();
      await click("Previous");
      await click("Regenerate section");
      await text("Review AI suggestions", 170000);
      await click("Replace this section");
      await saved();
      await click("Next section");
      assert.equal(
        await p.getByLabel("Section content").inputValue(),
        untouched,
      );
      await click("Previous");
    } else await click("Plan");
    await fill("Section content", "Updated office plan");
    await saved();
    await p.reload();
    await click("Plan");
    assert.equal(
      await p.getByLabel("Section content").inputValue(),
      "Updated office plan",
    );
    await click("SWOT");
    if (process.env.PLAN_QA === "1") {
      await click("Suggest SWOT");
      await text("Review AI suggestions", 170000);
      await click("Add suggestions");
      await saved();
      assert.equal(await p.getByLabel("Evidence or reasoning").count(), 4);
    }
    await fill("New Strengths", "Interview office managers");
    await click("Add Strengths");
    await saved();
    await click("Create task");
    await fill("Task title", "Interview office managers");
    await click("Add task");
    await text("Task created in Projects and Tasks");
    await click("Canvas");
    for (const item of ["Printing", "Delivery"]) {
      await fill("New Key Activities", item);
      await click("Add Key Activities");
    }
    await click("Move Key Activities down");
    await saved();
    await click("Roadmap");
    await fill("New Short-term goal", "Book a trial");
    await click("Add Short-term goal");
    await fill("Milestone date", "2027-03-01");
    await fill("New Milestones", "Deliver first box");
    await click("Add Milestones");
    await saved();
    await p.getByLabel("Plan status").selectOption("finalized");
    await saved();
    await click("History");
    await p.locator(".bp-outline button").first().click();
    await text("Updated office plan");
    await click("Canvas");
    assert.equal(
      await p.getByLabel("Key Activities 1", { exact: true }).inputValue(),
      "Delivery",
    );
    for (const width of [390, 820, 1440]) {
      await p.setViewportSize({ width, height: 950 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "Planner overflow " + width,
      );
      if (process.env.PLAN_QA === "1") {
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.screenshot({ path: "database/.local/plan-" + width + ".png" });
      }
    }
    await click("Plan");
    if (process.env.PLAN_QA === "1")
      await p.screenshot({ path: "database/.local/plan-editor.png" });
    for (const [label, signature] of [
      ["PDF", "%PDF"],
      ["DOCX", "PK"],
      ["TXT", "Stationery"],
    ]) {
      const download = p.waitForEvent("download");
      await click(label);
      assert.ok(
        (await readFile(await (await download).path()))
          .toString("utf8")
          .startsWith(signature),
      );
    }
    await click("Tasks");
    await text("Interview office managers");
    step("Planner autosave, tasks and exports");
    if (!["1", "editor"].includes(process.env.PLAN_QA)) {
      await click("Research");
      await click("quick · 1");
      await fill("Research question", "small business management");
      await click("Search and save");
      await p
        .getByText(/https:\/\/doi.org/)
        .first()
        .waitFor({ timeout: 30000 });
      await text("Executive summary", 95000);
      await click("Edit report");
      await fill("Findings and notes", "Follow up with independent studies");
      await click("Save report");
      await text("Follow up with independent studies");
      await exportFile("https://doi.org/");
      await p.reload();
      await click("Research");
      await fill("Search reports", "independent studies");
      await click("Find reports");
      await p
        .getByRole("button", { name: /small business management/i })
        .first()
        .click();
      await text("Follow up with independent studies");
      await text("Executive summary");
      for (const width of [390, 820, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Research overflow " + width,
        );
        if (process.env.RESEARCH_SCREENSHOTS === "1") {
          await p.evaluate(() => window.scrollTo(0, 0));
          await p.screenshot({
            path: "database/.local/research-" + width + ".png",
          });
        }
      }
      step("Crossref export");
      await click("Competitors");
      for (const name of ["North Studio", "South Studio"]) {
        if (name === "North Studio") {
          await click("Discover competitors");
          await click("quick · 1");
          await fill("Research question", "Studio products");
          await click("Search and save");
          await text("Executive summary", 95000);
          await click("Review candidate");
        } else await click("Add competitor");
        await fill("Company name", name);
        await fill("Product name", "Launch");
        await fill(
          "Features, comma separated",
          name === "North Studio" ? "Search, Calendar" : "Search",
        );
        if (name === "North Studio") {
          await fill("Public price, exact quote", "$25");
          await p
            .locator('select[name="ref0"]')
            .selectOption({ label: "North Studio plans" });
        }
        await click("Save competitor");
        await text("Profile saved");
        if (name === "North Studio") {
          await click("Research competitor");
          await p
            .getByRole("button", { name: /Studio products/ })
            .first()
            .click();
          await click("Save research snapshot");
          await text("SWOT · AI interpretation", 95000);
          await text("Research snapshot saved");
        }
        await p.getByLabel("Compare " + name, { exact: true }).check();
      }
      await click("Compare and save (2)");
      await text("Potential advantages");
      await text("$25");
      for (const width of [390, 820, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Comparison overflow " + width,
        );
      }
      if (process.env.RESEARCH_SCREENSHOTS === "1") {
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.screenshot({ path: "database/.local/compare.png" });
      }
      await click("Research");
      await click("Competitors");
      await p
        .getByRole("button", { name: /North Studio.*South Studio/ })
        .first()
        .click();
      await text("Market gap questions");
      step("Competitor comparison");
      await click("Reports");
      await fill("Title", "Q1");
      await fill("Report text", "Project status summary");
      await click("Save");
      await exportFile("Project status summary");
      await click("Documents");
      await p.locator("input[type=file]").setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from(
          "A stationery studio sells pencils to three offices. The next order is due Monday.",
        ),
      });
      await click("Upload");
      await click("Summarize locally");
      await p.getByText(/Document summary/).waitFor({ timeout: 90000 });
      await p.reload();
      await click("Documents");
      await click("View result");
      await p.getByText(/Document summary/).waitFor();
      p.once("dialog", (d) => d.accept());
      await click("Delete");
      await text("No saved records on this page.");
      step("Local document analysis");
      await click("Assistant");
      await fill("Message", "What is the task count? Answer in a sentence.");
      const started = performance.now();
      await click("Send");
      await p.locator('[data-state="streaming"]').waitFor({ timeout: 90000 });
      console.log(
        "Time to partial response ms",
        Math.round(performance.now() - started),
      );
      await p
        .locator(".result strong")
        .filter({ hasText: "Assistant" })
        .waitFor({ timeout: 90000 });
      console.log(
        "First turn completed ms",
        Math.round(performance.now() - started),
      );
      await p.reload();
      await click("Assistant");
      await click("Open conversation");
      await text("What is the task count? Answer in a sentence.");
      await fill("Message", "How many are complete? Reply briefly.");
      await click("Send");
      await p.locator(".result strong").nth(3).waitFor({ timeout: 90000 });
      step("Local chat and continuation");
      await fill(
        "Message",
        "List 20 simple project management tips with examples.",
      );
      await click("Send");
      await click("Stop");
      await p.getByRole("alert").waitFor();
      await p.reload();
      await click("Assistant");
      await click("Open conversation");
      await p.locator(".result strong").nth(3).waitFor();
      assert.equal(await p.locator(".result strong").count(), 4);
      for (const width of [820, 390]) {
        await p.setViewportSize({ width, height: 880 });
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
      await click("Log out");
      await text("Sign in");
      await fill("Email", "test@example.invalid");
      await fill("Password", "sample-password");
      await click("Sign in");
      await text("Completed");
      await click("Log out");
      await text("Sign in");
    }
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log(
      "Screen",
      (await p.locator("body").innerText()).slice(0, 500),
      errors,
    );
    throw e;
  }
} finally {
  await b.close();
  server.close();
}
