import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Plus,
  FilePlus2,
  ListChecks,
  FolderPlus,
  Wallet,
  Search,
  Clock3,
} from "lucide-react";
import { day, money, totals, type Row, type WorkspaceState } from "./data";
type Action = {
  s: WorkspaceState;
  edit: (r: Row) => void;
  go: (page: string, seed?: string) => void;
};
const options = [
  { kind: "Business Planner", label: "Draft a plan", icon: FilePlus2 },
  { kind: "Projects", label: "Create a project", icon: FolderPlus },
  { kind: "Tasks", label: "Add a task", icon: ListChecks },
  { kind: "Finance", label: "Record a transaction", icon: Wallet },
];
function entry(kind: string): Row {
  return {
    _id: "",
    kind,
    title: "",
    body: "",
    ...(kind === "Tasks"
      ? { status: "To do", priority: "Medium", date: day() }
      : kind === "Finance"
        ? { status: "Revenue", date: day() }
        : {}),
  };
}
export function QuickAdd({
  edit,
  hideFinance,
}: {
  edit: Action["edit"];
  hideFinance?: boolean;
}) {
  const [open, toggle] = useState(false);
  return (
    <div
      className="quick"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      <button
        className="primary"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Plus /> Quick add <ChevronDown />
      </button>
      {open && (
        <div className="drop">
          {options
            .filter((o) => !hideFinance || o.kind !== "Finance")
            .map(({ label, kind, icon: Icon }) => (
              <button
                key={kind}
                onClick={() => {
                  toggle(false);
                  edit(entry(kind));
                }}
              >
                <Icon />
                {label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
export function GettingStarted({ s, edit, go }: Action) {
  const key = "setup:" + s.me + ":" + s.owner;
  const [mini, fold] = useState(localStorage.getItem(key) === "hidden");
  const steps = options.map((step) => ({
    ...step,
    done: s.items.some((r) => r.kind === step.kind),
  }));
  const count = steps.filter((step) => step.done).length;
  if (count === steps.length || s.me === "demo") return null;
  return (
    <section className={"setup card " + (mini ? "folded" : "")}>
      <button
        className="between"
        aria-expanded={!mini}
        onClick={() => {
          localStorage.setItem(key, mini ? "shown" : "hidden");
          fold(!mini);
        }}
      >
        <span>Set up your workspace</span>
        <small>
          {count} of {steps.length} complete <ChevronDown />
        </small>
      </button>
      {!mini && (
        <>
          <p>Start anywhere. Each step uses your own business records.</p>
          <div>
            {steps.map(({ done, kind, label, icon: Icon }) => (
              <button
                key={kind}
                className={done ? "complete" : ""}
                onClick={() => (done ? go(kind) : edit(entry(kind)))}
              >
                {done ? <Check /> : <Icon />}
                {label}
                {!done && <ArrowRight />}
              </button>
            ))}
          </div>
          <button className="link" onClick={() => go("Finance", "import")}>
            Already have a spreadsheet? Import transactions <ArrowRight />
          </button>
        </>
      )}
    </section>
  );
}
export function due(s: WorkspaceState) {
  return s.items
    .filter(
      (x) =>
        x.kind === "Tasks" && x.status !== "Done" && x.date && x.date <= day(7),
    )
    .sort((a, b) => a.date!.localeCompare(b.date!));
}
export function deadline(date: string) {
  if (date < day()) return "Overdue · " + date;
  if (date === day()) return "Due today";
  if (date === day(1)) return "Tomorrow";
  return date;
}
export function Reminders({ s, edit, go }: Action) {
  const rows = due(s),
    open = s.items.filter((r) => r.kind === "Tasks" && r.status !== "Done");
  const spent =
    s.activeSpent ??
    totals(
      s.items.filter(
        (r) => r.kind === "Finance" && r.date! > day(-30) && r.date! <= day(),
      ),
    )[1];
  return (
    <div className="drop reminders">
      <h3>Needs attention</h3>
      {s.budget > 0 && spent >= s.budget && (
        <button className="activity" onClick={() => go("Finance")}>
          <strong>
            {s.activeSpent === undefined
              ? "30-day budget reached"
              : "Active budget reached"}
          </strong>
          <small>
            {money(spent, s.currency)} spent of {money(s.budget, s.currency)}
          </small>
        </button>
      )}
      {!rows.length && (
        <small>No overdue tasks or deadlines in the next seven days.</small>
      )}
      {rows.slice(0, 8).map((r) => (
        <button className="activity" key={r._id} onClick={() => edit(r)}>
          <strong>{r.title}</strong>
          <small className={r.date! < day() ? "over" : ""}>
            <Clock3 />
            {deadline(r.date!)}
          </small>
        </button>
      ))}
      <button className="link" onClick={() => go("Tasks")}>
        {open.length} open tasks <ArrowRight />
      </button>
    </div>
  );
}
export function Brief({ s, go, edit }: Action) {
  const dueNow = due(s).filter((x) => x.date! <= day());
  const rows = s.items.filter(
    (r) => r.kind === "Finance" && r.date! > day(-30) && r.date! <= day(),
  );
  const [revenue, spent, net] = totals(rows);
  const biggest = rows
    .filter((r) => r.status === "Expense")
    .sort((a, b) => b.amount! - a.amount!)[0];
  return (
    <section className="card brief">
      <h3>Business check-in</h3>
      <small>Based on your records · Last 30 days</small>
      {rows.length > 0 ? (
        <button className="activity" onClick={() => go("Finance")}>
          <strong>
            {net < 0
              ? "Expenses exceeded revenue by " + money(-net, s.currency)
              : net > 0
                ? "Revenue exceeded expenses by " + money(net, s.currency)
                : "Revenue and expenses were equal"}
          </strong>
          <small>
            {revenue > 0
              ? "Expenses were " +
                ((spent / revenue) * 100).toFixed(1) +
                "% of revenue."
              : "No revenue recorded."}
          </small>
        </button>
      ) : (
        <button className="link" onClick={() => go("Finance")}>
          Record income or expenses <ArrowRight />
        </button>
      )}
      {biggest && (
        <button className="activity" onClick={() => edit(biggest)}>
          <strong>
            Largest expense · {money(biggest.amount!, s.currency)}
          </strong>
          <small>{biggest.title}</small>
        </button>
      )}
      <button className="activity" onClick={() => go("Tasks", "due")}>
        <strong>
          {dueNow.length
            ? dueNow.length + " due today or overdue"
            : "No urgent deadlines"}
        </strong>
        <small>Open tasks through today</small>
      </button>
    </section>
  );
}
