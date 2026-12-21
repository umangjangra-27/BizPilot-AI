import { deadline } from "./start";
import { CheckCircle2, Circle } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { label } from "./data";
import React, { useState } from "react";
import Markdown from "react-markdown";
import {
  ArrowRight,
  Download,
  Plus,
  Sparkles,
  Trash2,
  X,
  Upload,
  FolderOpen,
} from "lucide-react";
import { day, hints, money, totals, type State, type Row } from "./data";
import Ledger from "./ledger";
export type Props = {
  s: State;
  go: (p: string, text?: string) => void;
  edit: (row: Row | null) => void;
  run: (fn: () => Promise<void>) => void;
  mutate: (path: string, data?: any, method?: string) => Promise<void>;
};
const outlines: Record<string, string[]> = {
  "Business Planner": [
    "Customer and problem",
    "Product or service",
    "Pricing and costs",
    "Sales channels",
    "First 30 days",
    "Risks and assumptions",
  ],
  "Smart Research": [
    "Question",
    "Sources and dates",
    "Findings",
    "What needs verification",
    "Next steps",
  ],
  Competitors: [
    "Company and audience",
    "Products and pricing",
    "Strengths",
    "Gaps",
    "Public sources",
  ],
  "Decision Advisor": [
    "Decision",
    "Options",
    "Evidence and assumptions",
    "Risks",
    "Recommendation",
    "Review date",
  ],
  "Marketing Studio": [
    "Audience",
    "Channel",
    "Message",
    "Call to action",
    "Success measure",
  ],
  "Meetings & Email": [
    "Attendees",
    "Agenda",
    "Decisions",
    "Action items and owners",
    "Follow-up",
  ],
  Projects: ["Goal", "Scope", "Milestones", "Definition of done"],
};
const phases = ["To do", "In progress", "Done"];
export function blank(kind: string, title = "", body = ""): Row {
  return {
    _id: "",
    kind,
    title,
    body,
    ...(kind === "Tasks"
      ? { status: "To do", priority: "Medium", date: day() }
      : kind === "Finance"
        ? { status: "Revenue", date: day() }
        : {}),
  };
}
function download(name: string, data: Blob | string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    typeof data === "string" ? new Blob([data], { type: "text/plain" }) : data,
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Editor({
  s,
  row,
  edit,
  go,
  run,
  mutate,
  api,
}: Props & { row: Row; api: Function }) {
  const [r, set] = useState(row),
    [writing, toggle] = useState(!r.body),
    [prompt, type] = useState("");
  const [bulk, review] = useState(row.title === "Suggested tasks");
  const [lines, revise] = useState(
    (row.body || "")
      .split("\n")
      .map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s*(?:\[ \])?\s*/, ""))
      .filter(Boolean)
      .join("\n"),
  );
  const [project, link] = useState("");
  const titles = lines
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  const kind = r.kind,
    task = kind === "Tasks",
    finance = kind === "Finance",
    choices = kind === "AI Assistant" && r._id;
  const dirty = JSON.stringify(r) !== JSON.stringify(row);
  function discard() {
    return !dirty || confirm("Discard your unsaved changes?");
  }
  React.useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const field = (key: keyof Row) => ({
    value: String(r[key] ?? ""),
    onChange: (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      set({
        ...r,
        [key]:
          key === "amount"
            ? e.target.value
              ? Number(e.target.value)
              : undefined
            : e.target.value,
      }),
  });
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && discard()) edit(null);
      }}
    >
      <Dialog.Content aria-describedby={undefined} className="overlay">
        <form
          className="card editor"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => mutate("items", { ...r, title: r.title.trim() }));
          }}
        >
          <div className="between">
            <Dialog.Title asChild>
              <h3>{kind}</h3>
            </Dialog.Title>
            <button
              type="button"
              aria-label="Close"
              onClick={() => discard() && edit(null)}
            >
              <X />
            </button>
          </div>
          <label>
            Title
            <input
              required
              maxLength={200}
              placeholder="Title"
              pattern={".*\\S.*"}
              title="Enter a title with at least one non-space character"
              {...field("title")}
            />
          </label>
          {(task || finance) && (
            <label>
              {finance ? "Type" : "Status"}
              <select {...field("status")}>
                {(task ? phases : ["Revenue", "Expense"]).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          {finance && (
            <label>
              Amount in INR
              <input
                required
                min=".01"
                max="10000000000"
                type="number"
                step=".01"
                {...field("amount")}
              />
            </label>
          )}
          {(finance ||
            task ||
            kind === "Marketing Studio" ||
            kind === "Projects") && (
            <label>
              {finance
                ? "Transaction date"
                : kind === "Marketing Studio"
                  ? "Publish date"
                  : "Due date"}
              <input
                type="date"
                required={finance}
                max={finance ? day() : undefined}
                {...field("date")}
              />
            </label>
          )}
          {task && (
            <>
              <label>
                Priority
                <select {...field("priority")}>
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                </select>
              </label>
              <label>
                Project
                <select {...field("project")}>
                  <option value="">None</option>
                  {s.items
                    .filter((x) => x.kind === "Projects")
                    .map((x) => (
                      <option key={x._id} value={x._id}>
                        {x.title}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Assign to
                <select {...field("assignee")}>
                  <option value="">Unassigned</option>
                  {s.team.map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {writing && !r.body && outlines[kind] && (
            <button
              className="soft"
              type="button"
              onClick={() =>
                set({
                  ...r,
                  body: outlines[kind]
                    .map((h) => "## " + h + "\n")
                    .join("\n\n"),
                })
              }
            >
              Insert {kind === "Business Planner" ? "business plan" : "draft"}{" "}
              outline
            </button>
          )}
          {writing ? (
            <textarea
              aria-label="Notes"
              placeholder="Notes or Markdown content"
              rows={task || finance ? 3 : 9}
              {...field("body")}
            />
          ) : (
            <div className="markdown">
              <Markdown skipHtml components={{ img: () => null }}>
                {r.body}
              </Markdown>
            </div>
          )}
          {r.sources?.map((url, i) => (
            <a key={i} target="_blank" rel="noreferrer" href={url}>
              Source {i + 1} · {new URL(url).hostname}
            </a>
          ))}
          <div className="flex">
            <button className="primary" disabled={!r.title.trim()}>
              Save
            </button>
            <button type="button" onClick={() => toggle(!writing)}>
              {writing ? "Preview" : "Edit"}
            </button>
            <button
              type="button"
              onClick={() =>
                run(async () =>
                  download(
                    r.title + (r.mime ? "" : ".md"),
                    r.mime
                      ? await api("files/" + r._id)
                      : [
                          r.title,
                          r.body,
                          finance && r.amount
                            ? r.status +
                              " " +
                              money(r.amount || 0) +
                              " " +
                              r.date
                            : "",
                          ...(r.sources || []),
                        ].join("\n\n"),
                  ),
                )
              }
            >
              <Download /> Export
            </button>
            {r._id && (
              <button
                type="button"
                onClick={() =>
                  confirm(
                    "Delete “" + row.title + "”? This cannot be undone.",
                  ) && run(() => mutate("items/" + r._id, undefined, "DELETE"))
                }
              >
                <Trash2 /> Delete
              </button>
            )}
          </div>
          {!finance && !task && !!r._id && !dirty && (
            <div className="flex">
              <button
                className="soft"
                type="button"
                onClick={() =>
                  edit({
                    ...blank("Tasks", r.title, r.body),
                    project: kind === "Projects" ? r._id : "",
                  })
                }
              >
                <Plus />
                Create task
              </button>
              {[
                "Tasks",
                "Business Planner",
                "Marketing Studio",
                "Decision Advisor",
                "Automation",
              ]
                .filter((p) => p !== kind)
                .map((p) => (
                  <button
                    type="button"
                    key={p}
                    onClick={() =>
                      go(p, (r.title + "\n" + (r.body || "")).slice(0, 50000))
                    }
                  >
                    {p}
                    <ArrowRight />
                  </button>
                ))}
            </div>
          )}
          {r.body && !task && !finance && !!r._id && !dirty && (
            <>
              <button
                className="soft"
                type="button"
                onClick={() => review(!bulk)}
              >
                {bulk ? "Hide task list" : "Review lines as tasks"}
              </button>
              {bulk && (
                <>
                  <label>
                    One task per line · up to 30
                    <textarea
                      rows={6}
                      value={lines}
                      onChange={(e) => revise(e.target.value)}
                    />
                  </label>
                  <label>
                    Project
                    <select
                      value={project}
                      onChange={(e) => link(e.target.value)}
                    >
                      <option value="">None</option>
                      {s.items
                        .filter((x) => x.kind === "Projects")
                        .map((x) => (
                          <option key={x._id} value={x._id}>
                            {x.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="primary"
                    disabled={
                      !titles.length ||
                      titles.length > 30 ||
                      titles.some((t) => t.length > 200)
                    }
                    onClick={() =>
                      run(async () => {
                        await mutate("batch", {
                          rows: titles.map((t) => ({
                            ...blank("Tasks", t),
                            date: "",
                            project,
                          })),
                        });
                        go("Tasks");
                      })
                    }
                  >
                    Create {titles.length} tasks
                  </button>
                </>
              )}
            </>
          )}
          {choices && s.ai && (
            <>
              <textarea
                placeholder="Continue this conversation…"
                value={prompt}
                onChange={(e) => type(e.target.value)}
              />
              <button
                type="button"
                className="primary"
                disabled={!prompt.trim()}
                onClick={() =>
                  run(() => mutate("generate", { kind, prompt, thread: r._id }))
                }
              >
                Send
              </button>
            </>
          )}
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}
function Finance({ s, edit, page }: Props & { page: string }) {
  const [growth, set] = useState(10),
    [expense, cost] = useState(5);
  const rows = s.items.filter(
    (x) => x.kind === "Finance" && x.date! > day(-30) && x.date! <= day(),
  );
  const [a, b, c] = totals(rows);
  if (page === "Forecasting")
    return (
      <div className="card stack">
        <h3>Scenario comparison</h3>
        <p>
          Estimates based on the last 30 days of recorded revenue ({money(a)})
          and expenses ({money(b)}), compounded monthly.
        </p>
        <label>
          Monthly revenue growth · {growth}%
          <input
            type="range"
            min="-50"
            max="100"
            value={growth}
            onChange={(e) => set(+e.target.value)}
          />
        </label>
        <label>
          Monthly expense growth · {expense}%
          <input
            type="range"
            min="-50"
            max="100"
            value={expense}
            onChange={(e) => cost(+e.target.value)}
          />
        </label>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Revenue</th>
                <th>Expenses</th>
                <th>Net</th>
                <th>Flat net</th>
                <th>Budget left</th>
              </tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5, 6].map((i) => {
                const x = a * (1 + growth / 100) ** i,
                  y = b * (1 + expense / 100) ** i;
                return (
                  <tr key={i}>
                    <td>+{i}</td>
                    {[x, y, x - y, c, s.budget - y].map((n, j) => (
                      <td key={j}>{j === 4 && !s.budget ? "—" : money(n)}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  return null;
}
function Settings({ s, run, mutate }: Props) {
  const owner = s.owner === s.me;
  const demo = s.me === "demo";
  function submit(path: string) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = Object.fromEntries(new FormData(form));
      run(async () => {
        if (path === "settings") {
          const name = String(data.name).trim();
          const business = String(data.business).trim();
          if (!name || !business)
            throw Error("Enter your name and business name.");
          await mutate(path, { name, business, budget: Number(data.budget) });
        } else {
          if (
            path === "password" &&
            [data.current, data.next].some(
              (value) => new TextEncoder().encode(String(value)).length > 72,
            )
          )
            throw Error("Password is too long. Use at most 72 UTF-8 bytes.");
          await mutate(path, data);
          if (path === "team") form.reset();
        }
      });
    };
  }
  return (
    <>
      {owner && (
        <form className="card stack" onSubmit={submit("settings")}>
          <label>
            Your name
            <input required name="name" maxLength={200} defaultValue={s.name} />
          </label>
          <label>
            Business
            <input
              required
              name="business"
              maxLength={200}
              defaultValue={s.business}
            />
          </label>
          <label>
            30-day expense budget (₹)
            <input
              type="number"
              min="0"
              step="0.01"
              max="1000000000000"
              required
              name="budget"
              defaultValue={s.budget}
            />
          </label>
          <button className="primary">Save settings</button>
        </form>
      )}
      <form className="card stack" onSubmit={submit("team")}>
        <h3>Workspace members</h3>
        {demo && (
          <p>
            Demo changes last until you leave or refresh.{" "}
            {import.meta.env.ACCOUNTS_AVAILABLE && (
              <>
                <a href="/signup">Create an account</a> to save your workspace
                and manage your team.
              </>
            )}
          </p>
        )}
        {s.team.map((m) => (
          <div key={m._id} className="between">
            <span style={{ overflowWrap: "anywhere" }}>
              {m.name} · {m.email}
            </span>
            {owner && !demo && m._id !== s.owner && (
              <button
                type="button"
                onClick={() =>
                  run(() => mutate("team", { email: m.email, remove: true }))
                }
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {owner && !demo && (
          <>
            <p>
              Members can view, edit and delete all shared records, including
              chats, files and finances, and run AI requests.
            </p>
            <input
              name="email"
              placeholder="Registered email"
              aria-label="Registered email"
              type="email"
              required
            />
            <button className="soft">Add member</button>
          </>
        )}
      </form>
      {!demo && (
        <form className="card stack" onSubmit={submit("password")}>
          <h3>Change password</h3>
          <input
            type="password"
            placeholder="Current password"
            aria-label="Current password"
            autoComplete="current-password"
            name="current"
            required
          />
          <input
            type="password"
            placeholder="New password (10+ characters)"
            aria-label="New password"
            autoComplete="new-password"
            name="next"
            required
            minLength={10}
          />
          <button>Update and sign out</button>
        </form>
      )}
    </>
  );
}
export function Modules(props: Props & { page: string; seed: string }) {
  const { s, page, go, edit, run, mutate, seed } = props;
  const [prompt, type] = useState(
      page === "Tasks" && seed === "due" ? "" : seed,
    ),
    [files, choose] = useState<string[]>([]),
    [project, filter] = useState("");
  const [focus, scope] = useState(seed === "due" ? "due" : ""),
    [assignee, assign] = useState(""),
    [needle, find] = useState("");
  const tasks = page === "Tasks",
    automation = page === "Automation",
    docs = page === "Documents";
  const rows = s.items.filter(
    (x) =>
      x.kind === page ||
      (page === "Reports" &&
        [
          "Competitors",
          "Smart Research",
          "Decision Advisor",
          "Automation",
        ].includes(x.kind)),
  );
  const projects = s.items.filter((x) => x.kind === "Projects");
  const generate = () =>
    run(() => mutate("generate", { kind: page, prompt, files }));
  function tile(x: Row) {
    const linked = s.items.filter(
      (t) => t.kind === "Tasks" && t.project === x._id,
    );
    return (
      <button className="card record" key={x._id} onClick={() => edit(x)}>
        <strong>{x.title}</strong>
        <small>
          {[
            x.date,
            x.priority,
            x.status,
            x.amount && money(x.amount),
            projects.find((p) => p._id === x.project)?.title,
            s.team.find((m) => m._id === x.assignee)?.name,
            x.kind === "Projects" &&
              linked.filter((t) => t.status === "Done").length +
                "/" +
                linked.length +
                " tasks",
            page === "Reports" && x.kind,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
        <ArrowRight />
      </button>
    );
  }
  const matching = tasks
    ? rows
        .filter(
          (x) =>
            (!project || x.project === project) &&
            (!assignee ||
              (assignee === "none" ? !x.assignee : x.assignee === assignee)) &&
            (x.title + " " + (x.body || ""))
              .toLowerCase()
              .includes(needle.toLowerCase().trim()) &&
            (!focus ||
              (focus === "High"
                ? x.priority === "High"
                : x.status !== "Done" &&
                  x.date &&
                  (focus === "today"
                    ? x.date === day()
                    : focus === "late"
                      ? x.date < day()
                      : x.date <= day()))),
        )
        .sort(
          (a, b) =>
            (a.date || "z").localeCompare(b.date || "z") ||
            ["High", "Medium", "Low"].indexOf(a.priority!) -
              ["High", "Medium", "Low"].indexOf(b.priority!),
        )
    : [];
  const starters: Record<string, string[]> = {
    "Business Planner": [
      "Lean launch plan",
      "Pricing strategy",
      "90-day roadmap",
    ],
    "Smart Research": [
      "Market size and demand",
      "Customer segments",
      "Industry trends",
    ],
    Competitors: [
      "Compare pricing",
      "Find direct competitors",
      "Analyze positioning",
    ],
    "Decision Advisor": [
      "Compare two options",
      "Identify risks",
      "Prioritize investments",
    ],
    "Marketing Studio": [
      "Product description",
      "Email campaign",
      "Social calendar",
    ],
    "Meetings & Email": [
      "Summarize meeting notes",
      "Draft a follow-up",
      "Extract action items",
    ],
    Documents: [
      "Summarize selected files",
      "Compare findings",
      "Identify risks",
    ],
  };
  const special = ["Settings", "Forecasting", "Billing"].includes(page);
  return (
    <div className="stack">
      <div className="between">
        <h2>{label(page)}</h2>
        {!special && (
          <button
            className="primary"
            onClick={() =>
              edit({ ...blank(page), ...(tasks ? { project } : {}) })
            }
          >
            <Plus />{" "}
            {tasks
              ? "Add task"
              : page === "Finance"
                ? "Add entry"
                : page === "Projects"
                  ? "New project"
                  : "New draft"}
          </button>
        )}
      </div>
      {page === "Settings" && <Settings {...props} />}
      {(page === "Smart Research" ||
        page === "Competitors" ||
        page === "Business Planner") && (
        <a
          className="card between"
          href={
            "/connected#" +
            (page === "Business Planner"
              ? "planner"
              : page === "Competitors"
                ? "competitors"
                : "research")
          }
        >
          <span>
            <strong>
              {page === "Business Planner"
                ? "Open the strategy canvas and versioned business plans"
                : page === "Competitors"
                  ? "Compare competitors and capture snapshots"
                  : "Search sources and build a cited report"}
            </strong>
            <br />
            <small>
              Open the connected workspace · Separate sign-in required
            </small>
          </span>
          <ArrowRight />
        </a>
      )}
      {page === "Billing" && (
        <div className="card stack">
          <h3>{s.pro ? "Pro" : "Free"} plan</h3>
          <p>{s.usage} successful AI requests in this workspace.</p>
          {s.billing && s.owner === s.me ? (
            <button
              className="primary"
              onClick={() => run(() => mutate("billing", {}))}
            >
              {s.pro ? "Manage subscription" : "View Pro checkout"}
            </button>
          ) : (
            <small>
              Subscription management requires Stripe setup and owner access.
            </small>
          )}
        </div>
      )}
      {import.meta.env.CONNECTED_AVAILABLE &&
        (page === "Finance" || page === "Forecasting") && (
          <a
            className="card between"
            href={
              page === "Finance"
                ? "/connected#finance"
                : "/connected#forecasting"
            }
          >
            <span>
              <strong>
                {page === "Finance"
                  ? "Open the connected finance dashboard"
                  : "Forecast from recorded financial history"}
              </strong>
              <br />
              <small>
                PostgreSQL workspace · Separate sign-in for owners and admins
              </small>
            </span>
            <ArrowRight />
          </a>
        )}
      {page === "Finance" && <Ledger {...props} />}
      {page === "Forecasting" && <Finance {...props} />}
      {docs && s.me === "demo" && (
        <p className="card">
          You can write drafts here.{" "}
          {import.meta.env.ACCOUNTS_AVAILABLE ? (
            <>
              <a href="/login">Sign in</a> to upload and save files.
            </>
          ) : (
            "File uploads are unavailable in the demo."
          )}
        </p>
      )}
      {docs && s.me !== "demo" && (
        <div className="card stack">
          <label>
            <Upload /> Upload PDF, CSV or TXT · up to 5 MB
            <input
              type="file"
              accept=".pdf,.csv,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                run(async () => {
                  if (
                    f.size > 5000000 ||
                    !f.size ||
                    !/[.](pdf|txt|csv)$/i.test(f.name)
                  )
                    throw Error("Choose a nonempty PDF, CSV or TXT under 5 MB");
                  const file = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () =>
                      resolve(String(reader.result).split(",")[1]);
                    reader.onerror = () =>
                      reject(
                        Error("Could not read the file. Choose it again."),
                      );
                    reader.readAsDataURL(f);
                  });
                  await mutate("items", {
                    ...blank("Documents", f.name),
                    file,
                    mime: /pdf$/i.test(f.name)
                      ? "application/pdf"
                      : /csv$/i.test(f.name)
                        ? "text/csv"
                        : "text/plain",
                  });
                });
              }}
            />
          </label>
          {rows
            .filter((x) => x.mime)
            .map((x) => (
              <label key={x._id}>
                <input
                  type="checkbox"
                  disabled={files.length >= 2 && !files.includes(x._id)}
                  checked={files.includes(x._id)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...files, x._id]
                        : files.filter((i) => i !== x._id),
                    )
                  }
                />{" "}
                {x.title}
              </label>
            ))}
        </div>
      )}
      {hints[page] && (!tasks || s.ai || (seed && seed !== "due")) && (
        <div className="card stack composer">
          {starters[page] && (
            <div className="flex">
              {starters[page].map((x) => (
                <button
                  key={x}
                  className="soft"
                  onClick={() => type(x + "\n" + prompt)}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          {automation && (
            <div className="flex">
              {[
                "Weekly business summary",
                "Overdue task reminders",
                "Monthly financial report",
                "Turn these notes into tasks",
              ].map((x) => (
                <button
                  key={x}
                  className="soft"
                  onClick={() => type(x + "\n" + seed)}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          <textarea
            aria-label={label(page) + " brief"}
            placeholder={hints[page]}
            rows={tasks ? 2 : 5}
            maxLength={60000}
            value={prompt}
            onChange={(e) => type(e.target.value)}
          />
          <small>
            {s.ai
              ? "Gemini receives your prompt, selected files and up to 100 recent task, project and finance records. Outputs are shared drafts."
              : s.me === "demo"
                ? "Sample workspace · Sign in for connected tools."
                : "AI is offline. You can still write and save a draft."}
          </small>
          <div className="flex">
            <button
              className="primary"
              disabled={!s.ai || !prompt.trim() || (docs && !files.length)}
              onClick={generate}
            >
              <Sparkles />
              {automation
                ? "Run workflow"
                : tasks
                  ? "Suggest tasks"
                  : docs
                    ? "Analyze selection"
                    : page === "AI Assistant"
                      ? "Ask AI"
                      : "Generate"}
            </button>
            {prompt.trim() && (
              <button
                onClick={() =>
                  edit(
                    blank(
                      tasks ? "Tasks" : page,
                      prompt.split("\n")[0].slice(0, 150) || page,
                      prompt,
                    ),
                  )
                }
              >
                Use as draft
              </button>
            )}
          </div>
        </div>
      )}
      {tasks && (
        <>
          <div className="board-filters">
            <input
              type="search"
              aria-label="Search tasks"
              placeholder="Search tasks"
              value={needle}
              onChange={(e) => find(e.target.value)}
            />
            <select
              aria-label="Filter by project"
              value={project}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All projects</option>
              {projects.map((x) => (
                <option key={x._id} value={x._id}>
                  {x.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by owner"
              value={assignee}
              onChange={(e) => assign(e.target.value)}
            >
              <option value="">Everyone</option>
              <option value="none">Unassigned</option>
              {s.team.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Task focus"
              value={focus}
              onChange={(e) => scope(e.target.value)}
            >
              <option value="">All tasks</option>
              <option value="due">Due or overdue</option>
              <option value="late">Overdue</option>
              <option value="today">Due today</option>
              <option value="High">High priority</option>
            </select>
          </div>
          {(focus || needle || assignee || project) && (
            <div className="between">
              <small>
                {matching.length} of {rows.length} tasks
              </small>
              <button
                className="link"
                onClick={() => {
                  scope("");
                  assign("");
                  filter("");
                  find("");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          <div className="board">
            {phases.map((p) => {
              const column = matching.filter(
                (x) => (x.status || phases[0]) === p,
              );
              return (
                <section key={p}>
                  <h3>
                    {p} <sup>{column.length}</sup>
                  </h3>
                  {!column.length && (
                    <small className="quiet">No tasks here</small>
                  )}
                  {column.map((x) => (
                    <div key={x._id} className="work-task card">
                      <button onClick={() => edit(x)}>
                        <strong>{x.title}</strong>
                        <small>
                          {[
                            projects.find((t) => t._id === x.project)?.title,
                            s.team.find((m) => m._id === x.assignee)?.name,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                        <span className="between">
                          <small
                            className={
                              p !== "Done" && x.date && x.date < day()
                                ? "over"
                                : ""
                            }
                          >
                            {!x.date
                              ? "No deadline"
                              : p === "Done"
                                ? x.date
                                : deadline(x.date)}
                          </small>
                          <small className={"flag " + x.priority}>
                            {x.priority}
                          </small>
                        </span>
                      </button>
                      <button
                        className="finish"
                        onClick={() =>
                          run(() =>
                            mutate("items", {
                              ...x,
                              status: p === "Done" ? "To do" : "Done",
                            }),
                          )
                        }
                      >
                        {p === "Done" ? (
                          <>
                            <CheckCircle2 /> Reopen
                          </>
                        ) : (
                          <>
                            <Circle /> Mark done
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        </>
      )}
      {!special && !tasks && page !== "Finance" && (
        <>
          <h3>
            {page === "Marketing Studio" ? "Content schedule" : "Saved work"}
          </h3>
          {!rows.length && (
            <div className="saved-empty">
              <FolderOpen aria-hidden />
              <div>
                <strong>
                  No saved {page === "Meetings & Email" ? "drafts" : "items"}{" "}
                  yet
                </strong>
                <p>
                  {page === "Meetings & Email"
                    ? "Write your notes above, then choose Use as draft to save them here."
                    : "Work you save in this workspace will appear here."}
                </p>
              </div>
            </div>
          )}
          {(page === "Marketing Studio"
            ? rows.sort((a, b) => (a.date || "z").localeCompare(b.date || "z"))
            : rows
          ).map(tile)}
        </>
      )}
      {automation && (
        <>
          <h3>Run history</h3>
          {s.items
            .filter((x) => x.kind === "Log")
            .map((x) => (
              <button
                key={x._id}
                className="card"
                onClick={() => type(x.body || "")}
              >
                {x.status} · {x.title} · Load to retry
              </button>
            ))}
        </>
      )}
    </div>
  );
}
