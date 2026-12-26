# BizPilot FastAPI service

[OpenAPI contract](openapi.json) · [Database setup](README.md) · [Schema diagrams](SCHEMA.md) · [Browser adapter](../src/api/v1.ts)

The Python service exposes 126 operations under /api/v1 and a separate process health endpoint. The React site uses this service at /connected with Supabase sessions. Existing Express and MongoDB accounts and records remain separate. A MongoDB cookie cannot authenticate a Supabase request. See [Phase 6 startup and verification](../PHASE6.md).

## Connected workspace additions

| Operation | Request and behavior |
| --- | --- |
| POST /assistant/stream | Send conversation_id and message. The local model receives up to ten recent messages plus project and task counts. Returns newline-delimited JSON with delta fragments and a terminal done or error object. Both messages commit together after generation and a fresh permission check. |
| POST /business-plans/draft | Send idea. The local model receives up to 4,000 characters. Review the draft before saving it with POST /business-plans. |
| GET /business-plans/{id}/export | Download the title and sections as UTF-8 text. |
| POST /research/search | Send title. Searches Crossref for up to three publication records and saves a citation brief. Only the search phrase is sent to Crossref. The service does not fetch arbitrary source URLs. |
| POST /documents/{id}/summary | Summarize the first 6,000 characters of a selected authorized text document locally. Retrieve the saved result from GET /documents/{id}/analysis. |

The Vercel entrypoint selects `embedded:qwen3` by default. The FastAPI process runs [Qwen3 0.6B](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF) through llama.cpp on CPU. No paid model API key is required. The first generation on each cold server downloads approximately 397 MB of model weights and verifies the pinned SHA-256 before use. The download sends no workspace content. The Vercel worker maps the verified model into memory and reuses it while warm. Server CPU, memory and network quotas still apply.

The embedded model uses a 4,096-token context window. It drops older pairs of messages first and rejects inputs that still cannot fit. A worker runs one generation at a time. Retry if it is busy. A failed or interrupted stream never commits a partial answer. The model can make mistakes and has no live web access in chat. Research uses its separate source retrieval service.

For local development, keep your existing Ollama configuration or install `llama-cpp-python==0.3.19` in the database environment and set `LOCAL_CHAT_MODEL=embedded:qwen3`. On Windows, use a current Microsoft Visual C++ x64 runtime. A stale runtime can cause an access violation at model startup. The Vercel build compiles the Linux CPU libraries separately. To run the optional real-model Chrome test after building the frontend, set `EMBEDDED_QA=1` and run `python -m pytest tests/connected_live.py` in the database environment. It uses simulated authentication and temporary PostgreSQL. Set `BIZPILOT_MODEL_CACHE` to a private local folder to reuse verified weights between runs outside Vercel. Outside Vercel, leave the variable unset for basic project and task queries. Set the variable to an empty string to disable the model on Vercel. The new POST operations share the same 12 requests per minute limit as the other expensive endpoints.

## Start locally

Run from the database directory with Python 3.12. Use a dedicated development PostgreSQL database or Supabase staging project. Follow [database setup](README.md) to provision the migration login, the restricted runtime login and the private bucket. For an existing Phase 3 installation, back up the database and review revisions 0003_api, 0004_intelligence, 0005_strategy and 0006_finance before upgrading. Alembic runs forward without dropping tables.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m alembic history
python -m alembic upgrade 0002_vector:head --sql
python -m alembic upgrade head
python -m alembic current
python -m alembic check
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

The SQL preview above displays the revisions following 0002_vector. Use `python -m alembic upgrade head --sql` to review a fresh install. Never use a privileged owner URL as the API login. Inject settings through separate process environments. Avoid loading the migration or provisioning secrets into the web process.

| Variable | Purpose |
| --- | --- |
| MIGRATION_DATABASE_URL | Schema owner for Alembic only |
| DATABASE_URL | Required for data requests. Dedicated runtime PostgreSQL login granted bizpilot_app |
| SUPABASE_URL | HTTPS project origin for remote access-token verification and Storage |
| SUPABASE_PUBLISHABLE_KEY | Project key for Auth and user-scoped Storage requests |
| SUPABASE_SECRET_KEY | One-time private bucket provisioning only |
| FRONTEND_ORIGIN | Optional exact browser origin such as http://127.0.0.1:3000. Otherwise use a same-origin proxy |
| REDIS_URL | Optional private Redis connection for the distributed rate limiter. Without it the service uses PostgreSQL |
| RESEARCH_PROVIDER | Default search index, `crossref` or `searxng` |
| SEARXNG_URL | Optional operator-controlled web search origin with JSON enabled |
| LOCAL_CHAT_MODEL | Use `embedded:qwen3` or an installed Ollama model on loopback port 11434 |

Visit [Swagger UI](http://127.0.0.1:8000/docs), [ReDoc](http://127.0.0.1:8000/redoc) or [the running schema](http://127.0.0.1:8000/openapi.json). GET /health reports process availability and whether the database engine is configured. It does not test external services. With no settings, documentation is available and protected requests fail closed.

## Authentication and authorization

Obtain an access token through the client application's Supabase session. Each protected request sends `Authorization: Bearer <access token>`. The backend sends the JWT to the configured Supabase Auth user endpoint for verification and derives the profile UUID exclusively from its response. Anonymous identities are denied. Invalid sessions receive 401. Auth outages receive 503. Create a profile before creating a workspace. The profile UUID passed when adding a member identifies the invited account, never the caller.

Workspace directory and profile operations require no workspace header. A workspace detail or membership path uses its path UUID. All other module operations require `X-Workspace-ID`. The service verifies the membership and role, and PostgreSQL enforces independent row policies within the transaction. Workspace writes can supply a unique UUID in `Idempotency-Key`. Reuse the same key for a retry. A duplicate successful write receives 409 for 24 hours. Keys are per actor across operations. Failed transactions release the key. Provider uploads additionally use immutable object keys.

The [TypeScript adapter](../src/api/v1.ts) accepts an accessToken callback and a clearSession callback. Connect these to the client session manager, clearing tokens and user-scoped query caches on logout. It sends no legacy cookies and clears local state on 401 or logout failure. Set the base to http://127.0.0.1:8000/api/v1 for local cross-origin requests, or reverse proxy /api/v1 before the Express /api route. The adapter does not switch existing pages automatically. Revoking a refresh session does not guarantee immediate expiration of an already-issued access token.

## Route guide

All paths below are relative to /api/v1. Use the interactive contract for field types and request validation. Collections accept limit 1–100 and offset 0–100000. A single page contains items, limit, offset and has_more. Viewer access is read-only. Members can edit shared work. Owners and admins can access financial information, reports and automation. Only owners can change membership and read billing status.

| Area | Methods and paths |
| --- | --- |
| Identity | GET /auth/me, POST /auth/profile, POST /auth/logout |
| Workspaces | GET and POST /workspaces, GET and PATCH /workspaces/{workspace_id}, POST /workspaces/{workspace_id}/members |
| Assistant | POST /assistant/chat, GET and POST /assistant/conversations, GET and DELETE /assistant/conversations/{id}. Chats are private to the author |
| Research | GET and POST /research, sessions, follow-ups, queries, source editing, analysis and exports. See [module contract](INTELLIGENCE.md#api) |
| Competitors | GET and POST /competitors, profile editing, snapshots, saved comparisons and exports. See [module contract](INTELLIGENCE.md#api) |
| Business planning | GET and POST /business-profiles and /business-plans, GET, PATCH and DELETE /business-plans/{id}. See [strategy, versioning, tasks and document exports](PLANNING.md#api-and-persistence) |
| Finance | Accounts, signed transactions, balances, import preview and commit, CSV exports, categories, budgets, recurring entries, report snapshots and insights. See the [finance API guide](FINANCE.md#api). |
| Projects and tasks | GET and POST /projects and /tasks, PATCH and DELETE /projects/{id} and /tasks/{id} |
| Documents | POST /documents/upload, GET /documents, GET and DELETE /documents/{id}, POST /documents/{id}/analyse, GET /documents/{id}/analysis |
| Analytics | POST /analytics/dashboard for a dated cash report. GET /analytics/overview, /analytics/revenue, /analytics/expenses and /analytics/projects |
| Marketing | GET and POST /marketing/campaigns and /marketing/content, PATCH /marketing/content/{id} |
| Reports | GET and POST /reports, GET /reports/{id} and /reports/{id}/export |
| Forecasting | GET and POST /forecasting/runs for historical projections and assumptions |
| Additional reads | GET /automation/workflows, /decision-advisor/priorities, /integrations and /billing |

## Example session

These examples use an existing Supabase session in the process environment. Never log or commit its token.

```powershell
$base = "http://127.0.0.1:8000/api/v1"
$headers = @{ Authorization = "Bearer $env:BIZPILOT_ACCESS_TOKEN" }
Invoke-RestMethod -Method Post -Uri "$base/auth/profile" -Headers $headers -ContentType application/json -Body '{"display_name":"Alex"}'
$workspace = Invoke-RestMethod -Method Post -Uri "$base/workspaces" -Headers $headers -ContentType application/json -Body '{"name":"Studio"}'
$headers["X-Workspace-ID"] = $workspace.id
$headers["Idempotency-Key"] = [guid]::NewGuid().ToString()
$project = Invoke-RestMethod -Method Post -Uri "$base/projects" -Headers $headers -ContentType application/json -Body '{"title":"Launch"}'
$headers["Idempotency-Key"] = [guid]::NewGuid().ToString()
$body = @{project_id=$project.id; title="Review brief"; priority=2} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$base/tasks" -Headers $headers -ContentType application/json -Body $body
Invoke-RestMethod -Uri "$base/analytics/projects" -Headers $headers
```

Example workspace creation response (201)

```json
{"id":"d6cc298a-e792-4ea3-9758-238e22d885ef","name":"Studio","role":"owner"}
```

Example project analytics response (200)

```json
{"projects":1,"tasks":1,"completed":0}
```

Example access denial (403)

```json
{"error":"Insufficient workspace permissions","code":"http_403","request_id":"12badc80-02be-4db6-afcf-887317381b8c"}
```

## Operational behavior

- Use Content-Length on writes. The server limits ordinary requests to 2 MB and upload envelopes to 5.2 MB. Match these limits at the reverse proxy. Responses include X-Request-ID. Invalid fields produce 422, unknown records 404, conflicts 409 and oversized requests 413.
- User, project and workspace identifiers are validated. A project archive hides its tasks. Task deletion is restricted if related records exist. Conversations and plans are archived. Financial amounts are signed decimals. PATCH voids the old entry and returns a replacement with a new ID. DELETE voids an entry. Totals remain separate by currency and monthly reports use UTC.
- The connected AI assistant uses the configured server model. With inference disabled, the basic assistant supports project lists and prioritized tasks. Research accepts a query and 1–12 supplied sources with title, URL and excerpt. It compiles a cited brief without fetching untrusted URLs. Exports are UTF-8 text. Use the research session endpoints to search Crossref or an optional SearXNG server. The additional read-only routes expose existing records.
- Chat, research and analysis share a limit of 12 requests per actor per minute. Redis enforces the limit when configured. Otherwise a PostgreSQL counter handles it across processes. Schedule periodic housekeeping of expired nonces in bizpilot_internal.requests with a maintenance login. The runtime role cannot directly read the table.
- Upload multipart field file with matching text/plain (.txt) or text/csv (.csv). Only UTF-8 text up to 5,000,000 bytes is accepted. The Python service does not process PDF or binary files. Names are sanitized and discarded for storage addressing. Supabase uses a private UUID object path, the verified user token and disabled overwrite. Uploaded text is never evaluated. Metadata tracks pending, ready and failed uploads. Archive blocks user reads while retaining the private object. Reconcile stale pending uploads after outages.
- Analysis counts words, lines and characters. Pass ?background=true to receive 202 and poll the analysis route. The job runs after commit in the web process with a fresh membership check, without putting tokens or file contents in Redis. Completed jobs are reused. After a process interruption resubmit pending jobs older than five minutes. This is not a durable distributed worker queue.
- Run `python -m pytest -q` from database with PG_TEST_BIN set as described in the database guide. Run `node --test api-client-test.mjs` from the project root on Node 24. The API suite uses real PostgreSQL and simulated Auth and Storage HTTP calls. Verify real sign-in, logout, private file access, configured Redis and any local model in staging before production rollout.

### Ask about a project or task

Both `POST /api/v1/assistant/chat` and `POST /api/v1/assistant/stream` accept an optional `focus` object. Use an existing conversation belonging to the signed-in user, a bearer token, the active X-Workspace-ID and a fresh Idempotency-Key.

```json
{
  "conversation_id": "ed9335d6-988a-4a3e-b2ce-56c7a94b0a3c",
  "message": "What should I do first, and what might block me?",
  "focus": { "kind": "project", "id": "f69eac3b-94ed-4506-92a9-db88343a4641" }
}
```

Use your own IDs. For `project`, the server includes the project title and up to five open tasks ordered by priority and due date. For `task`, it includes only the selected task and parent title. Task context consists of title, priority, due timestamp and status. Client-supplied context text is rejected. Archived or inaccessible records return 404. Viewers cannot post. Without a model, a focused request returns 503.

The record selection applies to a single request. A follow-up can supply the same focus to reload current details. Only the question and complete answer are saved. An answer may repeat details from the selected records. No tool here modifies a project or a task.
