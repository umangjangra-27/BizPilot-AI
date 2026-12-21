import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { app } from "./server.mjs";

const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    reducedMotion: "no-preference",
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route("**/api/connected/config", (route) =>
    route.fulfill({
      json: {
        auth: "https://auth.example.invalid",
        key: "sb_publishable_isolatedtest",
        api: "/api/v1",
      },
    }),
  );
  const check = async (mode, animated) => {
    const card = page.locator('[data-auth-view="' + mode + '"] form');
    await card.waitFor();
    const backdrop = page.locator(".flight-map");
    const charts = backdrop.locator(".business-chart");
    assert.equal(await charts.count(), 2);
    assert.equal(await card.locator(".business-chart").count(), 0);
    assert.ok(
      await charts.evaluateAll((nodes) =>
        nodes.every((node) => {
          const rect = node.getBoundingClientRect();
          const page = node.closest("main").getBoundingClientRect();
          return (
            rect.height > 0 &&
            Math.abs(page.bottom - rect.bottom) < 1 &&
            rect.top > page.top + page.height * 0.7
          );
        }),
      ),
      "Both graphs must sit on the bottom edge of the page",
    );
    const icons = backdrop.locator(".business-symbol, .business-donut");
    assert.equal(await icons.count(), 4);
    assert.ok(
      await icons.evaluateAll((nodes) =>
        nodes.every((node) => {
          const rect = node.getBoundingClientRect();
          const card = node
            .closest("main")
            .querySelector("form")
            .getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.left >= 0 &&
            rect.right <= innerWidth &&
            (rect.top > card.bottom ||
              rect.right < card.left ||
              rect.left > card.right)
          );
        }),
      ),
      "Keep floating icons outside the form",
    );
    const animation = await card
      .locator(".flight-mark img")
      .evaluate((el) => getComputedStyle(el).animationName);
    assert.equal(animation, animated ? "auth-flight" : "none");
    assert.equal(await page.locator(".motion-toggle").isVisible(), animated);
    const states = await page
      .locator(".business-motion")
      .evaluate((el) =>
        el.getAnimations({ subtree: true }).map((a) => a.playState),
      );
    if (animated) {
      assert.ok(
        states.length >= 8 && states.every((state) => state === "running"),
      );
    } else assert.equal(states.length, 0);
    if (!animated)
      assert.equal(
        await page
          .locator("main.auth")
          .evaluate((el) => el.getAnimations({ subtree: true }).length),
        0,
      );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  };
  await page.goto(origin + "/connected");
  await check("login", true);
  await page.getByLabel("Email", { exact: true }).fill("test@example.invalid");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await check("signup", true);
  assert.equal(
    await page.getByLabel("Email", { exact: true }).inputValue(),
    "test@example.invalid",
  );
  await page.getByLabel("Email", { exact: true }).fill("");
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await check("login", true);
  await page.mouse.move(10, 10);
  await page.waitForTimeout(1650);
  if (process.env.AUTH_SCREENSHOTS)
    await page.screenshot({ path: "database/.local/login-light.png" });
  const chartPosition = () =>
    page
      .locator(".chart-column")
      .last()
      .evaluate((el) => getComputedStyle(el).transform);
  const first = await chartPosition();
  await page.waitForTimeout(350);
  assert.notEqual(first, await chartPosition());
  await page
    .getByRole("button", { name: "Pause background animation" })
    .click();
  await page.waitForTimeout(100);
  const paused = await chartPosition();
  const plane = page.locator(".flight-mark");
  const glide = () => plane.evaluate((el) => getComputedStyle(el).translate);
  const stopped = await glide();
  await page.waitForTimeout(350);
  assert.equal(paused, await chartPosition());
  assert.equal(stopped, await glide());
  await page.reload();
  await page.getByRole("button", { name: "Play background animation" }).click();
  await check("login", true);
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await check("signup", true);
  await page.mouse.move(4, 4);
  await page.waitForTimeout(1100);
  if (process.env.AUTH_SCREENSHOTS)
    await page.screenshot({
      path: "database/.local/signup-dark.png",
      fullPage: true,
    });
  for (const [width, height] of [
    [320, 640],
    [740, 600],
    [741, 600],
    [768, 800],
    [1024, 560],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await check("signup", true);
    if (process.env.AUTH_SCREENSHOTS)
      await page.screenshot({
        path: "database/.local/business-" + width + ".png",
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 375, height: 812 });
  for (const motion of ["reduce", "no-preference"]) {
    await page.emulateMedia({ reducedMotion: motion });
    for (const [path, mode] of [
      ["/login", "login"],
      ["/signup", "signup"],
      ["/connected#signup", "signup"],
      ["/connected", "login"],
    ]) {
      await page.goto(origin + path);
      await check(mode, motion !== "reduce");
      const input = page.locator("input").first();
      await input.focus();
      assert.ok(await input.evaluate((el) => document.activeElement === el));
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "Login and signup passed for both account flows, email retention, keyboard focus, responsive sizing and reduced motion.",
  );
} finally {
  await browser.close();
  server.close();
}
