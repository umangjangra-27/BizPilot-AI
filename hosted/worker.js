import { z } from "zod";
const title = z.string().trim().min(1).max(200);
const amount = z.number().positive().max(1e10).multipleOf(0.01);
const transaction = z.object({
  title,
  amount,
  date: z.iso.date(),
  status: z.enum(["Revenue", "Expense"]),
  body: z.string().max(4000).default(""),
});
const kind = z.enum([
  "Smart Research",
  "Business Planner",
  "Competitors",
  "Projects",
  "Tasks",
  "Documents",
  "Marketing Studio",
  "Decision Advisor",
  "Automation",
  "Meetings & Email",
  "Reports",
  "SWOT Analysis",
  "Business Model Canvas",
  "Finance",
]);
const record = z.object({
  kind,
  title,
  body: z.string().max(100000).optional(),
  date: z.iso.date().or(z.literal("")).optional(),
  priority: z.enum(["High", "Medium", "Low"]).optional(),
  project: z.uuid().or(z.literal("")).optional(),
  assignee: z.string().max(255).optional(),
  status: z.string().max(20).optional(),
  amount: amount.optional(),
});
const settings = z.object({
  name: title,
  business: title,
  budget: z.number().nonnegative().max(1e12).multipleOf(0.01),
});
function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
const error = (status, message) => json({ error: message }, status);
const bad = () => error(400, "Check your entry and try again.");
const missing = () => error(404, "Record unavailable.");
function fileBytes(raw, name) {
  const types = {
    "application/pdf": "pdf",
    "text/plain": "txt",
    "text/csv": "csv",
  };
  const ext = types[raw.mime];
  if (
    !ext ||
    !name.toLowerCase().endsWith("." + ext) ||
    /[\\/\x00-\x1f]/.test(name) ||
    typeof raw.file !== "string" ||
    raw.file.length > 6666668
  )
    return;
  let decoded;
  try {
    decoded = atob(raw.file);
  } catch {
    return;
  }
  if (!decoded.length || decoded.length > 5000000 || btoa(decoded) !== raw.file)
    return;
  const bytes = Uint8Array.from(decoded, (c) => c.charCodeAt(0));
  if (ext === "pdf") {
    if (!decoded.startsWith("%PDF-") || !decoded.slice(-1024).includes("%%EOF"))
      return;
  } else {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (!text.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) return;
    } catch {
      return;
    }
  }
  return bytes;
}
async function api(req, env, url) {
  const owner = req.headers.get("oai-authenticated-user-id");
  if (!owner) return error(401, "Please sign in.");
  if (req.headers.get("workspace") && req.headers.get("workspace") !== owner)
    return error(403, "Access denied.");
  const db = env.DB,
    bucket = env.BUCKET;
  const sql = (query, ...values) => db.prepare(query).bind(...values);
  const path = url.pathname.slice(5),
    method = req.method;
  if (method === "GET" && path === "state") {
    const account = await sql(
      "SELECT name,business,budget FROM profiles WHERE owner=?",
      owner,
    ).first();
    const email = req.headers.get("oai-authenticated-user-email") || "";
    let display = req.headers.get("oai-authenticated-user-full-name");
    if (
      display &&
      req.headers.get("oai-authenticated-user-full-name-encoding") ===
        "percent-encoded-utf-8"
    ) {
      try {
        display = decodeURIComponent(display);
      } catch {
        display = null;
      }
    }
    const profile = account ?? {
      name: display || email.split("@")[0] || "Founder",
      business: "My workspace",
      budget: 0,
    };
    const { results } = await sql(
      "SELECT id,data,updated FROM records WHERE owner=? ORDER BY updated DESC,rowid DESC",
      owner,
    ).all();
    return json({
      ...profile,
      me: owner,
      owner,
      verified: true,
      spaces: [{ _id: owner, business: profile.business }],
      team: [{ _id: owner, email, name: profile.name }],
      items: results.map((r) => ({
        ...JSON.parse(r.data),
        _id: r.id,
        updatedAt: r.updated,
      })),
      ai: false,
      mail: false,
      billing: false,
      usage: 0,
      pro: false,
    });
  }
  if (method === "GET" && path.startsWith("files/")) {
    const row = await sql(
      "SELECT object_key FROM records WHERE owner=? AND id=? AND kind='Documents'",
      owner,
      path.slice(6),
    ).first();
    if (!row?.object_key) return missing();
    const obj = await bucket.get(row.object_key);
    if (!obj) return missing();
    return new Response(obj.body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }
  if (!["POST", "DELETE"].includes(method)) return missing();
  if (req.headers.get("origin") !== url.origin)
    return error(403, "Invalid request origin.");
  if (method === "DELETE" && path.startsWith("items/")) {
    const id = path.slice(6);
    const row = await sql(
      "SELECT kind,object_key FROM records WHERE owner=? AND id=?",
      owner,
      id,
    ).first();
    if (!row) return missing();
    const statements = [
      sql("DELETE FROM records WHERE owner=? AND id=?", owner, id),
    ];
    if (row.kind === "Projects")
      statements.push(
        sql(
          "UPDATE records SET data=json_remove(data,'$.project') WHERE owner=? AND kind='Tasks' AND json_extract(data,'$.project')=?",
          owner,
          id,
        ),
      );
    const [deleted] = await db.batch(statements);
    if (!deleted.meta.changes) return missing();
    if (row.object_key) await bucket.delete(row.object_key);
    return json({ ok: true });
  }
  if (
    method !== "POST" ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return bad();
  if (Number(req.headers.get("content-length")) > 8000000)
    return error(413, "File too large.");
  let body;
  try {
    body = await req.json();
  } catch {
    return bad();
  }
  if (!body || typeof body !== "object") return bad();
  if (path === "settings") {
    const { name, business, budget } = settings.parse(body);
    await sql(
      "INSERT INTO profiles(owner,name,business,budget) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,business=excluded.business,budget=excluded.budget",
      owner,
      name,
      business,
      budget,
    ).run();
    return json({ ok: true });
  }
  const now = new Date().toISOString();
  const insert = (r, id = crypto.randomUUID(), key = null) =>
    sql(
      "INSERT INTO records(id,owner,kind,data,updated,object_key) VALUES(?,?,?,?,?,?)",
      id,
      owner,
      r.kind,
      JSON.stringify(r),
      now,
      key,
    );
  if (path === "import") {
    const rows = z.array(transaction).min(1).max(500).parse(body.rows);
    const latest = new Date(Date.now() + 14 * 3600000)
      .toISOString()
      .slice(0, 10);
    if (rows.some((t) => t.date > latest)) return bad();
    const writes = rows.map((t) =>
      sql(
        "INSERT INTO records(id,owner,kind,data,updated) SELECT ?,?,'Finance',?,? WHERE NOT EXISTS (SELECT 1 FROM records WHERE owner=? AND kind='Finance' AND json_extract(data,'$.title')=? AND json_extract(data,'$.amount')=? AND json_extract(data,'$.date')=? AND json_extract(data,'$.status')=? AND coalesce(json_extract(data,'$.body'),'')=?)",
        crypto.randomUUID(),
        owner,
        JSON.stringify({ kind: "Finance", ...t }),
        now,
        owner,
        t.title,
        t.amount,
        t.date,
        t.status,
        t.body,
      ),
    );
    const changes = await db.batch(writes);
    return json({
      added: changes.reduce((total, x) => total + x.meta.changes, 0),
    });
  }
  if (path !== "items" && path !== "batch")
    return error(503, "Service unavailable in this private workspace.");
  const batch = path === "batch",
    rows = batch
      ? z.array(record).min(1).max(30).parse(body.rows)
      : [record.parse(body)];
  for (const r of rows) {
    if (batch && r.kind !== "Tasks") return bad();
    if (r.kind === "Finance")
      transaction.extend({ body: z.string().max(100000).optional() }).parse(r);
    if (r.kind === "Tasks") {
      if (
        !["To do", "In progress", "Done"].includes(r.status) ||
        (r.assignee && r.assignee !== owner)
      )
        return bad();
      if (
        r.project &&
        !(await sql(
          "SELECT id FROM records WHERE id=? AND owner=? AND kind='Projects'",
          r.project,
          owner,
        ).first())
      )
        return bad();
    }
  }
  if (batch) {
    await db.batch(rows.map((r) => insert(r)));
    return json({ ok: true });
  }
  const row = rows[0];
  if (body._id) {
    const id = z.uuid().parse(body._id);
    if (body.file !== undefined) return bad();
    const original = await sql(
      "SELECT data FROM records WHERE owner=? AND id=? AND kind=?",
      owner,
      id,
      row.kind,
    ).first();
    if (!original) return missing();
    const mime = JSON.parse(original.data).mime;
    if (mime) row.mime = mime;
    const result = await sql(
      "UPDATE records SET data=?,updated=? WHERE owner=? AND id=?",
      JSON.stringify(row),
      now,
      owner,
      id,
    ).run();
    return result.meta.changes ? json({ _id: id }) : missing();
  }
  const id = crypto.randomUUID();
  let key = null;
  if (body.file !== undefined || body.mime !== undefined) {
    if (row.kind !== "Documents") return bad();
    const bytes = fileBytes(body, row.title);
    if (!bytes)
      return error(
        400,
        "Choose a valid PDF, CSV or UTF-8 text file up to 5 MB.",
      );
    key = "documents/" + id;
    await bucket.put(key, bytes);
    row.mime = body.mime;
  }
  try {
    await insert(row, id, key).run();
  } catch (e) {
    if (key) await bucket.delete(key);
    throw e;
  }
  return json({ _id: id });
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(req, env, url);
      } catch (e) {
        return e instanceof z.ZodError
          ? bad()
          : error(
              500,
              "The workspace could not complete this request. Please retry.",
            );
      }
    }
    if (!["GET", "HEAD"].includes(req.method)) return missing();
    const file =
      STATIC_FILES[url.pathname] ??
      (url.pathname.startsWith("/assets/")
        ? null
        : STATIC_FILES["/index.html"]);
    if (!file) return missing();
    const [type, data] = file;
    const headers = {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": url.pathname.startsWith("/assets/")
        ? "private,max-age=31536000,immutable"
        : "no-cache",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'",
    };
    return new Response(
      req.method === "HEAD"
        ? null
        : type === "font/woff2"
          ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
          : data,
      { headers },
    );
  },
};
