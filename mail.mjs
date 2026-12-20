import nodemailer from "nodemailer";
import { z } from "zod";

const local = (host) => ["localhost", "127.0.0.1", "[::1]"].includes(host);

export function mailConfig(env = process.env) {
  try {
    const smtp = new URL(env.SMTP_URL);
    const site = new URL(env.APP_URL);
    const from = env.MAIL_FROM?.trim();
    const address = from?.match(/^[^<>]*<([^<>]+)>$/)?.[1] ?? from;
    const dev = env.NODE_ENV !== "production";
    if (
      !z.email().safeParse(address).success ||
      /[\r\n]/.test(from) ||
      !["smtps:", "smtp:"].includes(smtp.protocol) ||
      !smtp.hostname ||
      smtp.hash ||
      smtp.search ||
      smtp.pathname.length > 1 ||
      site.username ||
      site.password ||
      site.search ||
      site.hash ||
      site.pathname !== "/" ||
      !(
        site.protocol === "https:" ||
        (dev && site.protocol === "http:" && local(site.hostname))
      )
    )
      return null;
    const secure = smtp.protocol === "smtps:";
    const options = {
      host: smtp.hostname.replace(/^\[|\]$/g, ""),
      port: Number(smtp.port || (secure ? 465 : 587)),
      secure,
      requireTLS: !secure && !(dev && local(smtp.hostname)),
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      disableFileAccess: true,
      disableUrlAccess: true,
    };
    if (smtp.username || smtp.password) {
      if (!smtp.username || !smtp.password) return null;
      options.auth = {
        user: decodeURIComponent(smtp.username),
        pass: decodeURIComponent(smtp.password),
      };
    }
    return { from, origin: site.origin, options };
  } catch {
    return null;
  }
}

export async function verifyMail(config) {
  if (!config) throw Error("Missing or invalid mail settings");
  const transport = nodemailer.createTransport(config.options);
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}

export async function sendAccountMail(config, recipient, reset, token) {
  const path = reset ? "/reset-password" : "/verify-email";
  const link = new URL(path, config.origin);
  link.hash = token;
  const action = reset ? "Reset your password" : "Verify your email";
  const transport = nodemailer.createTransport(config.options);
  try {
    await transport.sendMail({
      from: config.from,
      to: recipient,
      subject: "BizPilot AI · " + action,
      text:
        action +
        " using this link within 30 minutes.\n" +
        link +
        "\nIgnore this email if you did not request it.",
    });
  } finally {
    transport.close?.();
  }
}

if (import.meta.main) {
  const config = mailConfig();
  if (!config) {
    console.error(
      "Check SMTP_URL, MAIL_FROM and APP_URL. No connection attempted.",
    );
    process.exitCode = 1;
  } else {
    try {
      await verifyMail(config);
      console.log("SMTP connection verified. No message was sent.");
    } catch {
      console.error(
        "SMTP verification failed. Check the host, port, TLS and authentication.",
      );
      process.exitCode = 1;
    }
  }
}
