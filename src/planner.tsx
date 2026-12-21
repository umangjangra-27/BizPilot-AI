import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  History,
  LayoutGrid,
  Link2,
  Map,
  Plus,
  Scan,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  type WorkspaceV1,
  type createV1Client,
  type RequestOptions,
  type PageV1,
} from "./api/v1";
import { Button } from "./ui/button";
import "./planner.css";

type Api = ReturnType<typeof createV1Client>;
type Catalog = {
  sections: string[];
  quadrants: string[];
  blocks: Record<string, string>;
  horizons: Record<string, string>;
  local_ai: boolean;
};
type Named = { id: string; name: string };
type Item = {
  id: string;
  body: string;
  reasoning?: string;
  quadrant?: string;
  block?: string;
  horizon?: string;
  due?: string;
  done?: boolean;
};
type Section = { title: string; body: string };
type Version = { revision: number; created_at: string };
type Summary = Version & { title: string; id: string; status: string };
type Boards = "canvas" | "swot" | "milestones" | "goals";
type Plan = Summary &
  Record<Boards, Item[]> & {
    sections: Section[];
    intake: Record<string, string>;
  };
type Preview = { sections: Section[]; swot: Item[] };
const fields = {
  name: "Business name",
  idea: "Idea description",
  industry: "Industry",
  category: "Business category",
  customers: "Target customers",
  geography: "Geographic market",
  stage: "Business stage",
  revenue: "Revenue model",
  budget: "Budget range (optional)",
  goals: "Business goals",
};
const states: Record<string, string> = {
  draft: "Draft",
  active: "In progress",
  finalized: "Finalized",
};
const tabs = [
  "Intake",
  "Plan",
  "SWOT",
  "Canvas",
  "Roadmap",
  "History",
] as const;
const icons = [ClipboardList, FileText, Scan, LayoutGrid, Map, History];
type Tab = (typeof tabs)[number];
const root = "/business-plans";
const date = (d: string) =>
  new Date(d).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const msg = (err: unknown) =>
  err instanceof Error ? err.message : "Please retry";
function ordered(doc: Plan, catalog: Catalog) {
  const existing = [...doc.sections];
  const result = catalog.sections.map((title) => {
    const at = existing.findIndex((s) => s.title === title);
    return at < 0 ? { title, body: "" } : existing.splice(at, 1)[0];
  });
  return [...result, ...existing];
}
function view(doc: Plan, catalog: Catalog) {
  return { ...doc, sections: ordered(doc, catalog) };
}
function serialize(p: Plan) {
  const { title, status, intake, swot, canvas, goals, milestones } = p;
  return {
    title,
    status,
    intake,
    sections: p.sections.filter((s) => s.body.trim()),
    swot,
    canvas,
    goals,
    milestones,
  };
}
export default function Planner({
  api,
  space,
  protect,
}: {
  api: Api;
  space: WorkspaceV1;
  protect: (active: boolean) => void;
}) {
  const write = space.role !== "viewer",
    reduce = useReducedMotion();
  const [catalog, configure] = useState<Catalog>(),
    [plans, library] = useState<Summary[]>([]),
    [companies, businesses] = useState<Named[]>([]),
    [projects, projectList] = useState<{ id: string; title: string }[]>([]);
  const [doc, setDoc] = useState<Plan>(),
    [creating, create] = useState(false),
    [tab, select] = useState<Tab>("Intake"),
    [index, section] = useState(0);
  const [busy, progress] = useState("Opening plan library…"),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [saveState, status] = useState("Saved");
  const [preview, suggest] = useState<Preview>(),
    [versions, historyList] = useState<Version[]>([]),
    [prior, compare] = useState<{ number: number; content: Plan }>(),
    [action, setAction] = useState<string>();
  const latest = useRef<Plan | undefined>(undefined),
    base = useRef<Plan | undefined>(undefined),
    dirty = useRef(false),
    timer = useRef<number | undefined>(undefined),
    flight = useRef<Promise<boolean> | null>(null);
  const route = (id: string) => root + "/" + id;
  const call = <T,>(path: string, opts: RequestOptions = {}) =>
    api.request<T>(path, { ...opts, workspace: space.id });
  async function pages<T>(path: string) {
    const result: T[] = [];
    for (;;) {
      const r = await call<PageV1<T>>(
        path + "?limit=100&offset=" + result.length,
      );
      result.push(...r.items);
      if (!r.has_more || !r.items.length) return result;
    }
  }
  function url(id?: string) {
    window.history.replaceState(
      null,
      "",
      id ? "#planner/" + space.id + "/" + id : "#planner",
    );
  }
  function install(row: Plan, config: Catalog) {
    const next = view(row, config);
    base.current = latest.current = next;
    setDoc(next);
    status("Saved");
    dirty.current = false;
    protect(false);
    create(false);
    section(0);
    select("Intake");
    suggest(undefined);
    compare(undefined);
    setAction(undefined);
    url(row.id);
    library((items) => [row, ...items.filter((x) => x.id !== row.id)]);
  }
  async function load() {
    const [config, all, biz, pr] = await Promise.all([
      call<Catalog>(root + "/catalog"),
      pages<Summary>(root + "/library"),
      pages<Named>("/business-profiles"),
      pages<{ id: string; title: string }>("/projects"),
    ]);
    configure(config);
    library(all);
    businesses(biz);
    projectList(pr);
    const [, wid, id] = location.hash.split("/");
    if (wid === space.id && id && /^[a-f0-9-]{36}$/.test(id))
      install(await call<Plan>(route(id) + "/strategy"), config);
    else if (id)
      throw Error("This plan link requires access to its workspace.");
    else if (!all.length) create(write);
  }
  useEffect(() => {
    void run(load, "Opening plan library…");
    function warn(e: BeforeUnloadEvent) {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.clearTimeout(timer.current);
      protect(false);
    };
  }, []);
  function edit(changes: Partial<Plan>) {
    if (!write || !latest.current) return;
    latest.current = { ...latest.current, ...changes };
    setDoc(latest.current);
    dirty.current = true;
    protect(true);
    status("Unsaved changes");
    fail("");
    tell("");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 850);
  }
  async function saveQueue() {
    while (dirty.current && latest.current && base.current) {
      const local = latest.current,
        previous = base.current;
      if (
        !local.title.trim() ||
        [
          ...local.canvas,
          ...local.swot,
          ...local.goals,
          ...local.milestones,
        ].some((i) => !i.body.trim()) ||
        local.milestones.some((i) => !i.due)
      ) {
        status("Needs attention");
        fail(
          "Fill in the title, entries and milestone dates, or remove empty entries.",
        );
        return false;
      }
      const before = serialize(previous),
        now = serialize(local);
      const patch = Object.fromEntries(
        Object.entries(now).filter(
          ([k, value]) =>
            JSON.stringify(before[k as keyof typeof before]) !==
            JSON.stringify(value),
        ),
      );
      status("Saving…");
      try {
        const result = Object.keys(patch).length
          ? await call<Plan>(route(local.id) + "/strategy", {
              method: "PATCH",
              body: { ...patch, revision: previous.revision },
            })
          : previous;
        base.current = view(result, catalog!);
        library((items) =>
          items.map((item) => (item.id === result.id ? result : item)),
        );
        if (latest.current === local) {
          latest.current = { ...local, revision: result.revision };
          setDoc(latest.current);
          dirty.current = false;
          status("Saved");
          protect(false);
          fail("");
        }
      } catch (e) {
        status("Save failed");
        fail(msg(e));
        return false;
      }
    }
    return true;
  }
  function flush(): Promise<boolean> {
    clearTimeout(timer.current);
    if (!flight.current)
      flight.current = saveQueue().finally(() => {
        flight.current = null;
      });
    return flight.current;
  }
  async function run(fn: () => Promise<void>, label = "Loading…") {
    progress(label);
    fail("");
    tell("");
    try {
      if (await flush()) await fn();
    } catch (e) {
      fail(msg(e));
    } finally {
      progress("");
    }
  }
  async function generate(kind: "plan" | "section" | "swot") {
    const current = base.current!;
    if (!current.intake.idea) {
      select("Intake");
      throw Error(
        "What will your business offer? Add an idea description first.",
      );
    }
    const result: Preview = { sections: [], swot: [] };
    for (let i = 0; i < (kind === "plan" ? 3 : 1); i++) {
      if (kind === "plan")
        progress(
          "Drafting sections " + (i * 5 + 1) + "–" + (i * 5 + 5) + " of 15…",
        );
      const part = await call<Preview>(route(current.id) + "/generate", {
        body: {
          revision: current.revision,
          kind,
          ...(kind === "plan"
            ? { batch: i }
            : kind === "section"
              ? { section: current.sections[index].title }
              : {}),
        },
      });
      result.sections.push(...part.sections);
      result.swot.push(...part.swot);
    }
    suggest(result);
  }
  function accept() {
    if (!doc || !preview) return;
    if (preview.swot.length) {
      edit({ swot: [...doc.swot, ...preview.swot] });
      select("SWOT");
    } else {
      const single = preview.sections.length === 1;
      edit({
        sections: doc.sections.map((s, i) =>
          single
            ? i === index
              ? preview.sections[0]
              : s
            : i < 15
              ? preview.sections[i]
              : s,
        ),
      });
      select("Plan");
      if (!single) section(0);
    }
    suggest(undefined);
    void flush();
  }
  function update(board: Boards, items: Item[]) {
    edit({ [board]: items });
  }
  async function download(fmt: string) {
    const blob = await call<Blob>(route(doc!.id) + "/export?format=" + fmt);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "business-plan-v" + base.current!.revision + "." + fmt;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const ai = (kind: "plan" | "section" | "swot", label: string) =>
    write &&
    catalog?.local_ai && (
      <Button
        onClick={() => void run(() => generate(kind), "Preparing suggestions…")}
      >
        <Sparkles />
        {label}
      </Button>
    );
  const saved = saveState === "Saved";
  const draftSection = doc?.sections[index];
  const done =
    doc?.sections.slice(0, 15).filter((s) => s.body.trim()).length || 0;
  function board(area: Boards, key: string, label: string) {
    if (!doc) return null;
    const prop =
      area === "swot"
        ? "quadrant"
        : area === "canvas"
          ? "block"
          : area === "goals"
            ? "horizon"
            : "due";
    const rows = doc[area];
    const subset =
      area === "milestones"
        ? [...rows].sort((a, b) => a.due!.localeCompare(b.due!))
        : rows.filter((i) => i[prop] === key);
    const swap = (i: number, delta: number) => {
      const next = [...rows],
        a = rows.indexOf(subset[i]),
        b = rows.indexOf(subset[i + delta]);
      [next[a], next[b]] = [next[b], next[a]];
      update(area, next);
    };
    return (
      <section key={key} className={"bp-panel bp-group bp-" + key}>
        <div className="bp-row">
          <h3>{label}</h3>
          <small>{subset.length}</small>
        </div>
        {!subset.length && <p className="bp-muted">No entries yet.</p>}
        {subset.map((item, i) => {
          const change = (patch: Partial<Item>) =>
            update(
              area,
              rows.map((v) => (v.id === item.id ? { ...v, ...patch } : v)),
            );
          return (
            <div
              key={item.id}
              className={"bp-entry " + (item.done ? "bp-complete" : "")}
            >
              {area === "milestones" && (
                <input
                  aria-label="Target date"
                  type="date"
                  disabled={!write}
                  value={item.due}
                  onChange={(e) => change({ due: e.target.value })}
                />
              )}
              <textarea
                aria-label={label + " " + (i + 1)}
                readOnly={!write}
                maxLength={1200}
                value={item.body}
                onChange={(e) => change({ body: e.target.value })}
              />
              {area === "swot" && (
                <label>
                  Evidence or reasoning
                  <textarea
                    readOnly={!write}
                    placeholder="Why does this matter?"
                    maxLength={2000}
                    value={item.reasoning || ""}
                    onChange={(e) => change({ reasoning: e.target.value })}
                  />
                </label>
              )}
              {write && (
                <div className="bp-tools">
                  {area === "canvas" && (
                    <>
                      <button
                        aria-label={"Move " + label + " up"}
                        disabled={!i}
                        onClick={() => swap(i, -1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        aria-label={"Move " + label + " down"}
                        disabled={i === subset.length - 1}
                        onClick={() => swap(i, 1)}
                      >
                        <ArrowDown />
                      </button>
                    </>
                  )}
                  {area !== "canvas" && (
                    <button onClick={() => setAction(item.body.slice(0, 200))}>
                      Create task
                    </button>
                  )}
                  {(area === "goals" || area === "milestones") && (
                    <button onClick={() => change({ done: !item.done })}>
                      {item.done ? "Reopen" : "Mark done"}
                    </button>
                  )}
                  <button
                    aria-label={"Remove " + label + " " + (i + 1)}
                    onClick={() =>
                      update(
                        area,
                        rows.filter((r) => r.id !== item.id),
                      )
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {write && (
          <form
            className="bp-add"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form),
                body = String(f.get("body")).trim();
              if (!body) return;
              update(area, [
                ...rows,
                {
                  id: crypto.randomUUID(),
                  body,
                  [prop]: key || String(f.get("date")),
                  ...(area === "swot"
                    ? { reasoning: "" }
                    : area !== "canvas"
                      ? { done: false }
                      : {}),
                },
              ]);
              form.reset();
            }}
          >
            {area === "milestones" && (
              <input
                type="date"
                required
                name="date"
                aria-label="Milestone date"
              />
            )}
            <input
              name="body"
              required
              maxLength={1200}
              placeholder={"Add " + label.toLowerCase()}
              aria-label={"New " + label}
            />
            <button aria-label={"Add " + label} className="soft">
              <Plus />
            </button>
          </form>
        )}
      </section>
    );
  }
  return (
    <div className="bp">
      <div className="bp-banner">
        <div className="bp-row">
          <span className="bp-eyebrow">Business planning &amp; strategy</span>
          <small>
            {space.name} · {write ? "Editor" : "Read only"}
          </small>
        </div>
        <div className="bp-row">
          <h2>
            {creating
              ? "Start a business plan"
              : doc?.title || "Your plan library"}
          </h2>
          {write && (
            <button
              onClick={() =>
                void run(async () => {
                  create(true);
                  suggest(undefined);
                  setAction(undefined);
                  url();
                })
              }
              disabled={!!busy}
            >
              <Plus />
              New plan
            </button>
          )}
        </div>
        <div className="bp-tools">
          <select
            aria-label="Open plan"
            value={creating ? "" : doc?.id || ""}
            disabled={!!busy}
            onChange={(e) => {
              const id = e.target.value;
              if (id)
                void run(async () =>
                  install(await call<Plan>(route(id) + "/strategy"), catalog!),
                );
            }}
          >
            <option value="" disabled>
              Choose a saved plan ({plans.length})
            </option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} · {states[p.status]}
              </option>
            ))}
          </select>
          {doc && !creating && (
            <>
              <select
                aria-label="Plan status"
                disabled={!write || !!busy || !!preview}
                value={doc.status}
                onChange={(e) => edit({ status: e.target.value })}
              >
                {Object.entries(states).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="bp-meter">
                <span style={{ width: (done / 15) * 100 + "%" }} />
              </span>
              <small>{done} of 15 sections</small>
            </>
          )}
        </div>
      </div>
      {busy && (
        <div className="bp-feedback" role="status">
          {busy}
        </div>
      )}
      {error && (
        <div role="alert">
          {error}
          {dirty.current ? (
            <>
              <button onClick={() => void flush()}>Retry save</button>
              <button
                onClick={() => {
                  if (
                    !flight.current &&
                    confirm(
                      "Discard unsaved edits and load the saved revision?",
                    )
                  ) {
                    dirty.current = false;
                    protect(false);
                    void run(async () =>
                      install(
                        await call<Plan>(route(doc!.id) + "/strategy"),
                        catalog!,
                      ),
                    );
                  }
                }}
              >
                Discard and reload
              </button>
              <button
                onClick={() =>
                  void navigator.clipboard
                    .writeText(JSON.stringify(serialize(doc!), null, 2))
                    .then(() => tell("Draft copied"))
                    .catch(() =>
                      fail("Clipboard unavailable. Copy your text manually."),
                    )
                }
              >
                Copy draft
              </button>
            </>
          ) : (
            <button
              onClick={() => {
                fail("");
                if (!doc) void run(load);
              }}
            >
              {doc ? "Dismiss" : "Retry"}
            </button>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="bp-feedback">
          {notice}
        </p>
      )}
      {catalog && !creating && !doc && !busy && (
        <div className="bp-panel">
          <h3>
            {plans.length
              ? "Select a plan to continue"
              : "No plans in this workspace"}
          </h3>
          <p>Each plan has its own strategy, timeline and revision history.</p>
        </div>
      )}
      {catalog && creating && write && (
        <form
          className="bp-panel bp-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              const title = String(f.get("title")).trim() || "Untitled plan";
              const row = await call<Plan>(root + "/start", {
                body: {
                  title,
                  business_id: f.get("company") || null,
                  intake: { idea: String(f.get("idea")) },
                },
              });
              install(row, catalog);
              if (!f.get("company"))
                businesses([
                  ...companies,
                  {
                    id: (row as Plan & { business_id: string }).business_id,
                    name: title,
                  },
                ]);
            }, "Creating plan…");
          }}
        >
          <h3>Capture an idea</h3>
          <p>
            You can fill in the details as you go. Each saved revision stays in
            your workspace.
          </p>
          <label>
            Plan title
            <input
              name="title"
              maxLength={200}
              placeholder="e.g. Studio launch"
            />
          </label>
          {companies.length > 0 && (
            <label>
              Business profile
              <select name="company">
                <option value="">New business</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Business idea
            <textarea
              name="idea"
              maxLength={2000}
              placeholder="What do you want to offer and who is it for?"
            />
          </label>
          <div className="bp-tools">
            <Button disabled={!!busy}>
              Create plan
              <ChevronRight />
            </Button>
            {doc && (
              <button
                type="button"
                onClick={() => {
                  create(false);
                  url(doc.id);
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
      {catalog && doc && !creating && (
        <>
          <div className="bp-row">
            <div className="bp-tools">
              <span role="status" className="bp-saved">
                {saved && <Check />}
                {saveState} · v{doc.revision}
              </span>
              {write && !saved && (
                <button disabled={!!busy} onClick={() => void flush()}>
                  Save now
                </button>
              )}
            </div>
            <div className="bp-tools">
              <button
                disabled={!!busy}
                onClick={() =>
                  void run(async () => {
                    await navigator.clipboard.writeText(location.href);
                    tell(
                      "Link copied. Only signed-in workspace members can open this plan.",
                    );
                  })
                }
              >
                <Link2 />
                Copy member link
              </button>
              {["pdf", "docx", "txt"].map((fmt) => (
                <button
                  className="soft"
                  disabled={!!busy}
                  key={fmt}
                  onClick={() =>
                    void run(() => download(fmt), "Preparing export…")
                  }
                >
                  <Download />
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {preview && (
            <div className="bp-panel bp-preview">
              <h3>Review AI suggestions</h3>
              <p>
                These are working assumptions. Check claims, costs and market
                demand before using them.
              </p>
              <div className="bp-scroll">
                {preview.sections.map((s) => (
                  <article key={s.title}>
                    <strong>{s.title}</strong>
                    <p>{s.body}</p>
                  </article>
                ))}
                {preview.swot.map((s) => (
                  <article key={s.id}>
                    <strong>{s.quadrant}</strong>
                    <p>{s.body}</p>
                    <small>{s.reasoning}</small>
                  </article>
                ))}
              </div>
              <div className="bp-tools">
                <Button onClick={accept}>
                  {preview.swot.length
                    ? "Add suggestions"
                    : preview.sections.length === 1
                      ? "Replace this section"
                      : "Apply all 15 sections"}
                </Button>
                <button onClick={() => suggest(undefined)}>
                  Discard preview
                </button>
              </div>
              <small>
                Applying a draft saves a new revision. You can restore previous
                text in History.
              </small>
            </div>
          )}
          <fieldset disabled={!!busy || !!preview} className="bp-body">
            <div className="bp-tabs">
              {tabs.map((label, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={label}
                    aria-pressed={label === tab}
                    onClick={() =>
                      void run(async () => {
                        if (label === "History")
                          historyList(
                            await pages<Version>(route(doc.id) + "/versions"),
                          );
                        compare(undefined);
                        select(label);
                      })
                    }
                  >
                    <Icon />
                    {label}
                  </button>
                );
              })}
            </div>
            <motion.div
              key={tab}
              initial={reduce ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="bp-content"
            >
              {tab === "Intake" && (
                <div className="bp-panel bp-form">
                  <div className="bp-row">
                    <h3>Business details</h3>
                    {ai("plan", "Generate plan")}
                  </div>
                  <p className="bp-muted">
                    {!doc.intake.idea
                      ? "What will you offer? Start with an idea description."
                      : !doc.intake.customers
                        ? "Who is most likely to buy this?"
                        : !doc.intake.goals
                          ? "What do you want to achieve first?"
                          : "Update your assumptions as you learn more."}{" "}
                    {!catalog.local_ai &&
                      "Local AI is unconfigured. You can write your plan manually."}
                  </p>
                  <label>
                    Plan title
                    <input
                      readOnly={!write}
                      value={doc.title}
                      maxLength={200}
                      onChange={(e) => edit({ title: e.target.value })}
                    />
                  </label>
                  <div className="bp-grid">
                    {Object.entries(fields).map(([key, label]) => {
                      const attrs = {
                        value: doc.intake[key] || "",
                        onChange: (
                          e: React.ChangeEvent<
                            | HTMLInputElement
                            | HTMLSelectElement
                            | HTMLTextAreaElement
                          >,
                        ) =>
                          edit({
                            intake: { ...doc.intake, [key]: e.target.value },
                          }),
                      };
                      return (
                        <label
                          key={key}
                          className={key === "idea" ? "wide" : ""}
                        >
                          {label}
                          {key === "stage" ? (
                            <select disabled={!write} {...attrs}>
                              <option value="">Choose stage</option>
                              {["Idea", "Planning", "Launch", "Growth"].map(
                                (v) => (
                                  <option key={v}>{v}</option>
                                ),
                              )}
                            </select>
                          ) : key === "idea" ? (
                            <textarea
                              readOnly={!write}
                              maxLength={2000}
                              {...attrs}
                            />
                          ) : (
                            <input
                              readOnly={!write}
                              maxLength={key === "name" ? 200 : 2000}
                              {...attrs}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                  {write && (
                    <button
                      className="bp-danger"
                      onClick={() => {
                        if (
                          confirm(
                            "Archive this plan and hide it from the library?",
                          )
                        )
                          void run(async () => {
                            await call(
                              route(doc.id) +
                                "?revision=" +
                                base.current!.revision,
                              { method: "DELETE" },
                            );
                            setDoc(undefined);
                            latest.current = base.current = undefined;
                            url();
                            library(plans.filter((p) => p.id !== doc.id));
                          });
                      }}
                    >
                      Archive plan
                    </button>
                  )}
                </div>
              )}
              {tab === "Plan" && draftSection && (
                <div className="bp-editor">
                  <div className="bp-panel bp-outline">
                    {doc.sections.map((s, i) => (
                      <button
                        key={i}
                        aria-pressed={index === i}
                        onClick={() => section(i)}
                      >
                        <small>{String(i + 1).padStart(2, "0")}</small>
                        {s.title}
                        {s.body.trim() && <Check />}
                      </button>
                    ))}
                  </div>
                  <div className="bp-panel bp-form">
                    <div className="bp-row">
                      <span className="bp-eyebrow">
                        Section {index + 1} of {doc.sections.length}
                      </span>
                      {ai(
                        "section",
                        draftSection.body
                          ? "Regenerate section"
                          : "Draft section",
                      )}
                    </div>
                    <h3>{draftSection.title}</h3>
                    <textarea
                      aria-label="Section content"
                      className="bp-text"
                      maxLength={50000}
                      value={draftSection.body}
                      readOnly={!write}
                      onChange={(e) =>
                        edit({
                          sections: doc.sections.map((s, i) =>
                            i === index ? { ...s, body: e.target.value } : s,
                          ),
                        })
                      }
                      placeholder="Write your plan here. Identify assumptions, evidence and next steps."
                    />
                    <small>
                      {
                        draftSection.body.trim().split(/\s+/).filter(Boolean)
                          .length
                      }{" "}
                      words · Treat estimates and AI suggestions as unverified.
                    </small>
                    <div className="bp-row">
                      <button
                        disabled={!index}
                        onClick={() => section(index - 1)}
                      >
                        Previous
                      </button>
                      <button
                        className="soft"
                        disabled={index + 1 === doc.sections.length}
                        onClick={() => section(index + 1)}
                      >
                        Next section <ChevronRight />
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {tab === "SWOT" && (
                <>
                  <div className="bp-row">
                    <h3>SWOT analysis</h3>
                    {ai("swot", "Suggest SWOT")}
                  </div>
                  <p>
                    Record your reasoning alongside each finding. Turn a
                    priority into a project task.
                  </p>
                  <div className="bp-grid">
                    {catalog.quadrants.map((k) =>
                      board("swot", k, k[0].toUpperCase() + k.slice(1)),
                    )}
                  </div>
                </>
              )}
              {tab === "Canvas" && (
                <>
                  <h3>Business model canvas</h3>
                  <p>
                    Move entries up or down within each block to set priorities.
                  </p>
                  <div className="bp-canvas">
                    {[
                      "partners",
                      "activities",
                      "value",
                      "relationships",
                      "segments",
                      "resources",
                      "channels",
                      "costs",
                      "revenue",
                    ].map((k) => board("canvas", k, catalog.blocks[k]))}
                  </div>
                </>
              )}
              {tab === "Roadmap" && (
                <>
                  <div className="bp-row">
                    <h3>Strategy and roadmap</h3>
                    <small>
                      {doc.milestones.filter((m) => m.done).length} of{" "}
                      {doc.milestones.length} milestones complete
                    </small>
                  </div>
                  <div className="bp-grid">
                    <div className="bp-content">
                      {Object.entries(catalog.horizons).map(([k, v]) =>
                        board("goals", k, v),
                      )}
                    </div>
                    <div className="bp-content">
                      <div className="bp-panel">
                        <h3>Suggested next steps</h3>
                        {[
                          !doc.intake.customers
                            ? "Define your first customer segment"
                            : "Interview a prospective customer",
                          doc.sections[13].body ||
                            "Identify your biggest assumption and design a low-cost test.",
                          doc.sections[14].body ||
                            "Choose a launch milestone and give it a target date.",
                        ].map((body, i) => (
                          <article key={i}>
                            <p>{body}</p>
                            {write && (
                              <button
                                className="soft"
                                onClick={() => setAction(body.slice(0, 200))}
                              >
                                Create task
                              </button>
                            )}
                          </article>
                        ))}
                      </div>
                      {board("milestones", "", "Milestones")}
                    </div>
                  </div>
                </>
              )}
              {tab === "History" && (
                <div className="bp-editor">
                  <div className="bp-panel bp-outline">
                    {!versions.length && (
                      <p>History starts with your next edit.</p>
                    )}
                    {versions.map((v) => (
                      <button
                        key={v.revision}
                        aria-pressed={v.revision === prior?.number}
                        onClick={() =>
                          void run(async () =>
                            compare({
                              number: v.revision,
                              content: await call<Plan>(
                                route(doc.id) + "/versions/" + v.revision,
                              ),
                            }),
                          )
                        }
                      >
                        Version {v.revision}
                        <small>{date(v.created_at)}</small>
                      </button>
                    ))}
                  </div>
                  <div className="bp-panel bp-form">
                    {prior ? (
                      <>
                        <div className="bp-row">
                          <h3>
                            {prior.content.title} · v{prior.number}
                          </h3>
                          {write && prior.number !== doc.revision && (
                            <Button
                              onClick={() => {
                                if (
                                  confirm(
                                    "Restore this revision as a new saved version?",
                                  )
                                )
                                  void run(async () => {
                                    install(
                                      await call<Plan>(
                                        route(doc.id) +
                                          "/versions/" +
                                          prior.number +
                                          "/restore",
                                        { body: { revision: doc.revision } },
                                      ),
                                      catalog,
                                    );
                                    tell("Version restored");
                                  });
                              }}
                            >
                              Restore version
                            </Button>
                          )}
                        </div>
                        <p>{states[prior.content.status]}</p>
                        {Object.entries(prior.content.intake).map(
                          ([k, v]) =>
                            v && (
                              <p key={k}>
                                <strong>
                                  {fields[k as keyof typeof fields]}
                                </strong>{" "}
                                · {v}
                              </p>
                            ),
                        )}
                        {prior.content.sections.map((s, i) => (
                          <article key={i}>
                            <strong>{s.title}</strong>
                            <p>{s.body}</p>
                          </article>
                        ))}
                        {[
                          ...prior.content.swot,
                          ...prior.content.canvas,
                          ...prior.content.goals,
                          ...prior.content.milestones,
                        ].map((r) => (
                          <p key={r.id}>
                            {r.quadrant ||
                              catalog.blocks[r.block!] ||
                              catalog.horizons[r.horizon!] ||
                              r.due}{" "}
                            · {r.body} {r.reasoning} {r.done && "✓"}
                          </p>
                        ))}
                      </>
                    ) : (
                      <p>Choose a saved revision to review or restore it.</p>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          </fieldset>
          {action !== undefined && (
            <TaskDialog
              projects={projects}
              initial={action}
              cancel={() => setAction(undefined)}
              save={async (title, project) => {
                if (!(await flush()))
                  throw Error(
                    "Resolve unsaved changes before creating a task.",
                  );
                const task = await call<{ project_id: string }>(
                  route(doc.id) + "/tasks",
                  {
                    body: {
                      title,
                      project_id: project || null,
                      revision: base.current!.revision,
                    },
                  },
                );
                if (!project)
                  projectList([
                    ...projects,
                    { id: task.project_id, title: doc.title.trim() },
                  ]);
                setAction(undefined);
                tell("Task created in Projects and Tasks");
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
function TaskDialog({
  initial,
  projects,
  save,
  cancel,
}: {
  initial: string;
  projects: { id: string; title: string }[];
  save: (title: string, project: string) => Promise<void>;
  cancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => (busy ? e.preventDefault() : cancel())}
      aria-label="Create a project task"
    >
      <form
        className="bp-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          wait(true);
          try {
            await save(
              String(f.get("title")).trim(),
              String(f.get("project") || ""),
            );
          } catch (e) {
            fail(msg(e));
            wait(false);
          }
        }}
      >
        <h3>Create a project task</h3>
        <label>
          Task title
          <input name="title" required maxLength={200} defaultValue={initial} />
        </label>
        {projects.length ? (
          <label>
            Project
            <select name="project">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>This will also create a project with your plan title.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="bp-tools">
          <Button disabled={busy}>Add task</Button>
          <button type="button" disabled={busy} onClick={cancel}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
