import { Reminders, due } from "./start";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/index.css";
import "./base.css";
import "./style.css";
import "./performance.css";
import "./premium.css";
import "./work.css";
import "./client.css";
import "./professional.css";
import {
  ArrowRight,
  Play,
  Sparkles,
  Menu,
  X,
  Search,
  Bell,
  PanelLeft,
  ChevronDown,
  LogOut,
  Plus,
} from "lucide-react";
import { label, slug, pages, sample, type State, type Row } from "./data";
import { Dashboard, Logo } from "./dashboard";

import {
  BrowserRouter,
  Routes,
  Route,
  useNavigate,
  useLocation,
  Navigate,
  Link,
  useParams,
} from "react-router-dom";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { motion, MotionConfig, AnimatePresence } from "framer-motion";
import {
  queries,
  api,
  workspaceQuery,
  records,
  account,
  ApiError,
} from "./api/client";
import { Theme, Loading, Boundary } from "./ui/common";
import Landing from "./landing";
const Auth = lazy(() => import("./auth"));
const Connected = lazy(() => import("./connected"));
import { lazy, Suspense } from "react";
const Modules = lazy(() =>
  import("./modules").then((m) => ({ default: m.Modules })),
);
const Editor = lazy(() =>
  import("./modules").then((m) => ({ default: m.Editor })),
);
const Chat = lazy(() => import("./chat"));
const Overview = lazy(() => import("./overview"));
const Tools = lazy(() => import("./tools"));
document.documentElement.dataset.theme =
  localStorage.getItem("theme") === "dark" ? "dark" : "light";
const demo = sample();
function Workspace({
  s,
  preview,
  page,
  go,
  edit,
  exit,
  switchSpace,
  children,
}: {
  s: State;
  preview?: boolean;
  page: string;
  go: (p: string) => void;
  edit: (r: Row) => void;
  exit: () => void;
  switchSpace: (id: string) => void;
  children: React.ReactNode;
}) {
  const [menu, set] = useState(false),
    [compact, setCompact] = useState(
      () => matchMedia("(max-width: 940px)").matches,
    ),
    [collapsed, setCollapsed] = useState(false),
    [query, search] = useState(""),
    [alerts, toggle] = useState(false),
    [profile, show] = useState(false);
  const drawer = compact && menu;
  useEffect(() => {
    const media = matchMedia("(max-width: 940px)");
    function resize() {
      setCompact(media.matches);
      set(false);
    }
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [drawer]);
  useEffect(() => {
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") {
        set(false);
        show(false);
        toggle(false);
        search("");
      }
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const match = (x: string) =>
    x.toLowerCase().includes(query.toLowerCase().trim());
  const matchedPages = Object.keys(pages).filter((p) => match(label(p)));
  const matchedItems = query
    ? s.items
        .filter(
          (r) => r.kind !== "Log" && match(r.title + " " + (r.body || "")),
        )
        .slice(0, 8)
    : [];
  const searchBox = React.useRef<HTMLInputElement>(null);
  const bar = React.useRef<HTMLDivElement>(null);
  function dismiss() {
    show(false);
    toggle(false);
    search("");
  }
  useEffect(() => {
    dismiss();
    set(false);
  }, [page, s.owner]);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!bar.current?.contains(e.target as Node)) dismiss();
    }
    function shortcut(e: KeyboardEvent) {
      if (!preview && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchBox.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", shortcut);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", shortcut);
    };
  }, [preview]);
  return (
    <div
      className={
        "workspace " +
        (preview ? "preview " : "") +
        ((compact ? menu : collapsed) ? "expanded" : "")
      }
    >
      {drawer && (
        <button
          className="drawer-backdrop"
          tabIndex={-1}
          aria-label="Close navigation"
          onClick={() => set(false)}
        />
      )}
      <motion.aside
        id={preview ? undefined : "workspace-sidebar"}
        initial={preview ? false : { x: -12, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
      >
        <button
          onClick={() => {
            go("Dashboard");
            set(false);
          }}
        >
          <Logo />
        </button>
        {Object.entries(pages).map(([p, Icon], i) => (
          <React.Fragment key={p}>
            {[0, 4, 9, 19].includes(i) && (
              <label>
                {
                  { 0: "Workspace", 4: "Business", 9: "Tools", 19: "Account" }[
                    i
                  ]
                }
              </label>
            )}
            <button
              aria-current={page === p ? "page" : undefined}
              className={page === p ? "active" : ""}
              onClick={() => {
                go(p);
                set(false);
              }}
            >
              <Icon />
              {label(p)}
            </button>
          </React.Fragment>
        ))}
        <button onClick={exit}>
          <LogOut />
          {s.me === "demo" ? "Exit demo" : "Log out"}
        </button>
      </motion.aside>
      <main>
        <div className="bar" ref={bar}>
          <button
            aria-expanded={compact ? menu : !collapsed}
            aria-controls={preview ? undefined : "workspace-sidebar"}
            aria-label="Toggle sidebar"
            onClick={() => {
              dismiss();
              if (preview) go(page);
              else if (compact) set(!menu);
              else setCollapsed(!collapsed);
            }}
          >
            {drawer ? <X /> : <PanelLeft />}
          </button>
          <b>{label(page)}</b>
          {preview && <span className="sample-tag">Sample workspace</span>}
          <div className="search">
            <Search />
            <input
              aria-label="Search workspace"
              ref={searchBox}
              type="search"
              placeholder="Search workspace"
              onFocus={() => {
                show(false);
                toggle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (matchedPages.length) go(matchedPages[0]);
                  else if (matchedItems.length) edit(matchedItems[0]);
                  else return;
                  dismiss();
                }
              }}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {!preview && !query && (
              <kbd aria-hidden>
                {navigator.platform.includes("Mac") ? "⌘ K" : "Ctrl K"}
              </kbd>
            )}
            {query && (
              <div className="drop">
                {!matchedItems.length && !matchedPages.length && (
                  <small>No matching pages or records.</small>
                )}
                {matchedPages.map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      go(p);
                      search("");
                    }}
                  >
                    {label(p)}
                  </button>
                ))}
                {matchedItems.map((r) => (
                  <button
                    key={r._id}
                    onClick={() => {
                      edit(r);
                      search("");
                    }}
                  >
                    {r.title} <small>{label(r.kind)}</small>
                  </button>
                ))}
                <button onClick={() => search("")}>Close search</button>
              </div>
            )}
          </div>
          <button className="ask" onClick={() => go("AI Assistant")}>
            <Sparkles /> Ask AI
          </button>
          {!preview && <Theme />}
          <button
            aria-label="Notifications"
            aria-expanded={alerts}
            className="notify"
            onClick={() => {
              search("");
              toggle(!alerts);
              show(false);
            }}
          >
            <Bell />
            {due(s).length > 0 && <i />}
          </button>
          {alerts && (
            <Reminders
              s={s}
              edit={(r) => {
                dismiss();
                edit(r);
              }}
              go={(p) => {
                dismiss();
                go(p);
              }}
            />
          )}
          <button
            aria-label="Profile"
            className="avatar"
            aria-expanded={profile}
            onClick={() => {
              search("");
              show(!profile);
              toggle(false);
            }}
          >
            {s.name.slice(0, 1)}
          </button>
          {profile && (
            <div className="drop">
              <strong>{s.name}</strong>
              <button
                onClick={() => {
                  go("Settings");
                  show(false);
                }}
              >
                Settings
              </button>
              <button onClick={exit}>
                {s.me === "demo" ? "Exit demo" : "Log out"}
              </button>
            </div>
          )}
        </div>
        <div className="content" inert={drawer}>
          {!preview && (
            <div className="between sub">
              <select
                aria-label="Workspace"
                value={s.owner}
                onChange={(e) => switchSpace(e.target.value)}
              >
                {s.spaces.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.business}
                  </option>
                ))}
              </select>
              {s.me === "demo" && (
                <span className="sample-tag">Sample data</span>
              )}
              {s.me === "demo" && import.meta.env.ACCOUNTS_AVAILABLE && (
                <Link className="join" to="/signup">
                  Create workspace <ArrowRight />
                </Link>
              )}
              <button onClick={exit}>
                {s.me === "demo" ? "Exit demo" : "Log out"} <LogOut />
              </button>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}

function Home() {
  const navigate = useNavigate();
  const open = (path: string) =>
    navigate(
      path.startsWith("demo")
        ? "/demo/" + slug(path.split(":")[1] || "Dashboard")
        : "/" + path,
    );
  const go = (p: string) => open("demo:" + p),
    edit = () => go("Tasks");
  return (
    <Landing open={open}>
      <Workspace
        preview
        s={demo}
        go={go}
        edit={edit}
        exit={() => open("demo")}
        switchSpace={() => {}}
        page="Dashboard"
      >
        <Dashboard preview s={demo} go={go} edit={edit} />
      </Workspace>
    </Landing>
  );
}
function workspaceKey(me: string) {
  return "bizpilot.workspace." + me;
}
async function loadWorkspace() {
  const personal = await workspaceQuery("").queryFn();
  const key = workspaceKey(personal.me);
  const selected = sessionStorage.getItem(key);
  if (
    selected &&
    selected !== personal.me &&
    personal.spaces.some((space) => space._id === selected)
  ) {
    try {
      const shared = await workspaceQuery(selected).queryFn();
      if (shared.me === personal.me) return shared;
      throw Error("Account changed. Please retry.");
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 403)) throw error;
    }
  }
  sessionStorage.removeItem(key);
  return personal;
}
function ProtectedRoute() {
  const query = useQuery({
    queryKey: ["active-workspace"],
    queryFn: loadWorkspace,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  if (query.isPending) return <Loading />;
  if (query.error)
    return query.error instanceof ApiError && query.error.status === 401 ? (
      <Navigate to="/login" replace />
    ) : (
      <div className="loading">
        Workspace unavailable{" "}
        <button onClick={() => query.refetch()}>Retry</button>
      </div>
    );
  return <App key={query.data.me} initial={query.data} />;
}
function App({ initial }: { initial: State }) {
  const nav = useNavigate(),
    { view } = useParams();
  const page = Object.keys(pages).find((p) => slug(p) === view) || "";
  const [s, set] = useState(initial),
    [chatId, selectChat] = useState(""),
    [handoff, fill] = useState<{ page: string; text: string } | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [row, edit] = useState<Row | null>(null),
    [toast, notify] = useState("");
  const isDemo = s.me === "demo";
  const seed = handoff?.page === page ? handoff.text : "";
  useEffect(() => {
    if (isDemo) return;
    if (initial.owner !== s.owner) {
      edit(null);
      selectChat("");
      fill(null);
    }
    set(initial);
  }, [initial]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 2600);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    edit(null);
    fail("");
    window.scrollTo(0, 0);
  }, [page]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function refresh(owner = s.owner) {
    const updated = await queries.fetchQuery({
      ...workspaceQuery(owner),
      staleTime: 0,
    });
    if (updated.me !== s.me) {
      location.reload();
      throw Error("Account changed. Reloading workspace.");
    }
    if (owner !== s.owner) sessionStorage.setItem(workspaceKey(s.me), owner);
    await queries.cancelQueries({ queryKey: ["active-workspace"] });
    queries.setQueryData(["active-workspace"], updated);
    set(updated);
    return updated;
  }
  function go(p: string, text = "") {
    fill(text ? { page: p, text } : null);
    edit(null);
    fail("");
    nav((isDemo ? "/demo/" : "/app/") + slug(p));
    window.scrollTo(0, 0);
  }
  function reset() {
    if (!isDemo) {
      sessionStorage.removeItem(workspaceKey(s.me));
      queries.clear();
    }
    nav("/", { replace: true });
  }
  function openItem(item: Row) {
    if (item.kind === "AI Assistant") {
      selectChat(item._id);
      go("AI Assistant");
    } else edit(item);
  }
  async function mutate(path: string, data: any, method?: string) {
    if (isDemo && s) {
      if (path === "batch" || path === "import") {
        set({
          ...s,
          items: [
            ...data.rows.map((r: Row) => ({ ...r, _id: crypto.randomUUID() })),
            ...s.items,
          ],
        });
        edit(null);
        return;
      }
      if (path === "settings") {
        set({
          ...s,
          ...data,
          spaces: [{ _id: "demo", business: data.business }],
          team: s.team.map((member) =>
            member._id === s.me ? { ...member, name: data.name } : member,
          ),
        });
        notify("Demo settings updated");
        return;
      }
      if (path.startsWith("items")) {
        if (data?.file) throw Error("Sign in to upload documents.");
        const id = data?._id || path.split("/")[1] || crypto.randomUUID();
        const items = s.items
          .filter((x) => x._id !== id)
          .map((x) =>
            !data && x.kind === "Tasks" && x.project === id
              ? { ...x, project: "" }
              : x,
          );
        if (data) items.unshift({ ...data, _id: id });
        set({ ...s, items });
        edit(null);
        return;
      }
      throw Error("Sign in to use this feature.");
    }
    const service = records(s.owner);
    if (path === "billing") {
      location.href = (await service.billing()).url;
      return;
    }
    let id = "",
      added = 0;
    if (path === "generate") id = (await service.generate(data))._id;
    else if (path === "items") await service.save(data);
    else if (path === "batch") await service.batch(data.rows);
    else if (path === "import")
      added = (await service.importLedger(data.rows)).added;
    else if (method === "DELETE") await service.remove(path.split("/")[1]);
    else await api(path, data, method, s.owner);
    if (path === "password") {
      reset();
      return;
    }
    const updated = await refresh();
    notify(
      path === "import"
        ? added + " transactions imported"
        : path === "batch"
          ? "Tasks created"
          : method === "DELETE"
            ? "Deleted"
            : path === "generate"
              ? "Draft generated"
              : "Saved",
    );
    edit(
      path === "generate"
        ? updated.items.find((x) => x._id === id) || null
        : null,
    );
  }

  if (!page) return <Missing />;
  return (
    <Workspace
      s={s}
      page={page}
      go={go}
      edit={openItem}
      switchSpace={(id) =>
        run(async () => {
          await refresh(id);
          selectChat("");
          go("Dashboard");
        })
      }
      exit={() =>
        run(async () => {
          if (!isDemo) await account.logout();
          reset();
        })
      }
    >
      <motion.div
        key={page + s.owner}
        initial={{ opacity: 0, y: 7 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
      >
        <Suspense fallback={<Loading />}>
          {page === "Dashboard" || page === "Analytics" ? (
            <>
              <Dashboard
                s={s}
                go={go}
                edit={openItem}
                analytics={page === "Analytics"}
              />
              {page === "Dashboard" && (
                <Overview s={s} go={go} edit={openItem} />
              )}
            </>
          ) : page === "AI Assistant" ? (
            <Chat {...{ s, seed, chatId, selectChat, refresh, go }} />
          ) : [
              "Integrations",
              "SWOT Analysis",
              "Business Model Canvas",
            ].includes(page) ? (
            <Tools {...{ s, page, go, edit, run, mutate }} />
          ) : (
            <>
              <Modules
                key={seed}
                {...{ s, page, go, seed, edit, run, mutate }}
              />
              {page === "Settings" && !isDemo && (
                <div className="card between">
                  <strong>
                    {s.verified ? "Email verified" : "Email unverified"}
                  </strong>
                  {!s.verified && (
                    <Link className="link" to="/verify-email">
                      Verify email
                    </Link>
                  )}
                </div>
              )}
            </>
          )}
        </Suspense>
      </motion.div>
      <AnimatePresence>
        {row && (
          <motion.div
            key="editor-dialog"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <Suspense fallback={<Loading />}>
              <Editor
                key={row._id + row.kind}
                {...{ row, s, go, edit, run, mutate }}
                api={(path: string) => records(s.owner).download(path.slice(6))}
              />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {busy && (
        <div className="busy">
          <Loading />
        </div>
      )}
      {error && (
        <button className="error" onClick={() => fail("")}>
          {error}
          <X />
        </button>
      )}
    </Workspace>
  );
}
function Missing() {
  return (
    <div className="loading">
      Page not found <Link to="/">Return home</Link>
    </div>
  );
}
function Router() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route
        path="/connected"
        element={
          <Suspense fallback={<Loading />}>
            <Connected />
          </Suspense>
        }
      />
      {[
        "signup",
        "login",
        "forgot-password",
        "reset-password",
        "verify-email",
      ].map((mode) => (
        <Route
          key={mode}
          path={"/" + mode}
          element={
            import.meta.env.ACCOUNTS_AVAILABLE ? (
              <Suspense fallback={<Loading />}>
                <Auth key={mode + hash} mode={mode} />
              </Suspense>
            ) : (
              <Navigate
                replace
                to={
                  import.meta.env.CONNECTED_AVAILABLE
                    ? "/connected" +
                      (mode === "signup"
                        ? "#signup"
                        : mode === "forgot-password"
                          ? "#forgot-password"
                          : "")
                    : "/demo/overview"
                }
              />
            )
          }
        />
      ))}
      <Route
        path="/app/:view"
        element={
          !import.meta.env.ACCOUNTS_AVAILABLE &&
          import.meta.env.CONNECTED_AVAILABLE ? (
            <Navigate to="/connected" replace />
          ) : (
            <ProtectedRoute />
          )
        }
      />
      <Route path="/demo/:view" element={<App initial={demo} />} />
      <Route path="*" element={<Missing />} />
    </Routes>
  );
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queries}>
        <BrowserRouter>
          <Router />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  </Boundary>,
);
