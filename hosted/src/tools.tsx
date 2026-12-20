import React, { useState } from "react";
import { Globe, Mail, Sparkles, Wallet, Save, ArrowRight } from "lucide-react";
import type { Row, State } from "./data";
// Only split at the expected section headings. User notes may contain Markdown too.
function readSections(body: string, fields: string[]) {
  const values: Record<string, string> = {};
  let end = body.length;
  for (let index = fields.length - 1; index >= 0; index--) {
    const heading = (index ? "\n\n" : "") + "## " + fields[index] + "\n";
    const start = index ? body.lastIndexOf(heading, end - heading.length) : 0;
    if (
      start < 0 ||
      !body.startsWith(heading, start) ||
      start + heading.length > end
    )
      return null;
    values[fields[index]] = body.slice(start + heading.length, end);
    end = start;
  }
  return values;
}
export default function Tools({
  s,
  page,
  go,
  edit,
  run,
  mutate,
}: {
  s: State;
  page: string;
  go: (p: string) => void;
  edit: (r: Row) => void;
  run: (fn: () => Promise<void>) => void;
  mutate: (path: string, data: unknown) => Promise<void>;
}) {
  const [values, set] = useState<Record<string, string>>({}),
    [title, name] = useState(""),
    [id, open] = useState("");
  if (page === "Integrations")
    return (
      <div className="stack">
        <h2>Integrations</h2>
        <div className="card">
          Private database and file storage are included. External services are
          offline.
        </div>
        <p>
          Connection status reflects server configuration. Service access is
          checked when you make a request.
        </p>
        {[
          {
            label: "Gemini",
            ready: s.ai,
            icon: Sparkles,
            to: "AI Assistant",
            info: "Business chat, document analysis and drafting",
          },
          {
            label: "Google Search via Gemini",
            ready: s.ai,
            icon: Globe,
            to: "Smart Research",
            info: "Grounded research requires search access on your Gemini plan.",
          },
          {
            label: "Stripe",
            ready: s.billing,
            icon: Wallet,
            to: "Billing",
            info: "Subscription checkout and customer portal",
          },
          {
            label: "Email delivery",
            ready: s.mail,
            icon: Mail,
            to: "Settings",
            info: "Password resets and verification links via SMTP",
          },
        ].map(({ label, ready, icon: Icon, to, info }) => (
          <section className="card stack" key={label}>
            <div className="between">
              <h3>
                <Icon /> {label}
              </h3>
              <small>{ready ? "Configured" : "Not configured"}</small>
            </div>
            <p>{info}</p>
            <button className="link" onClick={() => go(to)}>
              Open {to} <ArrowRight />
            </button>
          </section>
        ))}
      </div>
    );
  const swot = page === "SWOT Analysis",
    fields = swot
      ? ["Strengths", "Weaknesses", "Opportunities", "Threats"]
      : [
          "Key partners",
          "Key activities",
          "Key resources",
          "Value propositions",
          "Customer relationships",
          "Channels",
          "Customer segments",
          "Cost structure",
          "Revenue streams",
        ];
  const body = fields
    .map((field) => "## " + field + "\n" + (values[field] || ""))
    .join("\n\n");
  function clear() {
    set({});
    name("");
    open("");
  }
  return (
    <div className="stack">
      <div className="between">
        <h2>{page}</h2>
        <button onClick={clear}>New analysis</button>
      </div>
      <input
        aria-label="Analysis title"
        placeholder="Business or idea"
        maxLength={200}
        value={title}
        onChange={(e) => name(e.target.value)}
      />
      <div className={swot ? "plans" : "extras"}>
        {fields.map((key, i) => (
          <label className="card stack" key={key}>
            <strong>{key}</strong>
            <textarea
              maxLength={6000}
              rows={4}
              value={values[key] || ""}
              onChange={(e) => set({ ...values, [key]: e.target.value })}
              placeholder={
                swot
                  ? [
                      "What do we do well?",
                      "Where are we falling short?",
                      "What trends could help us?",
                      "What external risks matter?",
                    ][i]
                  : "Describe " + key.toLowerCase() + "…"
              }
            />
          </label>
        ))}
      </div>
      <div className="flex">
        <button
          className="primary"
          disabled={!title.trim()}
          onClick={() =>
            run(async () => {
              await mutate("items", { _id: id, kind: page, title, body });
              clear();
            })
          }
        >
          <Save /> Save analysis
        </button>
        <button
          className="soft"
          disabled={!title.trim() || !s.ai}
          onClick={() =>
            run(() =>
              mutate("generate", { kind: page, prompt: title + "\n" + body }),
            )
          }
        >
          <Sparkles /> Generate draft
        </button>
        {!s.ai && (
          <small>
            Gemini is unavailable. You can fill in the sections manually.
          </small>
        )}
      </div>
      <h3>Saved analyses</h3>
      {s.items
        .filter((x) => x.kind === page)
        .map((x) => {
          const sections = readSections(x.body || "", fields);
          return (
            <div className="card between" key={x._id}>
              <button onClick={() => edit(x)}>{x.title}</button>
              {sections && (
                <button
                  onClick={() => {
                    open(x._id);
                    name(x.title);
                    set(sections);
                    window.scrollTo(0, 0);
                  }}
                >
                  Open form
                </button>
              )}
            </div>
          );
        })}
    </div>
  );
}
