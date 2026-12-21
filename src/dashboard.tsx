import { GettingStarted, QuickAdd } from "./start";
import { Performance } from "./performance";
import React, { useState } from "react";
import {
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  CheckCircle2,
  Wallet,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpLeft,
} from "lucide-react";
import {
  money as formatMoney,
  day,
  totals,
  type WorkspaceState,
  type Row,
} from "./data";
export function Logo() {
  return (
    <span className="logo">
      <img alt="" src="/pilot.svg" />
      BizPilot <b>AI</b>
    </span>
  );
}
function Line({
  values,
  color,
  id,
  large = false,
}: {
  values: number[];
  color: string;
  id: string;
  large?: boolean;
}) {
  const min = Math.min(...values),
    range = Math.max(...values) - min || 1;
  const xy = values.map((v, i) => [
    (i * 300) / (values.length - 1),
    88 - (76 * (v - min)) / range,
  ]);
  const d = xy
    .map(([x, y], i) =>
      i
        ? "C" +
          (x - 9) +
          " " +
          xy[i - 1][1] +
          " " +
          (x - 10) +
          " " +
          y +
          " " +
          x +
          " " +
          y
        : "M0 " + y,
    )
    .join(" ");
  return (
    <svg
      className={large ? "large" : "spark"}
      viewBox="0 0 300 100"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + " V100 H0 Z"} fill={"url(#" + id + ")"} />
      <path
        d={d}
        vectorEffect="non-scaling-stroke"
        fill="none"
        stroke={color}
        strokeWidth={large ? 2.8 : 2}
      />
    </svg>
  );
}
export function Dashboard({
  s,
  go,
  edit,
  preview = false,
  analytics = false,
  currencies,
  changeCurrency,
}: {
  s: WorkspaceState;
  currencies?: string[];
  changeCurrency?: (unit: string) => void;
  go: (p: string, seed?: string) => void;
  edit: (r: Row) => void;
  preview?: boolean;
  analytics?: boolean;
}) {
  const money = (n: number) => formatMoney(n, s.currency);
  const [days, setDays] = useState(30);
  const rows = s.items.filter((r) => r.kind === "Finance" && r.date! <= day());
  const period = (a: number, b: number) =>
    totals(rows.filter((r) => r.date! > day(-b) && r.date! <= day(-a)));
  const now = period(0, days),
    prev = period(days, 2 * days);
  const data = Array.from({ length: Math.min(days, 15) }, (_, i) =>
    period(
      days - (i + 1) * Math.ceil(days / 15),
      days - i * Math.ceil(days / 15),
    ),
  );
  const tasks = s.items
    .filter((r) => r.kind === "Tasks" && r.status !== "Done")
    .sort(
      (a, b) =>
        (a.date || "z").localeCompare(b.date || "z") ||
        ["High", "Medium", "Low"].indexOf(a.priority!) -
          ["High", "Medium", "Low"].indexOf(b.priority!),
    );
  return (
    <>
      <div className="between heading">
        <div>
          <h2>
            {analytics
              ? "Analytics"
              : (s.items.length ? "Welcome back, " : "Welcome, ") +
                s.name.split(" ")[0]}
          </h2>
          <small>
            {analytics
              ? "Recorded cash flow in INR"
              : "Your business performance at a glance."}
          </small>
        </div>
        <div className="flex period-actions">
          {analytics && import.meta.env.CONNECTED_AVAILABLE && (
            <a className="soft" href="/connected#analytics">
              Connected analytics ↗
            </a>
          )}
          {currencies && currencies.length > 1 && (
            <select
              aria-label="Dashboard currency"
              value={s.currency}
              onChange={(e) => changeCurrency?.(e.target.value)}
            >
              {currencies.map((unit) => (
                <option key={unit}>{unit}</option>
              ))}
            </select>
          )}
          {!s.hideFinance && (
            <label className="period">
              <CalendarDays />
              Last {days} days
              <ChevronDown />
              <select
                aria-label="Time period"
                value={days}
                onChange={(e) => setDays(+e.target.value)}
              >
                {[7, 30, 90].map((n) => (
                  <option key={n} value={n}>
                    Last {n} days
                  </option>
                ))}
              </select>
            </label>
          )}
          {!analytics && !preview && !s.readOnly && (
            <QuickAdd hideFinance={s.hideFinance} edit={edit} />
          )}
        </div>
      </div>
      {!analytics && !preview && !currencies && (
        <GettingStarted s={s} go={go} edit={edit} />
      )}
      {!s.hideFinance && (
        <div className="metrics">
          {["Total Revenue", "Total Expenses", "Net Cash Flow"].map(
            (title, i) => {
              const Icon = [Wallet, ArrowUpLeft, TrendingUp][i],
                color = ["#7645fa", "#fa8842", "#0bb58a"][i],
                pct = prev[i]
                  ? ((now[i] - prev[i]) * 100) / Math.abs(prev[i])
                  : 0;
              return (
                <button
                  key={title}
                  className="card metric"
                  onClick={() => go("Finance", String(days))}
                >
                  <span>
                    <i style={{ background: color + "18", color }}>
                      <Icon />
                    </i>
                    {title}
                  </span>
                  <strong>{money(now[i])}</strong>
                  <small
                    className={
                      !prev[i] || !pct
                        ? "neutral"
                        : (i === 1 ? pct > 0 : pct < 0)
                          ? "bad"
                          : "good"
                    }
                  >
                    {prev[i] ? (
                      pct === 0 ? (
                        "Unchanged"
                      ) : (
                        <>
                          {pct < 0 ? <ArrowDownLeft /> : <ArrowUpRight />}
                          {Math.abs(pct).toFixed(1)}%
                        </>
                      )
                    ) : prev[0] || prev[1] ? (
                      "Prior value " + money(0)
                    ) : (
                      "No prior data"
                    )}
                  </small>
                  <Line
                    values={data.map((x) => x[i])}
                    color={color}
                    id={"line" + i}
                  />
                  <span className="compare">
                    {prev[i]
                      ? "vs previous " + days + " days"
                      : now[i]
                        ? "This period"
                        : "No activity"}
                  </span>
                </button>
              );
            },
          )}
        </div>
      )}
      <Performance
        {...{ s, edit, data, days, tasks, rows }}
        go={(p) => go(p, p === "Finance" ? String(days) : "")}
      />
      {analytics && (
        <section className="card analysis">
          <div className="between">
            <h3>Period comparison</h3>
            <button className="link" onClick={() => go("Forecasting")}>
              Model a scenario <ArrowRight />
            </button>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Previous {days} days</th>
                  <th>Last {days} days</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {["Revenue", "Expenses", "Net cash flow"].map((n, i) => (
                  <tr key={n}>
                    <td>{n}</td>
                    <td>{money(prev[i])}</td>
                    <td>{money(now[i])}</td>
                    <td>{money(now[i] - prev[i])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
