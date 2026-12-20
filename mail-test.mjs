import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import express from "express";
import { z } from "zod";
import { connect, User, Session } from "./db.mjs";
import { mailConfig, verifyMail } from "./mail.mjs";

test("remote mail requires encryption and an HTTPS site in production", () => {
  const env = {
    NODE_ENV: "production",
    APP_URL: "https://example.invalid",
    MAIL_FROM: "BizPilot <mail@example.invalid>",
    SMTP_URL: "smtp://user:p%40ss@example.invalid:587",
  };
  assert.equal(mailConfig(env).options.requireTLS, true);
  assert.equal(mailConfig(env).options.auth.pass, "p@ss");
  assert.equal(
    mailConfig({ ...env, SMTP_URL: "smtps://example.invalid" }).options.secure,
    true,
  );
  assert.equal(mailConfig({ ...env, APP_URL: "http://localhost" }), null);
  assert.equal(
    mailConfig({ ...env, SMTP_URL: "smtp://example.invalid?ignoreTLS=true" }),
    null,
  );
  assert.equal(
    mailConfig({
      ...env,
      MAIL_FROM: "from@example.invalid\r\nBcc: x@example.invalid",
    }),
    null,
  );
});

test("local SMTP, one-time links, session revocation and delivery rejection", async (t) => {
  const inbox = [];
  let reject = false;
  const smtp = createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 localhost ESMTP\r\n");
    let buffer = "",
      data = null;
    socket.on("data", (chunk) => {
      buffer += chunk;
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (data !== null) {
          if (line !== ".") {
            data.push(line);
            continue;
          }
          if (!reject) inbox.push(data.join("\n"));
          data = null;
          socket.write(reject ? "550 Rejected\r\n" : "250 Accepted\r\n");
        } else if (line.startsWith("EHLO")) socket.write("250 localhost\r\n");
        else if (line === "DATA") {
          data = [];
          socket.write("354 Send data\r\n");
        } else if (line === "QUIT") socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
  smtp.listen(0, "127.0.0.1");
  await once(smtp, "listening");
  t.after(() => smtp.close());
  Object.assign(process.env, {
    NODE_ENV: "test",
    SMTP_URL: "smtp://127.0.0.1:" + smtp.address().port,
    APP_URL: "http://localhost:3000",
    MAIL_FROM: "mail@example.invalid",
  });
  await verifyMail(mailConfig());
  assert.equal(inbox.length, 0);
  const close = await connect(true);
  t.after(close);
  const { accountRoutes } = await import("./accounts.mjs");
  const app = express();
  app.use(express.json());
  accountRoutes(app, z.string().min(10), z.email());
  const api = app.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => api.close());
  const email = "recipient@example.invalid";
  const user = await User.create({ email });
  const post = (path, body = { email }) =>
    fetch("http://127.0.0.1:" + api.address().port + "/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const token = (path) => {
    const msg = inbox.at(-1).replace(/=\r?\n/g, "");
    assert.match(msg, /To: recipient@example.invalid/);
    assert.ok(msg.includes("http://localhost:3000/" + path + "#"));
    return msg.match(/#([0-9a-f]{64})/)[1];
  };
  assert.equal((await post("send-verification")).status, 200);
  const verification = { token: token("verify-email") };
  assert.equal((await post("verify-email", verification)).status, 200);
  assert.equal((await User.findById(user.id)).verified, true);
  assert.equal((await post("verify-email", verification)).status, 400);
  await Session.create({ user: user.id, token: "local-test" });
  assert.equal((await post("forgot-password")).status, 200);
  const reset = {
    token: token("reset-password"),
    password: "test-password-only",
  };
  assert.equal((await post("reset-password", reset)).status, 200);
  assert.equal(await Session.countDocuments({ user: user.id }), 0);
  assert.equal((await post("reset-password", reset)).status, 400);
  reject = true;
  const log = t.mock.method(console, "error", () => {});
  const failure = await post("forgot-password");
  const unknown = await post("forgot-password", {
    email: "unknown@example.invalid",
  });
  assert.equal(failure.status, unknown.status);
  assert.deepEqual(await failure.json(), await unknown.json());
  assert.equal((await User.findById(user.id)).resetHash, undefined);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(inbox.length, 2);
});
