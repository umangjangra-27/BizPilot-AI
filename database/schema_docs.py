"""Run from database/ after changing the ORM."""

from pathlib import Path

from bizdb.models import Base

groups = {
    "Identity and audit": "profiles workspaces workspace_members invitations activity_logs",
    "Business": "business_profiles business_plans business_plan_sections business_models swot_analyses swot_entries canvas_entries plan_goals plan_milestones plan_versions",
    "AI": "conversations messages ai_usage_records ai_feedback",
    "Research": "research_sessions research_queries research_sources research_reports competitor_profiles competitor_products competitor_snapshots competitor_comparisons comparison_entries",
    "Analytics": "financial_accounts financial_transactions budgets sales_records financial_reports forecast_runs recurring_transactions forecast_assumptions",
    "Productivity": "projects tasks task_comments task_attachments",
    "Documents": "documents document_chunks document_analysis_jobs",
    "Marketing": "marketing_campaigns marketing_content content_calendar customer_personas",
    "Automation": "workflows workflow_steps workflow_runs workflow_execution_logs",
    "Reports": "generated_reports report_exports",
    "SaaS": "subscription_records usage_limits billing_events",
}
models = {m.local_table.name: m for m in Base.registry.mappers}
assert sorted(models) == sorted(" ".join(groups.values()).split())
out = [
    "# BizPilot schema",
    "",
    "Every model has a UUID primary key and timezone-aware creation and update timestamps. All tables except profiles and workspaces have a required workspace_id foreign key. The diagrams omit this repeated edge outside identity. Each link between scoped tables also checks the workspace. Circles on the parent side indicate optional references. On Supabase, profiles.id also references auth.users.id.",
    "",
]
for section, names in groups.items():
    out.extend(
        [
            "## " + section,
            "",
            "| Model | Table | Domain columns (optional marked with ?) |",
            "| --- | --- | --- |",
        ]
    )
    edges = []
    for name in names.split():
        model = models[name]
        t = model.local_table
        fields = [
            c.name + ("?" if c.nullable else "")
            for c in t.c
            if c.name not in {"id", "created_at", "updated_at", "workspace_id"}
        ]
        out.append(f"| {model.class_.__name__} | {name} | {', '.join(fields)} |")
        for fk in sorted(t.foreign_key_constraints, key=lambda f: f.name):
            target = fk.referred_table.name
            if section != "Identity and audit" and target == "workspaces":
                continue
            col = list(fk.columns)[-1]
            left = "|o" if col.nullable else "||"
            right = "o|" if name == "ai_feedback" else "o{"
            edges.append(f'  {target} {left}--{right} {name} : "{col.name}"')
    out.extend(["", "~~~mermaid", "erDiagram", *edges, "~~~", ""])
Path("SCHEMA.md").write_text("\n".join(out), encoding="utf-8")
