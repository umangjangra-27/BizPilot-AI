# BizPilot AI

[Open the private deployment](https://bizpilot-ai-workspace.orangedell65536.chatgpt.site) · [Deployment notes](HOSTING.md)

| Directory | Application |
| --- | --- |
| Repository root | React website, Express API, MongoDB and local demo |
| [database](database/) | FastAPI, PostgreSQL, Supabase integration, Alembic migrations and tests |
| [hosted](hosted/) | Deployed ChatGPT sign-in variant, Cloudflare Worker, D1 schema and R2 storage |

Each version uses its own data store. Environment examples contain configuration names and development defaults. Keep real credentials out of Git.

See [Phase 6 integration and QA](PHASE6.md) for the current verification results, startup commands and release blockers. The [connected workspace](http://127.0.0.1:3000/connected) is an opt-in Supabase and PostgreSQL path. Existing MongoDB accounts and demo workspaces remain separate.

A responsive business workspace using React, TypeScript, Express, Node.js and MongoDB. Express serves the API and the website from a single origin.

The [Phase 3 PostgreSQL data layer](database/README.md) runs separately from the website. See its [schema and ER diagram](database/SCHEMA.md) and [migration and test report](database/REPORT.md). The existing website continues to read and write MongoDB.

[Phase 4 FastAPI setup and API reference](database/API.md) covers the versioned Python backend and [browser client](src/api/v1.ts). The existing cookie-based site and demo remain available during migration.

## Local website

Use Node.js 24. Run the following from the project folder.

```sh
npm ci
npm run dev
```

Open [BizPilot](http://127.0.0.1:3000). [Explore demo](http://127.0.0.1:3000/demo/overview) opens an in-memory example. Get started creates a real account and a private workspace. Sign in again with the same email and password.

On this Windows 10 workspace, local development uses MongoDB 7.0.14 in .mongo/mongod.exe with project-local Microsoft runtime libraries. On fresh installs without MONGODB_URI the local server downloads a MongoDB binary to .mongo on first launch and stores WiredTiger data in .data between restarts. The first download can take several minutes. Use a dedicated MongoDB URI instead for shared environments. Only run the local database on a trusted development computer.

## Configuration

Copy .env.example to .env for server configuration. Keep it private. Restart after changes.

- MONGODB_URI selects your database. Include a database name.
- GEMINI_API_KEY enables AI requests. GEMINI_MODEL defaults to gemini-3.6-flash. See the [model reference](https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash) and [Google Search grounding guide](https://ai.google.dev/gemini-api/docs/google-search). Confirm access, grounding terms and quota before enabling live use. Market and competitor reports require at least two linked search results. Review their claims manually.
- Stripe subscriptions require APP_URL, STRIPE_SECRET_KEY, STRIPE_PRICE_ID for a recurring price and STRIPE_WEBHOOK_SECRET. Use test mode first. Configure the customer portal and route customer.subscription.created, updated and deleted events to POST /webhook. The plan label follows subscription status. Feature limits and paid entitlements are not enforced.

- SMTP_URL, MAIL_FROM and APP_URL enable verification and password reset email links. Verification is optional and requested from Settings. Links expire in 30 minutes. Resetting a password invalidates existing sessions.
- VITE_API_BASE defaults to /api. Use a same-origin reverse proxy when hosting the API separately. Authentication uses the MERN server's HTTP-only cookie. No Supabase configuration is needed. Never put service keys in VITE variables.

## Email delivery

Store mail settings only in the server environment or the ignored root .env file. Use a verified sender address for MAIL_FROM. Set APP_URL to the HTTPS site origin without a path. Loopback HTTP is allowed in development. Use an SMTP URL like `smtps://USER:PASSWORD@smtp.example.invalid:465` for implicit TLS or `smtp://USER:PASSWORD@smtp.example.invalid:587` for STARTTLS. Percent-encode reserved characters in the username and password. The server refuses insecure remote connections and URL query overrides.

Run `npm run check:mail` to verify the connection without sending a message. Restart the server after changing settings. This check cannot confirm sender authorization or inbox delivery. Run `npm run test:mail` for a self-contained loopback SMTP test using a disposable MongoDB database. It covers account verification, password recovery, one-time links, session revocation and rejected mail. If delivery fails the server discards the failed token and logs a generic message without exposing account existence.

## Phase 2 website

The landing page and /demo/overview are public. Sign in through /login to open /app/overview. All workspace tools have matching /demo and /app routes. React Router handles page navigation and the Express server provides deep links. The shared API client uses TanStack Query for workspace reads. The Three.js scene loads on demand with a static SVG alternative. Use the sun or moon in the header to switch themes.

The chat view streams newline-delimited JSON from POST /api/generate. Each complete turn is saved to MongoDB. Repeating a generation replaces the latest assistant response. Feedback stays in the current browser. Upload files to Documents, then select up to two in the chat attachment chooser. A stopped request may still use provider quota.

## Workspace guide

1. Add revenue or expense entries in Finance. Set a rolling 30-day expense budget in Settings. Dashboard comparisons use the preceding period. Amounts use INR. Net cash flow is recorded revenue minus recorded expenses. Forecasting compounds a user-selected scenario from the last 30 days, separate from records.
2. Create a project. Open a plan or meeting draft and use Create task, or review individual lines before creating a group of tasks. Edit a task to assign it, set a date or move it across the board.
3. Add other registered accounts by email under Settings. Members have full shared editing access, including finance, AI conversations, files and reports. Only owners manage membership, workspace settings and subscriptions. Reload to see changes made by teammates.
4. Generating sends the business name, request, up to 100 recent transaction, task and project records, current conversation context and selected files to Gemini. Avoid sensitive data. Upload PDFs, TXT or CSV files up to 5 MB each. Select up to two for analysis. Generated content may be inaccurate. Exports use Markdown or the uploaded original.
5. Automation runs on demand, with draft review and manual retry from history. Email tools produce drafts. No messages are sent. Scheduling and calendar sync are not implemented.

## Everyday work

The setup checklist tracks plans, projects, tasks and transactions. Collapse it to hide the steps on this device. Use Quick add from Overview or press Ctrl+K (Cmd+K on macOS) to search page names, titles and notes. The notification bell opens upcoming and overdue tasks and budget warnings. These reminders appear inside the website only.

Use the Finance period, type and text filters before exporting a CSV or preparing a report. Both use all matching rows across pages. Import a UTF-8 CSV with up to 500 entries and 1 MB. Use the template from Import CSV. Dates are YYYY-MM-DD, Type is Revenue or Expense and Amount is a positive INR number. Notes are optional. CSV entries matching date, title, type, amount and notes are skipped during import. Enter legitimate identical transactions separately with Add entry. Review the preview before confirming.

## Verification

```sh
npm run build
npm test
npm run test:demo
npm run test:browser
npm run test:phase2
npm run test:customer
```

The browser suites use installed Google Chrome through Playwright. Build first. Tests run against disposable databases, never MONGODB_URI. Research tests mock the external service. The Phase 2 suite exercises real Express and MongoDB routes with simulated Gemini and SMTP transports.

## Hosting

Build the included Dockerfile or run npm ci, npm run build and npm start. Set NODE_ENV=production, MONGODB_URI and PORT on the host. Use HTTPS for secure cookies. Configure proxy trust for your actual ingress before scaling rate limits across clients. Back up MongoDB and configure SMTP, usage quotas, file scanning and operational monitoring before public launch. The local development server is not a public deployment.

