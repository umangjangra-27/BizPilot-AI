import React, { useState } from "react";
import {
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  Circle,
  Clock3,
  ReceiptText,
  Plus,
  ChartSpline,
  ListChecks,
} from "lucide-react";
import {
  day,
  totals,
  money as formatMoney,
  type Row,
  type WorkspaceState,
} from "./data";

type Actions = { go: (p: string) => void; edit: (r: Row) => void };
export const shortDate = (date: string) =>
  new Date(date + "T12:00").toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
  });
const compact = (n: number) =>
  n.toLocaleString("en-IN", { notation: "compact", maximumFractionDigits: 1 });
function axis(max: number) {
  const unit = 10 ** Math.floor(Math.log10(max || 1));
  return (Math.ceil((max / unit) * 2) * unit) / 2 || 1;
}
function Trend({
  currency,
  data,
  days,
  go,
}: {
  currency?: string;
  data: number[][];
  days: number;
  go: Actions["go"];
}) {
  const money = (n: number) => formatMoney(n, currency);
  const [focus, set] = useState<number | null>(null);
  const n = data.length,
    span = days / n;
  const max = axis(Math.max(...data.flatMap((p) => p.slice(0, 2))));
  const label = (i: number) => shortDate(day(1 - days + i * span));
  return (
    <section className="card trend">
      <div className="between">
        <h3>Financial overview</h3>
        <button aria-label="Open finance" onClick={() => go("Finance")}>
          <ArrowRight />
        </button>
      </div>
      <div className="legend">
        <span>Revenue</span>
        <span>Expenses</span>
        <small>{span === 1 ? "Daily" : span + "-day"} totals</small>
      </div>
      {!data.some(([a, b]) => a || b) ? (
        <div className="empty">
          <ChartSpline />
          <strong>No transactions in this period</strong>
          <small>Record revenue and expenses to see your trends.</small>
          <button className="link" onClick={() => go("Finance")}>
            Open finance <ArrowRight />
          </button>
        </div>
      ) : (
        <div className="graph" onMouseLeave={() => set(null)}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="gridline" style={{ bottom: i * 25 + "%" }}>
              <small>
                {!currency || currency === "INR" ? "₹" : currency + " "}
                {compact((max * i) / 4)}
              </small>
            </div>
          ))}
          <svg viewBox="0 0 700 210" preserveAspectRatio="none" aria-hidden>
            {["#7544ef", "#f69551"].map((color, k) => {
              const dx = 700 / (n - 1);
              const ys = data.map((p) => 210 - (p[k] / max) * 210);
              const d = ys
                .map((y, i) =>
                  i
                    ? "C" +
                      (i - 0.55) * dx +
                      " " +
                      ys[i - 1] +
                      " " +
                      (i - 0.45) * dx +
                      " " +
                      y +
                      " " +
                      i * dx +
                      " " +
                      y
                    : "M0 " + y,
                )
                .join(" ");
              return (
                <g key={color}>
                  <defs>
                    <linearGradient id={"fill" + k} x2="0" y2="1">
                      <stop stopColor={color} stopOpacity={k ? 0.08 : 0.18} />
                      <stop offset="1" stopColor={color} stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  <path d={d + " V210 H0 Z"} fill={"url(#fill" + k + ")"} />
                  <path
                    d={d}
                    stroke={color}
                    strokeWidth={2.5}
                    vectorEffect="non-scaling-stroke"
                    fill="none"
                  />
                </g>
              );
            })}
          </svg>
          {data.map((p, i) => (
            <React.Fragment key={i}>
              {((i % Math.ceil(n / 5) === 0 && i < n - 2) || i === n - 1) && (
                <small
                  className="tick"
                  style={{ left: (100 * i) / (n - 1) + "%" }}
                >
                  {label(i)}
                </small>
              )}
              <button
                aria-label={
                  label(i) +
                  " revenue " +
                  money(p[0]) +
                  " expenses " +
                  money(p[1])
                }
                style={{
                  left: (100 * i) / (n - 1) + "%",
                  width: 100 / (n - 1) + "%",
                }}
                onMouseEnter={() => set(i)}
                onFocus={() => set(i)}
                onBlur={() => set(null)}
                onClick={() => set(i)}
              >
                {focus === i && (
                  <>
                    <i />
                    {[0, 1].map((k) => (
                      <b
                        key={k}
                        style={{
                          bottom: (p[k] * 100) / max + "%",
                          background: k ? "#f69551" : "#7544ef",
                        }}
                      />
                    ))}
                    <span
                      style={i >= n / 2 ? { right: "60%" } : { left: "60%" }}
                    >
                      {label(i)}
                      {span > 1 &&
                        " – " + shortDate(day((i + 1) * span - days))}
                      <br />
                      Revenue {money(p[0])}
                      <br />
                      Expenses {money(p[1])}
                    </span>
                  </>
                )}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </section>
  );
}
export function Performance({
  s,
  go,
  edit,
  data,
  days,
  tasks,
  rows,
}: Actions & {
  s: WorkspaceState;
  data: number[][];
  days: number;
  tasks: Row[];
  rows: Row[];
}) {
  const money = (n: number) => formatMoney(n, s.currency);
  const entries = rows
    .filter((r) => r.date! > day(-days))
    .sort((a, b) => b.date!.localeCompare(a.date!));
  const spent =
    s.activeSpent ?? totals(rows.filter((r) => r.date! > day(-30)))[1];
  const ratio = s.budget ? (spent / s.budget) * 100 : 0;
  return (
    <div className="insights">
      {!s.hideFinance && (
        <Trend currency={s.currency} data={data} days={days} go={go} />
      )}
      <section className="card priorities">
        <div className="between">
          <h3>
            Upcoming tasks <sup>{tasks.length}</sup>
          </h3>
          <button className="link" onClick={() => go("Tasks")}>
            View all <ArrowRight />
          </button>
        </div>
        {tasks.slice(0, 4).map((t) => (
          <button className="priority" key={t._id} onClick={() => edit(t)}>
            {t.status === "In progress" ? <Clock3 /> : <Circle />}
            <span>
              <strong>{t.title}</strong>
              <small className={t.date && t.date < day() ? "late" : ""}>
                {!t.date
                  ? "No deadline"
                  : t.date === day()
                    ? "Today"
                    : t.date === day(1)
                      ? "Tomorrow"
                      : shortDate(t.date)}
              </small>
            </span>
            <small className={"flag " + t.priority}>{t.priority}</small>
          </button>
        ))}
        {!s.readOnly && tasks.length > 0 && (
          <button
            className="link newTask"
            onClick={() =>
              edit({
                _id: "",
                kind: "Tasks",
                title: "",
                status: "To do",
                priority: "Medium",
                date: day(),
              })
            }
          >
            <Plus /> Add task
          </button>
        )}
        {!tasks.length && (
          <div className="empty">
            <ListChecks />
            <strong>No upcoming tasks</strong>
            <button className="link" onClick={() => go("Tasks")}>
              {s.readOnly ? (
                "View tasks"
              ) : (
                <>
                  <Plus /> Plan your next task
                </>
              )}
            </button>
          </div>
        )}
      </section>
      {!s.hideFinance && (
        <>
          <section className="card ledger">
            <div className="between">
              <h3>Recent transactions</h3>
              <button className="link" onClick={() => go("Finance")}>
                View all <ArrowRight />
              </button>
            </div>
            {entries.slice(0, 4).map((x) => (
              <button key={x._id} onClick={() => edit(x)} className="entry">
                {x.status === "Revenue" ? <ArrowDownLeft /> : <ArrowUpRight />}
                <span>{x.title}</span>
                <small>{shortDate(x.date!)}</small>
                <strong className={x.status === "Revenue" ? "income" : ""}>
                  {x.status === "Revenue" ? "+" : "−"}
                  {money(x.amount!)}
                </strong>
              </button>
            ))}
            {entries.length === 0 && (
              <div className="empty">
                <ReceiptText />
                No transactions yet
              </div>
            )}
          </section>
          <section className="card budget">
            <div className="between">
              <h3>Expense budget</h3>
              <small>
                {s.activeSpent === undefined
                  ? "Last 30 days"
                  : "Active budgets"}
              </small>
            </div>
            {s.budget ? (
              <>
                <div
                  className="ring"
                  style={{
                    background:
                      "conic-gradient(" +
                      (ratio > 100 ? "#df684a" : "#7442f5") +
                      " " +
                      Math.min(ratio, 100) +
                      "%,#f0ecfc 0)",
                  }}
                >
                  <b>
                    {ratio.toFixed(0)}%<small>used</small>
                  </b>
                </div>
                <div className="between">
                  <small>Spent</small>
                  <strong>{money(spent)}</strong>
                </div>
                <div className="between">
                  <small>
                    {spent > s.budget ? "Over budget" : "Remaining"}
                  </small>
                  <strong>{money(Math.abs(s.budget - spent))}</strong>
                </div>
              </>
            ) : (
              <div className="empty">
                <small>Set a spending limit to monitor your budget.</small>
                <button
                  className="link"
                  onClick={() => go(s.currency ? "Budgets" : "Settings")}
                >
                  {s.currency ? "Open budgets" : "Open settings"} <ArrowRight />
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
