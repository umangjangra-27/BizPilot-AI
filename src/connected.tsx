import { AssistantDraft } from "./assistant-draft";
import React, { useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createV1Client,
  type PageV1,
  type WorkspaceV1,
  type RequestOptions,
} from "./api/v1";
import { Dashboard } from "./dashboard";
import { Workspace } from "./workspace";
import { motion } from "framer-motion";
import { allPages, loadOverview, dashboardRecords } from "./live-overview";
import { type Row, type WorkspaceState } from "./data";
const Extras = React.lazy(() => import("./overview"));
import { Loading } from "./ui/common";
const Markdown = React.lazy(() => import("react-markdown"));
import { AIOrb } from "./orb";
import { AuthShell as Shell, FlightMark } from "./auth-shell";
import { useSignIn, OpeningScreen, WorkspaceReady } from "./sign-in";
import {
  ArrowLeft,
  ArrowRight,
  LoaderCircle,
  LogOut,
  Plus,
  Download,
} from "lucide-react";
import "./connected.css";
const FinancialWorkspace = React.lazy(() => import("./financial"));
const Planner = React.lazy(() => import("./planner"));
const Intelligence = React.lazy(() => import("./intelligence"));

type API = ReturnType<typeof createV1Client>;
type Session = { client: SupabaseClient; api: API };
type RecordItem = {
  id: string;
  name?: string;
  title?: string;
  description?: string;
  body?: string;
  file_name?: string;
  status?: string;
  upload_status?: string;
  amount?: string;
  currency?: string;
  account_id?: string;
  project_id?: string;
  due_at?: string;
};
const sections = {
  Overview: "",
  Assistant: "/assistant/conversations",
  Projects: "/projects",
  Tasks: "/tasks",
  "Business plans": "/business-plans",
  Research: "",
  Competitors: "",
  Finance: "",
  Documents: "/documents",
  Reports: "/reports",
};
type Tab = keyof typeof sections;
const destination: Record<string, Tab> = {
  Dashboard: "Overview",
  "AI Assistant": "Assistant",
  "Smart Research": "Research",
  "Business Planner": "Business plans",
  Analytics: "Finance",
  Finance: "Finance",
  Forecasting: "Finance",
  Competitors: "Competitors",
  Projects: "Projects",
  Tasks: "Tasks",
  Documents: "Documents",
  Reports: "Reports",
};
const pageName = (t: Tab) =>
  t === "Finance"
    ? "Finance"
    : (Object.keys(destination).find((k) => destination[k] === t) ??
      "Dashboard");
const failure = (e: unknown) =>
  e instanceof Error ? e.message : "Request failed";
export default function Connected() {
  const { runSignIn } = useSignIn();
  const { draft } = React.useContext(AssistantDraft);
  const [session, setSession] = useState<Session>(),
    [user, setUser] = useState(""),
    [offline, setOffline] = useState(""),
    [signup, setSignup] = useState(location.hash === "#signup"),
    [forgot, setForgot] = useState(location.hash === "#forgot-password"),
    [recovering, setRecovering] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true,
      cleanup = () => {};
    (async () => {
      const res = await fetch("/api/connected/config", { cache: "no-store" });
      if (!res.ok) throw Error("The connection service is unavailable.");
      const config = await res.json();
      if (!config.key)
        throw Error(
          "This site has no PostgreSQL workspace connection configured.",
        );
      if (!active) return;
      const client = createClient(config.auth, config.key, {
        auth: {
          // Allow confirmation in a second tab. Only the PKCE verifier crosses tabs.
          storage: {
            getItem: (key) =>
              (key.endsWith("-code-verifier")
                ? localStorage
                : sessionStorage
              ).getItem(key),
            setItem: (key, val) =>
              (key.endsWith("-code-verifier")
                ? localStorage
                : sessionStorage
              ).setItem(key, val),
            removeItem: (key) =>
              (key.endsWith("-code-verifier")
                ? localStorage
                : sessionStorage
              ).removeItem(key),
          },
          storageKey: "bizpilot-session",
          flowType: "pkce",
          detectSessionInUrl: false,
        },
      });
      const { data } = client.auth.onAuthStateChange((event, s) => {
        if (event === "PASSWORD_RECOVERY") setRecovering(true);
        if (!s) setRecovering(false);
        if (s && ["#signup", "#forgot-password"].includes(location.hash)) {
          window.history.replaceState(null, "", location.pathname);
          setSignup(false);
          setForgot(false);
        }
        setUser(s?.user.id || "");
      });
      cleanup = () => data.subscription.unsubscribe();
      const api = createV1Client(
        {
          accessToken: async () =>
            (await client.auth.getSession()).data.session?.access_token ?? null,
          clearSession: async () => {
            await client.auth.signOut({ scope: "local" });
            setUser("");
          },
        },
        config.api,
      );
      const params = new URLSearchParams(location.search);
      const code = params.get("code");
      if (code || params.has("error") || location.hash.includes("error=")) {
        window.history.replaceState(null, "", location.pathname);
        if (!code || (await client.auth.exchangeCodeForSession(code)).error)
          setNotice(
            "This link could not sign you in. If you already confirmed your email, sign in below. For a password reset, request a new link and open it in this browser.",
          );
      }
      if (active) setSession({ client, api });
    })().catch((e) => setOffline(failure(e)));
    return () => {
      active = false;
      cleanup();
    };
  }, []);
  if (offline)
    return (
      <Shell>
        <section className="card">
          <h2>PostgreSQL workspace</h2>
          <p role="alert">{offline}</p>
          {import.meta.env.ACCOUNTS_AVAILABLE && (
            <a href="/login">Sign in to the existing workspace</a>
          )}
          <a href="/demo/overview">Explore demo</a>
        </section>
      </Shell>
    );
  if (!session) return <OpeningScreen connecting />;
  if (user && recovering)
    return (
      <Shell>
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            const password = String(
              new FormData(e.currentTarget).get("password"),
            );
            setBusy(true);
            setNotice("");
            try {
              const { error } = await session.client.auth.updateUser({
                password,
              });
              if (error) throw error;
              const logout = await session.client.auth.signOut({
                scope: "local",
              });
              if (logout.error) throw logout.error;
              setRecovering(false);
              setForgot(false);
              setSignup(false);
              setNotice("Password updated. Sign in with your new password.");
            } catch (e) {
              setNotice(failure(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>Choose a new password</h2>
          <label>
            New password
            <input
              name="password"
              type="password"
              minLength={10}
              autoComplete="new-password"
              required
            />
          </label>
          {notice && <p role="status">{notice}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Update password"}
          </button>
        </form>
      </Shell>
    );
  if (user) return <Directory key={user} user={user} api={session.api} />;
  const mode = forgot ? undefined : signup ? "signup" : "login";
  return (
    <Shell mode={mode}>
      <WorkspaceReady failed />
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          setNotice("");
          const input = {
            email: String(form.get("email")),
            password: String(form.get("password")),
          };
          try {
            const redirectTo = location.origin + "/connected";
            if (forgot) {
              const reset = await session.client.auth.resetPasswordForEmail(
                input.email,
                { redirectTo },
              );
              if (reset.error) throw reset.error;
              setNotice(
                "If the email is registered, open the reset link in this browser.",
              );
              return;
            }
            if (!signup) {
              await runSignIn(async () => {
                const { data, error } =
                  await session.client.auth.signInWithPassword(input);
                if (error) throw error;
                if (!data.session)
                  throw new Error(
                    "Sign-in did not complete. Please try again.",
                  );
              });
              return;
            }
            const result = await session.client.auth.signUp({
              ...input,
              options: { emailRedirectTo: redirectTo },
            });
            if (result.error) throw result.error;
            if (!result.data.session) {
              window.history.replaceState(null, "", location.pathname);
              setSignup(false);
              setNotice(
                "Check your email and open the confirmation link in this browser. If the link doesn't bring you back, return here and sign in after confirming.",
              );
            }
          } catch (err) {
            setNotice(failure(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 key={`title-${mode}`}>
          {forgot
            ? "Reset your password"
            : signup
              ? "Create account"
              : "Sign in to BizPilot AI"}
        </h2>
        <p key={`intro-${mode}`}>
          {forgot
            ? "Enter the email address you used to sign up."
            : signup
              ? "Create a private workspace to save your projects, plans and financial records."
              : draft
                ? "Sign in to review your AI question. It will stay unsent until you choose Send."
                : "Access your saved workspaces with your email and password."}
        </p>
        {mode && <FlightMark key={mode} />}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        {!forgot && (
          <label>
            Password
            <input
              key={signup ? "register" : "login"}
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              name="password"
              minLength={10}
              required
            />
          </label>
        )}
        {notice && <p role="status">{notice}</p>}
        <button disabled={busy} className="primary" aria-busy={busy}>
          {busy
            ? "Please wait…"
            : forgot
              ? "Send reset link"
              : signup
                ? "Register"
                : "Sign in"}
          {mode &&
            (busy ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight className="auth-arrow" aria-hidden="true" />
            ))}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setSignup(!forgot && !signup);
            setForgot(false);
            window.history.replaceState(
              null,
              "",
              location.pathname + (!forgot && !signup ? "#signup" : ""),
            );
            setNotice("");
          }}
        >
          {signup || forgot ? "Back to sign in" : "Create account"}
        </button>
        {!signup && !forgot && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setForgot(true);
              setNotice("");
            }}
          >
            Forgot password?
          </button>
        )}
        {import.meta.env.ACCOUNTS_AVAILABLE && (
          <a href="/login">Use existing workspace</a>
        )}
      </form>
    </Shell>
  );
}
function Directory({ api, user }: { api: API; user: string }) {
  const [protect, protectPlan] = useState(false);
  const [spaces, set] = useState<WorkspaceV1[]>([]),
    [name, profile] = useState<string | null>(),
    [current, choose] = useState(""),
    [adding, add] = useState(false),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    fail("");
    try {
      const [me, list] = await Promise.all([
        api.me(),
        allPages<WorkspaceV1>((n) =>
          api.request("/workspaces?limit=100&offset=" + n),
        ),
      ]);
      set(list);
      profile(me.display_name);
      choose(
        list.find((w) => w.id === location.hash.split("/")[1])?.id ||
          list[0]?.id ||
          "",
      );
    } catch (e) {
      fail(failure(e));
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const space = spaces.find((w) => w.id === current);
  const logout = async () => {
    try {
      await api.logout();
    } catch (e) {
      fail(failure(e));
    }
  };
  if (space && !adding && name !== undefined) {
    return (
      <Board
        key={current}
        api={api}
        space={space}
        protect={protect}
        protectPlan={protectPlan}
        user={user}
        name={name || space.name}
        spaces={spaces}
        errorMessage={error}
        exit={logout}
        switchSpace={(id) => {
          fail("");
          window.history.replaceState(null, "", location.pathname);
          choose(id);
        }}
        newWorkspace={() => {
          fail("");
          add(true);
        }}
      />
    );
  }
  return (
    <Shell>
      {error && (
        <p role="alert">
          <WorkspaceReady failed />
          {error} <button onClick={load}>Retry</button>
        </p>
      )}
      {name === undefined ? (
        !error && <OpeningScreen />
      ) : (
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            fail("");
            wait(true);
            try {
              if (!name) {
                const display_name = String(values.get("name"));
                await api.request("/auth/profile", { body: { display_name } });
                profile(display_name);
              }
              const w = await api.request<WorkspaceV1>("/workspaces", {
                body: { name: String(values.get("workspace")) },
              });
              set([...spaces, w]);
              choose(w.id);
              add(false);
            } catch (e) {
              fail(failure(e));
            } finally {
              wait(false);
            }
          }}
        >
          <WorkspaceReady />
          <h2>Set up your workspace</h2>
          {!name && (
            <label>
              Full name
              <input name="name" required maxLength={200} />
            </label>
          )}
          <label>
            Workspace name
            <input name="workspace" required maxLength={200} />
          </label>
          <button className="primary" disabled={busy}>
            Create workspace
          </button>
          {adding && (
            <button type="button" disabled={busy} onClick={() => add(false)}>
              Cancel
            </button>
          )}
          <button type="button" disabled={busy} onClick={logout}>
            <LogOut /> Log out
          </button>
        </form>
      )}
    </Shell>
  );
}
function describeAnalysis(
  result: {
    summary?: string;
    words: number;
    lines: number;
    characters: number;
    sampled?: number;
  } | null,
) {
  if (!result) return "No completed result is available yet.";
  return [
    result.summary
      ? "Document summary\n" + result.summary
      : "Document statistics",
    result.sampled && result.sampled < result.characters
      ? "Summary covers the first " + result.sampled + " characters."
      : "",
    result.words +
      " words · " +
      result.lines +
      " lines · " +
      result.characters +
      " characters",
  ]
    .filter(Boolean)
    .join("\n\n");
}
function Board({
  user,
  name,
  spaces,
  exit,
  newWorkspace,
  switchSpace,
  errorMessage,
  api,
  space,
  protect,
  protectPlan,
}: {
  api: API;
  space: WorkspaceV1;
  protect: boolean;
  protectPlan: (on: boolean) => void;
  user: string;
  name: string;
  spaces: WorkspaceV1[];
  exit: () => void;
  newWorkspace: () => void;
  switchSpace: (id: string) => void;
  errorMessage: string;
}) {
  const { draft, setDraft } = React.useContext(AssistantDraft);
  const [question, setQuestion] = useState(draft);
  const [focus, setFocus] = useState<{
    kind: "project" | "task";
    id: string;
    title: string;
  }>();
  useEffect(() => {
    if (draft) setDraft("");
  }, [draft, setDraft]);
  function resetQuestion() {
    setQuestion("");
    setFocus(undefined);
  }
  const [tab, select] = useState<Tab>(
      draft
        ? "Assistant"
        : ["owner", "admin"].includes(space.role) &&
            ["#finance", "#forecasting", "#analytics", "#budgets"].includes(
              location.hash,
            )
          ? "Finance"
          : location.hash.startsWith("#planner")
            ? "Business plans"
            : location.hash === "#research"
              ? "Research"
              : location.hash === "#competitors"
                ? "Competitors"
                : location.hash === "#assistant"
                  ? "Assistant"
                  : "Overview",
    ),
    [rows, set] = useState<RecordItem[]>([]),
    [overview, stats] = useState<Awaited<ReturnType<typeof loadOverview>>>(),
    [preferred, chooseCurrency] = useState("INR"),
    [financePage, setFinancePage] = useState(
      location.hash === "#analytics"
        ? "Analytics"
        : location.hash === "#forecasting"
          ? "Forecasting"
          : "Finance",
    ),
    [financeStart, setFinanceStart] = useState(0),
    [selectedRow, focusRow] = useState<Row>(),
    [links, link] = useState<RecordItem[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [message, show] = useState(""),
    [thread, open] = useState(""),
    [messages, history] = useState<{ role: string; body: string }[]>([]),
    [partial, delta] = useState(""),
    [streaming, watch] = useState(false),
    [provider, mode] = useState(""),
    [editing, edit] = useState<RecordItem>(),
    [offset, page] = useState(0),
    [more, next] = useState(false);
  const admin = ["admin", "owner"].includes(space.role),
    write = space.role !== "viewer",
    path = sections[tab],
    controller = useRef<AbortController | null>(null);
  const call = <T,>(url: string, opts: RequestOptions = {}) =>
    api.request<T>(url, { ...opts, workspace: space.id });
  const create = (url: string, body: Record<string, unknown>) =>
    call<RecordItem>(url, { body });
  const list = (url: string, start = 0) =>
    call<PageV1<RecordItem>>(url + "?limit=25&offset=" + start);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    show("");
    try {
      await fn();
    } catch (e) {
      fail(
        e instanceof Error && e.name === "AbortError"
          ? "Stopped. Reopen the conversation to check saved messages."
          : failure(e),
      );
    } finally {
      wait(false);
      delta("");
      controller.current = null;
      watch(false);
    }
  }
  async function load() {
    if (
      tab === "Research" ||
      tab === "Competitors" ||
      tab === "Business plans" ||
      tab === "Finance"
    )
      return;
    if (!path) {
      stats(await loadOverview(call, admin));
      return;
    }
    const extra = tab === "Tasks" ? "/projects" : "";
    const [result, other] = await Promise.all([
      list(path, offset),
      extra
        ? allPages<RecordItem>((n) => call(extra + "?limit=100&offset=" + n))
        : undefined,
    ]);
    set(result.items);
    next(result.has_more);
    link(other || []);
  }
  useEffect(() => {
    void call<{ assistant: string }>("/integrations")
      .then((r) => mode(r.assistant))
      .catch(() => mode("workspace queries"));
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    void run(load);
  }, [tab, offset]);
  useEffect(() => {
    if (!busy && selectedRow?._id)
      document
        .querySelector(".active-record")
        ?.scrollIntoView({ block: "center" });
  }, [busy, selectedRow]);
  function navigate(t: Tab, pageKey = pageName(t), record?: Row) {
    if (protect || busy) return;
    const hash =
      pageKey === "Budgets" ? "#budgets" : "#" + pageKey.toLowerCase();
    if (t === "Finance") {
      setFinanceStart((n) => n + 1);
      setFinancePage(pageKey === "Budgets" ? "Finance" : pageKey);
    }
    const index = record
      ? overview?.items
          .filter((r) => r.kind === record.kind)
          .findIndex((r) => r._id === record._id)
      : -1;
    focusRow(record);
    window.scrollTo(0, 0);
    window.history.replaceState(
      window.history.state,
      "",
      location.pathname +
        location.search +
        (t === "Business plans"
          ? "#planner"
          : t === "Finance"
            ? hash
            : t === "Assistant"
              ? "#assistant"
              : t === "Research" || t === "Competitors"
                ? "#" + t.toLowerCase()
                : ""),
    );
    resetQuestion();
    select(t);
    set([]);
    page(index && index > 0 ? Math.floor(index / 25) * 25 : 0);
    next(false);
    link([]);
    edit(undefined);
    show("");
    fail("");
    open("");
    history([]);
  }
  async function read(id: string) {
    type Entry = { role: string; body: string };
    const entries = await allPages<Entry>(
      async (n) =>
        (
          await call<{ messages: PageV1<Entry> }>(
            path + "/" + id + "?limit=100&offset=" + n,
          )
        ).messages,
    );
    open(id);
    history(entries);
  }
  async function save(form: HTMLFormElement) {
    const f = new FormData(form),
      val = (key: string) => String(f.get(key) || "").trim(),
      title = val("title");
    let data: Record<string, unknown> = { title };
    if (tab === "Assistant") {
      const text = val("message");
      if (!text) throw Error("Enter a question first.");
      let id = thread;
      if (!id) {
        id = (await create(path, { title: text.slice(0, 100) })).id;
        open(id);
        await load();
      }
      const body = {
        conversation_id: id,
        message: text,
        ...(focus && { focus: { kind: focus.kind, id: focus.id } }),
      };
      if (local) {
        controller.current = new AbortController();
        watch(true);
        await call("/assistant/stream", {
          body,
          signal: controller.current.signal,
          stream: delta,
        });
      } else await call("/assistant/chat", { body });
      await read(id);
      setQuestion("");
      form.reset();
      return;
    }
    if (tab === "Documents") {
      await api.upload(space.id, f.get("file") as File);
    } else {
      if (tab === "Tasks") {
        data.project_id = val("project");
        data.priority = Number(val("priority"));
        if (val("due")) data.due_at = val("due") + "T00:00:00Z";
      }
      if (tab === "Reports") data.body = val("body");
      await call(path + (editing ? "/" + editing.id : ""), {
        method: editing ? "PATCH" : "POST",
        body: data,
      });
    }
    form.reset();
    edit(undefined);
    await load();
  }
  async function download(id: string) {
    const file = await call<Blob>(path + "/" + id + "/export", {
      method: "GET",
    });
    const a = document.createElement("a");
    a.download = tab + ".txt";
    a.href = URL.createObjectURL(file);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const local = provider === "local model" || provider === "Qwen3 0.6B";
  const chat = tab === "Assistant",
    plan = tab === "Business plans",
    docs = tab === "Documents",
    intel = tab === "Research" || tab === "Competitors",
    finance = tab === "Finance",
    tasks = tab === "Tasks";
  const pageKey = finance ? financePage : pageName(tab);
  const available = Object.keys(destination).filter(
    (k) => admin || !["Reports", "Finance"].includes(destination[k]),
  );
  const go = (key: string) => {
    if (key === "Budgets" && admin) navigate("Finance", "Budgets");
    else if (available.includes(key) && key !== pageKey)
      navigate(destination[key], key);
  };
  const openItem = (row: Row) => {
    if (destination[row.kind] === tab && tab !== "Finance") {
      const index = overview?.items
        .filter((r) => r.kind === row.kind)
        .findIndex((r) => r._id === row._id);
      if (index !== undefined && index >= 0) page(Math.floor(index / 25) * 25);
      focusRow(row);
      return;
    }
    if (available.includes(row.kind))
      navigate(destination[row.kind], row.kind, row);
  };
  const records = React.useMemo(
    () => dashboardRecords(overview, preferred),
    [overview, preferred],
  );
  const state: WorkspaceState = {
    ...records,
    name,
    me: user,
    owner: space.id,
    spaces: spaces.map((w) => ({
      _id: w.id,
      business: w.name + " · " + w.role,
    })),
    hideFinance: !admin,
    readOnly: !write,
  };
  if (tab === "Overview" && !overview && !error) return <OpeningScreen />;
  return (
    <Workspace
      s={state}
      page={pageKey}
      go={go}
      edit={openItem}
      available={available}
      locked={busy || protect}
      {...{ newWorkspace, exit, switchSpace }}
    >
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 7 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className={
          tab === "Overview" ? "live-home" : "connected live-module stack"
        }
      >
        {finance && admin ? (
          <React.Suspense fallback={<Loading />}>
            <WorkspaceReady />
            <FinancialWorkspace
              key={financeStart}
              space={space}
              api={api}
              initialCurrency={records.currency}
              selectedEntry={overview?.transactions.find(
                (t) => t.id === selectedRow?._id,
              )}
              onSection={setFinancePage}
            />
          </React.Suspense>
        ) : plan ? (
          <React.Suspense fallback={<Loading />}>
            <WorkspaceReady />
            <Planner api={api} space={space} protect={protectPlan} />
          </React.Suspense>
        ) : intel ? (
          <React.Suspense fallback={<Loading />}>
            <WorkspaceReady />
            <Intelligence
              api={api}
              space={space}
              competitors={tab === "Competitors"}
              navigate={navigate}
            />
          </React.Suspense>
        ) : (
          <>
            {tab !== "Overview" && !error && !busy && (!chat || provider) && (
              <WorkspaceReady />
            )}
            {tab !== "Overview" && (
              <div className="between">
                <h2>{tab}</h2>
                {chat && thread && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      resetQuestion();
                      open("");
                      history([]);
                    }}
                  >
                    <Plus />
                    New conversation
                  </button>
                )}
              </div>
            )}
            {busy && (
              <div role="status" className="flex">
                {chat && <AIOrb state={partial ? "streaming" : "thinking"} />}{" "}
                {partial ||
                  (streaming
                    ? "Preparing your reply. The first answer can take a little longer."
                    : "Working…")}
                {streaming && (
                  <button onClick={() => controller.current?.abort()}>
                    Stop
                  </button>
                )}
              </div>
            )}
            {error && (
              <p role="alert">
                <WorkspaceReady failed />
                {error}
                <button disabled={busy} onClick={() => run(load)}>
                  Reload
                </button>
              </p>
            )}
            {message && <p className="card result">{message}</p>}
            {tab === "Overview" && !busy && !error && overview && (
              <>
                <Dashboard
                  s={state}
                  go={go}
                  edit={openItem}
                  currencies={records.currencies}
                  changeCurrency={chooseCurrency}
                />
                <React.Suspense fallback={<Loading />}>
                  <WorkspaceReady />
                  <Extras s={state} go={go} edit={openItem} />
                </React.Suspense>
              </>
            )}
            {chat && (
              <>
                <p>
                  {!provider
                    ? "Checking AI availability..."
                    : provider === "Qwen3 0.6B"
                      ? "BizPilot AI uses Qwen3 0.6B on the server. It sees recent messages and workspace counts. Choose Ask AI in Projects or Tasks to include specific records. Replies are suggestions only. The assistant cannot update your records."
                      : local
                        ? "Local AI · Recent messages and workspace counts are used."
                        : "Workspace queries · Ask for projects or open tasks."}
                </p>
                {messages.map((m, i) => (
                  <div className="card result" key={i}>
                    <strong>{m.role === "user" ? "You" : "Assistant"}</strong>
                    {m.role === "assistant" ? (
                      <React.Suspense fallback={<p>{m.body}</p>}>
                        <div className="markdown">
                          <Markdown
                            skipHtml
                            components={{
                              img: () => null,
                              a: ({ children }) => <>{children}</>,
                            }}
                          >
                            {m.body}
                          </Markdown>
                        </div>
                      </React.Suspense>
                    ) : (
                      <p>{m.body}</p>
                    )}
                  </div>
                ))}
              </>
            )}
            {path &&
              write &&
              (tasks && !links.length ? (
                <button className="soft" onClick={() => go("Projects")}>
                  Create a project first
                </button>
              ) : (
                <form
                  key={tab + (editing?.id || "")}
                  className="card stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    void run(() => save(form));
                  }}
                >
                  {chat ? (
                    <>
                      {focus && (
                        <div className="ai-focus">
                          <div>
                            <strong>
                              {focus.kind === "project" ? "Project" : "Task"}{" "}
                              &middot; {focus.title}
                            </strong>
                            <p>
                              {focus.kind === "project"
                                ? "Uses the project name and up to five open tasks, with high priority first."
                                : "Uses the project and task names, priority, status and due date."}{" "}
                              Included with each message until removed. Replies
                              may mention these details.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="soft"
                            disabled={busy}
                            onClick={() => setFocus(undefined)}
                          >
                            Remove context
                          </button>
                        </div>
                      )}
                      {local && !focus && !thread && !question && (
                        <div className="flex">
                          {[
                            "Plan my first product launch",
                            "How can I test customer demand?",
                            "Draft a sales email",
                          ].map((text) => (
                            <button
                              className="soft"
                              type="button"
                              disabled={busy}
                              key={text}
                              onClick={() => setQuestion(text)}
                            >
                              {text}
                            </button>
                          ))}
                        </div>
                      )}
                      <label>
                        Message
                        <textarea
                          name="message"
                          aria-label="Message"
                          value={question}
                          onChange={(event) => setQuestion(event.target.value)}
                          placeholder={
                            local
                              ? "Ask for a launch plan, customer interview questions or a new business idea"
                              : "Ask about your projects and tasks"
                          }
                          readOnly={busy}
                          required
                          maxLength={4000}
                        />
                      </label>
                    </>
                  ) : docs ? (
                    <label>
                      Upload UTF-8 text or CSV, up to 5 MB
                      <input
                        required
                        type="file"
                        name="file"
                        accept=".txt,.csv"
                      />
                    </label>
                  ) : (
                    <label>
                      Title
                      <input
                        name="title"
                        defaultValue={editing?.title || editing?.description}
                        required
                        maxLength={200}
                      />
                    </label>
                  )}
                  {tasks && (
                    <label>
                      Project
                      <select name="project">
                        {links.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {tasks && (
                    <div className="flex task-details">
                      <label>
                        Due date
                        <input name="due" type="date" />
                      </label>
                      <label>
                        Priority
                        <select name="priority" defaultValue="3">
                          <option value="5">High</option>
                          <option value="3">Medium</option>
                          <option value="1">Low</option>
                        </select>
                      </label>
                    </div>
                  )}
                  {tab === "Reports" && (
                    <label>
                      Report text
                      <textarea required name="body" />
                    </label>
                  )}
                  <div className="flex">
                    <button
                      className="primary"
                      disabled={
                        busy || (chat && (!provider || !question.trim()))
                      }
                    >
                      {chat
                        ? "Send"
                        : editing
                          ? "Save changes"
                          : docs
                            ? "Upload"
                            : "Save"}
                    </button>
                    {editing && (
                      <button
                        type="button"
                        onClick={() => {
                          edit(undefined);
                        }}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              ))}
            {path && !busy && !rows.length && (
              <p>No saved records on this page.</p>
            )}
            {rows.map((r) => (
              <section
                className={
                  "card stack" +
                  (r.id === selectedRow?._id ? " active-record" : "")
                }
                key={r.id}
              >
                <div className="between">
                  <h3>{r.title || r.description || r.file_name || r.name}</h3>
                  <strong>{r.status || r.upload_status || r.amount}</strong>
                </div>
                {tasks && r.due_at && (
                  <small>Due {r.due_at.slice(0, 10)}</small>
                )}
                {r.body && <p className="result">{r.body}</p>}
                <div className="flex">
                  {chat && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await read(r.id);
                          resetQuestion();
                        })
                      }
                    >
                      Open conversation
                    </button>
                  )}
                  {write && local && (tasks || tab === "Projects") && (
                    <button
                      disabled={busy}
                      className="soft"
                      onClick={() => {
                        navigate("Assistant");
                        setFocus({
                          kind: tasks ? "task" : "project",
                          id: r.id,
                          title: r.title || "",
                        });
                        setQuestion(
                          tasks
                            ? "Suggest a short checklist and a clear definition of done for this task."
                            : "What should I tackle first in this project? Explain the order and flag any blockers.",
                        );
                      }}
                    >
                      {tasks ? "Ask AI about task" : "Ask AI about project"}
                    </button>
                  )}
                  {write && tab === "Projects" && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        edit(r);
                        window.scrollTo(0, 0);
                      }}
                    >
                      Edit
                    </button>
                  )}
                  {write && tasks && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await call(path + "/" + r.id, {
                            method: "PATCH",
                            body: {
                              status: r.status === "done" ? "todo" : "done",
                            },
                          });
                          await load();
                        })
                      }
                    >
                      {r.status === "done" ? "Reopen" : "Mark done"}
                    </button>
                  )}
                  {tab === "Reports" && (
                    <button
                      disabled={busy}
                      onClick={() => run(() => download(r.id))}
                    >
                      <Download />
                      Export
                    </button>
                  )}
                  {docs && r.upload_status === "ready" && (
                    <>
                      {write && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const res = await call<{
                                result: Parameters<typeof describeAnalysis>[0];
                              }>(
                                path +
                                  "/" +
                                  r.id +
                                  (local ? "/summary" : "/analyse"),
                                { method: "POST" },
                              );
                              show(describeAnalysis(res.result));
                            })
                          }
                        >
                          {local ? "Summarize with AI" : "Analyse text"}
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const res = await call<{
                              result: Parameters<typeof describeAnalysis>[0];
                            }>(path + "/" + r.id + "/analysis");
                            show(describeAnalysis(res.result));
                          })
                        }
                      >
                        View result
                      </button>
                    </>
                  )}
                  {write && tab !== "Reports" && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (confirm("Remove this record from the workspace?"))
                          void run(async () => {
                            await call(path + "/" + r.id, { method: "DELETE" });
                            if (thread === r.id) {
                              resetQuestion();
                              open("");
                              history([]);
                            }
                            if (editing?.id === r.id) {
                              edit(undefined);
                            }
                            await load();
                          });
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </section>
            ))}
            {(offset > 0 || more) && (
              <div className="flex">
                <button
                  disabled={!offset || busy}
                  onClick={() => page(offset - 25)}
                >
                  <ArrowLeft />
                  Previous
                </button>
                <button
                  disabled={!more || busy}
                  onClick={() => page(offset + 25)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </motion.div>
    </Workspace>
  );
}
