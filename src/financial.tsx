import React, { useEffect, useState, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  ClipboardList,
  Download,
  FileUp,
  Landmark,
  Plus,
  RefreshCw,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  ComposedChart,
  Area,
  Bar,
  Line,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import {
  type WorkspaceV1,
  type RequestOptions,
  type PageV1,
  type createV1Client,
} from "./api/v1";
import { Button } from "./ui/button";
import "./financial.css";

type API = ReturnType<typeof createV1Client>;
export type Account = { id: string; name: string; currency: string };
type Project = { id: string; title: string };
type Balance = {
  account_id: string;
  balance: string;
  entries: number;
  currency: string;
};
type Criteria = {
  currency: string;
  start: string;
  end: string;
  account_id?: string;
  category?: string;
  project_id?: string;
  origin?: string;
};
export type Entry = {
  id: string;
  account_id: string;
  amount: string;
  category: string;
  description: string | null;
  project_id: string | null;
  occurred_at: string;
  external_ref: string | null;
  notes: string | null;
  product: string | null;
  origin: "manual" | "import";
};
export type Budget = {
  id: string;
  account_id: string;
  category: string;
  amount: string;
  starts_on: string;
  ends_on: string;
  spent: string;
  remaining: string;
  usage: string | null;
};
type Rule = {
  id: string;
  account_id: string;
  category: string;
  amount: string;
  description: string;
  project_id: string | null;
  frequency: string;
  next_on: string;
};
type Totals = {
  revenue: string;
  expenses: string;
  net: string;
  margin: string | null;
  sales: string;
  sale_count: number;
  entries: number;
  imported: number;
};
type PeriodTotals = Totals & { label: string };
type Data = {
  period: Criteria;
  generated_at: string;
  latest_entry: string | null;
  previous_start: string;
  previous_end: string;
  current: Totals;
  previous: Totals;
  monthly: PeriodTotals[];
  yearly: PeriodTotals[];
  growth: Record<string, string | null>;
  spending: { category: string; expenses: string; change: string }[];
  projects: {
    project_id: string;
    title: string;
    tasks: number;
    completed: number;
    percent: string | null;
  }[];
  budgets: Budget[];
};
type Preview = {
  rows: (Entry & { row: number })[];
  errors: { row: number; message: string }[];
  imported: number;
};
type Point = {
  month: string;
  actual: string | null;
  projected: string | null;
  low: string | null;
  high: string | null;
};
type Projection = {
  history: Point[];
  forecast: Point[];
  model: string;
  explanation: string;
  scenario: {
    metric: string;
    period: Criteria;
    adjustment: string;
    buffer: string;
    horizon: number;
  };
};
type Saved = {
  id: string;
  created_at: string;
  starts_on: string;
  ends_on: string;
  summary: Data;
};
type Run = { id: string; created_at: string; predictions: Projection };
type Answer = {
  source: string;
  answer: string;
  calculation: string;
  data: Data;
};
const tabs = [
  "Analytics",
  "Transactions",
  "Budgets",
  "Recurring",
  "Forecasting",
  "Financial reports",
  "AI insights",
] as const;
type Tab = (typeof tabs)[number];
const labels: Record<string, string> = {
  revenue: "Revenue",
  expenses: "Expenses",
  cash_flow: "Cash flow",
  sales: "Product sales",
  budget: "Budget planning",
};
const stamp = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const today = () => new Date().toISOString().slice(0, 10);
const yearAgo = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
};
const percent = (s: string | null) => (s == null ? "—" : s + "%");
function money(s: string | null, unit = "") {
  if (s == null) return "—";
  const [whole, part = ""] = s.split(".");
  const decimals = part.replace(/0+$/, "").padEnd(2, "0");
  return (
    (unit ? unit + " " : "") +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    "." +
    decimals
  );
}
const value = (f: FormData, k: string) => String(f.get(k) || "").trim();
const hash = (t: Tab) =>
  t === "Analytics"
    ? "analytics"
    : t === "Forecasting"
      ? "forecasting"
      : "finance";
const csvHeader =
  "date,amount,currency,category,description,reference,notes,product,project_id";
function file(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1800);
}
function Grid({
  heads,
  rows,
  label,
}: {
  heads: string[];
  rows: React.ReactNode[][];
  label: string;
}) {
  return (
    <div className="fin-table" tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No matching records.</p>}
    </div>
  );
}
function Trend({
  data,
  projection,
}: {
  data?: PeriodTotals[];
  projection?: Projection;
}) {
  const reduce = useReducedMotion();
  const points:
    | {
        label: string;
        actual?: number | null;
        projected?: number | null;
        interval?: [number, number] | null;
        revenue?: number;
        expenses?: number;
        net?: number;
      }[]
    | undefined = projection
    ? [...projection.history, ...projection.forecast].map((p) => ({
        label: p.month,
        actual: p.actual === null ? null : Number(p.actual),
        projected: p.projected === null ? null : Number(p.projected),
        interval:
          p.low == null || p.high == null
            ? null
            : [Number(p.low), Number(p.high)],
      }))
    : data?.map((p) => ({
        label: p.label,
        revenue: Number(p.revenue),
        expenses: Number(p.expenses),
        net: Number(p.net),
      }));
  if (!points?.length) return <p>No recorded history in this period.</p>;
  return (
    <div
      className="fin-chart"
      role="group"
      aria-label={
        projection
          ? "Actual and projected values. Exact values below."
          : "Cash flow by reporting period. Exact values below."
      }
    >
      <div className="fin-legend">
        {(projection
          ? [
              "Actual",
              "Projected",
              ...(projection.forecast.some((p) => p.low != null)
                ? ["95% prediction interval"]
                : []),
            ]
          : ["Revenue", "Expenses", "Net cash flow"]
        ).map((s, i) => (
          <span key={s}>
            <i style={{ background: ["#25a89a", "#9180ed", "#e29a45"][i] }} />
            {s}
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={240} minWidth={0}>
        <ComposedChart data={points} margin={{ left: 3, right: 16, top: 12 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--muted)" }}
            axisLine={false}
            tickLine={false}
            minTickGap={20}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--muted)" }}
            axisLine={false}
            tickLine={false}
            width={56}
            tickFormatter={(n) =>
              Number(n).toLocaleString(undefined, { notation: "compact" })
            }
          />
          <Tooltip
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 10,
            }}
            cursor={{ fill: "var(--tint)" }}
          />
          {projection ? (
            <>
              {projection.forecast.some((p) => p.low != null) && (
                <Area
                  name="95% prediction interval"
                  type="linear"
                  dataKey="interval"
                  fill="#e29a45"
                  stroke="none"
                  fillOpacity={0.22}
                  isAnimationActive={false}
                />
              )}
              <Line
                name="Actual"
                type="linear"
                dataKey="actual"
                stroke="#25a89a"
                strokeWidth={3}
                isAnimationActive={!reduce}
              />
              <Line
                name="Projected"
                type="linear"
                dataKey="projected"
                strokeDasharray="6 4"
                stroke="#9180ed"
                strokeWidth={3}
                isAnimationActive={!reduce}
              />
            </>
          ) : (
            <>
              <Bar
                name="Revenue"
                dataKey="revenue"
                fill="#25a89a"
                maxBarSize={40}
                radius={[5, 5, 0, 0]}
                isAnimationActive={!reduce}
              />
              <Bar
                name="Expenses"
                dataKey="expenses"
                fill="#9180ed"
                maxBarSize={40}
                radius={[5, 5, 0, 0]}
                isAnimationActive={!reduce}
              />
              <Line
                name="Net cash flow"
                type="linear"
                dataKey="net"
                stroke="#e29a45"
                strokeWidth={3}
                isAnimationActive={!reduce}
              />
            </>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
function BudgetList({
  items,
  edit,
  remove,
  account,
}: {
  items: Budget[];
  edit?: (b: Budget) => void;
  remove?: (id: string) => void;
  account: (id: string) => string;
}) {
  return (
    <div className="fin-grid">
      {items.map((b) => (
        <div className="fin-card fin-stack" key={b.id}>
          <div className="fin-row">
            <strong>{b.category}</strong>
            <b>{percent(b.usage)}</b>
          </div>
          <small>
            {account(b.account_id)} · {b.starts_on} – {b.ends_on}
          </small>
          <progress
            max={100}
            value={Math.min(100, Number(b.usage))}
            aria-label={b.category + " usage"}
          />
          <p>
            {money(b.spent)} spent of {money(b.amount)}
          </p>
          <strong
            className={
              b.remaining.startsWith("-") ? "fin-negative" : "fin-positive"
            }
          >
            {money(b.remaining)} remaining
          </strong>
          {edit && (
            <div className="fin-tools">
              <button onClick={() => edit(b)}>Edit budget</button>
              <button onClick={() => remove?.(b.id)}>Archive</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
function scopeText(
  period: Criteria,
  account: (id: string) => string,
  projects: Project[],
) {
  return [
    period.account_id ? account(period.account_id) : "All accounts",
    period.category ? "Category · " + period.category : "",
    period.origin === "import"
      ? "Imported only"
      : period.origin === "manual"
        ? "Manual only"
        : "",
    period.project_id
      ? "Project · " +
        (projects.find((p) => p.id === period.project_id)?.title ||
          period.project_id)
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function Summary({
  data,
  account,
}: {
  data: Data;
  account: (id: string) => string;
}) {
  const [yearly, group] = useState(false);
  const cur = data.current,
    rows = yearly ? data.yearly : data.monthly,
    unit = data.period.currency;
  return (
    <div className="fin-stack">
      <div className="fin-row">
        <h3>Cash-basis profit and loss · {unit}</h3>
        <small>
          {data.period.start} – {data.period.end} UTC ·{" "}
          {scopeText(
            data.period,
            account,
            data.projects.map((p) => ({ id: p.project_id, title: p.title })),
          )}
        </small>
      </div>
      <small>
        {cur.entries} posted · {cur.entries - cur.imported} manual ·{" "}
        {cur.imported} imported · Computed {stamp(data.generated_at)} · Latest
        transaction{" "}
        {data.latest_entry ? stamp(data.latest_entry) : "unavailable"}
      </small>
      {!cur.entries && !cur.sale_count ? (
        <div className="fin-card">
          No posted records for these filters. Add transactions or import a CSV
          to begin.
        </div>
      ) : (
        <>
          <div className="fin-cards">
            {(["revenue", "expenses", "net", "sales"] as const).map((k, i) => {
              const Icon = [ArrowDownLeft, ArrowUpRight, Wallet, ClipboardList][
                i
              ];
              return (
                <article className="fin-card" key={k}>
                  <div className="fin-row">
                    <small>{k === "net" ? "Net profit" : labels[k]}</small>
                    <Icon />
                  </div>
                  <h3>{money(cur[k])}</h3>
                  <small>
                    {k === "net"
                      ? "Margin " + percent(cur.margin)
                      : k === "sales"
                        ? cur.sale_count + " sales"
                        : data.growth[k] == null
                          ? "No comparison"
                          : percent(data.growth[k]) + " growth"}
                  </small>
                </article>
              );
            })}
          </div>
          <div className="fin-card fin-stack">
            <div className="fin-row">
              <h3>Cash flow</h3>
              <div className="fin-tools">
                {["Monthly", "Yearly"].map((s, i) => (
                  <button
                    key={s}
                    aria-pressed={yearly === !!i}
                    onClick={() => group(!!i)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <Trend data={rows} />
            <small>
              Only periods with records are shown. Product sales are tracked
              separately and never added to revenue a second time.
            </small>
            <Grid
              label="Cash flow data"
              heads={[
                "Period",
                "Revenue",
                "Expenses",
                "Net",
                "Margin",
                "Sales",
              ]}
              rows={rows.map((r) => [
                r.label,
                money(r.revenue),
                money(r.expenses),
                money(r.net),
                percent(r.margin),
                money(r.sales),
              ])}
            />
          </div>
          <div className="fin-grid">
            <div className="fin-card fin-stack">
              <h3>Period comparison</h3>
              <small>
                Compared with {data.previous_start} – {data.previous_end}
              </small>
              <Grid
                label="Growth"
                heads={["Metric", "Previous", "Growth"]}
                rows={(["revenue", "expenses", "net", "sales"] as const).map(
                  (k) => [
                    labels[k] || "Net profit",
                    money(data.previous[k]),
                    percent(data.growth[k]),
                  ],
                )}
              />
              <small>
                Growth requires observations in both periods and a positive
                baseline.
              </small>
            </div>
            <div className="fin-card fin-stack">
              <h3>Category spending</h3>
              <Grid
                label="Expenses by category"
                heads={["Category", "Spent", "Change"]}
                rows={data.spending.map((r) => [
                  r.category,
                  money(r.expenses),
                  data.previous.entries ? money(r.change) : "—",
                ])}
              />
            </div>
          </div>
        </>
      )}
      <div className="fin-row">
        <h3>Budget usage</h3>
        <small>Full budget cycles overlapping this period</small>
      </div>
      {data.budgets.length ? (
        <BudgetList items={data.budgets} account={account} />
      ) : (
        <p>
          No matching budgets. Clear project and source filters to compare full
          cycles.
        </p>
      )}
      <div className="fin-row">
        <h3>Project progress</h3>
        <small>
          Current task status at report time · independent of transaction dates
        </small>
      </div>
      <div className="fin-grid">
        {data.projects.map((p) => (
          <div key={p.project_id} className="fin-card fin-stack">
            <div className="fin-row">
              <strong>{p.title}</strong>
              <small>
                {p.completed} / {p.tasks} tasks · {percent(p.percent)}
              </small>
            </div>
            <progress
              aria-label={p.title + " completion"}
              value={p.completed}
              max={p.tasks || 1}
            />
          </div>
        ))}
      </div>
      {!data.projects.length && <p>No active projects.</p>}
    </div>
  );
}
function Forecast({ p, scope }: { p: Projection; scope: string }) {
  return (
    <div className="fin-stack fin-card">
      <h3>
        {labels[p.scenario.metric]} · {p.scenario.period.currency}
      </h3>
      <small>
        {p.model} · {p.scenario.period.start} – {p.scenario.period.end} UTC ·{" "}
        {scope}
      </small>
      <p>{p.explanation}</p>
      {!!p.forecast.length && (
        <>
          <Trend projection={p} />
          <Grid
            label="Forecast results"
            heads={["Month", "Actual", "Projected", "Lower", "Upper"]}
            rows={[...p.history, ...p.forecast].map((r) => [
              r.month,
              money(r.actual),
              money(r.projected),
              money(r.low),
              money(r.high),
            ])}
          />
        </>
      )}
    </div>
  );
}
export default function FinancialWorkspace({
  initialCurrency,
  selectedEntry,
  onSection,
  space,
  api,
}: {
  space: WorkspaceV1;
  api: API;
  initialCurrency?: string;
  selectedEntry?: Entry;
  onSection?: (section: string) => void;
}) {
  const initial =
    location.hash === "#budgets"
      ? "Budgets"
      : location.hash === "#forecasting"
        ? "Forecasting"
        : location.hash === "#finance"
          ? "Transactions"
          : "Analytics";
  const [tab, select] = useState<Tab>(initial),
    reduce = useReducedMotion();
  const [accounts, setAccounts] = useState<Account[]>([]),
    [currencies, units] = useState<string[]>([]),
    [balances, book] = useState<Balance[]>([]),
    [categories, cats] = useState<string[]>([]),
    [projects, teams] = useState<Project[]>([]);
  const [filter, setFilter] = useState<Criteria>({
      currency: initialCurrency || "INR",
      start: yearAgo(),
      end: today(),
    }),
    [overview, show] = useState<Data>(),
    [entries, list] = useState<PageV1<Entry>>(),
    [budgets, limits] = useState<Budget[]>([]),
    [recurring, rules] = useState<Rule[]>([]);
  const [reports, records] = useState<Saved[]>([]),
    [saved, read] = useState<Data>(),
    [runs, previous] = useState<Run[]>([]),
    [forecast, predict] = useState<Projection>(),
    [metric, measure] = useState("revenue"),
    [answer, explain] = useState<Answer>();
  const [editing, edit] = useState<Entry | undefined>(selectedEntry),
    [budget, changeBudget] = useState<Budget>(),
    [rule, changeRule] = useState<Rule>(),
    [accountEdit, rename] = useState<Account>();
  const [query, search] = useState(""),
    [direction, side] = useState(""),
    [csv, setCsv] = useState<{ account_id: string; csv_text: string }>(),
    [preview, review] = useState<Preview>();
  const [busy, wait] = useState("Loading records…"),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  const lock = useRef(false),
    controller = useRef(new AbortController());
  const call = <T,>(path: string, opts: RequestOptions = {}) =>
    api.request<T>(path, {
      ...opts,
      workspace: space.id,
      signal: controller.current.signal,
    });
  async function pages<T>(path: string) {
    const a: T[] = [];
    for (;;) {
      const p = await call<PageV1<T>>(path + "?limit=100&offset=" + a.length);
      a.push(...p.items);
      if (!p.items.length || !p.has_more) return a;
    }
  }
  const finance = "/finance",
    tx = finance + "/transactions",
    runPath = "/forecasting/runs";
  const form =
    (
      fn: (f: FormData, el: HTMLFormElement) => Promise<void>,
      label = "Saving…",
    ) =>
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const el = e.currentTarget,
        f = new FormData(el);
      void run(() => fn(f, el), label);
    };
  async function run(fn: () => Promise<void>, label = "Loading records…") {
    if (lock.current) return;
    lock.current = true;
    wait(label);
    fail("");
    tell("");
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Request failed");
    } finally {
      lock.current = false;
      wait("");
    }
  }
  function params(f: Criteria, q: string, dir: string) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, q, direction: dir }))
      if (v) p.set(k, v);
    return p.toString().replaceAll(".", "%2E");
  }
  async function ledger(f = filter, n = 0, q = query, dir = direction) {
    list(
      await call<PageV1<Entry>>(
        tx + "?" + params(f, q, dir) + "&limit=15&offset=" + n,
      ),
    );
  }
  async function load(target: Tab, f: Criteria) {
    if (target === "Transactions") await ledger(f);
    if (target === "Analytics" || target === "Financial reports")
      show(await call<Data>("/analytics/dashboard", { body: { ...f } }));
    if (target === "Budgets") limits(await call<Budget[]>("/finance/budgets"));
    if (target === "Recurring") rules(await pages<Rule>("/finance/recurring"));
    if (target === "Financial reports")
      records(
        (await call<PageV1<Saved>>("/finance/reports?limit=30")).items.filter(
          (r) => r.summary.period,
        ),
      );
    if (target === "Forecasting")
      previous(
        (await call<PageV1<Run>>(runPath + "?limit=30")).items.filter(
          (r) => r.predictions?.scenario,
        ),
      );
  }
  async function refresh(target = tab, f = filter) {
    const [a, b, c] = await Promise.all([
      pages<Account>("/finance/accounts"),
      call<Balance[]>("/finance/balances"),
      call<string[]>("/finance/categories"),
    ]);
    setAccounts(a);
    book(b);
    cats(c);
    if (!a.length) return;
    const used = a.some((x) => x.currency === f.currency)
      ? f
      : { currency: a[0].currency, start: f.start, end: f.end };
    setFilter(used);
    await load(target, used);
  }
  async function init() {
    const [curr, pr] = await Promise.all([
      call<string[]>("/finance/currencies"),
      pages<Project>("/projects"),
    ]);
    units(curr);
    teams(pr);
    await refresh();
  }
  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    queueMicrotask(() => {
      if (!active.signal.aborted) void run(init);
    });
    return () => active.abort();
  }, []);
  const title = (id: string) => {
    const a = accounts.find((a) => a.id === id);
    return a ? a.name + " · " + a.currency : "Archived account";
  };
  const accSelect = (id?: string) => (
    <label>
      Account
      <select
        name="account_id"
        required
        defaultValue={
          id ||
          filter.account_id ||
          accounts.find((a) => a.currency === filter.currency)?.id
        }
        disabled={!!editing}
      >
        {accounts.map((a) => (
          <option value={a.id} key={a.id}>
            {title(a.id)}
          </option>
        ))}
      </select>
    </label>
  );
  const projectSelect = (id?: string | null) => (
    <label>
      Project
      <select name="project_id" defaultValue={id || ""}>
        <option value="">Unassigned</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </select>
    </label>
  );
  const catInput = (s?: string) => (
    <label>
      Category
      <input
        name="category"
        list="fin-cats"
        maxLength={200}
        required
        defaultValue={s || filter.category || ""}
        placeholder="e.g. Software"
      />
    </label>
  );
  const amount = (s?: string, b = false) => (
    <label>
      {b ? "Budget amount" : "Signed amount"}
      <input
        name="amount"
        type="number"
        step="0.0001"
        min={b ? "0.0001" : undefined}
        required
        defaultValue={s}
        placeholder={b ? "Spending limit" : "Positive income, negative expense"}
      />
    </label>
  );
  const description = (s?: string | null) => (
    <label>
      Description
      <input
        required
        maxLength={200}
        name="description"
        defaultValue={s || ""}
      />
    </label>
  );
  const accountsInUnit = accounts.filter((a) => a.currency === filter.currency);
  function switchTab(t: Tab) {
    void run(async () => {
      select(t);
      onSection?.(t === "Analytics" || t === "Forecasting" ? t : "Finance");
      read(undefined);
      explain(undefined);
      predict(undefined);
      edit(undefined);
      changeBudget(undefined);
      changeRule(undefined);
      setCsv(undefined);
      review(undefined);
      show(undefined);
      list(undefined);
      window.history.replaceState(null, "", "#" + hash(t));
      await load(t, filter);
    });
  }
  function remove(path: string, message: string) {
    if (confirm(message))
      void run(async () => {
        await call(path, { method: "DELETE" });
        edit(undefined);
        changeRule(undefined);
        changeBudget(undefined);
        await refresh();
        tell("Record removed from active records.");
      });
  }
  async function applyPeriod(next: Criteria) {
    await load(tab, next);
    setFilter(next);
    read(undefined);
    predict(undefined);
    explain(undefined);
  }
  const filtered = !["Recurring", "Budgets"].includes(tab);
  const queryLabel = [
    filter.currency,
    filter.start + " – " + filter.end,
    scopeText(filter, title, projects),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="fin">
      <div className="fin-banner">
        <div className="fin-row">
          <span className="fin-eyebrow">
            <Landmark />
            {space.name} / Finance
          </span>
          <button onClick={() => void run(init)} disabled={!!busy}>
            <RefreshCw /> Refresh
          </button>
        </div>
        <div className="fin-row">
          <h2>{tab === "Analytics" ? "Business analytics" : tab}</h2>
          <small>Private · Owners and admins</small>
        </div>
        <div className="fin-tools">
          {tabs.map((t) => (
            <button
              key={t}
              disabled={!!busy}
              aria-pressed={t === tab}
              onClick={() => switchTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {busy && (
        <div role="status" className="fin-feedback">
          {busy}
        </div>
      )}
      {notice && (
        <div role="status" className="fin-feedback">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert">
          {error} <button onClick={() => void run(init)}>Reload data</button>
        </div>
      )}
      <fieldset className="fin-stack" disabled={!!busy}>
        <datalist id="fin-cats">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <details className="fin-card" open={!accounts.length || !!accountEdit}>
          <summary>Accounts and all-time balances ({accounts.length})</summary>
          <p>
            Balances are the sum of posted entries. Keep transfers and estimates
            outside this cash-basis ledger.
          </p>
          {accounts.length > 0 && (
            <Grid
              label="Account balances"
              heads={["Account", "Currency", "Entries", "Balance", "Manage"]}
              rows={accounts.map((a) => {
                const b = balances.find((x) => x.account_id === a.id);
                return [
                  a.name,
                  a.currency,
                  b?.entries,
                  b ? money(b.balance) : "—",
                  <button onClick={() => rename(a)}>Rename</button>,
                ];
              })}
            />
          )}
          <form
            className="fin-controls"
            key={accountEdit?.id || currencies.join("")}
            onSubmit={form(async (f, el) => {
              const name = value(f, "name"),
                currency = value(f, "currency");
              const a = await call<Account>(
                "/finance/accounts" + (accountEdit ? "/" + accountEdit.id : ""),
                {
                  method: accountEdit ? "PATCH" : "POST",
                  body: accountEdit ? { name } : { name, currency },
                },
              );
              el.reset();
              rename(undefined);
              await refresh(
                tab,
                accountEdit
                  ? filter
                  : {
                      currency: a.currency,
                      start: filter.start,
                      end: filter.end,
                      account_id: a.id,
                    },
              );
              tell("Account saved");
            })}
          >
            <label>
              Account name
              <input
                required
                name="name"
                maxLength={200}
                defaultValue={accountEdit?.name}
                placeholder="Operating account"
              />
            </label>
            {!accountEdit && (
              <label>
                Currency
                <select name="currency" defaultValue={filter.currency}>
                  {currencies.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
            <Button>{accountEdit ? "Update account" : "Create account"}</Button>
            {accountEdit && (
              <button type="button" onClick={() => rename(undefined)}>
                Cancel
              </button>
            )}
          </form>
        </details>
        {!!accounts.length && (
          <>
            {filtered && (
              <details className="fin-card fin-filters">
                <summary>Reporting filters · {queryLabel}</summary>
                <form
                  className="fin-controls"
                  key={JSON.stringify(filter)}
                  onSubmit={form(async (f) => {
                    const next: Criteria = {
                      start: value(f, "start"),
                      end: value(f, "end"),
                      currency: value(f, "currency"),
                    };
                    const id = value(f, "account_id"),
                      acc = accounts.find((a) => a.id === id);
                    if (acc) {
                      next.account_id = id;
                      next.currency = acc.currency;
                    }
                    if (value(f, "category"))
                      next.category = value(f, "category");
                    if (value(f, "project_id"))
                      next.project_id = value(f, "project_id");
                    if (value(f, "origin")) next.origin = value(f, "origin");
                    await applyPeriod(next);
                  }, "Applying filters…")}
                >
                  <label>
                    From
                    <input
                      name="start"
                      type="date"
                      required
                      max={today()}
                      defaultValue={filter.start}
                    />
                  </label>
                  <label>
                    Through
                    <input
                      name="end"
                      type="date"
                      required
                      max={today()}
                      defaultValue={filter.end}
                    />
                  </label>
                  <label>
                    Reporting currency
                    <select name="currency" defaultValue={filter.currency}>
                      {[...new Set(accounts.map((a) => a.currency))].map(
                        (x) => (
                          <option key={x}>{x}</option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    Filter account
                    <select name="account_id" defaultValue={filter.account_id}>
                      <option value="">All in selected currency</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {title(a.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Filter category
                    <select name="category" defaultValue={filter.category}>
                      <option value="">All categories</option>
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Filter project
                    <select name="project_id" defaultValue={filter.project_id}>
                      <option value="">All projects</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Record source
                    <select name="origin" defaultValue={filter.origin}>
                      <option value="">All posted entries</option>
                      <option value="manual">Manual</option>
                      <option value="import">Imported</option>
                    </select>
                  </label>
                  <Button>Apply filters</Button>
                </form>
                <div className="fin-tools">
                  {[
                    "This month",
                    "Year to date",
                    "Last 12 complete months",
                  ].map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        void run(() => {
                          const first = today().slice(0, 8) + "01";
                          return applyPeriod({
                            ...filter,
                            start:
                              i === 0
                                ? first
                                : i === 1
                                  ? first.slice(0, 4) + "-01-01"
                                  : yearAgo(),
                            end:
                              i === 2
                                ? new Date(Date.parse(first) - 86400000)
                                    .toISOString()
                                    .slice(0, 10)
                                : today(),
                          });
                        }, "Changing period…")
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small>
                  Selecting a specific account uses its currency. Dates are
                  inclusive in UTC.
                </small>
              </details>
            )}
            <motion.div
              className="fin-stack"
              key={tab}
              initial={reduce ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              {tab === "Analytics" && overview && (
                <Summary data={overview} account={title} />
              )}
              {tab === "Transactions" && (
                <>
                  <div className="fin-card fin-stack">
                    <div className="fin-row">
                      <h3>
                        {editing
                          ? "Correct transaction"
                          : "Record a transaction"}
                      </h3>
                      <small>
                        Posted amounts only · Up to four decimal places
                      </small>
                    </div>
                    <form
                      className="fin-controls"
                      key={
                        editing?.id ||
                        "new" + filter.currency + filter.account_id
                      }
                      onSubmit={form(async (f, el) => {
                        const d = value(f, "occurred_at"),
                          body = {
                            amount: value(f, "amount"),
                            description: value(f, "description"),
                            category: value(f, "category"),
                            project_id: value(f, "project_id") || null,
                            product: value(f, "product") || null,
                            notes: value(f, "notes") || null,
                            external_ref: value(f, "reference") || null,
                            occurred_at:
                              editing?.occurred_at.slice(0, 10) === d
                                ? editing.occurred_at
                                : d + "T00:00:00Z",
                          };
                        const row = await call<Entry>(
                          tx + (editing ? "/" + editing.id : ""),
                          {
                            method: editing ? "PATCH" : "POST",
                            body: editing
                              ? body
                              : { ...body, account_id: value(f, "account_id") },
                          },
                        );
                        edit(undefined);
                        el.reset();
                        await refresh();
                        tell(
                          "Saved to " +
                            title(row.account_id) +
                            ". The list follows the active filters.",
                        );
                      })}
                    >
                      {accSelect(editing?.account_id)}
                      {description(editing?.description)}
                      {amount(editing?.amount)}
                      {catInput(editing?.category)}
                      <label>
                        Transaction date
                        <input
                          type="date"
                          required
                          name="occurred_at"
                          max={today()}
                          defaultValue={
                            editing?.occurred_at.slice(0, 10) || today()
                          }
                        />
                      </label>
                      {projectSelect(editing?.project_id)}
                      <label>
                        Reference ID
                        <input
                          name="reference"
                          maxLength={200}
                          defaultValue={editing?.external_ref || ""}
                        />
                      </label>
                      <label>
                        Product sold (income only)
                        <input
                          maxLength={200}
                          name="product"
                          placeholder="Leave blank for non-sales"
                          defaultValue={editing?.product || ""}
                        />
                      </label>
                      <label>
                        Notes
                        <input
                          name="notes"
                          maxLength={2000}
                          defaultValue={editing?.notes || ""}
                        />
                      </label>
                      <Button>
                        <Plus />
                        {editing ? "Save correction" : "Save transaction"}
                      </Button>
                      {editing && (
                        <button type="button" onClick={() => edit(undefined)}>
                          Cancel
                        </button>
                      )}
                    </form>
                  </div>
                  <details className="fin-card">
                    <summary>Import CSV</summary>
                    <p>
                      UTF-8 · Maximum 500 rows. Use YYYY-MM-DD dates and signed
                      amounts. Required columns are date, amount, currency and
                      category. Check the preview before importing.
                    </p>
                    <div className="fin-tools">
                      <button
                        onClick={() =>
                          file(
                            new Blob([csvHeader + "\n"], { type: "text/csv" }),
                            "template.csv",
                          )
                        }
                      >
                        <Download />
                        Template
                      </button>
                    </div>
                    <form
                      className="fin-controls"
                      onChange={() => {
                        setCsv(undefined);
                        review(undefined);
                      }}
                      onSubmit={form(async (f) => {
                        const upload = f.get("file") as File;
                        if (!upload || upload.size > 500000)
                          throw Error("Choose a CSV under 500 KB.");
                        const body = {
                          csv_text: new TextDecoder("utf-8", {
                            fatal: true,
                          }).decode(await upload.arrayBuffer()),
                          account_id: value(f, "account_id"),
                        };
                        const result = await call<Preview>(
                          "/finance/import/preview",
                          { body },
                        );
                        setCsv(body);
                        review(result);
                      }, "Checking CSV…")}
                    >
                      <label>
                        Import account
                        <select
                          required
                          name="account_id"
                          defaultValue={
                            filter.account_id || accountsInUnit[0]?.id
                          }
                        >
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {title(a.id)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        CSV file
                        <input
                          required
                          type="file"
                          name="file"
                          accept=".csv,text/csv"
                        />
                      </label>
                      <Button>
                        <FileUp />
                        Validate CSV
                      </Button>
                    </form>
                    {preview && (
                      <div className="fin-stack">
                        <p>
                          {preview.rows.length} valid rows ·{" "}
                          {preview.errors.length} errors · {preview.imported}{" "}
                          imported
                        </p>
                        {!!preview.errors.length && (
                          <>
                            <Grid
                              label="Import errors"
                              heads={["Row", "Problem"]}
                              rows={preview.errors.map((e) => [
                                e.row,
                                e.message,
                              ])}
                            />
                            <button
                              onClick={() =>
                                file(
                                  new Blob([
                                    preview.errors
                                      .map((e) => e.row + " · " + e.message)
                                      .join("\n"),
                                  ]),
                                  "import-errors.txt",
                                )
                              }
                            >
                              Download errors
                            </button>
                          </>
                        )}
                        <Grid
                          label="CSV preview"
                          heads={[
                            "Row",
                            "Date",
                            "Description",
                            "Amount",
                            "Category",
                            "Reference",
                          ]}
                          rows={preview.rows.map((r) => [
                            r.row,
                            r.occurred_at.slice(0, 10),
                            r.description,
                            money(r.amount),
                            r.category,
                            r.external_ref,
                          ])}
                        />
                        {csv && !preview.errors.length && !preview.imported && (
                          <Button
                            onClick={() =>
                              void run(async () => {
                                const r = await call<Preview>(
                                  "/finance/import",
                                  { body: csv },
                                );
                                review(r);
                                if (r.imported) {
                                  setCsv(undefined);
                                  await refresh();
                                  tell(r.imported + " transactions imported");
                                }
                              }, "Importing…")
                            }
                          >
                            Confirm import
                          </Button>
                        )}
                      </div>
                    )}
                  </details>
                  <div className="fin-card fin-stack">
                    <form
                      className="fin-controls"
                      onSubmit={form(async (f) => {
                        const q = value(f, "query"),
                          d = value(f, "direction");
                        await ledger(filter, 0, q, d);
                        search(q);
                        side(d);
                      }, "Searching…")}
                    >
                      <label>
                        Search transactions
                        <input
                          name="query"
                          maxLength={200}
                          defaultValue={query}
                          placeholder="Reference, notes or product"
                        />
                      </label>
                      <label>
                        Direction
                        <select name="direction" defaultValue={direction}>
                          <option value="">Income and expenses</option>
                          <option value="income">Income</option>
                          <option value="expense">Expenses</option>
                        </select>
                      </label>
                      <Button>Search</Button>
                      <button
                        type="button"
                        onClick={() =>
                          void run(
                            async () =>
                              file(
                                await call<Blob>(
                                  "/finance/export?" +
                                    params(filter, query, direction),
                                ),
                                "transactions.csv",
                              ),
                            "Preparing CSV…",
                          )
                        }
                      >
                        <Download />
                        Export CSV
                      </button>
                    </form>
                    {entries && (
                      <>
                        <Grid
                          label="Transactions"
                          heads={[
                            "Date",
                            "Description",
                            "Category",
                            "Amount",
                            "Source",
                            "Account",
                            "Details",
                            "Actions",
                          ]}
                          rows={entries.items.map((r) => [
                            r.occurred_at.slice(0, 10),
                            r.description || "—",
                            r.category,
                            <b
                              className={
                                r.amount.startsWith("-")
                                  ? "fin-negative"
                                  : "fin-positive"
                              }
                            >
                              {money(r.amount, filter.currency)}
                            </b>,
                            r.origin === "import" ? "Imported" : "Manual",
                            title(r.account_id),
                            [
                              r.product,
                              r.external_ref,
                              r.notes,
                              projects.find((p) => p.id === r.project_id)
                                ?.title,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "—",
                            <div className="fin-tools">
                              <button
                                onClick={() => {
                                  edit(r);
                                  window.scrollTo(0, 0);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                onClick={() =>
                                  remove(
                                    tx + "/" + r.id,
                                    "Void this transaction? The original will remain in the audit history.",
                                  )
                                }
                              >
                                Delete
                              </button>
                            </div>,
                          ])}
                        />
                        <div className="fin-row">
                          <button
                            disabled={!entries.offset}
                            onClick={() =>
                              void run(() =>
                                ledger(filter, entries.offset - 15),
                              )
                            }
                          >
                            Previous
                          </button>
                          <small>Page {1 + entries.offset / 15}</small>
                          <button
                            disabled={!entries.has_more}
                            onClick={() =>
                              void run(() =>
                                ledger(filter, entries.offset + 15),
                              )
                            }
                          >
                            Next
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}
              {tab === "Budgets" && (
                <>
                  <div className="fin-card fin-stack">
                    <h3>
                      {budget ? "Edit spending limit" : "Set a category budget"}
                    </h3>
                    <small>
                      Account-wide spending over the exact dates below. Budgets
                      never create transactions.
                    </small>
                    <form
                      className="fin-controls"
                      key={budget?.id || "budget"}
                      onSubmit={form(async (f, el) => {
                        await call(
                          "/finance/budgets" + (budget ? "/" + budget.id : ""),
                          {
                            method: budget ? "PATCH" : "POST",
                            body: {
                              account_id: value(f, "account_id"),
                              category: value(f, "category"),
                              amount: value(f, "amount"),
                              starts_on: value(f, "starts_on"),
                              ends_on: value(f, "ends_on"),
                            },
                          },
                        );
                        changeBudget(undefined);
                        el.reset();
                        await refresh();
                        tell("Budget saved");
                      })}
                    >
                      {accSelect(budget?.account_id)}
                      {catInput(budget?.category)}
                      {amount(budget?.amount, true)}
                      <label>
                        Start date
                        <input
                          name="starts_on"
                          required
                          type="date"
                          defaultValue={
                            budget?.starts_on || today().slice(0, 8) + "01"
                          }
                        />
                      </label>
                      <label>
                        End date
                        <input
                          name="ends_on"
                          required
                          type="date"
                          defaultValue={budget?.ends_on}
                        />
                      </label>
                      <Button>Save budget</Button>
                      {budget && (
                        <button
                          type="button"
                          onClick={() => changeBudget(undefined)}
                        >
                          Cancel
                        </button>
                      )}
                    </form>
                  </div>
                  {budgets.length ? (
                    <BudgetList
                      items={budgets}
                      account={title}
                      edit={(b) => {
                        changeBudget(b);
                        window.scrollTo(0, 0);
                      }}
                      remove={(id) =>
                        remove("/finance/budgets/" + id, "Archive this budget?")
                      }
                    />
                  ) : (
                    <p>No active budgets.</p>
                  )}
                </>
              )}
              {tab === "Recurring" && (
                <>
                  <div className="fin-card fin-stack">
                    <h3>Recurring transactions</h3>
                    <p>
                      Definitions are reminders. Only a confirmed posting adds
                      an actual entry. There is no automatic scheduler.
                    </p>
                    <form
                      key={rule?.id || "recurring"}
                      className="fin-controls"
                      onSubmit={form(async (f, el) => {
                        await call(
                          "/finance/recurring" + (rule ? "/" + rule.id : ""),
                          {
                            method: rule ? "PATCH" : "POST",
                            body: {
                              account_id: value(f, "account_id"),
                              project_id: value(f, "project_id") || null,
                              category: value(f, "category"),
                              amount: value(f, "amount"),
                              description: value(f, "description"),
                              next_on: value(f, "next_on"),
                              frequency: value(f, "frequency"),
                            },
                          },
                        );
                        changeRule(undefined);
                        el.reset();
                        await refresh();
                        tell("Recurring definition saved");
                      })}
                    >
                      {accSelect(rule?.account_id)}
                      {description(rule?.description)}
                      {catInput(rule?.category)}
                      {amount(rule?.amount)}
                      {projectSelect(rule?.project_id)}
                      <label>
                        Frequency
                        <select
                          name="frequency"
                          defaultValue={rule?.frequency || "monthly"}
                        >
                          {["weekly", "monthly", "yearly"].map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Next due
                        <input
                          name="next_on"
                          type="date"
                          required
                          defaultValue={rule?.next_on || today()}
                        />
                      </label>
                      <Button>Save definition</Button>
                      {rule && (
                        <button
                          type="button"
                          onClick={() => changeRule(undefined)}
                        >
                          Cancel
                        </button>
                      )}
                    </form>
                  </div>
                  <Grid
                    label="Recurring definitions"
                    heads={[
                      "Due",
                      "Description",
                      "Account",
                      "Category",
                      "Amount",
                      "Repeat",
                      "Actions",
                    ]}
                    rows={recurring.map((r) => [
                      r.next_on,
                      r.description,
                      title(r.account_id),
                      r.category,
                      money(r.amount),
                      r.frequency,
                      <div className="fin-tools">
                        <button
                          disabled={r.next_on > today()}
                          onClick={() => {
                            if (
                              confirm(
                                "Record this occurrence as an actual transaction?",
                              )
                            )
                              void run(async () => {
                                const {
                                  account_id,
                                  project_id,
                                  category,
                                  description,
                                  amount,
                                  next_on,
                                  frequency,
                                } = r;
                                await call(
                                  "/finance/recurring/" + r.id + "/post",
                                  {
                                    body: {
                                      account_id,
                                      project_id,
                                      category,
                                      description,
                                      amount,
                                      next_on,
                                      frequency,
                                    },
                                  },
                                );
                                changeRule(undefined);
                                await refresh();
                                tell("Occurrence recorded");
                              });
                          }}
                        >
                          Post due
                        </button>
                        <button onClick={() => changeRule(r)}>Edit</button>
                        <button
                          onClick={() =>
                            remove(
                              "/finance/recurring/" + r.id,
                              "Archive this recurring definition?",
                            )
                          }
                        >
                          Archive
                        </button>
                      </div>,
                    ])}
                  />
                </>
              )}
              {tab === "Forecasting" && (
                <>
                  <div className="fin-card fin-stack">
                    <h3>Explore a scenario</h3>
                    <p>
                      Projections use up to 12 consecutive complete months with
                      recorded activity. A successful run saves a separate
                      scenario and a snapshot of the source report.
                    </p>
                    <form
                      className="fin-controls"
                      onSubmit={form(async (f) => {
                        predict(undefined);
                        const result = await call<Projection>(runPath, {
                          body: {
                            period: filter,
                            metric,
                            horizon: Number(value(f, "horizon")),
                            adjustment: value(f, "adjustment"),
                            buffer: value(f, "buffer") || "0",
                          },
                        });
                        predict(result);
                        if (result.forecast.length) {
                          await load(tab, filter);
                          tell("Scenario saved separately from actuals");
                        }
                      }, "Fitting monthly trend…")}
                    >
                      <label>
                        Metric
                        <select
                          value={metric}
                          onChange={(e) => {
                            measure(e.target.value);
                            predict(undefined);
                          }}
                        >
                          {Object.entries(labels).map(([k, v]) => (
                            <option value={k} key={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Future months
                        <input
                          type="number"
                          name="horizon"
                          required
                          min={1}
                          max={12}
                          defaultValue={3}
                        />
                      </label>
                      <label>
                        Baseline adjustment (%)
                        <input
                          type="number"
                          step="0.01"
                          name="adjustment"
                          min={-100}
                          max={metric === "cash_flow" ? 100 : 200}
                          defaultValue={0}
                          required
                        />
                      </label>
                      {metric === "budget" && (
                        <label>
                          Spending buffer (%)
                          <input
                            type="number"
                            step="0.01"
                            name="buffer"
                            min={0}
                            max={100}
                            defaultValue={0}
                            required
                          />
                        </label>
                      )}
                      <Button>
                        <ChartNoAxesCombined />
                        Run forecast
                      </Button>
                    </form>
                  </div>
                  {forecast && (
                    <Forecast
                      p={forecast}
                      scope={scopeText(
                        forecast.scenario.period,
                        title,
                        projects,
                      )}
                    />
                  )}
                  <div className="fin-card fin-stack">
                    <h3>Recent saved forecasts</h3>
                    {!runs.length && <small>No saved scenarios.</small>}
                    {runs.map((r) => (
                      <button
                        className="fin-history"
                        key={r.id}
                        onClick={() => predict(r.predictions)}
                      >
                        {labels[r.predictions.scenario.metric]} ·{" "}
                        {r.predictions.scenario.period.currency} ·{" "}
                        {stamp(r.created_at)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {tab === "Financial reports" && (
                <>
                  <div className="fin-card fin-stack">
                    <div className="fin-row">
                      <h3>
                        {saved
                          ? "Saved report · " + stamp(saved.generated_at)
                          : "Current report"}
                      </h3>
                      <div className="fin-tools">
                        {saved ? (
                          <button onClick={() => read(undefined)}>
                            Show current
                          </button>
                        ) : (
                          <Button
                            onClick={() =>
                              void run(async () => {
                                const snapshot = await call<Saved>(
                                  "/finance/reports",
                                  { body: { ...filter } },
                                );
                                await load(tab, filter);
                                read(snapshot.summary);
                                tell("Financial report saved");
                              })
                            }
                          >
                            Save report
                          </Button>
                        )}
                        <button onClick={() => window.print()}>
                          Print report
                        </button>
                      </div>
                    </div>
                    <label>
                      Recent snapshots
                      <select
                        aria-label="Recent snapshots"
                        value={
                          reports.find(
                            (r) =>
                              r.summary.generated_at === saved?.generated_at,
                          )?.id || ""
                        }
                        onChange={(e) =>
                          read(
                            reports.find((r) => r.id === e.target.value)
                              ?.summary,
                          )
                        }
                      >
                        <option value="">Current filters</option>
                        {reports.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.starts_on} – {r.ends_on} ·{" "}
                            {r.summary.period.currency} · {stamp(r.created_at)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {(saved || overview) && (
                    <Summary data={(saved || overview)!} account={title} />
                  )}
                </>
              )}
              {tab === "AI insights" && (
                <>
                  <div className="fin-card fin-stack">
                    <h3>Ask about your records</h3>
                    <p>
                      Local AI can select the topic from your question. The
                      server calculates the answer from authorized records. No
                      records are sent to an external model.
                    </p>
                    <form
                      className="fin-controls"
                      onSubmit={form(async (f) => {
                        explain(undefined);
                        explain(
                          await call<Answer>("/finance/insights", {
                            body: {
                              question: value(f, "question"),
                              period: filter,
                            },
                          }),
                        );
                      }, "Checking the selected records…")}
                    >
                      <label className="fin-question">
                        Finance question
                        <input
                          name="question"
                          required
                          maxLength={200}
                          placeholder="Which categories contributed most to expenses?"
                          list="fin-questions"
                        />
                      </label>
                      <datalist id="fin-questions">
                        {[
                          "What explains the change in expenses?",
                          "Which categories contributed most to spending?",
                          "What changed from the previous period?",
                          "Which budgets may need attention?",
                          "What is my profit margin?",
                        ].map((q) => (
                          <option key={q} value={q} />
                        ))}
                      </datalist>
                      <Button>
                        <Sparkles />
                        Ask about this period
                      </Button>
                    </form>
                    <small>
                      Use the reporting filters to choose dates. Answers
                      describe past activity and cannot guarantee future
                      results.
                    </small>
                  </div>
                  {answer && (
                    <>
                      <div className="fin-card fin-stack">
                        <small>
                          {answer.source} · {answer.data.current.entries}{" "}
                          transactions
                        </small>
                        <h3>{answer.answer}</h3>
                        <p>{answer.calculation}</p>
                        <small>
                          {answer.data.period.start} – {answer.data.period.end}{" "}
                          compared with {answer.data.previous_start} –{" "}
                          {answer.data.previous_end}
                        </small>
                      </div>
                      <Summary data={answer.data} account={title} />
                    </>
                  )}
                </>
              )}
            </motion.div>
          </>
        )}
      </fieldset>
    </div>
  );
}
