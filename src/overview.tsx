import { Brief } from "./start";
import React from "react";
import { BarChart, Bar, XAxis, ResponsiveContainer, Tooltip } from "recharts";
import { ArrowRight, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { pages, type WorkspaceState, type Row } from "./data";
export default function Overview({
  s,
  go,
  edit,
}: {
  s: WorkspaceState & { ai?: boolean };
  go: (page: string, seed?: string) => void;
  edit: (item: Row) => void;
}) {
  const tasks = s.items.filter((x) => x.kind === "Tasks"),
    projects = s.items.filter((x) => x.kind === "Projects");
  const research = s.items.filter(
    (x) => x.kind === "Smart Research" || x.kind === "Competitors",
  );
  const reports = s.items.filter((x) =>
    [
      "Reports",
      "Automation",
      "Decision Advisor",
      "Competitors",
      "Smart Research",
    ].includes(x.kind),
  );
  const insight = reports.find((r) => r.kind === "Decision Advisor");
  const counts = [
    "To do",
    "In progress",
    ...(tasks.some((t) => t.status === "Blocked") ? ["Blocked"] : []),
    "Done",
  ].map((name) => ({
    name,
    tasks: tasks.filter((x) => x.status === name).length,
  }));
  function list(items: Row[]) {
    return items.length ? (
      items.slice(0, 4).map((x) => (
        <button key={x._id} className="activity" onClick={() => edit(x)}>
          <strong>{x.title}</strong>
          <small>
            {x.kind}{" "}
            {x.updatedAt && " · " + new Date(x.updatedAt).toLocaleDateString()}
          </small>
        </button>
      ))
    ) : (
      <p>No activity yet.</p>
    );
  }
  return (
    <div className="overview-extra">
      <div className="extras">
        {!s.hideFinance && <Brief {...{ s, go, edit }} />}
        <motion.section
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          className="card"
        >
          <h3>Project progress</h3>
          {!projects.length && (
            <p>Create a project and assign its first task.</p>
          )}
          {projects.slice(0, 4).map((x) => {
            const linked = tasks.filter((t) => t.project === x._id),
              done = linked.filter((t) => t.status === "Done").length;
            return (
              <button className="activity" key={x._id} onClick={() => edit(x)}>
                {x.title}
                <progress value={done} max={linked.length || 1} />
                <small>
                  {done} of {linked.length} tasks
                </small>
              </button>
            );
          })}
          <button className="link" onClick={() => go("Projects")}>
            All projects <ArrowRight />
          </button>
        </motion.section>
        <section className="card">
          <h3>Task overview</h3>
          {tasks.length ? (
            <>
              <div style={{ height: 140 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={counts}>
                    <XAxis dataKey="name" fontSize={11} stroke="var(--muted)" />
                    <Tooltip
                      contentStyle={{
                        background: "var(--surface)",
                        borderColor: "var(--line)",
                      }}
                    />
                    <Bar
                      dataKey="tasks"
                      fill="#8a70ff"
                      maxBarSize={46}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <small>
                {counts.map((c) => c.name + " " + c.tasks).join(" · ")}
              </small>
            </>
          ) : (
            <p>Tasks will appear here as you create them.</p>
          )}
        </section>
        {s.currency ? (
          <section className="card composer">
            <h3>
              <Sparkles /> AI Assistant
            </h3>
            <p>Ask about your projects and open tasks.</p>
            <button className="link" onClick={() => go("AI Assistant")}>
              Open assistant <ArrowRight />
            </button>
          </section>
        ) : (
          <>
            {" "}
            <section className="card composer">
              <h3>
                <Sparkles /> AI insights
              </h3>
              {insight ? (
                list([insight])
              ) : (
                <p>
                  {s.ai
                    ? "Ask the advisor to compare options based on recent records."
                    : "Write down the decision and compare your options in a saved draft."}
                </p>
              )}
              <button
                className="link"
                onClick={() =>
                  go(
                    "Decision Advisor",
                    "Review recent business records. Identify risks, assumptions and next actions.",
                  )
                }
              >
                {s.ai ? "Review with advisor" : "Start a decision draft"}{" "}
                <ArrowRight />
              </button>
            </section>
            <section className="card">
              <h3>Research activity</h3>
              {list(research)}
            </section>
            <section className="card">
              <h3>Recent reports</h3>
              {list(reports)}
            </section>
          </>
        )}
        <section className="card">
          <h3>Workspace activity</h3>
          {list(s.items.filter((x) => x.kind !== "Log"))}
        </section>
      </div>
    </div>
  );
}
