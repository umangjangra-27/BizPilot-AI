# BizPilot AI

BizPilot AI helps founders and small teams turn a business idea into a plan, break the plan into tasks, and track what the work costs. The dashboard brings together revenue, expenses, deadlines, and budget usage. You can use the core planning and finance tools without an AI service.

[**Try the live demo**](https://bizpilot-ai-pearl.vercel.app/demo/overview) | [**Connected workspace**](https://bizpilot-ai-pearl.vercel.app/connected#assistant) | [**Codex Evidence Pack**](CODEX_EVIDENCE.md) | [**Download PDF**](https://raw.githubusercontent.com/umangjangra-27/BizPilot-AI/main/output/pdf/BizPilot-Codex-Evidence.pdf)

**Review the submission** in two minutes with the [guided walkthrough](CODEX_EVIDENCE.md#two-minutes-to-review). The public demo uses resettable sample records. Sign in to the connected workspace to persist changes and use the hosted assistant. See [AGENTS.md](AGENTS.md) for contributor instructions and [commit history](https://github.com/umangjangra-27/BizPilot-AI/commits/main/) for the development stages.

[Quick start](#quick-start) · [Features](#features) · [Architecture](#architecture) · [Testing](#testing) · [API reference](database/API.md) · [Deployment](#deployment)

![BizPilot AI demo dashboard showing revenue, expenses, net cash flow, a 30-day chart and upcoming tasks for the sample business Acme Studio](docs/dashboard.png)

*The screenshot uses sample data. Anyone can run the demo locally. The [hosted workspace](https://bizpilot-ai-workspace.orangedell65536.chatgpt.site) is private to its owner.*

## Ask BizPilot AI

Open the [connected assistant](https://bizpilot-ai-pearl.vercel.app/connected#assistant), sign in and choose **AI Assistant**. Ask a focused question such as "What should I ask potential customers before opening a bakery?" Follow up in the same thread or reopen it from the conversation list. Completed replies are saved in the signed-in workspace.

From the public demo, choose **Ask AI**, type your question and choose **Continue to AI**. The unsent question stays in memory in the same tab through sign-in. Review the selected workspace and press **Send**. Refreshing the page before sending clears the draft. Demo records and files stay behind.

For help with a particular record, open **Projects** or **Tasks** in a connected workspace and choose **Ask AI about project** or **Ask AI about task**. Review or replace the suggested question. The context card describes the selected data. **Remove context** stops attaching fresh record details. Start a new conversation to leave the previous messages behind.

The connected service runs a compact Qwen3 model on Vercel. It uses recent messages and workspace counts. A selected project includes up to five open tasks, highest priority first. A selected task includes its project name, priority, status and due date. The assistant suggests next steps and cannot change the records. Allow extra time for the first reply on a cold server. Review suggestions before using them. See the [inference setup and limits](database/API.md#connected-workspace-additions).

## Quick start

Install **Node.js 24** with npm. If you downloaded the ZIP, extract it and open the folder containing `package.json` in VS Code. If you use Git, start by cloning the repository.

```sh
git clone https://github.com/umangjangra-27/BizPilot-AI.git
cd BizPilot-AI
```

Run these commands in the project root.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). On first launch, the server can take a few minutes to download MongoDB into `.mongo/`. By default, it stores local records in `.data/` between restarts. You can supply your own development database through `MONGODB_URI`.

| Start here | What happens |
| --- | --- |
| [Explore demo](http://127.0.0.1:3000/demo/overview) | Browse sample records without signing in. Changes disappear when you refresh or exit. |
| [Create a workspace](http://127.0.0.1:3000/signup) | Register a local account. Plans, tasks, transactions and files persist in MongoDB. |
| [Sign in](http://127.0.0.1:3000/login) | Return to a saved workspace or switch to a workspace another owner shared with you. |
| [Connected workspace](http://127.0.0.1:3000/connected) | Use the optional FastAPI and PostgreSQL service after completing the [separate setup](database/API.md). |

### Try a product launch

1. In the demo, open **Business Planner** and select **Summer launch plan**. Choose **Create task**, edit the title and save.
2. Open **Tasks**, find the new task and move it to **Done**. Use **Ctrl+K** or **Cmd+K** to search for it again.
3. In **Finance**, add a ₹500 expense dated today. Return to **Overview** and check that expenses increased by ₹500 and net cash flow fell by ₹500 for the same period.
4. Open **Forecasting** and adjust the monthly growth assumptions. The six-month comparison changes while the recorded transactions stay intact.

## Features

| Area | What you can do in the main website |
| --- | --- |
| Overview and analytics | Compare revenue, expenses and net cash flow against the previous period. Review upcoming tasks, recent transactions and a rolling 30-day expense budget. |
| Business planning | Write a plan, complete a SWOT analysis or Business Model Canvas, reopen sections for editing and export drafts as Markdown. |
| Projects and tasks | Link tasks to projects, assign members, set deadlines and priorities, and filter the board. Removing a project keeps its tasks. |
| Finance and reports | Record INR transactions, preview imports, filter the ledger, export matching rows as CSV and save a financial report. |
| Research and decisions | Organize competitor profiles, research notes, options, evidence and risks. Review citations before relying on a generated report. |
| Documents | Upload PDF, TXT or CSV files up to 5 MB each in a signed-in workspace. Download the original or select up to two files for analysis when available. |
| Marketing and meetings | Draft campaigns, meeting notes and emails. Turn notes into tasks after review. Email drafts stay in the workspace. |
| Assistant and automation | With a compatible provider, stream replies, reopen conversations and review generated drafts. Workflows run on demand. Scheduling and calendar sync are unavailable. |

The interface supports light and dark themes, keyboard search, reduced motion, and a static fallback for the 3D scene. The notification bell shows task reminders and budget warnings inside the app.

### Import transactions

Choose **Finance → Import CSV**. Use the downloadable template or save this example as UTF-8 CSV. Each import accepts up to 500 rows and 1 MB.

```csv
Date,Title,Type,Amount,Notes
2025-01-10,Website project,Revenue,15000.00,First milestone
2025-01-12,Hosting,Expense,850.50,January invoice
```

Use `YYYY-MM-DD` dates and positive INR amounts with up to two decimal places. The importer skips rows that match an existing date, title, type, amount and notes. Use **Add entry** for legitimate identical transactions. After import, select **Custom dates** from January 10 through January 12, 2025. If these are the only two transactions in that period, **Net cash flow** will show **₹14,149.50**.

## Architecture

The repository contains three ways to run BizPilot. Each has its own identity and storage. Accounts and records do not sync between them.

| Version | Interface and server | Identity and storage |
| --- | --- | --- |
| Main website | [React and TypeScript](src/) built with Vite. [Express](server.mjs) serves the site and `/api` routes. | HTTP-only session cookies and [MongoDB](db.mjs). The demo uses in-memory sample data. |
| Connected workspace | [React client](src/connected.tsx) calling [FastAPI](database/api/) under `/api/v1`. | Supabase Auth and private Storage, PostgreSQL, SQLAlchemy, Alembic and optional pgvector. |
| Private hosted edition | [Cloudflare Worker and React](hosted/) with a separate build. | ChatGPT sign-in, D1 for profiles and records, R2 for documents. |

**Workspace access differs by version.** In the main app, an owner can add registered users in Settings. Members can edit shared records, including finances, files and conversations. Owners manage membership and workspace settings. The PostgreSQL service uses owner, admin, member and viewer roles with row-level security. Its private chats belong to individual users. See the [permission matrix](database/README.md) and [schema diagrams](database/SCHEMA.md).

### Analytics, finance and forecasting

In the connected workspace, owners and admins can [manage transactions](http://127.0.0.1:3000/connected#finance), preview a CSV, set budgets, and post recurring entries when due. [Analytics](http://127.0.0.1:3000/connected#analytics) shows actual income, expenses, sales, cash profit, project progress and period comparisons in one currency. Save a dated report or ask about spending. The optional local model selects the topic and the server calculates the answer.

[Forecasting](http://127.0.0.1:3000/connected#forecasting) requires at least six consecutive complete months of activity. Projections and their assumptions stay separate from posted transactions. See the [finance setup, calculation rules and checks](database/FINANCE.md).

### Business planning and strategy

[Open the planner](http://127.0.0.1:3000/connected#planner) to turn an idea into a 15-section plan. Preview local AI suggestions, revise one section at a time, map the business model, and convert SWOT findings into project tasks. Track goals and milestones, restore earlier versions and export PDF, DOCX or text. [Setup, API and verification](database/PLANNING.md).

### AI and research

- The separate Express application includes a server-side Gemini integration. A request can include the business name, prompt, conversation history, selected files and up to 100 recent project, task and finance records. Review what you share and check generated text before using it.
- [Smart Research](http://127.0.0.1:3000/connected#research) saves multi-query searches, publication links, source excerpts, notes and follow-ups. Search Crossref publications or connect a SearXNG web index. Local AI selects cited passages for the executive summary and flags possible opportunities and risks. Check each passage against the original source.
- [Competitor Intelligence](http://127.0.0.1:3000/connected#competitors) compares two to six companies, links prices to evidence and saves dated SWOT snapshots after manual searches. The [setup and verification guide](database/INTELLIGENCE.md) explains provider choices, workspace permissions, exports and limitations.
- The connected workspace uses embedded Qwen on Vercel and supports local Ollama inference for chat, business plan drafts and document summaries. It accepts UTF-8 TXT and CSV documents up to 5 MB.
- The private hosted edition has AI generation, shared teams, outbound email and payments disabled. It starts with an empty personal workspace.

## Configuration

The main app runs locally with its defaults. To change them, copy [`.env.example`](.env.example) to `.env` in the root and restart the server. Keep credentials out of Git. Any value prefixed with `VITE_` is visible to the browser.

| Setting | Purpose |
| --- | --- |
| `PORT`, `MONGODB_URI` | Web server port and optional MongoDB connection string including the database name. |
| `VITE_API_BASE` | Browser API path, defaulting to `/api`. Use a same-origin proxy for cookie sessions. |
| `APP_URL`, `SMTP_URL`, `MAIL_FROM` | Site origin, secure mail transport and verified sender for verification and password reset links. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `FASTAPI_ORIGIN` | Optional connection settings for the Express site to serve the PostgreSQL workspace. |

Verification and reset links expire after 30 minutes. Resetting a password revokes existing sessions. `npm run check:mail` checks the SMTP connection without sending email. It cannot confirm delivery to an inbox.

For the **optional Python service**, follow the [database setup](database/README.md) and [FastAPI guide](database/API.md). Use Python 3.12 and PostgreSQL 16 or 17. The service reads its process environment, documented in [database/.env.example](database/.env.example). Keep the migration login separate from the restricted API login. Once configured, start FastAPI in a second terminal with the Python virtual environment activated.

```sh
cd database
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

[Interactive API docs](http://127.0.0.1:8000/docs) · [OpenAPI contract](database/openapi.json) · [Migration report](database/REPORT.md)

## Testing

See [research and competitor checks](database/INTELLIGENCE.md#verification) for the current module results.

### Earlier local verification run

These results cover application revision [`ab59bec`](https://github.com/umangjangra-27/BizPilot-AI/commit/ab59bec494c6308b3cfedd75581b181c436bf883). The browser checks used Chrome with Playwright. Database tests ran against temporary local databases.

| Check | Result | Coverage |
| --- | --- | --- |
| TypeScript and Vite | Passed | Type checking and production build |
| Core Node.js tests | 4 passed | Sessions, email verification and recovery, workspace isolation, uploads, and membership revocation |
| Demo and MongoDB browser suites | Both passed at 390, 820 and 1360 px | All 21 sidebar destinations, finance, tasks, SWOT editing, settings, mobile navigation and themes |
| Customer workflow | Passed | Signup, sign-in, search, CSV validation and deduplication, reports, file download and deletion, workspace changes and revoked access |
| FastAPI and PostgreSQL | 46 passed | PostgreSQL 16.2 with pgvector, Alembic migrations, role checks, row-level security, CRUD, rollback and service errors |
| Performance and fallback checks | Passed | Theme persistence, unavailable connections, 3D fallback and a scan of built JavaScript for common credential patterns |
| Private hosted edition | Build and smoke tests passed locally | Account isolation, file handling, CSV imports, saved settings, mobile tasks and demo navigation |

**Verification limits.** The hosted smoke test uses SQLite, in-memory files and test identities. The [integration report](PHASE6.md) describes an earlier connected run with local Qwen and live Crossref, using substitutes for Supabase Auth and Storage. Live Gemini, payment processing, production email delivery, hosted Supabase access controls and production load remain unverified.

### Reproduce the website checks

Install Google Chrome for Playwright and run the following commands from the root after `npm ci`. Build first because the browser suites serve the compiled website.

```sh
npm run build
npm run test:core
npm run test:demo
npm run test:browser
npm run test:customer
npm run test:performance
```

For a narrower check, `npm run test:mail` runs the local SMTP tests. The root `npm test` command runs [tests.mjs](tests.mjs) only. It does not run the browser or Python suites.

### Reproduce the database checks

From the repository root on Windows, run the following in PowerShell. Set `PG_TEST_BIN` to the directory containing `initdb`, `pg_ctl` and `postgres` on your machine. The fixture starts its own loopback-only PostgreSQL server and ignores external database URLs.

```powershell
cd database
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
$env:PG_TEST_BIN = "C:\Program Files\PostgreSQL\16\bin"
.\.venv\Scripts\python.exe -m pytest -q
```

See [database test setup](database/README.md#dedicated-tests) for the pgvector and fallback configurations. The optional [connected end-to-end test](database/tests/connected_live.py) runs separately and requires a local model and network access.

### Reproduce the hosted checks

Run these commands from the repository root. They build and test the hosted source locally without changing the deployed site.

```sh
npm --prefix hosted ci
npm --prefix hosted run build
npm --prefix hosted test
```

## Deployment

### Vercel

[Public site](https://bizpilot-ai-pearl.vercel.app) · [Interactive demo](https://bizpilot-ai-pearl.vercel.app/demo/overview) · [Service health](https://bizpilot-ai-pearl.vercel.app/health)

The root Vercel project builds the React site from `dist`. The [routing configuration](vercel.json) sends `/api/v1/*` and `/health` to FastAPI, and sends other API requests and the billing webhook to Express. The Python function uses the inline [runtime dependencies](requirements.txt). Keep those pins aligned with [the local Python environment](database/requirements.txt).

- The public demo uses sample data and resets on refresh. With the Supabase workspace configured on Vercel, [Register](https://bizpilot-ai-pearl.vercel.app/signup) and [Log in](https://bizpilot-ai-pearl.vercel.app/login) open the PostgreSQL workspace. Add the exact production URL ending in `/connected` as a Supabase Auth redirect and set the site URL. Open confirmation and recovery links in the browser that requested them. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before public registration. The separate legacy account system requires `MONGODB_URI`. Set `APP_URL` to the public HTTPS origin when configuring account links.
- For the connected workspace, follow [database setup](database/README.md) and migrate separately with Alembic. Configure the restricted runtime `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in Vercel. The browser uses same-origin API routes. Keep migration and provisioning credentials out of the deployment. A local Ollama process is unavailable to Vercel functions.
- The public [Supabase Root 2021 CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) is packaged with the backend for PostgreSQL TLS validation. The runtime URL uses `sslmode=verify-full&sslrootcert=database%2Fbizdb%2Fsupabase-root-2021.ca`. Keep credentials out of source control.
- Run `node verify-release.mjs` after publishing to compare the live commit to your local HEAD and check both services. The deployment must include the correct `VERCEL_GIT_COMMIT_SHA` at build time.
- Redeploy after changing settings so the interface reflects the available services. From a linked checkout run `vercel deploy --dry` to inspect files and `vercel deploy --prod` to publish. Verify the demo, `/health` and `/api/connected/config`. A successful health response alone does not confirm database access.

### Docker

The [Dockerfile](Dockerfile) packages the main React website and Express API. For production, set `NODE_ENV=production`, `PORT` and a managed `MONGODB_URI`. Serve the app over HTTPS for secure cookies. Deploy FastAPI separately if you need the connected workspace.

The [private deployment](HOSTING.md) follows its own release process. Publishing a GitHub commit does not redeploy it. Before a public rollout, verify the intended authentication and storage setup, test backups and restores, add upload scanning, and complete the [release checks](PHASE6.md#configuration-and-release-blockers).

