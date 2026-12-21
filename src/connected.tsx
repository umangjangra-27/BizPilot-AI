import React, { useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createV1Client,
  type PageV1,
  type WorkspaceV1,
  type RequestOptions,
} from "./api/v1";
import { Logo } from "./dashboard";
import { Theme, Loading } from "./ui/common";
import { AIOrb } from "./orb";
import { ArrowLeft, LogOut, Plus, Download } from "lucide-react";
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
};
type Overview = {
  projects: number;
  tasks: number;
  completed: number;
  balances?: {
    currency: string;
    revenue: string;
    expenses: string;
    net: string;
  }[];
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
const failure = (e: unknown) =>
  e instanceof Error ? e.message : "Request failed";
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="connected">
      <header>
        <a href="/">
          <Logo />
        </a>
        <Theme />
      </header>
      {children}
    </div>
  );
}
export default function Connected() {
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
            "This link has expired or was opened in a different browser. Request a new link in this browser.",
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
        <section className="card stack narrow">
          <h2>PostgreSQL workspace</h2>
          <p role="alert">{offline}</p>
          {import.meta.env.ACCOUNTS_AVAILABLE && (
            <a href="/login">Sign in to the existing workspace</a>
          )}
          <a href="/demo/overview">Explore demo</a>
        </section>
      </Shell>
    );
  if (!session) return <Loading />;
  if (user && recovering)
    return (
      <Shell>
        <form
          className="card stack narrow"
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
  if (user)
    return (
      <Shell>
        <Directory key={user} api={session.api} />
      </Shell>
    );
  return (
    <Shell>
      <form
        className="card stack narrow"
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
            const result = signup
              ? await session.client.auth.signUp({
                  ...input,
                  options: { emailRedirectTo: redirectTo },
                })
              : await session.client.auth.signInWithPassword(input);
            if (result.error) throw result.error;
            if (!result.data.session)
              setNotice(
                "Check your email and open the confirmation link in this browser.",
              );
          } catch (err) {
            setNotice(failure(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>
          {forgot
            ? "Reset your password"
            : signup
              ? "Create account"
              : "Sign in to BizPilot AI"}
        </h2>
        <p>
          {forgot
            ? "Enter the email address you used to sign up."
            : signup
              ? "Create a private workspace to save your projects, plans and financial records."
              : "Access your saved workspaces with your email and password."}
        </p>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        {!forgot && (
          <label>
            Password
            <input
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              name="password"
              minLength={10}
              required
            />
          </label>
        )}
        {notice && <p role="status">{notice}</p>}
        <button disabled={busy} className="primary">
          {busy
            ? "Please wait…"
            : forgot
              ? "Send reset link"
              : signup
                ? "Register"
                : "Sign in"}
        </button>
        <button
          type="button"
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
async function allPages<T>(fetchPage: (offset: number) => Promise<PageV1<T>>) {
  const items: T[] = [];
  for (;;) {
    const result = await fetchPage(items.length);
    items.push(...result.items);
    if (!result.has_more) return items;
    if (!result.items.length)
      throw Error("Incomplete page. Refresh the workspace.");
  }
}
function Directory({ api }: { api: API }) {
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
  return (
    <main>
      <div className="flex cloud-head">
        {spaces.length > 0 && (
          <>
            <select
              aria-label="Workspace"
              disabled={protect}
              value={current}
              onChange={(e) => {
                if (location.hash.startsWith("#planner/"))
                  window.history.replaceState(null, "", "#planner");
                choose(e.target.value);
              }}
            >
              {spaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.role}
                </option>
              ))}
            </select>
            <button disabled={protect} onClick={() => add(!adding)}>
              {adding ? (
                "Cancel"
              ) : (
                <>
                  <Plus />
                  New workspace
                </>
              )}
            </button>
          </>
        )}
        <button
          disabled={protect}
          onClick={async () => {
            try {
              await api.logout();
            } catch (e) {
              fail(failure(e));
            }
          }}
        >
          <LogOut />
          Log out
        </button>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={load}>Retry</button>
        </p>
      )}
      {name === undefined ? (
        !error && <Loading />
      ) : !space || adding ? (
        <form
          className="card stack narrow"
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
        </form>
      ) : (
        <Board
          protect={protect}
          protectPlan={protectPlan}
          key={current}
          api={api}
          space={space}
        />
      )}
    </main>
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
  api,
  space,
  protect,
  protectPlan,
}: {
  api: API;
  space: WorkspaceV1;
  protect: boolean;
  protectPlan: (on: boolean) => void;
}) {
  const [tab, select] = useState<Tab>(
      ["owner", "admin"].includes(space.role) &&
        ["#finance", "#forecasting", "#analytics"].includes(location.hash)
        ? "Finance"
        : location.hash.startsWith("#planner")
          ? "Business plans"
          : location.hash === "#research"
            ? "Research"
            : location.hash === "#competitors"
              ? "Competitors"
              : "Overview",
    ),
    [rows, set] = useState<RecordItem[]>([]),
    [overview, stats] = useState<Overview>(),
    [links, link] = useState<RecordItem[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [message, show] = useState(""),
    [thread, open] = useState(""),
    [messages, history] = useState<{ role: string; body: string }[]>([]),
    [partial, delta] = useState(""),
    [streaming, watch] = useState(false),
    [local, mode] = useState(false),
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
      stats(await call(admin ? "/analytics/overview" : "/analytics/projects"));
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
      .then((r) => mode(r.assistant === "local model"))
      .catch(() => mode(false));
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    void run(load);
  }, [tab, offset]);
  function navigate(t: Tab) {
    window.history.replaceState(
      window.history.state,
      "",
      location.pathname +
        location.search +
        (t === "Business plans"
          ? "#planner"
          : t === "Research" || t === "Competitors" || t === "Finance"
            ? "#" + t.toLowerCase()
            : ""),
    );
    select(t);
    set([]);
    page(0);
    next(false);
    link([]);
    edit(undefined);
    show("");
    fail("");
    open("");
    history([]);
    stats(undefined);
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
      let id = thread;
      if (!id) {
        id = (await create(path, { title: text.slice(0, 100) })).id;
        open(id);
        await load();
      }
      const body = { conversation_id: id, message: text };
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
      form.reset();
      return;
    }
    if (tab === "Documents") {
      await api.upload(space.id, f.get("file") as File);
    } else {
      if (tab === "Tasks") data.project_id = val("project");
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
  const chat = tab === "Assistant",
    plan = tab === "Business plans",
    docs = tab === "Documents",
    intel = tab === "Research" || tab === "Competitors",
    finance = tab === "Finance",
    tasks = tab === "Tasks";
  return (
    <div className="stack">
      <nav aria-label="Workspace sections">
        {(Object.keys(sections) as Tab[])
          .filter((t) => admin || !["Finance", "Reports"].includes(t))
          .map((t) => (
            <button
              disabled={busy || protect}
              key={t}
              aria-current={t === tab ? "page" : undefined}
              className={tab === t ? "active" : ""}
              onClick={() => {
                if (t !== tab) navigate(t);
              }}
            >
              {t}
            </button>
          ))}
      </nav>
      {finance && admin ? (
        <React.Suspense fallback={<Loading />}>
          <FinancialWorkspace space={space} api={api} />
        </React.Suspense>
      ) : plan ? (
        <React.Suspense fallback={<Loading />}>
          <Planner api={api} space={space} protect={protectPlan} />
        </React.Suspense>
      ) : intel ? (
        <React.Suspense fallback={<Loading />}>
          <Intelligence
            api={api}
            space={space}
            competitors={tab === "Competitors"}
            navigate={navigate}
          />
        </React.Suspense>
      ) : (
        <>
          <div className="between">
            <h2>{tab}</h2>
            {chat && thread && (
              <button
                disabled={busy}
                onClick={() => {
                  open("");
                  history([]);
                }}
              >
                <Plus />
                New conversation
              </button>
            )}
          </div>
          {busy && (
            <div role="status" className="flex">
              {chat && <AIOrb state={partial ? "streaming" : "thinking"} />}{" "}
              {partial || "Working…"}
              {streaming && (
                <button onClick={() => controller.current?.abort()}>
                  Stop
                </button>
              )}
            </div>
          )}
          {error && (
            <p role="alert">
              {error}
              <button disabled={busy} onClick={() => run(load)}>
                Reload
              </button>
            </p>
          )}
          {message && <p className="card result">{message}</p>}
          {tab === "Overview" && overview && (
            <div className="cloud-metrics">
              {[
                ["Projects", overview.projects],
                ["Tasks", overview.tasks],
                ["Completed", overview.completed],
                ...(overview.balances || []).flatMap((b) => [
                  ["Revenue", b.currency + " " + b.revenue],
                  ["Expenses", b.currency + " " + b.expenses],
                  ["Net", b.currency + " " + b.net],
                ]),
              ].map(([k, v], i) => (
                <section className="card" key={i}>
                  <small>{k}</small>
                  <h2>{v}</h2>
                </section>
              ))}
            </div>
          )}
          {chat && (
            <>
              <p>
                {local
                  ? "Local AI · Recent messages and workspace counts are used."
                  : "Workspace queries · Ask for projects or open tasks."}
              </p>
              {messages.map((m, i) => (
                <div className="card result" key={i}>
                  <strong>{m.role === "user" ? "You" : "Assistant"}</strong>
                  <p>{m.body}</p>
                </div>
              ))}
            </>
          )}
          {path &&
            write &&
            (tasks && !links.length ? (
              <p>Create a project first.</p>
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
                  <label>
                    Message
                    <textarea name="message" required maxLength={4000} />
                  </label>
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
                {tab === "Reports" && (
                  <label>
                    Report text
                    <textarea required name="body" />
                  </label>
                )}
                <div className="flex">
                  <button className="primary" disabled={busy}>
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
            <section className="card stack" key={r.id}>
              <div className="between">
                <h3>{r.title || r.description || r.file_name || r.name}</h3>
                <strong>{r.status || r.upload_status || r.amount}</strong>
              </div>
              {r.body && <p className="result">{r.body}</p>}
              <div className="flex">
                {chat && (
                  <button disabled={busy} onClick={() => run(() => read(r.id))}>
                    Open conversation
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
                        {local ? "Summarize locally" : "Analyse text"}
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
    </div>
  );
}
