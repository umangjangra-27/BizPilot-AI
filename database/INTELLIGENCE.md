# Smart Research and Competitor Intelligence

Use the React [research workspace](http://127.0.0.1:3000/connected#research) or [competitor workspace](http://127.0.0.1:3000/connected#competitors) with FastAPI and PostgreSQL. The main dashboard links here. Sign in with Supabase and select a workspace. Express accounts, demo drafts and the separate hosted edition have separate data.

## How the evidence works

Quick runs one search for up to three results. Standard runs three related searches and Deep runs five, with up to five results per query. Focus changes the search angles. Region adds a keyword. A starting year excludes undated results. Follow-ups send the session title along with the question. Each query commits independently. Reopen a report and use **Resume search** after a provider error or interrupted browser session.

- [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/rest-api-filters/) supplies publication records and sometimes abstracts. No API key is needed. A DOI identifies a publication. It does not establish whether its claims are true or peer reviewed.
- [SearXNG](https://docs.searxng.org/dev/search_api.html) supplies web results from the configured index. Enable JSON in the operator's instance. Discovery groups returned domains for manual review. A publisher, reseller or journalist may have written about a competitor. Verify the official website before saving.
- Questions, follow-up context and filters go to the selected search provider. Keep private business data out of searches. The API does not visit result URLs or member-supplied links. It strips markup, checks links and dates, deduplicates URLs and stores bounded excerpts. Coverage bars count available metadata. A missing date stays unknown.
- The existing local inference service selects numbered excerpts for an extractive executive summary and SWOT. It receives the question and at most one selected passage per source. Responses must match an integer-only schema. The server resolves every citation, rejects unknown IDs and quotes the stored words. Titles without abstracts can appear in summaries. They cannot supply SWOT findings or statistics. Statistics are excerpts containing explicit figures. Open questions and feature gaps are prompts for investigation. Model classification can be wrong.
- Without local AI, users can search, review sources, enter notes, compare profiles and export. The UI reports search failures and keeps existing evidence. Editing a source marks it as member supplied and clears its previous analysis. An attached competitor reference is protected against edits. Add a new source and update the profile to change the evidence.
- Prices must appear in the linked excerpt. This check does not verify currency conversion, billing period or whether the price is current. Profiles remain member-reviewed. A manual snapshot requires provider results matching the company name or website and a more recent retrieval than the previous snapshot. Changes compare URLs, titles, excerpts and publication dates. Search ranking or indexing alone can cause a difference. There is no scheduler or live monitoring.

## Setup

Use a dedicated development database and Supabase project. Follow [database setup](README.md#local-development) for Python 3.12, PostgreSQL, the schema owner and the restricted runtime login. Supply secrets in the indicated process environment. Python does not load the example file automatically.

| Process | Settings |
| --- | --- |
| Alembic only | `MIGRATION_DATABASE_URL` for the development schema owner |
| FastAPI | `DATABASE_URL` for a restricted login granted bizpilot_app, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `FRONTEND_ORIGIN` |
| FastAPI optional | `LOCAL_CHAT_MODEL` for the installed Ollama model at 127.0.0.1 port 11434, `REDIS_URL` for distributed throttling, `RESEARCH_PROVIDER` (default crossref), `SEARXNG_URL` (HTTPS origin or HTTP loopback origin, without /search) |
| React development server | Same `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as the API, plus `FASTAPI_ORIGIN` |

Run these PowerShell commands from the repository root with the migration environment set. Review the preview and confirm the target before applying. For a fresh installation use `upgrade head --sql` for the preview.

```powershell
Set-Location database
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m alembic upgrade 0003_api:head --sql
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
```

Revision `0004_intelligence` extends research sessions, queries, sources, reports, profiles and snapshots. It adds competitor_products, competitor_comparisons and comparison_entries. See the [ER diagrams](SCHEMA.md) and [migration](migrations/versions/0004_intelligence.py). The migration preserves original briefs and only associates legacy queries with a report when their session has exactly one report. It is forward-only. Archive actions hide records from active lists. Snapshots and frozen comparisons retain copies of historical evidence. Plan retention separately before production.

In a new terminal at the repository root with the FastAPI environment set, start the API. Omit the model assignment for evidence-only use. The example assumes Ollama is running with the named model installed.

```powershell
Set-Location database
$env:FRONTEND_ORIGIN="http://127.0.0.1:3000"
$env:LOCAL_CHAT_MODEL="qwen2.5:3b"
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Use another terminal at the repository root with the public Supabase project settings. Keep database credentials out of this process.

```powershell
$env:FASTAPI_ORIGIN="http://127.0.0.1:8000"
npm ci
npm run dev
```

## API

See [OpenAPI](openapi.json) or [Swagger](http://127.0.0.1:8000/docs). Prefix the paths below with `/api/v1`. Supply a Supabase bearer token, `X-Workspace-ID` and a fresh UUID `Idempotency-Key` per write. Viewers can read and export. Owners, admins and members can write. The API checks membership and PostgreSQL applies row policies and workspace-scoped foreign keys. Searches and AI operations share the existing 12-per-minute allowance per actor.

| Action | Route |
| --- | --- |
| Options and sessions | GET /research/options, GET or POST /research/sessions, PATCH or DELETE /research/sessions/{sid} |
| Follow-up and execution | POST /research/sessions/{sid}/follow-up, POST /research/queries/{qid}/execute |
| Saved reports | GET /research?q=term&limit=8&offset=0 with optional session_id, GET /research/{id}/detail, PATCH /research/{id} with title and notes |
| Evidence | POST /research/{id}/sources, PATCH /research/{id}/sources/{source_id} |
| Findings and text export | POST /research/{id}/analyse, POST /research/{id}/export |
| Profiles | GET or POST /competitors, GET, PATCH or DELETE /competitors/{id}. Send the complete editable profile including products when editing |
| Dated evidence | POST /competitors/{id}/analyse with report_id, GET /competitors/{id}/snapshots |
| Comparisons | GET or POST /competitors/comparisons with title and 2–6 distinct competitor_ids on creation, GET /competitors/comparisons/{id}, GET /competitors/comparisons/{id}/export for JSON |

Example body for POST /research/sessions

```json
{"title":"Small business management","filters":{"depth":"quick","provider":"crossref","focus":"general","region":"","since":2020}}
```

A 201 response contains a saved report with session_id and ordered queries. Execute pending query IDs one at a time. Inspect the returned query status even on HTTP 200. A failed search returns a persisted failed step with a safe error, and complete steps reject repeats with 409. Analyse the saved report after retrieval. If analysis fails, the evidence remains available.

## Verification

Local results for revision `0004_intelligence`

| Check | Observed result |
| --- | --- |
| Frontend | TypeScript and Vite passed. Lazy-loaded intelligence code was 9.39 kB compressed plus 2.33 kB of CSS |
| FastAPI and SQLAlchemy | 51 tests passed on PostgreSQL 16.2 with pgvector and the same 51 passed on PostgreSQL 17.12 without pgvector. Alembic reported no model drift on either database |
| Access and data integrity | Covered missing identity, viewer writes, wrong workspace and foreign evidence IDs, invalid prices, source edits, duplicate queries, failed provider retries, invalid model citations, changed snapshot excerpts and archived profiles |
| Browser integration | Passed with real Crossref, two DOI lookups and local Qwen. Verified note persistence after reload, report search and export, domain review, sourced pricing, a saved SWOT snapshot and a reopened comparison. Checked 390, 820 and 1440 pixel layouts with reduced motion |
| Regression checks | Four core Node tests passed. The demo browser suite passed at 390, 820 and 1360 pixels. Ruff and offline migration preview passed. The running API matched the exported OpenAPI schema |
| Outstanding | Live Supabase, an operator's SearXNG server, external AI providers, production migration, deployment and load testing were outside this verification run |

### Manual checks

1. Sign in at /connected#research. Run the example search with Quick. Open a publication and check its title and DOI. Compare each citation with its source. Edit notes, export, reload and search for the notes.
2. Continue with a follow-up. Open the session history and check that both reports remain. Try a deeper search and reopen it after one completed step.
3. Add two profiles in Competitors. Enter features and positioning. For a price, select a source containing that quote. Compare both profiles and export the comparison. Change a profile and check that the earlier comparison retains its original values.
4. With web search configured, choose Discover competitors and review a candidate. Open its profile, choose Research competitor, run a fresh search and save a snapshot. Repeat with newer results to see source changes. Missing matching evidence should block capture.
5. Switch workspaces and confirm the other workspace's reports are absent. A viewer should be able to open a saved comparison but cannot modify a profile.

For automated checks, run from the root after installing dependencies. Set PG_TEST_BIN as described in [dedicated tests](README.md#dedicated-tests). The final opt-in test needs Chrome, a running local qwen2.5:3b model and public Crossref access.

```powershell
npm run build
npm run test:core
npm run test:demo
Set-Location database
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest -q -s tests/connected_live.py
```

The regular suite uses disposable PostgreSQL databases and controlled provider responses. The browser test uses real FastAPI, PostgreSQL, Chrome, local inference and Crossref. It substitutes Supabase Auth, Storage and the SearXNG web response. It never requires production credentials.
