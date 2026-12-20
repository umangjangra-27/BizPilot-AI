import { mailConfig, sendAccountMail } from "./mail.mjs";
import { randomBytes, createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User, Session } from "./db.mjs";
const mail = mailConfig();
export const mailReady = Boolean(mail);
const hash = (value) => createHash("sha256").update(value).digest("hex");
export function accountRoutes(api, password, email) {
  const limiter = rateLimit({ windowMs: 600000, limit: 10 });
  api.post(
    ["/forgot-password", "/send-verification"],
    limiter,
    async (req, res) => {
      if (!mailReady)
        return res.status(503).json({
          error:
            "Email delivery is not configured. Contact your workspace administrator.",
        });
      const user = await User.findOne({ email: email.parse(req.body.email) });
      const reset = req.path === "/forgot-password";
      if (user && (reset || !user.verified)) {
        const code = randomBytes(32).toString("hex"),
          purpose = reset ? "reset" : "verify";
        await user.updateOne({
          [purpose + "Hash"]: hash(code),
          [purpose + "Expiry"]: new Date(Date.now() + 1800000),
        });
        try {
          await sendAccountMail(mail, user.email, reset, code);
        } catch {
          // Keep account existence private. A newer token may already be in flight.
          await User.updateOne(
            { _id: user._id, [purpose + "Hash"]: hash(code) },
            { $unset: { [purpose + "Hash"]: 1, [purpose + "Expiry"]: 1 } },
          );
          console.error(
            "Account email delivery failed. Check SMTP configuration.",
          );
        }
      }
      res.json({ ok: true });
    },
  );
  api.post(["/reset-password", "/verify-email"], limiter, async (req, res) => {
    const reset = req.path === "/reset-password",
      purpose = reset ? "reset" : "verify";
    const token = hash(
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(req.body.token),
    );
    const update = reset
      ? { password: await bcrypt.hash(password.parse(req.body.password), 12) }
      : { verified: true };
    const user = await User.findOneAndUpdate(
      { [purpose + "Hash"]: token, [purpose + "Expiry"]: { $gt: new Date() } },
      {
        $set: update,
        $unset: { [purpose + "Hash"]: 1, [purpose + "Expiry"]: 1 },
      },
    );
    if (!user)
      return res.status(400).json({
        error: "Link expired or already used. Request another email.",
      });
    if (reset) await Session.deleteMany({ user: user.id });
    res.json({ ok: true });
  });
}
