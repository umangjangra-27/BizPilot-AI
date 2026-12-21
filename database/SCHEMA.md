# BizPilot schema

Every model has a UUID primary key and timezone-aware creation and update timestamps. All tables except profiles and workspaces have a required workspace_id foreign key. The diagrams omit this repeated edge outside identity. Each link between scoped tables also checks the workspace. Circles on the parent side indicate optional references. On Supabase, profiles.id also references auth.users.id.

## Identity and audit

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| Profile | profiles | display_name, avatar_url? |
| Workspace | workspaces | owner_id, name, archived_at? |
| WorkspaceMember | workspace_members | profile_id, role |
| Invitation | invitations | email, role, invited_by, expires_at, closed_at? |
| ActivityLog | activity_logs | actor_id?, action, entity_type, entity_id |

~~~mermaid
erDiagram
  profiles ||--o{ workspaces : "owner_id"
  profiles ||--o{ workspace_members : "profile_id"
  workspaces ||--o{ workspace_members : "workspace_id"
  profiles ||--o{ invitations : "invited_by"
  workspaces ||--o{ invitations : "workspace_id"
  profiles |o--o{ activity_logs : "actor_id"
  workspaces ||--o{ activity_logs : "workspace_id"
~~~

## Business

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| BusinessProfile | business_profiles | name, industry?, description? |
| BusinessPlan | business_plans | business_id, title, status, intake, revision |
| BusinessPlanSection | business_plan_sections | plan_id, position, title, body |
| BusinessModel | business_models | business_id, title, canvas |
| SwotAnalysis | swot_analyses | business_id, strengths, weaknesses, opportunities, threats |
| SwotEntry | swot_entries | quadrant, reasoning, plan_id, position, body |
| CanvasEntry | canvas_entries | block, plan_id, position, body |
| PlanGoal | plan_goals | horizon, done, plan_id, position, body |
| PlanMilestone | plan_milestones | due, done, plan_id, position, body |
| PlanVersion | plan_versions | plan_id, revision, snapshot |

~~~mermaid
erDiagram
  business_profiles ||--o{ business_plans : "business_id"
  business_plans ||--o{ business_plan_sections : "plan_id"
  business_profiles ||--o{ business_models : "business_id"
  business_profiles ||--o{ swot_analyses : "business_id"
  business_plans ||--o{ swot_entries : "plan_id"
  business_plans ||--o{ canvas_entries : "plan_id"
  business_plans ||--o{ plan_goals : "plan_id"
  business_plans ||--o{ plan_milestones : "plan_id"
  business_plans ||--o{ plan_versions : "plan_id"
~~~

## AI

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| Conversation | conversations | archived_at?, profile_id, title |
| Message | messages | conversation_id, role, body |
| AiUsageRecord | ai_usage_records | message_id?, model, input_tokens, output_tokens |
| AiFeedback | ai_feedback | message_id, rating, comment? |

~~~mermaid
erDiagram
  profiles ||--o{ conversations : "profile_id"
  conversations ||--o{ messages : "conversation_id"
  messages |o--o{ ai_usage_records : "message_id"
  messages ||--o| ai_feedback : "message_id"
~~~

## Research

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| ResearchSession | research_sessions | title, archived_at?, business_id? |
| ResearchQuery | research_queries | session_id, query, report_id?, position, status, error? |
| ResearchSource | research_sources | query_id, url, title, retrieved_at, provider, excerpt?, published?, publisher? |
| ResearchReport | research_reports | session_id, title, body, filters?, analysis?, notes? |
| CompetitorProfile | competitor_profiles | business_id, name, website?, industry?, audience?, positioning?, business_model?, source_id?, archived_at? |
| CompetitorProduct | competitor_products | competitor_id, name, position, features, pricing?, source_id? |
| CompetitorSnapshot | competitor_snapshots | competitor_id, captured_at, findings, report_id? |
| CompetitorComparison | competitor_comparisons | title, observations |
| ComparisonEntry | comparison_entries | comparison_id, competitor_id, position, profile |

~~~mermaid
erDiagram
  business_profiles |o--o{ research_sessions : "business_id"
  research_reports |o--o{ research_queries : "report_id"
  research_sessions ||--o{ research_queries : "session_id"
  research_queries ||--o{ research_sources : "query_id"
  research_sessions ||--o{ research_reports : "session_id"
  business_profiles ||--o{ competitor_profiles : "business_id"
  research_sources |o--o{ competitor_profiles : "source_id"
  competitor_profiles ||--o{ competitor_products : "competitor_id"
  research_sources |o--o{ competitor_products : "source_id"
  competitor_profiles ||--o{ competitor_snapshots : "competitor_id"
  research_reports |o--o{ competitor_snapshots : "report_id"
  competitor_comparisons ||--o{ comparison_entries : "comparison_id"
  competitor_profiles ||--o{ comparison_entries : "competitor_id"
~~~

## Analytics

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| FinancialAccount | financial_accounts | name, currency, archived_at? |
| FinancialTransaction | financial_transactions | voided_at?, account_id, amount, occurred_at, description?, external_ref?, category, notes?, project_id?, origin, import_key? |
| Budget | budgets | account_id, category, amount, starts_on, ends_on, archived_at? |
| SalesRecord | sales_records | transaction_id?, sold_at, amount, currency, product |
| FinancialReport | financial_reports | starts_on, ends_on, summary |
| ForecastRun | forecast_runs | report_id, horizon_months, model, predictions |
| RecurringTransaction | recurring_transactions | account_id, project_id?, category, description, amount, frequency, next_on, archived_at? |
| ForecastAssumption | forecast_assumptions | run_id, metric, adjustment_pct, buffer_pct |

~~~mermaid
erDiagram
  financial_accounts ||--o{ financial_transactions : "account_id"
  projects |o--o{ financial_transactions : "project_id"
  financial_accounts ||--o{ budgets : "account_id"
  financial_transactions |o--o{ sales_records : "transaction_id"
  financial_reports ||--o{ forecast_runs : "report_id"
  financial_accounts ||--o{ recurring_transactions : "account_id"
  projects |o--o{ recurring_transactions : "project_id"
  forecast_runs ||--o{ forecast_assumptions : "run_id"
~~~

## Productivity

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| Project | projects | title, archived_at? |
| Task | tasks | project_id, title, assignee_id?, due_at?, status, priority |
| TaskComment | task_comments | task_id, author_id, body |
| TaskAttachment | task_attachments | task_id, document_id |

~~~mermaid
erDiagram
  workspace_members |o--o{ tasks : "assignee_id"
  projects ||--o{ tasks : "project_id"
  profiles ||--o{ task_comments : "author_id"
  tasks ||--o{ task_comments : "task_id"
  documents ||--o{ task_attachments : "document_id"
  tasks ||--o{ task_attachments : "task_id"
~~~

## Documents

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| Document | documents | archived_at?, upload_status, file_name, media_type, size_bytes, uploaded_by |
| DocumentChunk | document_chunks | document_id, position, body, embedding? |
| DocumentAnalysisJob | document_analysis_jobs | document_id, status, result? |

~~~mermaid
erDiagram
  profiles ||--o{ documents : "uploaded_by"
  documents ||--o{ document_chunks : "document_id"
  documents ||--o{ document_analysis_jobs : "document_id"
~~~

## Marketing

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| MarketingCampaign | marketing_campaigns | name, objective, starts_at?, ends_at? |
| MarketingContent | marketing_content | campaign_id, persona_id?, title, body |
| ContentCalendar | content_calendar | content_id, channel, scheduled_at |
| CustomerPersona | customer_personas | business_id, name, traits |

~~~mermaid
erDiagram
  marketing_campaigns ||--o{ marketing_content : "campaign_id"
  customer_personas |o--o{ marketing_content : "persona_id"
  marketing_content ||--o{ content_calendar : "content_id"
  business_profiles ||--o{ customer_personas : "business_id"
~~~

## Automation

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| Workflow | workflows | name, enabled |
| WorkflowStep | workflow_steps | workflow_id, position, action, parameters |
| WorkflowRun | workflow_runs | workflow_id, status, finished_at? |
| WorkflowExecutionLog | workflow_execution_logs | workflow_id, run_id, step_id?, outcome |

~~~mermaid
erDiagram
  workflows ||--o{ workflow_steps : "workflow_id"
  workflows ||--o{ workflow_runs : "workflow_id"
  workflow_runs ||--o{ workflow_execution_logs : "run_id"
  workflow_steps |o--o{ workflow_execution_logs : "step_id"
~~~

## Reports

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| GeneratedReport | generated_reports | title, body |
| ReportExport | report_exports | report_id, format, size_bytes |

~~~mermaid
erDiagram
  generated_reports ||--o{ report_exports : "report_id"
~~~

## SaaS

| Model | Table | Domain columns (optional marked with ?) |
| --- | --- | --- |
| SubscriptionRecord | subscription_records | plan, provider_ref, status, expires_at? |
| UsageLimit | usage_limits | subscription_id, metric, monthly_limit |
| BillingEvent | billing_events | subscription_id, provider_event_id, event_type, occurred_at |

~~~mermaid
erDiagram
  subscription_records ||--o{ usage_limits : "subscription_id"
  subscription_records ||--o{ billing_events : "subscription_id"
~~~
