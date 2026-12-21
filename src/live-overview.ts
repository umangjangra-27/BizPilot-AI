import type { PageV1, RequestOptions } from "./api/v1";
import { day, type Row } from "./data";
import type { Account, Entry, Budget } from "./financial";

type Task = {
  id: string;
  title: string;
  project_id: string;
  due_at: string | null;
  priority: number;
  status: "todo" | "in_progress" | "blocked" | "done";
};
type Project = { id: string; title: string };
type Request = <T>(url: string, opts?: RequestOptions) => Promise<T>;

export async function allPages<T>(
  fetchPage: (offset: number) => Promise<PageV1<T>>,
) {
  const items: T[] = [];
  for (;;) {
    const result = await fetchPage(items.length);
    items.push(...result.items);
    if (!result.has_more) return items;
    if (!result.items.length)
      throw Error("Incomplete page. Refresh the workspace.");
  }
}

export async function loadOverview(call: Request, admin: boolean) {
  function rows<T>(path: string, filters = "") {
    return allPages<T>((offset) =>
      call<PageV1<T>>(path + "?limit=100&offset=" + offset + filters),
    );
  }
  // Include the previous period for the longest (90 day) comparison.
  const [projects, tasks, accounts, transactions, budgets] = await Promise.all([
    rows<Project>("/projects"),
    rows<Task>("/tasks"),
    admin ? rows<Account>("/finance/accounts") : [],
    admin
      ? rows<Entry>(
          "/finance/transactions",
          "&start=" + day(-179) + "&end=" + day(),
        )
      : [],
    admin ? call<Budget[]>("/finance/budgets") : [],
  ]);
  const items: Row[] = [
    ...projects.map((p) => ({ _id: p.id, kind: "Projects", title: p.title })),
    ...tasks.map((t) => ({
      _id: t.id,
      kind: "Tasks",
      title: t.title,
      project: t.project_id,
      date: t.due_at ? t.due_at.slice(0, 10) : undefined,
      status: {
        todo: "To do",
        in_progress: "In progress",
        blocked: "Blocked",
        done: "Done",
      }[t.status],
      priority: t.priority === 3 ? "Medium" : t.priority > 3 ? "High" : "Low",
    })),
  ];
  return { items, accounts, transactions, budgets };
}

export function dashboardRecords(
  home: Awaited<ReturnType<typeof loadOverview>> | undefined,
  preferred: string,
) {
  const currencies = [...new Set(home?.accounts.map((a) => a.currency))];
  const currency = currencies.includes(preferred)
    ? preferred
    : (currencies[0] ?? "INR");
  const accountIds = new Set(
    home?.accounts.filter((a) => a.currency === currency).map((a) => a.id),
  );
  const items: Row[] = [...(home?.items ?? [])];
  const today = day();
  let limit = 0,
    spent = 0;
  for (const b of home?.budgets ?? []) {
    if (
      !accountIds.has(b.account_id) ||
      b.starts_on > today ||
      b.ends_on < today
    )
      continue;
    limit += Math.round(Number(b.amount) * 100);
    spent += Math.round(Number(b.spent) * 100);
  }
  for (const tx of home?.transactions ?? []) {
    if (!accountIds.has(tx.account_id)) continue;
    const amount = Number(tx.amount);
    items.push({
      _id: tx.id,
      kind: "Finance",
      title: tx.description || tx.category,
      date: tx.occurred_at.slice(0, 10),
      status: amount > 0 ? "Revenue" : "Expense",
      amount: Math.abs(amount),
    });
  }
  return {
    currencies,
    currency,
    items,
    budget: limit / 100,
    activeSpent: spent / 100,
  };
}
