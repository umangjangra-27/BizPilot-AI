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
  let signupRedirect, signupChallenge;
  let holdSignIn;
  await p.route("https://auth.example.invalid/**", async (route) => {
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
    const url = new URL(route.request().url());
    if (url.searchParams.get("grant_type") === "password") await holdSignIn;
    if (
      url.searchParams.get("grant_type") === "password" &&
      route.request().postDataJSON().password === "rejected-test-password"
    ) {
      return route.fulfill({
        status: 400,
        headers,
        json: {
          error_code: "invalid_credentials",
          msg: "Invalid login credentials",
        },
      });
    }
    if (url.pathname === "/auth/v1/signup") {
      signupRedirect = url.searchParams.get("redirect_to");
      signupChallenge = route.request().postDataJSON().code_challenge;
      return route.fulfill({
        headers,
        json: { id: TEST_USER, email: "test@example.invalid" },
      });
    }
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
  async function runFlows() {
    await p.goto(
      FRONTEND_ORIGIN + "/connected#error=access_denied&error_code=otp_expired",
    );
    await p
      .getByText("This link could not sign you in.", { exact: false })
      .waitFor();
    assert.equal(p.url(), FRONTEND_ORIGIN + "/connected");
    await click("Create account");
    await fill("Email", "test@example.invalid");
    await fill("Password", "sample-password");
    await click("Register");
    await text("Sign in to BizPilot AI");
    assert.equal(signupRedirect, FRONTEND_ORIGIN + "/connected");
    assert.ok(signupChallenge);
    assert.equal(
      await p.getByLabel("Email", { exact: true }).inputValue(),
      "test@example.invalid",
    );
    assert.equal(
      await p.getByLabel("Password", { exact: true }).inputValue(),
      "",
    );
    assert.equal(p.url(), FRONTEND_ORIGIN + "/connected");
    await p.goto(signupRedirect + "?code=isolated-signup-code");
    await fill("Full name", "Test User");
    assert.equal(p.url(), signupRedirect);
    step("Email confirmation, sign-in fallback and callback cleanup");
    await fill("Workspace name", "QA Studio");
    await click("Create workspace");
    await text("Total Revenue");
    if (process.env.EMBEDDED_QA === "1") {
      const question =
        "Give two customer interview questions for a new bakery. Keep it brief.";
      await click("Log out");
      await text("Sign in to BizPilot AI");
      await p.goto(FRONTEND_ORIGIN + "/demo/overview");
      await click("Ask AI");
      await fill("Message", question);
      await click("Continue with this question");
      await text("Sign in to BizPilot AI");
      assert.equal(p.url(), FRONTEND_ORIGIN + "/connected#assistant");
      await fill("Email", "test@example.invalid");
      await fill("Password", "sample-password");
      await click("Sign in");
      await p.getByText("BizPilot AI uses Qwen3", { exact: false }).waitFor();
      assert.equal(
        await p.getByLabel("Message", { exact: true }).inputValue(),
        question,
      );
      assert.equal(await p.locator(".result .markdown").count(), 0);
      const ask = async (question, focus) => {
        const answers = p.locator(".result .markdown");
        const previous = await answers.count();
        await fill("Message", question);
        const response = p.waitForResponse(
          (r) => r.url().endsWith("/assistant/stream"),
          { timeout: 95000 },
        );
        await click("Send");
        const reply = await response;
        assert.equal(reply.status(), 200);
        const sent = reply.request().postDataJSON();
        assert.equal(sent.focus?.kind, focus);
        if (focus)
          assert.deepEqual(Object.keys(sent.focus).sort(), ["id", "kind"]);
        assert.match(reply.headers()["content-type"], /ndjson/);
        await answers.nth(previous).waitFor({ timeout: 95000 });
        const answer = await answers.nth(previous).innerText();
        assert.ok(
          answer.length > 8 &&
            !answer.includes("<think>") &&
            !answer.includes("General chat is offline"),
        );
        console.log("Embedded AI output", answer.slice(0, 200));
        return answer;
      };
      const firstAnswer = await ask(question);
      await p.reload();
      await click("Open conversation");
      const reopened = p.locator(".result .markdown").first();
      await reopened.waitFor();
      assert.equal(await reopened.innerText(), firstAnswer);
      await text(question);
      await ask("Give one follow-up question for this business.");
      if (process.env.BIZPILOT_QA_SCREENSHOT === "1") {
        await p.screenshot({
          path: "database/.local/assistant-qa.png",
          animations: "disabled",
          fullPage: true,
        });
      }
      await click("Projects");
      await fill("Title", "Bakery delivery");
      await click("Save");
      await text("Bakery delivery");
      await click("Tasks");
      await fill("Title", "Test bread packaging");
      await click("Save");
      await text("Test bread packaging");
      await click("Ask AI about task");
      const input = p.getByLabel("Message", { exact: true });
      await text("Remove context");
      assert.match(await input.inputValue(), /checklist/);
      await ask("What should I check for this task? Give one step.", "task");
      await click("Projects");
      await click("Ask AI about project");
      await text("Remove context");
      assert.match(await input.inputValue(), /project/);
      await ask("Which task should I start? Give one reason.", "project");
      await click("Remove context");
      assert.equal(await p.locator(".ai-focus").count(), 0);
      await p.setViewportSize({ width: 390, height: 844 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
      step("Embedded model streamed, saved, reopened and continued");
      return;
    }
    assert.equal(await p.locator(".workspace .metric").count(), 3);
    assert.equal(await p.locator(".sample-tag").count(), 0);
    await text("Welcome, Test");
    await text("No transactions in this period");
    await p.setViewportSize({ width: 390, height: 840 });
    await p.screenshot({ path: "database/.local/home-mobile.png" });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("Toggle sidebar");
    await p
      .locator("#workspace-sidebar")
      .getByText("Projects", { exact: true })
      .click();
    await fill("Title", "Temporary");
    await click("Toggle sidebar");
    await click("Overview");
    await text("Total Revenue");
    await p.setViewportSize({ width: 1360, height: 950 });
    step("Profile and dashboard");
    await click("Projects");
    await fill("Title", "Launch");
    await click("Save");
    await text("Launch");
    await click("Tasks");
    await fill("Title", "Design brief");
    await fill("Due date", "2026-01-01");
    await p.getByRole("combobox", { name: "Priority" }).selectOption("5");
    await click("Save");
    await text("Due 2026-01-01");
    await click("Overview");
    await text("High");
    await p.locator(".priority").filter({ hasText: "Design brief" }).click();
    await p.locator(".active-record").waitFor();
    await click("Mark done");
    await text("done");
    await click("Overview");
    await text("Total Revenue");
    assert.match(
      await p.locator(".overview-extra").innerText(),
      /1 of 1 tasks/,
    );
    await click("Finance");
    await fill("Account name", "Operations");
    await click("Create account");
    await text("Account saved");
    await fill("Description", "Sale");
    await fill("Signed amount", "62.50");
    await fill("Category", "Office");
    await click("Save transaction");
    await text("Sale");
    await click("Edit");
    await fill("Signed amount", "87.25");
    await click("Save correction");
    await text("INR 87.25");
    await click("Overview");
    await text("Welcome back, Test");
    assert.match(await p.locator(".metric").first().innerText(), /87[.]25/);
    await p.getByLabel("Time period").selectOption("7");
    await p.screenshot({ path: "database/.local/home-desktop.png" });
    await p.locator(".entry").filter({ hasText: "Sale" }).click();
    await text("Save correction");
    await p.reload();
    await text("INR 87.25");
    p.once("dialog", (d) => d.accept());
    await click("Delete");
    await text("No matching records.");
    step("Projects and ledger");
    if (process.env.FINANCE_QA === "1") {
      const now = new Date();
      const month = (offset) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))
          .toISOString()
          .slice(0, 10);
      const rows = [
        "date,amount,currency,category,description,reference,product",
      ];
      for (let i = 0; i < 6; i++) {
        rows.push(
          [
            month(6 - i),
            100 + i * 10,
            "INR",
            "Retail",
            "Subscription",
            "R" + i,
            "Boxes",
          ].join(","),
        );
        rows.push(
          [
            month(6 - i),
            -20 - i + [1, -2, 1, 0, 0, 0][i],
            "INR",
            "Supplies",
            "Postage",
            "E" + i,
            "",
          ].join(","),
        );
      }
      await text("Import CSV");
      await p.locator("summary").filter({ hasText: "Import CSV" }).click();
      const upload = async (data) =>
        p.locator("input[type=file]").setInputFiles({
          name: "data.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(data.join("\n")),
        });
      await upload([...rows, rows[1]]);
      await click("Validate CSV");
      await text("Duplicate transaction or reference");
      assert.equal(
        await p.getByRole("button", { name: "Confirm import" }).count(),
        0,
      );
      await upload(rows);
      await click("Validate CSV");
      await click("Confirm import");
      await text("12 transactions imported");
      const download = p.waitForEvent("download");
      await click("Export CSV");
      assert.ok(
        (await readFile(await (await download).path(), "utf8")).includes(
          "Postage",
        ),
      );
      await click("Budgets");
      await fill("Category", "Supplies");
      await fill("Budget amount", "180");
      await fill("Start date", month(6));
      await fill("End date", month(0));
      await click("Save budget");
      await text("Budget saved");
      await text("45.00 remaining");
      await click("Recurring");
      await fill("Description", "Tools");
      await fill("Category", "Supplies");
      await fill("Signed amount", "-15");
      await click("Save definition");
      await text("Recurring definition saved");
      await click("Analytics");
      await text("Cash flow");
      await p
        .locator(".fin-cards h3")
        .filter({ hasText: /^615\.00$/ })
        .waitFor();
      assert.ok((await p.locator(".fin-chart svg").count()) > 0);
      await click("Yearly");
      await click("Monthly");
      for (const width of [390, 820, 1440]) {
        await p.setViewportSize({ width, height: 1000 });
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Finance overflow " + width,
        );
        await p
          .locator(".fin-banner")
          .evaluate((el) => el.scrollIntoView({ block: "start" }));
        await p.screenshot({
          path: "database/.local/finance-" + width + ".png",
        });
      }
      await click("Use dark theme");
      await p.locator(".fin-filters summary").click();
      await p.getByLabel("Filter category").selectOption("Supplies");
      await click("Apply filters");
      await p
        .locator(".fin-cards h3")
        .filter({ hasText: /^-135\.00$/ })
        .waitFor();
      await p.getByLabel("Filter category").selectOption("");
      await click("Apply filters");
      await p
        .locator(".fin-cards h3")
        .filter({ hasText: /^615\.00$/ })
        .waitFor();
      await p.locator(".fin-filters summary").click();
      await p
        .locator(".fin-banner")
        .evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.screenshot({ path: "database/.local/finance-dark.png" });
      await click("Use light theme");
      await click("Financial reports");
      await click("Save report");
      await text("Financial report saved");
      await click("Forecasting");
      await click("Run forecast");
      await text("Scenario saved separately from actuals");
      await p
        .locator(".fin td:visible")
        .filter({ hasText: /^160\.00$/ })
        .first()
        .waitFor();
      await p.getByLabel("Metric").selectOption("expenses");
      await click("Run forecast");
      await text("Scenario saved separately from actuals");
      await p
        .locator(".fin td:visible")
        .filter({ hasText: /^26\.00$/ })
        .first()
        .waitFor();
      await text("95% prediction interval");
      await click("AI insights");
      await fill(
        "Finance question",
        "Which categories contribute most to spending?",
      );
      await click("Ask about this period");
      await p
        .locator(".fin h3")
        .filter({ hasText: /Supplies.*135/ })
        .first()
        .waitFor({ timeout: 95000 });
      console.log(
        "Finance insights source",
        await p
          .locator(".fin small")
          .filter({ hasText: /transactions/ })
          .first()
          .textContent(),
      );
      await p.reload();
      await click("Forecasting");
      await p
        .locator(".fin-history")
        .filter({ hasText: /Revenue/ })
        .first()
        .click();
      await p
        .locator(".fin td:visible")
        .filter({ hasText: /^160\.00$/ })
        .first()
        .waitFor();
      await click("Log out");
      await text("Sign in to BizPilot AI");
      await click("Forgot password?");
      await fill("Email", "test@example.invalid");
      await click("Send reset link");
      await text(
        "If the email is registered, open the reset link in this browser.",
      );
      await p.goto(FRONTEND_ORIGIN + "/connected?code=isolated-test-code");
      await text("Choose a new password");
      await fill("New password", "new-test-password");
      await click("Update password");
      await text("Password updated. Sign in with your new password.");
      await p.emulateMedia({ reducedMotion: "no-preference" });
      const arrival = p.locator(".signin-arrival");
      const submitSignIn = async () => {
        let release;
        holdSignIn = new Promise((resolve) => {
          release = resolve;
        });
        try {
          await click("Sign in");
          await text("Signing in…", 3000);
          assert.equal(await arrival.getAttribute("data-phase"), "pending");
          assert.equal(await arrival.locator(".lucide-check").count(), 0);
          assert.equal(
            await p
              .locator("form.card")
              .evaluate((form) => Boolean(form.closest("[inert]"))),
            true,
          );
          assert.equal(
            await arrival
              .locator(".arrival-mark")
              .evaluate(
                (mark) => getComputedStyle(mark, "::before").animationName,
              ),
            "arrival-orbit",
          );
        } finally {
          release();
          holdSignIn = undefined;
        }
      };
      await fill("Email", "test@example.invalid");
      await fill("Password", "rejected-test-password");
      await submitSignIn();
      await text("Invalid login credentials");
      assert.equal(await arrival.count(), 0);
      await fill("Password", "new-test-password");
      // Reproduce a slow dashboard after the password has already been accepted.
      let resumeDashboard;
      const dashboardGate = new Promise((resolve) => {
        resumeDashboard = resolve;
      });
      await p.route(
        "**/api/v1/projects?*",
        async (route) => {
          await dashboardGate;
          await route.continue();
        },
        { times: 1 },
      );
      const projectsRequested = p.waitForRequest("**/api/v1/projects?*");
      await submitSignIn();
      try {
        await projectsRequested;
        await text("Opening your workspace…", 3000);
        await p.waitForTimeout(1500);
        assert.equal(await arrival.getAttribute("data-phase"), "opening");
        assert.equal(await p.locator(".loading").count(), 0);
        assert.equal(await arrival.locator(".lucide-check").count(), 0);
      } finally {
        resumeDashboard();
      }
      await text("Signed in");
      assert.equal(await arrival.getAttribute("data-phase"), "success");
      assert.equal(await arrival.locator(".lucide-check").count(), 1);
      await arrival.waitFor({ state: "detached", timeout: 3000 });
      await text("Total Revenue");
      step("Sign-in animation covered a delayed dashboard request");
      await p.emulateMedia({ reducedMotion: "reduce" });
      await click("Finance");
      await click("Analytics");
      await p
        .locator(".fin-cards h3")
        .filter({ hasText: /^615\.00$/ })
        .waitFor();
      step(
        "Sign out, password recovery and saved finance data after signing in",
      );
      step(
        "Import, budgets, recurring, analytics, reports, forecasting and insights",
      );
      // Simulate the UI presentation of a read-only membership. The API
      // permission checks run separately against the isolated database.
      let financeRequests = 0;
      await p.route("**/api/v1/workspaces?*", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        for (const w of data.items) w.role = "viewer";
        await route.fulfill({ response, json: data });
      });
      p.on("request", (req) => {
        if (new URL(req.url()).pathname.startsWith("/api/v1/finance/"))
          financeRequests++;
      });
      await p.goto(FRONTEND_ORIGIN + "/connected?check=viewer");
      await text("Project progress");
      assert.equal(await p.locator(".metric").count(), 0);
      assert.equal(await p.getByText("Quick add", { exact: true }).count(), 0);
      assert.equal(
        await p
          .locator("#workspace-sidebar")
          .getByText("Finance", { exact: true })
          .count(),
        0,
      );
      assert.equal(financeRequests, 0);
      step("Viewer dashboard excludes finance requests and creation controls");
      await p.goto(FRONTEND_ORIGIN + "/demo/overview");
      await text("Welcome back, Alex");
      assert.equal(await p.locator(".workspace .metric").count(), 3);
      await text("Sample data");
      step("Demo still renders its own sample data");
    } else {
      await click("Business Planner");
      await fill("Plan title", "Stationery");
      await fill(
        "Business idea",
        "A stationery subscription for small offices",
      );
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
          await p.screenshot({
            path: "database/.local/plan-" + width + ".png",
          });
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
        await click("Smart Research");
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
        await click("Smart Research");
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
        await click("Competitor Intelligence");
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
        await click("Smart Research");
        await click("Competitor Intelligence");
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
        await click("AI Assistant");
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
        await click("AI Assistant");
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
        await click("AI Assistant");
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
        await text("Total Revenue");
        await click("Log out");
        await text("Sign in");
      }
    }
    assert.deepEqual(errors, []);
  }
  try {
    await runFlows();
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
