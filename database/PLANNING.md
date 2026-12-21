# Business planning and strategy

Open [Business plans](http://127.0.0.1:3000/connected#planner) after signing in to the connected workspace. You can also follow the link from Business Planner in the main app. The two sign-ins remain separate.

## How to use it

1. Choose **New plan**. Optionally select an existing business profile. Supply any details you know. The intake belongs to this plan, so changing an assumption leaves other plans for the same business alone.
2. Enter a short description before generating. **Generate plan** requests three batches of five sections. Review the proposals before applying them. Generate a single section from the Plan tab to leave the others intact. The editor also works without a model.
3. Enter SWOT findings and reasoning or review AI suggestions. **Create task** opens an editable title and project selector. With no projects the API creates the first project and task in one transaction.
4. In Canvas, add items in any of nine blocks, edit in place and use the up and down buttons to reorder. In Roadmap, set objectives, risks, goals, actions and dated milestones. The timeline sorts by due date.
5. Watch for **Saved** and the revision number. Reload or use History to inspect an earlier revision. Restoring changed content records a new revision. Finalized is a workflow label. Members can continue to edit a finalized plan.
6. Use PDF, DOCX or TXT for an offline copy. Anyone with a downloaded file can read it. Use **Copy member link** for access controlled by Supabase and workspace membership. Viewers can read and export but cannot change a plan. Archiving hides the plan and history without deleting records.

## Local setup

Follow the [connected workspace setup](INTELLIGENCE.md#setup) for PostgreSQL logins, Python 3.12 and Supabase. Use a dedicated development database. Review the migration and back up existing data before upgrading. From the repository root in PowerShell, with the migration owner's MIGRATION_DATABASE_URL set, run

```powershell
Set-Location database
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m alembic upgrade 0004_intelligence:head --sql
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic check
```

For a uv-managed environment use `uv pip install --python .venv/Scripts/python.exe -r requirements-dev.txt` to install dependencies. The API needs DATABASE_URL for the restricted login, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and FRONTEND_ORIGIN. Use a separate terminal without the migration login. Local AI is optional and uses the existing Ollama service on loopback port 11434. The following example assumes the model is already installed.

```powershell
Set-Location database
$env:LOCAL_CHAT_MODEL="qwen2.5:3b"
$env:FRONTEND_ORIGIN="http://127.0.0.1:3000"
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

In a third terminal with only the public Supabase settings, run from the repository root

```powershell
$env:FASTAPI_ORIGIN="http://127.0.0.1:8000"
npm ci
npm run dev
```

## API and persistence

Use the [OpenAPI contract](openapi.json) and the existing authorization headers. All paths below use the prefix `/api/v1/business-plans`. Reads check workspace membership. Mutations require member, admin or owner. Use a fresh Idempotency-Key UUID for each write.

| Operation | Route |
| --- | --- |
| List templates, availability and saved plans | GET /catalog and GET /library |
| Create a draft and link or create a business | POST /start with optional title, business_id and intake |
| Read or autosave | GET or PATCH /{id}/strategy |
| Preview suggestions | POST /{id}/generate with revision and kind plan, section or swot. For plan, use batch 0, 1 and 2. For section, send the section title |
| Create, edit or remove entries | POST /{id}/entries/{area}, PATCH or DELETE /{id}/entries/{area}/{entry_id}. Areas are swot, canvas, goals and milestones |
| Create a task | POST /{id}/tasks with revision, title and optional project_id |
| Browse and restore | GET /{id}/versions, GET /{id}/versions/{number}, POST /{id}/versions/{number}/restore with current revision |
| Export | GET /{id}/export?format=pdf, docx or txt |
| Archive | DELETE /{id}?revision={current} |

Example strategy PATCH

```json
{"revision":1,"intake":{"stage":"Planning","customers":"Local offices"},"goals":[{"horizon":"short","body":"Interview office managers"}]}
```

The server merges intake fields. Supplied collections replace that collection in display order. Omitted collections stay intact. Entry endpoints accept revision, item and optional position. Pass revision in the query for deletion. Each successful changed save checks the prior revision under a row lock and records an immutable snapshot. A conflict returns 409. Copy your unsaved draft before discarding and reloading. The client debounces edits for 850 ms and serializes overlapping saves. It keeps failed edits in memory. Closing the browser before saving can lose them.

Revision 0005_strategy preserves existing plans, adds intake and revision columns, supports finalized status, and adds workspace-scoped SWOT, canvas, goals, milestones and version tables. Earlier plans get a baseline snapshot on first edit. History retains full snapshots, so assess storage and retention before scaling. See the [ER diagram](SCHEMA.md).

## Verification

Set PG_TEST_BIN as described in the [database test guide](README.md#dedicated-tests). From the repository root after dependency setup

```powershell
npm run build
Set-Location database
.\.venv\Scripts\python.exe -m pytest -q
$env:PLAN_QA="1"
.\.venv\Scripts\python.exe -m pytest -q -s tests/connected_live.py
Remove-Item Env:PLAN_QA
```

The opt-in run needs Chrome and local Qwen. Set `PLAN_QA=editor` to check the editor without model calls. The test uses disposable PostgreSQL, real FastAPI and a test identity in place of hosted Supabase. It checks editing, reload, strategy boards, tasks, history, responsive widths and downloads. The API tests also open and read both binary formats. PDF glyph coverage depends on installed fonts.

The generator receives the intake and the selected prior text. It performs no automatic market research. Treat every proposal as an assumption to validate. The server checks the structure and rejects generated numbers, links and unsupported claims of verification. It can request one rewrite of just the rejected fields when time allows. If validation still fails, the saved plan stays unchanged.
