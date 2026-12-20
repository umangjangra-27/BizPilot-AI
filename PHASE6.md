# BizPilot AI integration and QA

**Release decision — hold production rollout.** The isolated integration passed. Hosted Supabase sign-in and Storage, the target database, production email, and staging load testing remain unverified. The website at /app still uses MongoDB. The React workspace at /connected uses the FastAPI v1 service and separate Supabase identities. There is no implicit data transfer or dual write.

## Results

| Check | Evidence |
| --- | --- |
| Startup | Launched the React and Express website on 127.0.0.1 port 3000 and FastAPI on port 8000. Confirmed HTTP responses from /, /connected, /health, /docs and /openapi.json. The unconfigured documentation server reports database_configured false. |
| Production build | TypeScript passed independently and in npm run build. Vite emitted no size warnings. Largest minified JS file was about 402 kB. |
| Python | 46 passed on PostgreSQL 16.2 with pgvector and the same 46 passed on 17.12 without it. Isolated loopback servers were stopped after the runs. Alembic reached 0003_api with no detected schema drift. Ruff passed. |
| Node | Four tests passed for session handling, SMTP transport and account emails, authentication, workspace isolation, document access, import validation and membership revocation. |
| Browser | Demo and disposable MongoDB passed at 1360, 820 and 390 pixels. Exercised all 21 sidebar destinations, forms, modal actions, theme switching, reload, charts, finance, business plan drafts, task updates and SWOT. Tested reduced motion, WebGL absence and context loss. |
| Customer flow | Passed signup, onboarding, unsaved-change protection, quick add, search, reminders, task completion, CSV rejection and duplicate handling, ledger export, financial report storage, document upload, reload, byte-for-byte download, deletion, logout and login. |
| Connected flow | One additional opt-in end-to-end test passed in 35.63 s on the final run using Chrome, the built React app, Express, Uvicorn, PostgreSQL 17, a real local Qwen model and live Crossref calls. Supabase Auth and Storage used isolated substitutes. |
| Security | Tested denied anonymous requests, invalid bearer rejection at the simulated provider, disallowed CORS origins, workspace switching, viewer writes, private chat isolation, file validation and limits, signed-in file access, failed uploads, concurrent scope protection, throttling, error redaction and duplicate write keys. Real hosted JWT enforcement remains a staging check. |
| Exposure checks | Development server returned 403 for tested database source, configuration and log paths. Production JS scan found no matches for the tested secret patterns. npm audit --omit=dev reported zero known advisories at test time. These checks do not constitute a full security audit. |

## Website regression pass

The demo now explains when account management and uploads require sign-in. Its name, member list and workspace label stay in sync. Settings accept budgets to the nearest paisa. The mobile sidebar dismisses on outside click or Escape, covers the header correctly and keeps the close icon visible in dark mode.

The signed-in site remembers a shared workspace within the current tab and checks membership again on reload. Removal returns the member to their own workspace on reload. The API checks project and assignee links for single and batch task writes. Removing a project or a member clears the affected task links and keeps the tasks. Legacy broken links appear unassigned. Duplicate membership returns HTTP 409.

Saved SWOT and canvas forms retain Markdown subheadings. Browser Back no longer passes a finance period or another tool’s draft to unrelated tools. The upload field resets after selection so the same file can be retried. Authentication forms now check the password byte limit used by the server.

Regression coverage is in `browser-test.mjs`, `customer-test.mjs` and `tests.mjs`. The additional layout sweep checked 21 dashboard destinations at 320, 375, 768, 941, 1024 and 1366 pixels. Public-page checks covered landing-page links, the mobile FAQ menu, signup validation, login, recovery, verification, the connected page, the unknown route and the signed-out workspace redirect. Verification used local Chrome and temporary databases. Live hosted integrations were outside this regression pass.

## What the connected test did

- Registered through the Supabase browser SDK against an isolated test identity, then created a real SQL profile and workspace. Exercised logout and another sign-in.
- Created a project and task, marked the task done, and checked the completed count in the overview. Entered revenue, corrected it, checked the dashboard after reload and voided the correction. SQL retained both entries and no active transaction.
- Generated a business plan with local Qwen, saved and edited it, then verified the edited contents in the export. Saved and exported a separate report.
- Sent a public sample query to Crossref, saved three citations, exported the result, and independently looked up each DOI in the provider catalog. This verifies publication identity. The feature produces a bibliography, not an evidence assessment of claims or general web search.
- Uploaded synthetic text to a test double of private Storage, saved real PostgreSQL metadata, generated a local model summary, reloaded the result and archived the document. User access is removed while retained objects still require operator cleanup.
- Streamed a local answer, refreshed Chrome, reopened the thread and continued it. Stopped a third generation. PostgreSQL retained exactly two completed exchanges. No Gemini service was activated or tested.

## Fixes and measurements

The original frontend did not use the v1 browser adapter. Added the connected route, Supabase session handling, origin configuration and a separate sign-in flow. A missing connection now has an explicit unavailable state. Only the public project origin, publishable key and API address are returned by the connection settings route.

Validated MongoDB uploads on the server, including size after decoding, filename, extension, base64 encoding, UTF-8 text and basic PDF structure. Downloads use an attachment and nosniff. Missing records no longer produce successful deletion responses. PDF checks are not malware scanning. The PostgreSQL upload path accepts UTF-8 TXT and CSV only.

The first connected test could not reliably target a populated plan field. Added an explicit accessible name. A customer test found the report title more than once during navigation. Scoped the assertion to the Reports page and required exactly one saved report. Both failed checks passed on rerun.

Enabled HTTP compression and immutable caching for hashed production assets only. Measured JavaScript transfer fell from about 1,480 to 433 kB on the local landing page. The latter run measured first contentful paint at 1.74 s and demo navigation at 112 ms with zero API requests before entering the demo. A browser animation-frame probe recorded 60 callbacks/s. This is not a GPU benchmark. The scene uses a separate demand-driven render loop.

Across the last two connected runs, the first chat turn showed partial text at 359–941 ms and finished at 1,176–1,249 ms. The local PostgreSQL task listing took 0.059–0.141 ms on a tiny fixture. Plan listing now preloads sections in a batch to avoid one query per plan. Production capacity and latency still require load testing.

## Startup on this Windows workspace

Use two PowerShell terminals. Installed dependencies are already present. For a clean checkout run npm ci at the root and follow [Python setup](database/README.md) inside database first.

Terminal 1 starts the current site. With no root .env it uses the existing local development MongoDB data directory.

~~~powershell
Set-Location 'C:\Users\umang\Documents\ChatGPT\BizPilot AI'
npm run dev
~~~

Terminal 2 starts the API and documentation. Supply database and provider settings through the process environment for authenticated requests. The commands below use the local model already installed on the test workstation.

~~~powershell
Set-Location 'C:\Users\umang\Documents\ChatGPT\BizPilot AI\database'
$env:FRONTEND_ORIGIN='http://127.0.0.1:3000'
$env:LOCAL_CHAT_MODEL='qwen2.5:3b'
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
~~~

[Website](http://127.0.0.1:3000) · [Demo](http://127.0.0.1:3000/demo/overview) · [PostgreSQL workspace](http://127.0.0.1:3000/connected) · [API documentation](http://127.0.0.1:8000/docs)

For a production-mode asset check, run npm run build and npm start in place of npm run dev. Deployment needs a managed MONGODB_URI if retaining /app. The current root Dockerfile packages Express and the built website only. Deploy FastAPI separately.

## Configuration and release blockers

- Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY for Express and FastAPI. Express additionally needs FASTAPI_ORIGIN, which is http://127.0.0.1:8000 locally. Use HTTPS in production. Set FRONTEND_ORIGIN to the exact browser origin in FastAPI.
- FastAPI needs DATABASE_URL for its restricted runtime login. Apply reviewed migrations with MIGRATION_DATABASE_URL separately. Provision the private bucket with SUPABASE_SECRET_KEY in a separate operator environment. Never put the secret key or migration login in frontend settings. See [database instructions](database/README.md).
- Hosted email confirmation, real Supabase JWT rejection, object download restrictions and account recovery need a two-user staging test. Local SMTP verification and reset links passed. Real Express email delivery needs SMTP_URL, MAIL_FROM and APP_URL.
- REDIS_URL is optional for distributed throttling. Tests used the PostgreSQL fallback. Background analysis runs in process. No durable queue or real Redis failover was verified.
- Gemini-specific acceptance is outstanding. The connected flow uses local inference. Payment collection was outside this QA run. No real messages, payment transactions or production migrations were issued.
- No known failures remain in the executed checks. Some administrative actions, all possible button combinations, long conversations, large datasets, multi-worker behavior and full browser/device coverage remain unverified. The connected UI currently offers a subset of the existing website. Workspace selectors and conversation history now follow successive API pages. Large histories may need virtualization. No migration of existing MongoDB customers has been performed.

## Reproduce the checks

Run from the project root with Node 24, Chrome and the project test dependencies installed. The opt-in final command uses the local model and public Crossref network access. It does not consume a production database URL.

~~~powershell
npm run build
.\node_modules\.bin\tsc.cmd --noEmit
npm run test:core
npm run test:demo
npm run test:browser
npm run test:customer
npm run test:performance
npm audit --omit=dev
Set-Location database
$env:PG_TEST_BIN=(Resolve-Path .venv/Lib/site-packages/pgserver/pginstall/bin).Path
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
$env:PG_TEST_BIN=(Resolve-Path .local/node_modules/@embedded-postgres/windows-x64/native/bin).Path
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
.\.venv\Scripts\python.exe -m pytest -q -s -p no:cacheprovider tests/connected_live.py
~~~

