import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { connect } from "./db.mjs";
import nodemailer from "nodemailer";
// Run against disposable MongoDB. Only the external providers are simulated.
process.env.GEMINI_API_KEY = "test";
process.env.SMTP_URL = "smtp://invalid.example";
process.env.APP_URL = "http://localhost";
process.env.MAIL_FROM = "test@example.com";
let mail,
  attempt = 0;
nodemailer.createTransport = () => ({
  sendMail: async ({ text }) => {
    mail = text.match(/#([a-f0-9]{64})/)[1];
  },
});
const original = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith("https://generativelanguage.googleapis.com/"))
    return original(url, options);
  assert.ok(url.endsWith(":streamGenerateContent?alt=sse"));
  attempt++;
  if (attempt === 1) return new Response("", { status: 503 });
  if (attempt === 4)
    await new Promise((resolve) =>
      options.signal.addEventListener("abort", resolve, { once: true }),
    );
  const sse = (text, finishReason) =>
    "data: " +
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] }, finishReason }],
    }) +
    "\n\n";
  return new Response(sse("**Test**") + sse(" response " + attempt, "STOP"));
};
const { app } = await import("./server.mjs");
const close = await connect(true);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 820, height: 930 } });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("401"))
      errors.push(m.text());
  });
  const button = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const goto = (path) => p.goto(base + path);
  const email = "sample@example.com";
  await goto("/app/finance");
  await p.waitForURL("**/login");
  await goto("/signup");
  await p.getByPlaceholder("Full name").fill("Test User");
  await p.getByPlaceholder("Business or project name").fill("Test Company");
  await p.getByPlaceholder("Email address").fill(email);
  await p.locator("[name=password]").fill("example-only-password");
  await button("Create account");
  await p.waitForURL("**/app/overview");
  await goto("/verify-email");
  await p.locator("[name=email]").fill(email);
  await button("Send link");
  await p.getByText(/If your email/).waitFor();
  await goto("/verify-email#" + mail);
  await button("Verify email");
  await p.getByText("Email verified.").waitFor();
  await goto("/app/ai-assistant");
  await p.getByLabel("Message", { exact: true }).fill("test prompt");
  await button("Send message");
  await button("Retry");
  await p.getByText(/response 2/).waitFor();
  await button("Regenerate");
  await p.getByText(/response 3/).waitFor();
  await button("Useful");
  await p.getByText(/Feedback saved/).waitFor();
  await p.reload();
  await button("test prompt");
  await p.getByText(/response 3/).waitFor();
  assert.equal(await p.locator(".user-msg").count(), 1);
  await p.getByLabel("Message", { exact: true }).fill("stop test");
  await button("Send message");
  await button("Stop generation");
  await p
    .getByText("Generation stopped.")
    .waitFor()
    .catch(async (e) => {
      console.log(attempt, await p.locator(".conversation").innerText());
      throw e;
    });
  await goto("/forgot-password");
  await p.locator("[name=email]").fill(email);
  await button("Send link");
  await p.getByText(/If your email/).waitFor();
  await goto("/reset-password#" + mail);
  await p.locator("[name=password]").fill("replacement-pass-test");
  await button("Update password");
  await p.getByText(/Password changed/).waitFor();
  await goto("/app/overview");
  await p.waitForURL("**/login");
  await p.locator("[name=email]").fill(email);
  await p.locator("[name=password]").fill("replacement-pass-test");
  await button("Log in");
  await p.waitForURL("**/app/overview");
  await p.getByText(/Welcome( back)?,/).waitFor();
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    820,
  );
  await p.emulateMedia({ reducedMotion: "reduce" });
  await goto("/");
  await p.locator(".hero-orb .orb-base").waitFor();
  assert.equal(await p.locator("canvas").count(), 0);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await p.reload();
  await p.locator(".hero-orb .orb-base").waitFor();
  assert.equal(await p.locator("canvas").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Passed tablet, protected route, verification, streaming, retry, regenerate, history, feedback, stop, reset, reduced motion and WebGL fallback",
  );
} finally {
  await browser.close();
  server.close();
  await close();
}
