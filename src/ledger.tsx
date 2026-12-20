import React, { useState } from "react";
import Papa from "papaparse";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Upload,
  FileText,
  Search,
  X,
  Wallet,
  TrendingUp,
} from "lucide-react";
import { day, money, totals, type State, type Row } from "./data";
import type { Props } from "./modules";

const columns = ["Date", "Title", "Type", "Amount", "Notes"];
function exportCsv(rows: Row[], name: string) {
  const csv = Papa.unparse(
    {
      fields: columns,
      data: rows.map((r) => [
        r.date,
        r.title,
        r.status,
        r.amount!.toFixed(2),
        r.body || "",
      ]),
    },
    { escapeFormulae: /^[\s]*[=+@\-\t\r]/ },
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
type Review = { accepted: Row[]; skipped: number; errors: string[] };
function preview(text: string, current: Row[]): Review {
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimiter: ",",
  });
  const headers = parsed.data.shift()?.map((h) => h.trim().toLowerCase()) || [];
  if (
    !columns.slice(0, 4).every((c) => headers.includes(c.toLowerCase())) ||
    new Set(headers).size !== headers.length
  )
    throw Error(
      "Use one column each for Date, Title, Type and Amount. Notes are optional.",
    );
  if (!parsed.data.length || parsed.data.length > 500)
    throw Error("Choose a CSV containing 1 to 500 transactions.");
  const key = (r: Row) =>
    JSON.stringify([r.date, r.title, r.status, r.amount, r.body || ""]);
  const known = new Set(current.map(key)),
    accepted: Row[] = [],
    errors = parsed.errors.map((e) => e.message);
  let skipped = 0;
  parsed.data.forEach((values, i) => {
    const field = (n: string) => values[headers.indexOf(n)]?.trim() || "";
    const date = field("date"),
      title = field("title"),
      body = field("notes"),
      status = ["Revenue", "Expense"].find(
        (t) => t.toLowerCase() === field("type").toLowerCase(),
      );
    const value = field("amount").replace(/^₹\s*/, "");
    const amount = Number(value.replaceAll(",", ""));
    const invalid = (msg: string) =>
      errors.push("Row " + (i + 2) + " · " + msg);
    if (values.length !== headers.length)
      return invalid("Column count does not match the header.");
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date > day()
    )
      return invalid("Use a valid YYYY-MM-DD date through today.");
    if (!title || title.length > 200 || body.length > 4000)
      return invalid(
        "Enter a title up to 200 characters and notes up to 4,000 characters.",
      );
    if (!status) return invalid("Type must be Revenue or Expense.");
    if (
      !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(
        value,
      ) ||
      amount <= 0 ||
      amount > 1e10
    )
      return invalid(
        "Use a positive INR amount with up to two decimal places.",
      );
    const row = { _id: "", kind: "Finance", title, date, status, amount, body };
    if (known.has(key(row))) skipped++;
    else {
      known.add(key(row));
      accepted.push(row);
    }
  });
  return { accepted, skipped, errors };
}
function Summary({ rows }: { rows: Row[] }) {
  const values = totals(rows);
  return (
    <div className="money-grid">
      {["Revenue", "Expenses", "Net cash flow"].map((label, i) => {
        const Icon = [ArrowDownLeft, ArrowUpRight, TrendingUp][i];
        return (
          <div key={label}>
            <small>
              <Icon />
              {label}
            </small>
            <strong>{money(values[i])}</strong>
          </div>
        );
      })}
    </div>
  );
}
function Importer({
  rows,
  run,
  mutate,
  close,
  reset,
}: Pick<Props, "run" | "mutate"> & {
  rows: Row[];
  close: () => void;
  reset: () => void;
}) {
  const [review, set] = useState<Review>(),
    [error, fail] = useState("");
  return (
    <section className="card stack importer">
      <div className="between">
        <h3>Review CSV import</h3>
        <button aria-label="Cancel import" onClick={close}>
          <X />
        </button>
      </div>
      <p>
        Use YYYY-MM-DD dates and a positive amount in INR. Set Type to Revenue
        or Expense. Import up to 500 entries per file.
      </p>
      <button
        className="link"
        onClick={() => exportCsv([], "bizpilot-template")}
      >
        <Download /> Download template
      </button>
      <input
        aria-label="Transaction CSV"
        type="file"
        accept=".csv,text/csv"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          set(undefined);
          fail("");
          if (!file) return;
          try {
            if (
              file.size > 1000000 ||
              !file.name.toLowerCase().endsWith(".csv")
            )
              throw Error("Choose a CSV up to 1 MB.");
            set(preview(await file.text(), rows));
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      {review && (
        <>
          <strong>
            {review.accepted.length} new · {review.skipped} duplicates skipped
          </strong>
          <small>
            Entries with identical dates, titles, types, amounts and notes are
            skipped. Add intentional duplicates separately.
          </small>
          {!!review.errors.length && (
            <div role="alert">
              Fix the file and choose it again. No records were added.
              {review.errors.slice(0, 6).map((x, i) => (
                <p key={i}>{x}</p>
              ))}
            </div>
          )}
          {!!review.accepted.length && (
            <>
              <Summary rows={review.accepted} />
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {columns.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {review.accepted.map((r, i) => (
                      <tr key={i}>
                        <td>{r.date}</td>
                        <td>{r.title}</td>
                        <td>{r.status}</td>
                        <td>{money(r.amount!)}</td>
                        <td>{r.body}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <button
            className="primary"
            disabled={!review.accepted.length || !!review.errors.length}
            onClick={() =>
              run(async () => {
                await mutate("import", { rows: review.accepted });
                reset();
                close();
              })
            }
          >
            Confirm import
          </button>
        </>
      )}
    </section>
  );
}
export default function Ledger({
  s,
  edit,
  run,
  mutate,
  seed,
}: Props & { seed: string }) {
  const all = s.items.filter((x) => x.kind === "Finance");
  const [period, range] = useState(
      ["7", "30", "90"].includes(seed) ? seed : "30",
    ),
    [from, start] = useState(day(-29)),
    [to, end] = useState(day()),
    [type, filter] = useState(""),
    [query, search] = useState(""),
    [upload, show] = useState(seed === "import"),
    [page, index] = useState(0);
  const a =
      period === "all"
        ? ""
        : period === "custom"
          ? from
          : day(1 - Number(period)),
    b = period === "custom" ? to : day();
  const invalid = period === "custom" && (!a || !b || a > b || b > day());
  const rows = invalid
    ? []
    : all
        .filter(
          (r) =>
            r.date! >= a &&
            r.date! <= b &&
            (!type || r.status === type) &&
            (r.title + " " + (r.body || ""))
              .toLowerCase()
              .includes(query.toLowerCase().trim()),
        )
        .sort((x, y) => y.date!.localeCompare(x.date!));
  const active = Math.max(0, Math.min(page, Math.ceil(rows.length / 15) - 1));
  const caption = [a ? a + " to " + b : "All dates", type, query.trim()]
    .filter(Boolean)
    .join(" · ");
  const [income, expense, net] = totals(rows);
  const previous = React.useRef(all.length);
  React.useEffect(() => {
    if (
      all.length > previous.current &&
      all[0] &&
      !rows.some((r) => r._id === all[0]._id)
    )
      reset();
    previous.current = all.length;
  }, [s.items]);
  function report() {
    const text = [
      caption,
      "Revenue " + money(income),
      "Expenses " + money(expense),
      "Net cash flow " + money(net),
      rows.length + " transactions",
      ...rows.map(
        (r) =>
          "- " +
          r.date +
          " · " +
          r.title +
          " · " +
          r.status +
          " " +
          money(r.amount!),
      ),
    ].join("\n\n");
    edit({
      _id: "",
      kind: "Reports",
      title: "Financial report · " + b,
      body:
        text.length < 100000
          ? text
          : text.split("\n\n").slice(0, 5).join("\n\n") +
            "\n\nExport CSV for full details.",
    });
  }
  function reset() {
    range("all");
    search("");
    filter("");
    index(0);
  }
  return (
    <>
      <div className="flex ledger-actions">
        <button onClick={() => show(!upload)}>
          <Upload /> Import CSV
        </button>
        <button
          disabled={!rows.length}
          onClick={() => exportCsv(rows, "bizpilot-" + (a || "all") + "-" + b)}
        >
          <Download /> Export CSV
        </button>
        <button disabled={!rows.length} onClick={report}>
          <FileText /> Prepare financial report
        </button>
      </div>
      {upload && (
        <Importer
          {...{ rows: all, run, mutate, reset }}
          close={() => show(false)}
        />
      )}
      <section className="card stack ledger-panel">
        <div className="filters" onChange={() => index(0)}>
          <label>
            <Search />
            <input
              aria-label="Find transactions"
              type="search"
              placeholder="Search titles or notes"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="Transaction type"
            value={type}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All types</option>
            <option>Revenue</option>
            <option>Expense</option>
          </select>
          <select
            aria-label="Transaction period"
            value={period}
            onChange={(e) => range(e.target.value)}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
            <option value="all">All dates</option>
            <option value="custom">Custom dates</option>
          </select>
        </div>
        {period === "custom" && (
          <div className="flex">
            <label>
              From
              <input
                type="date"
                value={from}
                max={day()}
                onChange={(e) => {
                  start(e.target.value);
                  index(0);
                }}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={to}
                max={day()}
                onChange={(e) => {
                  end(e.target.value);
                  index(0);
                }}
              />
            </label>
          </div>
        )}
        {invalid ? (
          <p role="alert">Choose a valid date range ending today or earlier.</p>
        ) : (
          <>
            <Summary rows={rows} />
            <div className="between">
              <h3>
                Transactions <small>({rows.length})</small>
              </h3>
              <button className="link" onClick={reset}>
                Show all
              </button>
            </div>
            {rows.slice(active * 15, active * 15 + 15).map((r) => (
              <button className="movement" key={r._id} onClick={() => edit(r)}>
                <i className={r.status === "Revenue" ? "credit" : "debit"}>
                  {r.status === "Revenue" ? (
                    <ArrowDownLeft />
                  ) : (
                    <ArrowUpRight />
                  )}
                </i>
                <span>
                  <strong>{r.title}</strong>
                  <small>
                    {r.date} · {r.status}
                  </small>
                </span>
                <strong className={r.status === "Revenue" ? "income" : ""}>
                  {r.status === "Revenue" ? "+" : "−"}
                  {money(r.amount!)}
                </strong>
              </button>
            ))}
            {!rows.length && (
              <div className="empty">
                <Wallet />
                {all.length
                  ? "No matching transactions. Try a wider date range."
                  : "Add your first entry or import your transaction history."}
              </div>
            )}
            {rows.length > 15 && (
              <div className="between">
                <button disabled={!active} onClick={() => index(active - 1)}>
                  <ChevronLeft /> Previous
                </button>
                <small>
                  {active + 1} / {Math.ceil(rows.length / 15)}
                </small>
                <button
                  disabled={(active + 1) * 15 >= rows.length}
                  onClick={() => index(active + 1)}
                >
                  Next <ChevronRight />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
