import React, { useState, useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Search,
  BookOpen,
  ExternalLink,
  Plus,
  ArrowUpRight,
  Download,
  Radar,
  ScanSearch,
  SlidersHorizontal,
  RefreshCw,
} from "lucide-react";
import type {
  createV1Client,
  PageV1,
  RequestOptions,
  WorkspaceV1,
} from "./api/v1";
import { Button } from "./ui/button";
import "./intelligence.css";

type API = ReturnType<typeof createV1Client>;
type Source = {
  id: string;
  title: string;
  url: string;
  excerpt: string | null;
  provider: string;
  published: string | null;
  publisher: string | null;
  retrieved_at: string;
};
type Citation = { source: string; quote: string };
type Analysis = Record<
  | "summary"
  | "opportunities"
  | "risks"
  | "strengths"
  | "weaknesses"
  | "statistics",
  Citation[]
> & { questions: string[] };
type Saved = {
  id: string;
  title: string;
  created_at: string;
  session_id: string;
};
type Options = { providers: string[]; default: string; local_ai: boolean };
type Brief = Saved & {
  body: string;
  notes: string | null;
  analysis: Analysis | null;
  filters: {
    depth?: string;
    provider?: string;
    focus?: string;
    region?: string;
    since?: number;
  } | null;
  queries: {
    id: string;
    query: string;
    status: string;
    error: string | null;
  }[];
  sources: Source[];
};
type Named = { id: string; name: string };
type Product = {
  name: string;
  features: string[];
  pricing: string | null;
  source_id: string | null;
};
type Company = Named & {
  business_id: string;
  website: string | null;
  industry: string | null;
  audience: string | null;
  positioning: string | null;
  business_model: string | null;
  products: Product[];
  source_id: string | null;
};
type Profile = Company & { references: Source[] };
type Snapshot = {
  id: string;
  captured_at: string;
  findings: {
    researched_at?: string;
    sources?: Source[];
    analysis: Analysis | null;
    analysis_error?: string;
    changes?: Record<string, string[]>;
    profile?: Company;
  };
};
type Match = {
  id: string;
  title: string;
  observations: { distinct: string[]; gaps: string[]; positioning: string[] };
  profiles: Profile[];
};

const when = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const val = (form: FormData, k: string) => String(form.get(k) || "").trim();
const validLink = (url: string) => {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
      ? parsed
      : null;
  } catch {
    return null;
  }
};
const blankProduct = (): Product => ({
  name: "",
  features: [],
  pricing: null,
  source_id: null,
});
function External({
  url,
  children,
}: {
  url: string;
  children?: React.ReactNode;
}) {
  return validLink(url) ? (
    <a
      className="intel-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
    >
      {children || url} <ExternalLink size={13} />
    </a>
  ) : (
    <span>Link unavailable</span>
  );
}
function sourceName(source: Source) {
  return source.provider === "crossref"
    ? "Crossref · DOI record"
    : source.provider === "searxng"
      ? "Web result"
      : "Member supplied";
}
function Coverage({ sources }: { sources: Source[] }) {
  const rows: [string, number][] = [
    ["Dated sources", sources.filter((s) => s.published).length],
    ["Publisher identified", sources.filter((s) => s.publisher).length],
    [
      "Abstract or excerpt",
      sources.filter(
        (s) =>
          s.excerpt && !s.excerpt.startsWith("Bibliographic metadata only."),
      ).length,
    ],
  ];
  return (
    <div className="intel-coverage">
      <h4>Evidence coverage</h4>
      {rows.map(([label, n]) => (
        <div key={label}>
          <span>{label}</span>
          <meter min={0} max={sources.length} value={n} aria-label={label} />
          <strong>
            {n} / {sources.length}
          </strong>
        </div>
      ))}
      <small>
        These counts describe the records returned. Check claims against the
        original publications.
      </small>
    </div>
  );
}
function Evidence({
  source,
  index,
  prefix = "evidence",
  children,
}: {
  source: Source;
  index: number;
  prefix?: string;
  children?: React.ReactNode;
}) {
  return (
    <article id={prefix + source.id} className="intel-panel source-card">
      <div className="intel-row">
        <strong className="intel-kicker">
          [{index + 1}] {sourceName(source)}
        </strong>
        <small>{source.published || "Publication date unknown"}</small>
      </div>
      <h4>{source.title}</h4>
      <External url={source.url} />
      <p>{source.excerpt || "No excerpt saved with this older source."}</p>
      <small>
        {source.publisher || "Publisher unspecified"} ·{" "}
        {source.provider === "manual" ? "Entered" : "Retrieved"}{" "}
        {when(source.retrieved_at)}
      </small>
      {children}
    </article>
  );
}
function Findings({
  analysis,
  sources,
  swot = false,
}: {
  analysis: Analysis;
  sources: Source[];
  swot?: boolean;
}) {
  const labels = {
    summary: "Executive summary",
    opportunities: "Opportunities",
    risks: swot ? "Threats" : "Risks",
    strengths: "Strengths",
    weaknesses: "Weaknesses",
    statistics: "Statistics in context",
  };
  const keys: (keyof typeof labels)[] = swot
    ? ["strengths", "weaknesses", "opportunities", "risks"]
    : ["summary", "opportunities", "risks", "statistics"];
  return (
    <div className="intel-stack">
      <div>
        <strong>
          {swot ? "SWOT · AI interpretation" : "AI interpretation"}
        </strong>
        <p>
          AI selected and grouped excerpts. Check the context in each original
          source.
        </p>
      </div>
      <div className="intel-grid">
        {keys.map((k) => (
          <div key={k} className={"intel-panel tone-" + k}>
            <h4>{labels[k]}</h4>
            {k === "summary" && (
              <small>
                {sources.every((s) =>
                  s.excerpt?.startsWith("Bibliographic metadata only."),
                )
                  ? "Title matches only. Add abstracts to evaluate findings."
                  : "Key findings selected from the sources"}
              </small>
            )}
            {analysis[k].length ? (
              analysis[k].map((r) => {
                const index = sources.findIndex((s) => s.id === r.source);
                return index >= 0 ? (
                  <p key={r.source}>
                    {sources[index].excerpt?.startsWith(
                      "Bibliographic metadata only.",
                    ) && <small>Title only · no abstract</small>}
                    {r.quote}{" "}
                    <External url={sources[index].url}>[{index + 1}]</External>
                  </p>
                ) : null;
              })
            ) : (
              <p>No supporting excerpt identified.</p>
            )}
          </div>
        ))}
      </div>
      {!swot && (
        <div className="intel-panel">
          <h4>Open questions</h4>
          {analysis.questions.map((q) => (
            <p key={q}>{q}</p>
          ))}
        </div>
      )}
    </div>
  );
}
type Props = {
  api: API;
  space: WorkspaceV1;
  competitors: boolean;
  navigate: (tab: "Competitors" | "Research") => void;
};
export default function Intelligence({
  api,
  space,
  competitors,
  navigate,
}: Props) {
  const write = space.role !== "viewer",
    reduce = useReducedMotion();
  const [busy, progress] = useState(""),
    [error, fail] = useState(""),
    [notice, note] = useState("");
  const [options, config] = useState<Options>(),
    [provider, choose] = useState("crossref"),
    [depth, level] = useState("standard"),
    [focus, focusOn] = useState("general");
  const [region, setRegion] = useState(""),
    [since, setSince] = useState("");
  const [question, ask] = useState(""),
    [term, search] = useState(""),
    [thread, scope] = useState(""),
    [offset, move] = useState(0);
  const [reports, setReports] = useState<PageV1<Saved>>(),
    [brief, show] = useState<Brief>(),
    [source, editSource] = useState<Source | null>(),
    [editing, edit] = useState(false);
  const [companies, saveCompanies] = useState<Company[]>([]),
    [businesses, saveBusinesses] = useState<Named[]>([]),
    [matches, saveMatches] = useState<Saved[]>([]);
  const [selected, select] = useState<Profile>(),
    [snapshots, history] = useState<Snapshot[]>([]),
    [snapIndex, changeSnap] = useState(0);
  const [draft, setDraft] = useState<Company>(),
    [checked, check] = useState<string[]>([]),
    [comparison, compare] = useState<Match>();
  const [forCompany, target] = useState<Profile>();
  const abort = useRef(new AbortController()),
    retry = useRef<() => Promise<void>>(() => Promise.resolve()),
    lock = useRef(false);
  const call = <T,>(url: string, opts: RequestOptions = {}) =>
    api.request<T>(url, {
      ...opts,
      signal: abort.current.signal,
      workspace: space.id,
    });
  async function pages<T>(path: string) {
    let list: T[] = [];
    while (true) {
      const result = await call<PageV1<T>>(
        path + "?limit=100&offset=" + list.length,
      );
      list = list.concat(result.items);
      if (!result.has_more) return list;
      if (!result.items.length)
        throw Error("The list was incomplete. Please reload.");
    }
  }
  async function run(fn: () => Promise<void>, message = "Loading workspace…") {
    if (lock.current) return;
    lock.current = true;
    retry.current = fn;
    progress(message);
    fail("");
    note("");
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Request failed");
    } finally {
      lock.current = false;
      progress("");
    }
  }
  async function list(q = term, n = offset, sid = thread) {
    const query = new URLSearchParams({ q, limit: "8", offset: String(n) });
    if (sid) query.set("session_id", sid);
    const results = await call<PageV1<Saved>>(
      "/research?" + query.toString().replaceAll(".", "%2E"),
    );
    setReports(results);
    move(n);
    scope(sid);
  }
  async function portfolio() {
    const [profiles, items, all] = await Promise.all([
      pages<Company>("/competitors"),
      pages<Named>("/business-profiles"),
      pages<Saved>("/competitors/comparisons"),
    ]);
    saveCompanies(profiles);
    saveBusinesses(items);
    saveMatches(all);
  }
  async function load() {
    const [prefs] = await Promise.all([
      call<Options>("/research/options"),
      list(),
      portfolio(),
    ]);
    config(prefs);
    choose(prefs.default);
  }
  useEffect(() => {
    abort.current = new AbortController();
    void run(load);
    return () => abort.current.abort();
  }, []);
  function open(item: Brief) {
    show(item);
    edit(false);
    editSource(undefined);
  }
  async function read(id: string) {
    const item = await call<Brief>("/research/" + id + "/detail");
    open(item);
    if (
      item.filters?.provider &&
      options?.providers.includes(item.filters.provider)
    )
      choose(item.filters.provider);
    level(item.filters?.depth || "standard");
    focusOn(item.filters?.focus || "general");
    setRegion(item.filters?.region || "");
    setSince(String(item.filters?.since || ""));
  }
  async function analyse(item: Brief) {
    const step = async () =>
      open(
        await call<Brief>("/research/" + item.id + "/analyse", {
          method: "POST",
        }),
      );
    retry.current = step;
    progress("Grouping evidence with local AI…");
    await step();
  }
  async function execute(item: Brief) {
    let current = item;
    for (const [i, q] of item.queries.entries()) {
      if (q.status === "complete") continue;
      progress(
        "Searching " + (i + 1) + " of " + item.queries.length + " · " + q.query,
      );
      retry.current = async () =>
        execute(await call<Brief>("/research/" + item.id + "/detail"));
      current = await call<Brief>("/research/queries/" + q.id + "/execute", {
        method: "POST",
      });
      open(current);
      if (current.queries.some((r) => r.id === q.id && r.error)) break;
    }
    if (
      current.sources.length &&
      options?.local_ai &&
      current.queries.every((q) => q.status === "complete")
    )
      await analyse(current);
  }
  async function start(form: FormData, follow = false) {
    const title = val(form, follow ? "follow" : "question");
    const filters = {
      provider,
      depth,
      focus,
      region: region.trim(),
      since: Number(since) || null,
    };
    const path =
      follow && brief
        ? "/research/sessions/" + brief.session_id + "/follow-up"
        : "/research/sessions";
    const item = await call<Brief>(path, { body: { title, filters } });
    open(item);
    search("");
    if (!follow) ask("");
    retry.current = async () => {
      await list("", 0, "");
      await execute(item);
    };
    await list("", 0, "");
    await execute(item);
  }
  async function download(
    path: string,
    filename: string,
    method: "GET" | "POST",
  ) {
    const blob = await call<Blob>(path, { method });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function updateSource(f: FormData) {
    if (!brief) return;
    const data = {
      title: val(f, "title"),
      excerpt: val(f, "excerpt"),
      url: val(f, "url"),
      published: val(f, "published") || null,
      publisher: val(f, "publisher") || null,
    };
    open(
      await call<Brief>(
        "/research/" + brief.id + "/sources" + (source ? "/" + source.id : ""),
        { body: data, method: source ? "PATCH" : "POST" },
      ),
    );
    note("Source saved. Re-run analysis to use the new evidence.");
  }
  async function profile(id: string) {
    const [row, entries] = await Promise.all([
      call<Profile>("/competitors/" + id),
      pages<Snapshot>("/competitors/" + id + "/snapshots"),
    ]);
    select(row);
    history(entries);
    changeSnap(0);
    setDraft(undefined);
    compare(undefined);
  }
  function createCompany(src?: Source) {
    const site = src && src.provider === "searxng" ? validLink(src.url) : null;
    setDraft({
      id: "",
      business_id: businesses[0]?.id || "",
      name: "",
      website: site?.origin || null,
      industry: null,
      audience: null,
      positioning: null,
      business_model: null,
      products: [],
      source_id: src?.id || null,
    });
    select(undefined);
    compare(undefined);
    target(undefined);
    navigate("Competitors");
  }
  function discover(row?: Profile) {
    target(row);
    ask(row ? row.name + " products pricing" : "");
    focusOn("competitors");
    if (options?.providers.includes("searxng")) choose("searxng");
    openEmpty();
    navigate("Research");
  }
  function openEmpty() {
    show(undefined);
    edit(false);
    editSource(undefined);
    note("");
    fail("");
  }
  async function saveCompany(row: Company, businessName: string) {
    const { id, ...body } = row;
    if (!body.business_id) {
      const created = await call<Named>("/business-profiles", {
        body: { name: businessName },
      });
      saveBusinesses([created]);
      body.business_id = created.id;
      setDraft({ ...row, business_id: created.id });
    }
    const result = await call<Profile>("/competitors" + (id ? "/" + id : ""), {
      method: id ? "PATCH" : "POST",
      body,
    });
    retry.current = portfolio;
    setDraft(undefined);
    select(result);
    await portfolio();
    await profile(result.id);
    note("Profile saved");
  }
  async function capture() {
    if (!forCompany || !brief) return;
    const id = forCompany.id;
    await call("/competitors/" + id + "/analyse", {
      body: { report_id: brief.id },
    });
    retry.current = () => profile(id);
    await profile(id);
    target(undefined);
    navigate("Competitors");
    note("Research snapshot saved");
  }
  async function compareRows() {
    const result = await call<Match>("/competitors/comparisons", {
      body: {
        title: companies
          .filter((c) => checked.includes(c.id))
          .map((c) => c.name)
          .join(" vs ")
          .slice(0, 200),
        competitor_ids: checked,
      },
    });
    compare(result);
    setDraft(undefined);
    select(undefined);
    retry.current = portfolio;
    await portfolio();
  }
  const sources = brief?.sources || [],
    done = brief?.queries.filter((q) => q.status === "complete").length || 0;
  const pending = brief?.queries.some((q) => q.status !== "complete");
  const snap = snapshots[snapIndex];
  const citations = [
    ...new Map(
      [...sources, ...(selected?.references || [])].map((s) => [s.id, s]),
    ).values(),
  ];
  const form =
    (fn: (f: FormData) => Promise<void>) =>
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      void run(() => fn(f), "Saving…");
    };
  return (
    <div className="intel intel-stack">
      <div className="intel-banner">
        <div className="intel-row">
          <span className="intel-kicker">
            <Radar size={17} /> {space.name} / Intelligence
          </span>
          <small>
            {competitors
              ? "Manual snapshots"
              : options?.local_ai
                ? "Local AI configured"
                : "Evidence only"}
          </small>
        </div>
        <h2>{competitors ? "Competitor intelligence" : "Smart research"}</h2>
        {competitors ? (
          <>
            <p>
              Compare products, record positioning and check what changed
              between searches.
            </p>
            {write && (
              <div className="flex">
                <Button onClick={() => createCompany()} disabled={!!busy}>
                  <Plus />
                  Add competitor
                </Button>
                <button
                  className="glass"
                  disabled={!!busy}
                  onClick={() => discover()}
                >
                  Discover competitors <ArrowUpRight />
                </button>
              </div>
            )}
          </>
        ) : write ? (
          <form onSubmit={form((f) => start(f))}>
            <div className="intel-field">
              <Search />
              <input
                aria-label="Research question"
                placeholder="Ask a research question…"
                name="question"
                maxLength={200}
                required
                value={question}
                onChange={(e) => ask(e.target.value)}
              />
              <Button disabled={!!busy || !question.trim()}>
                Search and save
              </Button>
            </div>
            <div className="intel-row">
              <div className="intel-segment">
                {["quick", "standard", "deep"].map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={depth === d}
                    onClick={() => level(d)}
                  >
                    {d} · {[1, 3, 5][i]}
                  </button>
                ))}
              </div>
              <select
                aria-label="Search provider"
                value={provider}
                onChange={(e) => choose(e.target.value)}
              >
                {(options?.providers || ["crossref"]).map((x) => (
                  <option key={x} value={x}>
                    {x === "crossref"
                      ? "Crossref publications"
                      : "Web · SearXNG"}
                  </option>
                ))}
              </select>
            </div>
            <details>
              <summary>
                <SlidersHorizontal size={15} /> Advanced filters
              </summary>
              <div className="intel-grid">
                <label>
                  Focus
                  <select
                    value={focus}
                    onChange={(e) => focusOn(e.target.value)}
                  >
                    {[
                      "general",
                      "industry",
                      "customers",
                      "technology",
                      "trends",
                      "competitors",
                      "pricing",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Region keyword
                  <input
                    name="region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    maxLength={70}
                    placeholder="e.g. India"
                  />
                </label>
                <label>
                  Published since
                  <input
                    name="since"
                    value={since}
                    onChange={(e) => setSince(e.target.value)}
                    type="number"
                    min={1900}
                    max={new Date().getFullYear()}
                    placeholder="Year"
                  />
                </label>
              </div>
            </details>
            <small>
              {depth === "quick"
                ? "1 query"
                : depth === "standard"
                  ? "3 queries"
                  : "5 queries"}{" "}
              · Questions and search filters go to{" "}
              {provider === "crossref"
                ? "Crossref. Searches publication metadata and abstracts."
                : "your configured web index. Results are snippets."}{" "}
              {!options?.providers.includes("searxng") &&
                "Web search is not configured."}
            </small>
          </form>
        ) : (
          <p>Read-only workspace · Browse saved evidence and reports.</p>
        )}
      </div>
      {busy && (
        <div className="intel-status" role="status">
          <RefreshCw size={16} />
          {busy}
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button disabled={!!busy} onClick={() => run(retry.current)}>
            Retry
          </button>
        </p>
      )}
      {notice && <small role="status">{notice}</small>}
      <fieldset
        disabled={!!busy}
        className="intel-area"
        aria-label={competitors ? "Competitor tools" : "Research tools"}
      >
        {!competitors ? (
          <div className="intel-layout">
            <div className="intel-panel intel-history">
              <h3>Saved reports</h3>
              <form className="intel-row" onSubmit={form(() => list(term, 0))}>
                <input
                  value={term}
                  onChange={(e) => search(e.target.value)}
                  aria-label="Search reports"
                  maxLength={120}
                  placeholder="Find a report"
                />
                <button aria-label="Find reports">
                  <Search />
                </button>
              </form>
              {thread && (
                <button onClick={() => run(() => list("", 0, ""))}>
                  All sessions
                </button>
              )}
              {reports?.items.map((r) => (
                <button
                  key={r.id}
                  aria-current={brief?.id === r.id ? "true" : undefined}
                  onClick={() => run(() => read(r.id))}
                >
                  {r.title}
                  <small>{when(r.created_at)}</small>
                </button>
              ))}
              {!reports?.items.length && !busy && <p>No matching reports.</p>}
              <div className="intel-row">
                {offset > 0 && (
                  <button onClick={() => run(() => list(term, offset - 8))}>
                    Previous
                  </button>
                )}
                {reports?.has_more && (
                  <button onClick={() => run(() => list(term, offset + 8))}>
                    Next
                  </button>
                )}
              </div>
            </div>
            <div className="intel-stack">
              {forCompany && (
                <div className="intel-panel">
                  <strong>Researching {forCompany.name}</strong>
                  <p>
                    Only newly retrieved results matching the name or domain
                    qualify for a snapshot. No background monitoring.
                  </p>
                  <div className="flex">
                    <Button
                      disabled={!sources.length}
                      onClick={() =>
                        run(capture, "Checking sources and preparing SWOT…")
                      }
                    >
                      Save research snapshot
                    </Button>
                    <button onClick={() => target(undefined)}>
                      Cancel capture
                    </button>
                  </div>
                </div>
              )}
              {!brief ? (
                <div className="intel-panel intel-empty">
                  <ScanSearch size={42} />
                  <h3>Start with a business question</h3>
                  <p>
                    Each search saves its queries and source links. Open an
                    earlier report to continue the investigation.
                  </p>
                  {write &&
                    [
                      "Small business management",
                      "Customer adoption of digital payments",
                      "Renewable energy market trends",
                    ].map((t) => (
                      <button key={t} onClick={() => ask(t)}>
                        {t} ↗
                      </button>
                    ))}
                </div>
              ) : (
                <motion.div
                  key={brief.id}
                  className="intel-stack"
                  initial={reduce ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <section className="intel-panel intel-stack">
                    <div className="intel-row">
                      <span className="intel-kicker">Research brief</span>
                      <small>{when(brief.created_at)}</small>
                    </div>
                    <h3>{brief.title}</h3>
                    <div className="intel-row">
                      <strong>{sources.length} sources</strong>
                      <small>
                        {done} of {brief.queries.length} steps complete
                      </small>
                    </div>
                    <progress
                      aria-label="Search progress"
                      value={done}
                      max={brief.queries.length || 1}
                    />
                    {sources.length > 0 && <Coverage sources={sources} />}
                    <details open={!!pending}>
                      <summary>Query plan</summary>
                      {brief.queries.map((q) => (
                        <p key={q.id}>
                          <strong>{q.status}</strong> · {q.query}
                          {q.error && <span role="alert"> {q.error}</span>}
                        </p>
                      ))}
                    </details>
                    {pending && write && (
                      <button
                        className="soft"
                        onClick={() => run(() => execute(brief))}
                      >
                        Resume search
                      </button>
                    )}
                    <div className="flex">
                      <button
                        className="soft"
                        onClick={() =>
                          run(() =>
                            download(
                              "/research/" + brief.id + "/export",
                              "research.txt",
                              "POST",
                            ),
                          )
                        }
                      >
                        <Download /> Export
                      </button>
                      <button
                        onClick={() =>
                          run(() => {
                            search("");
                            return list("", 0, brief.session_id);
                          })
                        }
                      >
                        Session history
                      </button>
                      {write && (
                        <>
                          <button onClick={() => edit(!editing)}>
                            Edit report
                          </button>
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  "Archive this session and its follow-ups?",
                                )
                              )
                                void run(async () => {
                                  await call(
                                    "/research/sessions/" + brief.session_id,
                                    { method: "DELETE" },
                                  );
                                  openEmpty();
                                  await list("", 0, "");
                                });
                            }}
                          >
                            Archive session
                          </button>
                        </>
                      )}
                    </div>
                    {!brief.filters && <p className="result">{brief.body}</p>}
                    {editing ? (
                      <form
                        className="intel-stack"
                        onSubmit={form(async (f) => {
                          open(
                            await call<Brief>("/research/" + brief.id, {
                              method: "PATCH",
                              body: {
                                title: val(f, "title"),
                                notes: val(f, "notes"),
                              },
                            }),
                          );
                          await list();
                        })}
                      >
                        <label>
                          Report title
                          <input
                            name="title"
                            required
                            defaultValue={brief.title}
                            maxLength={200}
                          />
                        </label>
                        <label>
                          Findings and notes
                          <textarea
                            name="notes"
                            defaultValue={brief.notes || ""}
                            maxLength={12000}
                          />
                        </label>
                        <Button>Save report</Button>
                      </form>
                    ) : (
                      brief.notes && (
                        <div>
                          <h4>Workspace findings</h4>
                          <p className="result">{brief.notes}</p>
                        </div>
                      )
                    )}
                    {write && (
                      <form
                        className="intel-row"
                        onSubmit={form((f) => start(f, true))}
                      >
                        <input
                          name="follow"
                          required
                          maxLength={200}
                          aria-label="Follow-up question"
                          placeholder="Ask a follow-up…"
                        />
                        <button className="soft">Continue research</button>
                      </form>
                    )}
                  </section>
                  {brief.analysis && (
                    <Findings analysis={brief.analysis} sources={sources} />
                  )}
                  {write && sources.length > 0 && options?.local_ai && (
                    <Button onClick={() => run(() => analyse(brief))}>
                      {brief.analysis
                        ? "Refresh AI summary"
                        : "Generate AI summary"}
                    </Button>
                  )}
                  {brief.filters?.focus === "competitors" &&
                    brief.filters.provider === "searxng" &&
                    sources.some((s) => s.provider === "searxng") && (
                      <section className="intel-panel intel-stack">
                        <h3>Domains to investigate</h3>
                        <small>
                          These sites appeared in your search. Confirm which
                          ones belong to competitors before saving a company.
                        </small>
                        {[
                          ...new Map(
                            sources
                              .filter((s) => s.provider === "searxng")
                              .map((s) => [validLink(s.url)?.hostname, s]),
                          ).entries(),
                        ].map(
                          ([domain, s]) =>
                            domain && (
                              <div className="intel-row" key={domain}>
                                <External url={s.url}>{domain}</External>
                                {write && (
                                  <button onClick={() => createCompany(s)}>
                                    Review candidate
                                  </button>
                                )}
                              </div>
                            ),
                        )}
                      </section>
                    )}
                  <div className="intel-row">
                    <h3>Source evidence</h3>
                    {write && (
                      <button onClick={() => editSource(null)}>
                        <Plus /> Add source
                      </button>
                    )}
                  </div>
                  {source !== undefined && (
                    <SourceEditor
                      key={source?.id || "new"}
                      source={source}
                      submit={form(updateSource)}
                      cancel={() => editSource(undefined)}
                    />
                  )}
                  {!sources.length && !pending && (
                    <p>
                      No matches for those filters. Broaden the search or add a
                      source manually.
                    </p>
                  )}
                  {sources.map((s, i) => (
                    <Evidence key={s.id} source={s} index={i}>
                      {write && (
                        <div className="flex">
                          <button
                            onClick={() => {
                              editSource(s);
                            }}
                          >
                            Edit source
                          </button>
                          <button onClick={() => createCompany(s)}>
                            Review as competitor <ArrowUpRight />
                          </button>
                        </div>
                      )}
                    </Evidence>
                  ))}
                </motion.div>
              )}
            </div>
          </div>
        ) : (
          <div className="intel-layout">
            <div className="intel-panel intel-history">
              <h3>Competitors</h3>
              {!companies.length && <p>No profiles yet.</p>}
              {companies.map((c) => (
                <div className="intel-row" key={c.id}>
                  {write && (
                    <input
                      type="checkbox"
                      aria-label={"Compare " + c.name}
                      checked={checked.includes(c.id)}
                      disabled={checked.length >= 6 && !checked.includes(c.id)}
                      onChange={(e) =>
                        check(
                          e.target.checked
                            ? [...checked, c.id]
                            : checked.filter((x) => x !== c.id),
                        )
                      }
                    />
                  )}
                  <button
                    aria-current={selected?.id === c.id ? "true" : undefined}
                    onClick={() => run(() => profile(c.id))}
                  >
                    {c.name}
                    <small>{c.industry || "Industry not recorded"}</small>
                  </button>
                </div>
              ))}
              {write && (
                <Button
                  disabled={checked.length < 2}
                  onClick={() => run(compareRows)}
                >
                  Compare and save ({checked.length})
                </Button>
              )}
              <h4>Saved comparisons</h4>
              {matches.map((m) => (
                <button
                  key={m.id}
                  onClick={() =>
                    run(async () => {
                      compare(
                        await call<Match>("/competitors/comparisons/" + m.id),
                      );
                      setDraft(undefined);
                      select(undefined);
                    })
                  }
                >
                  {m.title}
                  <small>{when(m.created_at)}</small>
                </button>
              ))}
            </div>
            <div className="intel-stack">
              {draft ? (
                <CompanyForm
                  key={draft.id || "new"}
                  draft={draft}
                  businesses={businesses}
                  sources={citations}
                  save={(row, business) =>
                    run(() => saveCompany(row, business), "Saving competitor…")
                  }
                  cancel={() => setDraft(undefined)}
                />
              ) : comparison ? (
                <>
                  <div className="intel-row">
                    <h3>{comparison.title}</h3>
                    <button
                      className="soft"
                      onClick={() =>
                        run(() =>
                          download(
                            "/competitors/comparisons/" +
                              comparison.id +
                              "/export",
                            "comparison.json",
                            "GET",
                          ),
                        )
                      }
                    >
                      <Download /> Export comparison
                    </button>
                  </div>
                  <Matrix profiles={comparison.profiles} />
                  <h3>Positioning and differentiation</h3>
                  {(["positioning", "distinct", "gaps"] as const).map(
                    (k, i) => (
                      <article className="intel-panel" key={k}>
                        <h4>
                          {
                            [
                              "Recorded positioning",
                              "Potential advantages",
                              "Market gap questions",
                            ][i]
                          }
                        </h4>
                        {comparison.observations[k].length ? (
                          comparison.observations[k].map((v, j) => (
                            <p key={j}>{v}</p>
                          ))
                        ) : (
                          <p>More profile details are needed.</p>
                        )}
                      </article>
                    ),
                  )}
                  <small>
                    Based on the saved profiles only. A missing feature may
                    simply be undocumented.
                  </small>
                </>
              ) : selected ? (
                <>
                  <div className="intel-row">
                    <h3>{selected.name}</h3>
                    {write && (
                      <div className="flex">
                        <button onClick={() => setDraft(selected)}>
                          Edit profile
                        </button>
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                "Archive this competitor? Saved comparisons will be retained.",
                              )
                            )
                              void run(async () => {
                                await call("/competitors/" + selected.id, {
                                  method: "DELETE",
                                });
                                select(undefined);
                                check(checked.filter((c) => c !== selected.id));
                                await portfolio();
                              });
                          }}
                        >
                          Archive
                        </button>
                      </div>
                    )}
                  </div>
                  <Matrix profiles={[selected]} />
                  <div className="intel-panel intel-stack">
                    <div className="intel-row">
                      <h3>Research history</h3>
                      {write && (
                        <Button onClick={() => discover(selected)}>
                          Research competitor
                        </Button>
                      )}
                    </div>
                    <small>
                      Last researched ·{" "}
                      {snapshots[0]?.findings.researched_at
                        ? when(snapshots[0].findings.researched_at)
                        : "No dated research"}{" "}
                      · Manual checks only
                    </small>
                    {snap && (
                      <>
                        <label>
                          Snapshot
                          <select
                            value={snapIndex}
                            onChange={(e) => changeSnap(Number(e.target.value))}
                          >
                            {snapshots.map((s, i) => (
                              <option value={i} key={s.id}>
                                {when(s.captured_at)}
                              </option>
                            ))}
                          </select>
                        </label>
                        {snap.findings.changes ? (
                          <div>
                            <h4>Source changes since the previous snapshot</h4>
                            <p>
                              Differences in search results do not establish
                              changes to the company.
                            </p>
                            {Object.entries(snap.findings.changes).map(
                              ([key, urls]) => (
                                <details key={key}>
                                  <summary>
                                    {key} · {urls.length}
                                  </summary>
                                  {urls.map((url) => (
                                    <p key={url}>
                                      <External url={url} />
                                    </p>
                                  ))}
                                </details>
                              ),
                            )}
                          </div>
                        ) : (
                          <small>Baseline snapshot</small>
                        )}
                        {snap.findings.analysis ? (
                          <Findings
                            analysis={snap.findings.analysis}
                            sources={snap.findings.sources || []}
                            swot
                          />
                        ) : (
                          <p>
                            {snap.findings.analysis_error ||
                              "No AI assessment saved."}
                          </p>
                        )}
                        {snap.findings.sources?.map((s, i) => (
                          <Evidence
                            key={s.id}
                            source={s}
                            index={i}
                            prefix="snap"
                          />
                        ))}
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="intel-panel intel-empty">
                  <BookOpen size={40} />
                  <h3>Build a competitor shortlist</h3>
                  <p>
                    Open a profile or compare two to six companies. Research
                    results are leads for your review. A source mentioning a
                    company may be unrelated.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </fieldset>
    </div>
  );
}

function SourceEditor({
  source,
  submit,
  cancel,
}: {
  source: Source | null;
  submit: React.FormEventHandler<HTMLFormElement>;
  cancel: () => void;
}) {
  useEffect(() => {
    document
      .getElementById("source-form")
      ?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <form
      id="source-form"
      className="intel-panel intel-stack"
      onSubmit={submit}
    >
      <h4>{source ? "Edit source" : "Add source"}</h4>
      <p>
        Edits are labeled member supplied. Saving clears any AI analysis based
        on the previous text.
      </p>
      <label>
        Source title
        <input
          name="title"
          required
          maxLength={200}
          defaultValue={source?.title}
        />
      </label>
      <label>
        Source URL
        <input name="url" type="url" required defaultValue={source?.url} />
      </label>
      <div className="intel-grid">
        <label>
          Publisher
          <input
            name="publisher"
            maxLength={200}
            defaultValue={source?.publisher || ""}
          />
        </label>
        <label>
          Published
          <input
            name="published"
            placeholder="YYYY, YYYY-MM or YYYY-MM-DD"
            defaultValue={source?.published || ""}
          />
        </label>
      </div>
      <label>
        Source excerpt
        <textarea
          name="excerpt"
          required
          maxLength={1800}
          defaultValue={source?.excerpt || ""}
        />
      </label>
      <div className="flex">
        <Button>Save source</Button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function CompanyForm({
  draft,
  businesses,
  sources,
  save,
  cancel,
}: {
  draft: Company;
  businesses: Named[];
  sources: Source[];
  save: (c: Company, name: string) => void;
  cancel: () => void;
}) {
  const [products, set] = useState(
    draft.products.length ? draft.products : [blankProduct()],
  );
  const refs = () => (
    <>
      <option value="">No reference</option>
      {sources.map((s) => (
        <option key={s.id} value={s.id}>
          {s.title}
        </option>
      ))}
    </>
  );
  return (
    <form
      className="intel-panel intel-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const entries = products
          .map((_, i) => ({
            name: val(f, "name" + i),
            features: val(f, "features" + i)
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean),
            pricing: val(f, "price" + i) || null,
            source_id: val(f, "ref" + i) || null,
          }))
          .filter(
            (r) => r.name || r.features.length || r.pricing || r.source_id,
          );
        save(
          {
            id: draft.id,
            name: val(f, "name"),
            business_id: val(f, "business"),
            website: val(f, "website") || null,
            industry: val(f, "industry") || null,
            positioning: val(f, "positioning") || null,
            business_model: val(f, "business_model") || null,
            audience: val(f, "audience") || null,
            source_id: val(f, "source") || null,
            products: entries,
          },
          val(f, "businessName"),
        );
      }}
    >
      <h3>{draft.id ? "Edit competitor" : "New competitor"}</h3>
      {businesses.length ? (
        <label>
          Your business
          <select name="business" defaultValue={draft.business_id}>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          Your business name
          <input name="businessName" required maxLength={200} />
        </label>
      )}
      <p>
        Enter details you have verified. Link evidence from the open research
        report. Unreferenced fields are your own notes.
      </p>
      <div className="intel-grid">
        {(
          [
            ["name", "Company name"],
            ["website", "Website"],
            ["industry", "Industry"],
            ["audience", "Target audience"],
            ["positioning", "Positioning"],
            ["business_model", "Business model"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              required={key === "name"}
              type={key === "website" ? "url" : "text"}
              maxLength={key === "name" ? 200 : 600}
              defaultValue={draft[key] || ""}
            />
          </label>
        ))}
      </div>
      <label>
        Company reference
        <select name="source" defaultValue={draft.source_id || ""}>
          {refs()}
        </select>
      </label>
      {products.map((prod, i) => (
        <div className="intel-stack intel-product" key={i}>
          <h4>Product {i + 1}</h4>
          <label>
            Product name
            <input name={"name" + i} maxLength={200} defaultValue={prod.name} />
          </label>
          <label>
            Features, comma separated
            <input
              name={"features" + i}
              defaultValue={prod.features.join(", ")}
            />
          </label>
          <div className="intel-grid">
            <label>
              Public price, exact quote
              <input
                name={"price" + i}
                defaultValue={prod.pricing || ""}
                maxLength={600}
              />
            </label>
            <label>
              Product reference
              <select name={"ref" + i} defaultValue={prod.source_id || ""}>
                {refs()}
              </select>
            </label>
          </div>
        </div>
      ))}
      <div className="flex">
        <button
          type="button"
          disabled={products.length >= 12}
          onClick={() => set([...products, blankProduct()])}
        >
          + Add product
        </button>
        {products.length > 0 && (
          <button type="button" onClick={() => set(products.slice(0, -1))}>
            Remove last product
          </button>
        )}
      </div>
      <div className="flex">
        <Button>Save competitor</Button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function Matrix({ profiles }: { profiles: Profile[] }) {
  const rows: [string, (p: Profile) => React.ReactNode][] = [
    ["Website", (p) => p.website && <External url={p.website} />],
    ["Industry", (p) => p.industry],
    ["Target audience", (p) => p.audience],
    ["Positioning", (p) => p.positioning],
    ["Business model", (p) => p.business_model],
    ["Products", (p) => p.products.map((t) => t.name).join(", ")],
    [
      "Recorded features",
      (p) =>
        p.products
          .map((t) => t.name + " · " + (t.features.join(", ") || "Unknown"))
          .join("\n"),
    ],
    [
      "Public pricing",
      (p) =>
        p.products.length
          ? p.products.map((t, i) => {
              const ref = p.references.find((r) => r.id === t.source_id);
              return (
                <p key={i}>
                  {t.name} ·{" "}
                  {t.pricing && ref ? (
                    <>
                      <External url={ref.url}>{t.pricing}</External>
                      <small>
                        {sourceName(ref)} · {ref.published || "Undated"}
                      </small>
                    </>
                  ) : (
                    "Unknown"
                  )}
                </p>
              );
            })
          : "Unknown",
    ],
    [
      "Sources",
      (p) =>
        p.references.length
          ? p.references.map((r) => (
              <details key={r.id}>
                <summary>{r.title}</summary>
                <External url={r.url} />
                <p>{r.excerpt}</p>
                <small>
                  {sourceName(r)} · {when(r.retrieved_at)}
                </small>
              </details>
            ))
          : "Manual notes",
    ],
  ];
  return (
    <div
      className="intel-matrix"
      role="region"
      aria-label="Competitor comparison"
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            <th scope="col">Profile</th>
            {profiles.map((p) => (
              <th scope="col" key={p.id}>
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, read]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {profiles.map((p) => (
                <td key={p.id}>{read(p) || "Unknown"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
