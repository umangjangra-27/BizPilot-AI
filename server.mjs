import { accountRoutes, mailReady } from "./accounts.mjs";
import express from "express";
import compression from "compression";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import cookies from "cookie-parser";
import bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import Stripe from "stripe";
import { connect, User, Session, Item } from "./db.mjs";
import { generate, instructions } from "./ai.mjs";
const env = process.env,
  dev = process.argv.includes("--dev"),
  vercel = env.VERCEL === "1",
  prod = vercel || env.NODE_ENV === "production";
const app = express(),
  api = express.Router();
// Only the Vercel deployment runs behind its managed ingress.
if (vercel) app.set("trust proxy", 1);
function connectedSettings() {
  try {
    const auth = new URL(env.SUPABASE_URL);
    const service = vercel ? null : new URL(env.FASTAPI_ORIGIN);
    const key = env.SUPABASE_PUBLISHABLE_KEY;
    const safe = (url) =>
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === "/";
    if (
      !safe(auth) ||
      (service && !safe(service)) ||
      auth.protocol !== "https:" ||
      !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key) ||
      (service &&
        !(
          service.protocol === "https:" ||
          (!prod &&
            service.protocol === "http:" &&
            ["127.0.0.1", "localhost"].includes(service.hostname))
        ))
    )
      return null;
    return { auth: auth.origin, api: (service?.origin || "") + "/api/v1", key };
  } catch {
    return null;
  }
}
const connected = connectedSettings();
const stripe =
  env.STRIPE_SECRET_KEY &&
  env.STRIPE_PRICE_ID &&
  env.STRIPE_WEBHOOK_SECRET &&
  env.APP_URL
    ? new Stripe(env.STRIPE_SECRET_KEY)
    : null;
const reject = (res, error, status = 400) => res.status(status).json({ error });
const digest = (s) =>
  createHash("sha256")
    .update(s || "")
    .digest("hex");
const name = z.string().trim().min(1).max(200);
const password = z
  .string()
  .min(10)
  .refine((x) => Buffer.byteLength(x) <= 72);
const email = z.email().max(250).toLowerCase();
const id = z.string().regex(/^[a-f0-9]{24}$/);
const item = z
  .object({
    kind: z.enum([
      ...Object.keys(instructions),
      "Projects",
      "Finance",
      "Reports",
      "Log",
    ]),
    title: name,
    body: z.string().max(100000).optional(),
    date: z.iso.date().or(z.literal("")).optional(),
    amount: z.number().positive().max(1e10).multipleOf(0.01).optional(),
    status: z
      .enum([
        "Revenue",
        "Expense",
        "To do",
        "In progress",
        "Done",
        "Failed",
        "Completed",
      ])
      .optional(),
    priority: z.enum(["High", "Medium", "Low"]).optional(),
    project: z.string().max(200).optional(),
    assignee: z.string().max(200).optional(),
    file: z.base64().max(7000000).optional(),
    mime: z.enum(["application/pdf", "text/plain", "text/csv"]).optional(),
  })
  .refine(
    (x) =>
      x.kind !== "Finance" ||
      (x.amount && x.date && ["Revenue", "Expense"].includes(x.status)),
  )
  .refine(
    (x) =>
      x.kind !== "Tasks" || ["To do", "In progress", "Done"].includes(x.status),
  )
  .refine((x) => !x.file || (x.kind === "Documents" && x.mime));
if (!dev)
  app.use(
    helmet({
      strictTransportSecurity: prod ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          "upgrade-insecure-requests": prod ? [] : null,
          "connect-src": [
            "'self'",
            ...(connected
              ? [
                  connected.auth,
                  ...(vercel ? [] : [new URL(connected.api).origin]),
                ]
              : []),
          ],
        },
      },
    }),
  );
// Reuse the connection on warm invocations. Never start the local test database here.
let pendingConnection;
if (vercel) {
  app.use(["/api", "/webhook"], async (req, res, next) => {
    if (req.method === "GET" && req.path === "/connected/config") return next();
    res.set("Cache-Control", "no-store");
    if (!env.MONGODB_URI)
      return reject(
        res,
        "Account storage is not configured. Explore the demo instead.",
        503,
      );
    try {
      pendingConnection ??= connect();
      await pendingConnection;
      next();
    } catch {
      pendingConnection = undefined;
      return reject(res, "Account storage is temporarily unavailable.", 503);
    }
  });
}
app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    if (!stripe) return res.sendStatus(404);
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"],
        env.STRIPE_WEBHOOK_SECRET,
      );
    } catch {
      return res.sendStatus(400);
    }
    if (event.type.startsWith("customer.subscription.")) {
      const customer = event.data.object.customer;
      const list = await stripe.subscriptions.list({ customer });
      await User.updateOne(
        { customer },
        {
          pro: list.data.some(
            (s) =>
              ["active", "trialing"].includes(s.status) &&
              s.items.data.some((i) => i.price.id === env.STRIPE_PRICE_ID),
          ),
        },
      );
    }
    res.sendStatus(200);
  },
);
app.use("/api", api);
api.use(
  rateLimit({ windowMs: 60000, limit: 240 }),
  cookies(),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST" && !req.is("application/json"))
      return reject(res, "JSON required", 415);
    next();
  },
  express.json({ limit: "8mb" }),
);
api.get("/connected/config", (_, res) =>
  res.json(connected || { configured: false }),
);
accountRoutes(api, password, email);
api.post(
  ["/signup", "/login"],
  rateLimit({ windowMs: 60000, limit: 15 }),
  async (req, res) => {
    const input = z
      .object({
        email,
        password,
        ...(req.path === "/signup" ? { name, business: name } : {}),
      })
      .parse(req.body);
    let user;
    if (req.path === "/signup")
      user = await User.create({
        ...input,
        password: await bcrypt.hash(input.password, 12),
      });
    else {
      user = await User.findOne({ email: input.email });
      if (!user || !(await bcrypt.compare(input.password, user.password)))
        return reject(res, "Email or password incorrect", 401);
    }
    const token = randomBytes(32).toString("hex"),
      expires = new Date(Date.now() + 604800000);
    await Session.create({ token: digest(token), expires, user: user.id });
    res
      .cookie("sid", token, {
        httpOnly: true,
        sameSite: "lax",
        secure: prod,
        expires,
      })
      .json({ ok: true });
  },
);
api.use(async (req, res, next) => {
  const session = await Session.findOne({
    token: digest(req.cookies.sid),
    expires: { $gt: new Date() },
  });
  const me = session && (await User.findById(session.user));
  if (!me) return reject(res, "Please sign in", 401);
  req.me = me;
  const workspace = req.get("workspace");
  req.owner =
    !workspace || workspace === me.id
      ? me
      : await User.findOne({ _id: id.parse(workspace), members: me.id });
  if (!req.owner) return reject(res, "Access denied", 403);
  next();
});
api.post("/logout", async (req, res) => {
  await Session.deleteOne({ token: digest(req.cookies.sid) });
  res.clearCookie("sid").json({ ok: true });
});
api.get("/state", async ({ me, owner }, res) => {
  const spaces = await User.find({
    $or: [{ _id: me.id }, { members: me.id }],
  }).select("business");
  const team = await User.find({
    _id: { $in: [owner.id, ...owner.members] },
  }).select("name email");
  const items = await Item.find({ owner: owner.id })
    .select("-file -owner")
    .sort("-updatedAt")
    .lean();
  // Older records may point to a removed project or member. Keep them editable.
  const projects = new Set(
    items
      .filter((row) => row.kind === "Projects")
      .map((row) => String(row._id)),
  );
  const members = new Set(team.map((member) => member.id));
  for (const row of items) {
    if (row.kind !== "Tasks") continue;
    if (row.project && !projects.has(row.project)) row.project = "";
    if (row.assignee && !members.has(row.assignee)) row.assignee = "";
  }
  res.json({
    me: me.id,
    mail: mailReady,
    verified: !!me.verified,
    name: me.name,
    owner: owner.id,
    business: owner.business,
    budget: owner.budget,
    spaces,
    team,
    pro: !!owner.pro,
    usage: owner.usage,
    ai: !!env.GEMINI_API_KEY,
    billing: !!stripe,
    items,
  });
});
api.post("/settings", async ({ me, owner, body }, res) => {
  if (me.id !== owner.id) return reject(res, "Owner only", 403);
  const update = z
    .object({
      business: name,
      name,
      budget: z.number().nonnegative().max(1e12).multipleOf(0.01),
    })
    .parse(body);
  await me.updateOne(update);
  res.json({ ok: true });
});
api.post("/password", async ({ me, body }, res) => {
  if (!(await bcrypt.compare(password.parse(body.current), me.password)))
    return reject(res, "Incorrect password");
  await me.updateOne({
    resetHash: null,
    resetExpiry: null,
    password: await bcrypt.hash(password.parse(body.next), 12),
  });
  await Session.deleteMany({ user: me.id });
  res.clearCookie("sid").json({ ok: true });
});
api.post("/team", async ({ owner, me, body }, res) => {
  if (me.id !== owner.id) return reject(res, "Owner only", 403);
  const member = await User.findOne({ email: email.parse(body.email) });
  if (!member || member.id === me.id)
    return reject(res, "Choose another registered account");
  const updated = await owner.updateOne({
    [body.remove ? "$pull" : "$addToSet"]: { members: member.id },
  });
  if (!updated.modifiedCount)
    return reject(
      res,
      body.remove ? "Member already removed" : "Already a workspace member",
      409,
    );
  if (body.remove)
    await Item.updateMany(
      { owner: owner.id, kind: "Tasks", assignee: member.id },
      { $unset: { assignee: 1 } },
    );
  res.json({ ok: true });
});
api.post("/import", async ({ owner, body }, res) => {
  const latest = new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10);
  const rows = z
    .array(
      z.object({
        title: name,
        date: z.iso.date().refine((date) => date <= latest),
        amount: z.number().positive().max(1e10).multipleOf(0.01),
        status: z.enum(["Revenue", "Expense"]),
        body: z.string().max(4000).default(""),
      }),
    )
    .min(1)
    .max(500)
    .parse(body.rows);
  // Match the full transaction within the active workspace, including manual entries.
  const result = await Item.bulkWrite(
    rows.map((row) => {
      const data = { ...row, kind: "Finance", owner: owner.id };
      return {
        updateOne: {
          filter: row.body ? data : { ...data, body: { $in: ["", null] } },
          update: {
            $setOnInsert: {
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          },
          upsert: true,
          timestamps: false,
        },
      };
    }),
  );
  res.json({ added: result.upsertedCount });
});
async function validTaskLinks(owner, rows) {
  const members = new Set([owner.id, ...owner.members]);
  const projects = new Set();
  for (const row of rows) {
    if (row.kind !== "Tasks") continue;
    if (row.assignee && !members.has(row.assignee)) return false;
    if (row.project) projects.add(id.parse(row.project));
  }
  if (!projects.size) return true;
  const count = await Item.countDocuments({
    owner: owner.id,
    kind: "Projects",
    _id: { $in: [...projects] },
  });
  return count === projects.size;
}
api.post("/batch", async ({ owner, body }, res) => {
  const rows = z
    .array(item.refine((x) => x.kind === "Tasks" && !!x.status && !x.file))
    .min(1)
    .max(30)
    .parse(body.rows);
  if (!(await validTaskLinks(owner, rows)))
    return reject(res, "Choose projects and members from this workspace");
  await Item.insertMany(rows.map((x) => ({ ...x, owner: owner.id })));
  res.json({ ok: true });
});
api.post("/items", async ({ owner, body }, res) => {
  const data = item.parse(body);
  if (data.kind === "Log") return reject(res, "Run history is read only", 403);
  if (!(await validTaskLinks(owner, [data])))
    return reject(res, "Choose a project and member from this workspace");
  if (data.file !== undefined) {
    if (body._id || !data.file || !data.mime || data.kind !== "Documents")
      return reject(res, "Choose a new document to upload");
    const ext = {
      "text/plain": "txt",
      "text/csv": "csv",
      "application/pdf": "pdf",
    }[data.mime];
    const bytes = Buffer.from(data.file, "base64");
    if (
      !bytes.length ||
      bytes.length > 5000000 ||
      bytes.toString("base64") !== data.file ||
      /[\\/\u0000-\u001f]/.test(data.title) ||
      !data.title.toLowerCase().endsWith("." + ext)
    )
      return reject(res, "Invalid document name, type or size");
    if (ext === "pdf") {
      if (
        !bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
        !bytes.subarray(-1024).includes("%%EOF")
      )
        return reject(res, "Invalid PDF");
    } else {
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (
          !text.trim() ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)
        )
          return reject(res, "Invalid document text");
      } catch {
        return reject(res, "Use UTF-8 text");
      }
    }
  } else if (data.mime) {
    if (!body._id) return reject(res, "Missing document");
    delete data.mime;
  }
  const saved = body._id
    ? await Item.findOneAndUpdate(
        { _id: id.parse(body._id), owner: owner.id, kind: data.kind },
        data,
        { returnDocument: "after" },
      )
    : await Item.create({ ...data, owner: owner.id });
  if (!saved) return reject(res, "Record unavailable", 404);
  res.json({ _id: saved.id });
});
api.delete("/items/:id", async ({ owner, params }, res) => {
  const removed = await Item.findOneAndDelete({
    _id: id.parse(params.id),
    owner: owner.id,
    kind: { $ne: "Log" },
  }).select("kind");
  if (!removed) return reject(res, "Record unavailable", 404);
  if (removed.kind === "Projects")
    await Item.updateMany(
      { owner: owner.id, kind: "Tasks", project: removed.id },
      { $unset: { project: 1 } },
    );
  res.json({ ok: true });
});
api.get("/files/:id", async ({ owner, params }, res) => {
  const doc = await Item.findOne({ _id: id.parse(params.id), owner: owner.id });
  if (!doc?.file) return res.sendStatus(404);
  res
    .set("X-Content-Type-Options", "nosniff")
    .attachment("document")
    .type("application/octet-stream")
    .send(Buffer.from(doc.file, "base64"));
});
api.post(
  "/generate",
  rateLimit({ windowMs: 60000, limit: 12 }),
  async ({ owner, body, me }, res) => {
    if (!env.GEMINI_API_KEY)
      return reject(res, "Gemini is not configured", 503);
    const { kind, prompt, files, thread, stream, regenerate } = z
      .object({
        kind: z.enum(Object.keys(instructions)),
        prompt: z.string().trim().min(1).max(60000),
        files: z.array(id).max(2).default([]),
        thread: id.optional(),
        stream: z.boolean().optional(),
        regenerate: z.boolean().optional(),
      })
      .parse(body);
    const scope = { owner: owner.id };
    const docs = await Item.find({
      ...scope,
      _id: { $in: files },
      kind: "Documents",
      file: { $exists: true },
    });
    if (docs.length !== files.length || (kind === "Documents" && !docs.length))
      return reject(res, "Choose uploaded files");
    const chat =
      thread &&
      (await Item.findOne({ ...scope, _id: thread, kind: "AI Assistant" }));
    if (thread && (!chat || kind !== "AI Assistant"))
      return reject(res, "Conversation unavailable");
    if (stream && kind !== "AI Assistant")
      return reject(res, "Only chat supports streaming");
    if (
      regenerate &&
      (!chat?.turns?.length || chat.turns.at(-1).prompt !== prompt)
    )
      return reject(res, "Refresh this conversation before retrying");
    const prior = chat?.turns || [];
    const last = prior.at(-1);
    const prefix = regenerate
      ? chat.body.slice(
          0,
          -(
            "\n\n**You**\n\n" +
            last.prompt +
            "\n\n**BizPilot**\n\n" +
            last.answer
          ).length,
        )
      : chat?.body || "";
    const context = await Item.find({
      ...scope,
      kind: { $in: ["Finance", "Projects", "Tasks"] },
    })
      .sort("-updatedAt")
      .limit(100)
      .select("kind title date amount status priority project");
    const log = (status) =>
      Item.create({
        ...scope,
        kind: "Log",
        title: prompt.slice(0, 180),
        body: prompt,
        status,
      });
    const controller = new AbortController();
    const send = (payload) => res.write(JSON.stringify(payload) + "\n");
    if (stream) {
      res.type("application/x-ndjson");
      res.set("X-Accel-Buffering", "no");
      res.on("close", () => controller.abort());
    }
    try {
      const output = await generate(
        kind,
        prefix.slice(-30000) + "\n" + prompt,
        owner.business,
        context,
        docs,
        stream ? { send, signal: controller.signal } : undefined,
      );
      if (controller.signal.aborted) return;
      if (kind === "AI Assistant") {
        output.turns = [
          ...(regenerate ? prior.slice(0, -1) : prior),
          { prompt, answer: output.body, files },
        ];
        output.body =
          prefix +
          "\n\n**You**\n\n" +
          prompt +
          "\n\n**BizPilot**\n\n" +
          output.body;
      }
      const saved = chat
        ? await Item.findOneAndUpdate(
            { ...scope, _id: chat.id, updatedAt: chat.updatedAt },
            output,
            {
              returnDocument: "after",
            },
          )
        : await Item.create({
            ...scope,
            ...output,
            kind: kind === "Tasks" ? "Reports" : kind,
            title: kind === "Tasks" ? "Suggested tasks" : prompt.slice(0, 90),
          });
      if (!saved) throw Error("Conversation changed");
      await owner.updateOne({ $inc: { usage: 1 } });
      if (kind === "Automation") await log("Completed");
      if (stream) {
        send({ _id: saved.id });
        return res.end();
      }
      res.json({ _id: saved.id });
    } catch (error) {
      if (kind === "Automation") await log("Failed");
      if (stream) {
        if (!res.destroyed) {
          send({
            error:
              "Chat failed. Check your Gemini connection or refresh the conversation.",
          });
          res.end();
        }
        return;
      }
      res.status(502).json({
        error:
          error.message === "Insufficient sources"
            ? "Search returned insufficient evidence. Try a broader query."
            : "Generation failed. Check the Gemini model, quota and key, then retry.",
      });
    }
  },
);
api.post("/billing", async ({ me, owner }, res) => {
  if (!stripe || me.id !== owner.id) return reject(res, "Billing unavailable");
  const url = env.APP_URL + "/app/billing";
  if (!me.customer) {
    const customer = await stripe.customers.create(
      { email: me.email },
      { idempotencyKey: me.id },
    );
    me.customer = customer.id;
    await me.save();
  }
  const session = me.pro
    ? await stripe.billingPortal.sessions.create({
        customer: me.customer,
        return_url: url,
      })
    : await stripe.checkout.sessions.create({
        customer: me.customer,
        mode: "subscription",
        line_items: [{ price: env.STRIPE_PRICE_ID, quantity: 1 }],
        success_url: url,
        cancel_url: url,
      });
  res.json({ url: session.url });
});
api.use((req, res) => res.sendStatus(404));
app.use((err, req, res, next) =>
  reject(
    res,
    err.code === 11000
      ? "Email already registered"
      : err instanceof z.ZodError
        ? "Check the form fields and size limits"
        : "Request failed",
    err instanceof z.ZodError ||
      err.code === 11000 ||
      err.type === "entity.parse.failed"
      ? 400
      : err.type === "entity.too.large"
        ? 413
        : 500,
  ),
);
if (dev) {
  const { createServer } = await import("vite");
  app.use(
    (
      await createServer({
        server: {
          middlewareMode: true,
          watch: { ignored: ["**/.mongo/**", "**/.data/**", "**/database/**"] },
          fs: {
            deny: [
              ".env",
              ".env.*",
              "**/.git/**",
              "**/.mongo/**",
              "**/.data/**",
              "**/database/**",
              "**/*.{crt,pem}",
            ],
          },
        },
        appType: "spa",
      })
    ).middlewares,
  );
} else {
  // Only compress immutable public assets. Account and streaming responses stay untouched.
  app.use(
    "/assets",
    compression(),
    express.static("dist/assets", {
      immutable: true,
      maxAge: "1y",
      fallthrough: false,
    }),
  );
  app.use(express.static("dist"));
  app.get(/^(?!\/api\/).*/, (req, res) =>
    res.sendFile("index.html", { root: "dist" }),
  );
}
export { app };
if (!vercel && process.argv[1] && import.meta.main) {
  const close = await connect();
  const server = app.listen(
    Number(env.PORT || 3000),
    prod ? "0.0.0.0" : "127.0.0.1",
    () => console.log("BizPilot ready on port", server.address().port),
  );
  process.once("SIGINT", async () => {
    server.close();
    await close();
    process.exit();
  });
}
