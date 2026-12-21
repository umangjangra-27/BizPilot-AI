import {
  Blocks,
  Grid2X2,
  Layers,
  LayoutDashboard,
  Sparkles,
  Globe,
  NotebookPen,
  ChartNoAxesCombined,
  Wallet,
  Target,
  FolderKanban,
  ListChecks,
  Files,
  Megaphone,
  Scale,
  TrendingUp,
  Zap,
  Mail,
  FileText,
  Settings,
  CreditCard,
} from "lucide-react";
export const pages: Record<string, typeof Wallet> = {
  Dashboard: LayoutDashboard,
  "AI Assistant": Sparkles,
  "Smart Research": Globe,
  "Business Planner": NotebookPen,
  Analytics: ChartNoAxesCombined,
  Finance: Wallet,
  Competitors: Target,
  Projects: FolderKanban,
  Tasks: ListChecks,
  Documents: Files,
  "Marketing Studio": Megaphone,
  "Decision Advisor": Scale,
  Forecasting: TrendingUp,
  Automation: Zap,
  "Meetings & Email": Mail,
  Reports: FileText,
  "SWOT Analysis": Grid2X2,
  "Business Model Canvas": Layers,
  Integrations: Blocks,
  Settings,
  Billing: CreditCard,
};
export const hints: Record<string, string> = {
  "AI Assistant": "Ask anything about your business…",
  "Smart Research":
    "Research a market, audience or trend using live web sources…",
  "Business Planner": "Describe your idea, customers and starting budget…",
  Competitors: "Which products, companies or markets should we compare?",
  Tasks: "Describe your goal to suggest action items…",
  Documents: "Ask a question or compare the selected files…",
  "Marketing Studio": "Describe your product, audience, channel and tone…",
  "Decision Advisor":
    "What decision are you weighing? Include options and constraints…",
  Automation: "Describe a workflow to run on workspace data…",
  "Meetings & Email": "Paste meeting notes or describe an email to draft…",
};
export type Row = {
  _id: string;
  kind: string;
  title: string;
  body?: string;
  status?: string;
  date?: string;
  priority?: string;
  project?: string;
  assignee?: string;
  amount?: number;
  file?: string;
  mime?: string;
  sources?: string[];
  updatedAt?: string;
  turns?: { prompt: string; answer: string; files: string[] }[];
};
export type State = {
  me: string;
  owner: string;
  name: string;
  business: string;
  budget: number;
  items: Row[];
  ai: boolean;
  mail?: boolean;
  verified?: boolean;
  billing: boolean;
  pro: boolean;
  usage: number;
  spaces: { _id: string; business: string }[];
  team: { _id: string; name: string; email: string }[];
};
export type WorkspaceState = Pick<
  State,
  "name" | "me" | "owner" | "spaces" | "items" | "budget"
> & {
  currency?: string;
  activeSpent?: number;
  readOnly?: boolean;
  hideFinance?: boolean;
};
export const label = (p: string) =>
  p === "Dashboard"
    ? "Overview"
    : p === "Competitors"
      ? "Competitor Intelligence"
      : p;
export const slug = (p: string) =>
  label(p).toLowerCase().replace(/ & /g, "-").replaceAll(" ", "-");
export const money = (n: number, currency = "INR") =>
  n.toLocaleString("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2,
    maximumFractionDigits: 2,
  });
export function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function totals(rows: Row[]) {
  const sum = (s: string) =>
    rows.reduce(
      (v, r) => v + (r.status === s ? Math.round((r.amount || 0) * 100) : 0),
      0,
    );
  const a = sum("Revenue"),
    b = sum("Expense");
  return [a / 100, b / 100, (a - b) / 100];
}
export function sample(): State {
  let items: Row[] = [];
  const add = (row: Omit<Row, "_id">) =>
    items.push({ ...row, _id: "sample" + items.length });
  const sales = [6, 12, 9, 17, 12, 14, 10, 17, 12, 22, 15, 21, 18, 23, 26],
    costs = [8, 5, 11, 7, 10, 6, 10, 13, 8, 12, 10, 14, 9, 12, 10];
  for (let i = 0; i < 30; i++) {
    const date = day(-58 + i * 2);
    add({
      kind: "Finance",
      title: "Online sales",
      date,
      status: "Revenue",
      amount: sales[i % 15] * (i < 15 ? 900 : 1000),
    });
    add({
      kind: "Finance",
      title: "Operations",
      date,
      status: "Expense",
      amount: costs[i % 15] * (i < 15 ? 570 : 600),
    });
  }
  const project = "sample" + items.length;
  add({ kind: "Projects", title: "Summer launch" });
  [
    "Finalize launch budget",
    "Review campaign creatives",
    "Update product photography",
    "Schedule launch emails",
  ].forEach((title, i) =>
    add({
      kind: "Tasks",
      title,
      project,
      priority: i ? "Medium" : "High",
      status: ["To do", "In progress", "Done", "To do"][i],
      date: day(i),
    }),
  );
  add({
    kind: "Business Planner",
    title: "Summer launch plan",
    body: "## Roadmap\n- Review customer interviews\n- Test a limited release\n- Measure repeat orders",
  });
  return {
    me: "demo",
    owner: "demo",
    name: "Alex Morgan",
    business: "Acme Studio",
    items,
    budget: 120000,
    ai: false,
    billing: false,
    usage: 0,
    pro: false,
    spaces: [{ _id: "demo", business: "Acme Studio" }],
    team: [{ _id: "demo", name: "Alex Morgan", email: "alex@example.com" }],
  };
}
