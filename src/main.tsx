import type { SignInProps } from "./auth-shell";
import { Workspace } from "./workspace";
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
import { Check, X } from "lucide-react";
import { label, slug, pages, sample, type State, type Row } from "./data";
import { Dashboard } from "./dashboard";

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
import { Loading, Boundary } from "./ui/common";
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
// Keep the same plane on screen from submission through the dashboard reveal.
function Router() {
  const [phase, setPhase] = useState<"pending" | "success" | null>(null);
  const { key } = useLocation();
  useEffect(() => {
    // A user may navigate away while authentication is in flight.
    setPhase((current) => (current === "pending" ? null : current));
  }, [key]);

  const runSignIn: SignInProps["runSignIn"] = async (authenticate) => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (
      motion.matches ||
      localStorage.getItem("bizpilot.pauseBackground") === "1"
    ) {
      await authenticate();
      return;
    }
    setPhase("pending");
    try {
      await authenticate();
      setPhase((current) => (current === "pending" ? "success" : null));
    } catch (error) {
      setPhase(null);
      throw error;
    }
  };
  useEffect(() => {
    if (!phase) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dismiss = () => setPhase(null);
    motion.addEventListener("change", dismiss);
    // A slow request can continue with the form's existing busy indicator.
    const timer = window.setTimeout(
      dismiss,
      phase === "pending" ? 12000 : 1150,
    );
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener("change", dismiss);
    };
  }, [phase]);
  return (
    <>
      <div style={{ display: "contents" }} inert={phase !== null}>
        <AppRoutes runSignIn={runSignIn} />
      </div>
      {phase && (
        <div className="signin-arrival" data-phase={phase} role="status">
          <div className="arrival-mark" aria-hidden="true">
            <img src="/pilot.svg" alt="" width="56" height="56" />
            {phase === "success" && (
              <span>
                <Check size={20} strokeWidth={3} />
              </span>
            )}
          </div>
          {phase === "pending" ? "Signing in…" : "Signed in"}
        </div>
      )}
    </>
  );
}

function AppRoutes({ runSignIn }: SignInProps) {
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
            <Connected runSignIn={runSignIn} />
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
                <Auth key={mode + hash} mode={mode} runSignIn={runSignIn} />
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
