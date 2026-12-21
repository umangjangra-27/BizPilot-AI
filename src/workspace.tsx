import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Bell,
  LogOut,
  PanelLeft,
  Search,
  Sparkles,
  X,
  Plus,
} from "lucide-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Reminders, due } from "./start";
import { Logo } from "./dashboard";
import { Theme } from "./ui/common";
import { label, pages, type Row, type WorkspaceState } from "./data";

export function Workspace({
  s,
  preview,
  page,
  go,
  edit,
  exit,
  switchSpace,
  available,
  newWorkspace,
  locked,
  children,
}: {
  s: WorkspaceState;
  available?: string[];
  newWorkspace?: () => void;
  locked?: boolean;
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
  const visible = Object.keys(pages).filter(
    (p) => !available || available.includes(p),
  );
  const matchedPages = visible.filter((p) => match(label(p)));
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
        {[
          ["Workspace", 0, 4],
          ["Business", 4, 9],
          ["Tools", 9, 19],
          ["Account", 19, 21],
        ].map(([group, from, to]) => {
          const entries = Object.keys(pages)
            .slice(Number(from), Number(to))
            .filter((p) => visible.includes(p));
          return entries.length ? (
            <React.Fragment key={group}>
              <label>{group}</label>
              {entries.map((p) => {
                const Icon = pages[p];
                return (
                  <button
                    key={p}
                    disabled={locked}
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
                );
              })}
            </React.Fragment>
          ) : null;
        })}
        <button disabled={locked} onClick={exit}>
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
              disabled={locked}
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
          <button
            disabled={locked}
            className="ask"
            onClick={() => go("AI Assistant")}
          >
            <Sparkles /> Ask AI
          </button>
          {!preview && <Theme />}
          <button
            disabled={locked}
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
              {visible.includes("Settings") && (
                <button
                  onClick={() => {
                    go("Settings");
                    show(false);
                  }}
                >
                  Settings
                </button>
              )}
              <button disabled={locked} onClick={exit}>
                {s.me === "demo" ? "Exit demo" : "Log out"}
              </button>
            </div>
          )}
        </div>
        <div className="content" inert={drawer}>
          {!preview && (
            <div
              className={newWorkspace ? "between sub live-sub" : "between sub"}
            >
              <select
                aria-label="Workspace"
                disabled={locked}
                value={s.owner}
                onChange={(e) => switchSpace(e.target.value)}
              >
                {s.spaces.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.business}
                  </option>
                ))}
              </select>
              {newWorkspace && (
                <button disabled={locked} onClick={newWorkspace}>
                  <Plus />
                  New workspace
                </button>
              )}
              {s.me === "demo" && (
                <span className="sample-tag">Sample data</span>
              )}
              {s.me === "demo" && import.meta.env.ACCOUNTS_AVAILABLE && (
                <Link className="join" to="/signup">
                  Create workspace <ArrowRight />
                </Link>
              )}
              <button disabled={locked} onClick={exit}>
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
