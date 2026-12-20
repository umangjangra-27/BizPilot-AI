import { app } from "./server.mjs";
import { chromium } from "@playwright/test";
import { once } from "node:events";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const root = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 930 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const hits = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/"))
      hits.push(new URL(r.url()).pathname);
  });
  await page.goto(root);
  await page.locator(".hero-orb .orb-base").first().waitFor();
  await page.waitForTimeout(1700);
  const metrics = await page.evaluate(async () => {
    const scene = document.querySelector(".hero-orb canvas");
    let frames = 0;
    const start = performance.now();
    while (performance.now() - start < 1200) {
      await new Promise(requestAnimationFrame);
      frames++;
    }
    const frameRate = (1000 * frames) / (performance.now() - start);
    const paints = performance
      .getEntriesByType("paint")
      .map((p) => [p.name, Math.round(p.startTime)]);
    const resources = performance
      .getEntriesByType("resource")
      .filter((r) => r.name.endsWith(".js"));
    return {
      paints,
      frameRate: Math.round(frameRate),
      canvas: Boolean(scene),
      jsRequests: resources.length,
      transferKB: Math.round(
        resources.reduce((n, r) => n + r.transferSize, 0) / 1000,
      ),
    };
  });
  console.log("Chrome landing", metrics);
  if (metrics.canvas) {
    await page
      .locator(".hero-orb canvas")
      .first()
      .evaluate((c) => c.dispatchEvent(new Event("webglcontextlost")));
    await page
      .locator(".hero-orb canvas")
      .first()
      .waitFor({ state: "detached" });
    await page.locator(".hero-orb .orb-base").first().waitFor();
  }
  const t = performance.now();
  await page
    .getByRole("button", { name: "Explore demo", exact: true })
    .first()
    .click();
  await page.getByText(/Welcome( back)?,/).waitFor();
  console.log(
    "Demo navigation ms",
    Math.round(performance.now() - t),
    "API calls",
    hits,
  );
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.reload();
  await page.getByText(/Welcome( back)?,/).waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.goto(root + "/connected");
  await page
    .getByRole("alert")
    .getByText(/This server has no PostgreSQL workspace/)
    .or(page.getByText(/This server has no PostgreSQL workspace/))
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
  const config = await (await fetch(root + "/api/connected/config")).json();
  assert.deepEqual(config, { configured: false });
  for (const file of await readdir("dist/assets")) {
    if (!file.endsWith(".js")) continue;
    const source = await readFile("dist/assets/" + file, "utf8");
    assert.ok(
      !/(?:sk_live_[A-Za-z0-9]{15,}|sb_secret_[A-Za-z0-9]{15,}|AIza[A-Za-z0-9_-]{35}|postgres(?:ql)?:\/\/[^/\s]+:[^/\s]+@|BEGIN PRIVATE KEY)/.test(
        source,
      ),
      "Possible secret in " + file,
    );
  }
  console.log(
    "Theme persistence, connection unavailable state and production JS credential pattern scan passed",
  );
} finally {
  await browser.close();
  server.close();
}
