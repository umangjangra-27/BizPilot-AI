import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { app } from "./server.mjs";
import { connect } from "./db.mjs";
const online = process.argv.includes("--db");
const close = online ? await connect(true) : async () => {};
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const b = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1360, 820, 390]) {
    const page = await b.newPage({
      viewport: { width, height: 900 },
      reducedMotion: width === 820 ? "reduce" : "no-preference",
    });
    page.setDefaultTimeout(15000);
    if (width === 390)
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (name, ...args) {
          return name === "webgl2" ? null : original.call(this, name, ...args);
        };
      });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    const button = (name, scope = page) =>
      scope.getByRole("button", { name, exact: true }).first().click();
    const visit = async (name) => {
      if (width <= 940) await button("Toggle sidebar");
      await button(name, page.locator("aside"));
    };
    const fit = async () =>
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        "Overflow on " + (await page.locator("h2").first().innerText()),
      );
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await fit();
    if (width !== 1360) {
      await page.locator(".hero-orb .orb-base").first().waitFor();
      assert.equal(await page.locator(".hero-orb canvas").count(), 0);
    }
    assert.equal(
      await page.locator("html").getAttribute("data-theme"),
      "light",
    );
    await button("Use dark theme");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    await button("Use light theme");
    await page.reload();
    assert.equal(
      await page.locator("html").getAttribute("data-theme"),
      "light",
    );
    if (online) {
      await button("Get started free");
      await page.getByPlaceholder("Full name").fill("Test Owner");
      await page
        .getByPlaceholder("Business or project name")
        .fill("Test Studio");
      await page
        .getByPlaceholder("Email address")
        .fill("owner" + width + "@example.com");
      await page.locator("[name=password]").fill("example-only-password");
      await button("Create account");
    } else await button("Explore demo");
    await page.getByText(/Welcome( back)?,/).waitFor();
    await visit("Finance");
    await button("Add entry");
    await page
      .getByRole("dialog")
      .getByPlaceholder("Title", { exact: true })
      .fill("New invoice");
    await page.locator("[type=number]").fill("15200");
    await page.locator("[type=number]").clear();
    assert.equal(await page.locator("[type=number]").inputValue(), "");
    await page.locator("[type=number]").fill("15200");
    await button("Save");
    await page.getByText("New invoice", { exact: true }).waitFor();
    if (online) {
      await visit("Overview");
      await page.reload();
      await page.getByText(/Welcome( back)?,/).waitFor();
    } else await visit("Overview");
    assert.match(
      await page.locator(".metric strong").first().innerText(),
      online ? /15,200/ : /2,49,200/,
    );
    await page.getByLabel("Time period").selectOption("7");
    await page.locator(".graph button").first().focus();
    assert.match(
      await page.locator(".graph button span").innerText(),
      /Expenses/,
    );
    await page.getByLabel("Time period").selectOption("90");
    await visit("Business Planner");
    await button("New draft");
    await page
      .getByRole("dialog")
      .getByPlaceholder("Title", { exact: true })
      .fill("Pilot plan");
    await page.locator(".editor textarea").fill("Test a new product");
    await button("Save");
    await page.getByText("Pilot plan").click();
    await button("Create task");
    await button("Save");
    await page.locator(".editor").waitFor({ state: "hidden" });
    await visit("Tasks");
    await page.getByText("Pilot plan").click();
    await page.locator(".editor select").first().selectOption("Done");
    await button("Save");
    await page
      .locator(".board section")
      .last()
      .getByText("Pilot plan")
      .waitFor();
    for (const name of [
      "Overview",
      "AI Assistant",
      "Smart Research",
      "Business Planner",
      "Analytics",
      "Finance",
      "Competitor Intelligence",
      "SWOT Analysis",
      "Business Model Canvas",
      "Integrations",
      "Projects",
      "Tasks",
      "Documents",
      "Marketing Studio",
      "Decision Advisor",
      "Forecasting",
      "Automation",
      "Meetings & Email",
      "Reports",
      "Settings",
      "Billing",
    ]) {
      await visit(name);
      await fit();
    }
    await visit("SWOT Analysis");
    await page.getByLabel("Analysis title").fill("Growth");
    const notes = "New markets\n\n## Notes\nCheck the local market.";
    await page.getByLabel("Opportunities").fill(notes);
    await button("Save analysis");
    await button("Open form");
    assert.equal(await page.getByLabel("Opportunities").inputValue(), notes);
    await visit("Documents");
    await page
      .getByRole("heading", { name: "Documents", exact: true })
      .waitFor();
    assert.equal(
      await page.locator('input[type="file"]').count(),
      online ? 1 : 0,
    );
    await visit("Settings");
    const budget = page.locator("[name=budget]");
    await budget.waitFor();
    assert.equal(
      await page.locator("input[type=password]").count(),
      online ? 2 : 0,
    );
    assert.equal(
      await page.getByText("Add member", { exact: true }).count(),
      online ? 1 : 0,
    );
    await page.locator("[name=name]").fill("Casey");
    await page.locator("[name=business]").fill("New studio");
    await budget.fill("123.50");
    await button("Save settings");
    await page.getByText(/Casey · /).waitFor();
    assert.equal(
      await page.locator(".sub select option:checked").innerText(),
      "New studio",
    );
    if (online) {
      await page.reload();
      await budget.waitFor();
      assert.equal(await budget.inputValue(), "123.5");
    }
    const sidebar = page.getByLabel("Toggle sidebar");
    assert.equal(
      await sidebar.getAttribute("aria-expanded"),
      String(width > 940),
    );
    await button("Use dark theme");
    await button("Toggle sidebar");
    assert.equal(
      await sidebar.getAttribute("aria-expanded"),
      String(width <= 940),
    );
    if (width <= 940) {
      assert.equal(
        await sidebar.evaluate(
          (el) => getComputedStyle(el).backgroundColor === "rgb(255, 255, 255)",
        ),
        false,
      );
      await page.mouse.click(width - 20, 420);
      await page.locator("aside").waitFor({ state: "hidden" });
      await button("Toggle sidebar");
      await page.keyboard.press("Escape");
      await page.locator("aside").waitFor({ state: "hidden" });
    } else await button("Toggle sidebar");
    await button(online ? "Log out" : "Exit demo", page.locator(".sub"));
    await page.getByRole("heading", { level: 1 }).waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "passed", online ? "MongoDB" : "demo");
    await page.close();
  }
} finally {
  await b.close();
  server.close();
  await close();
}
