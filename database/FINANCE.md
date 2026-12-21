# Analytics, finance and forecasting

Open [Finance](http://127.0.0.1:3000/connected#finance), [Analytics](http://127.0.0.1:3000/connected#analytics) or [Forecasting](http://127.0.0.1:3000/connected#forecasting) in the connected workspace. Choose a workspace where you are an owner or admin. The Express/MongoDB demo and private hosted edition have separate data. There is no automatic synchronization.

## Run locally

1. Follow the [database setup](README.md#local-development) for Python 3.12, PostgreSQL 16 or 17, a schema owner, and a separate restricted runtime login. Use a dedicated development database. For an existing database, take and verify a backup before migration. From the database directory, with the schema owner's `MIGRATION_DATABASE_URL` available only to Alembic, run the following in PowerShell.

```powershell
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic upgrade 0005_strategy:head --sql
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic check
```

The preview above shows the changes since strategy. For a new database preview with `upgrade head --sql`. Revision `0006_finance` preserves records. It adds transaction details and project references, tracks active budgets, preserves original transactions on correction, and adds recurring definitions and forecast assumptions with workspace foreign keys, row policies and audit triggers. Existing unclassified entries default to manual and Uncategorized. Old transaction references must be unique only among active records per account. The migration is forward-only. See the [schema diagram](SCHEMA.md).

2. In a separate terminal in the database directory, set `DATABASE_URL` for the runtime login plus `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for token verification. For local question classification, optionally set `LOCAL_CHAT_MODEL` to an installed Ollama model on loopback port 11434. Without it you can use the built-in finance queries. No external AI service key is required.

```powershell
$env:FRONTEND_ORIGIN='http://127.0.0.1:3000'
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

3. In the repository root, configure the same Supabase URL and publishable key for Express. Run the website in a separate terminal.

```powershell
$env:FASTAPI_ORIGIN='http://127.0.0.1:8000'
npm ci
npm run build
npm start
```

## How the numbers work

- Create an account and select a supported currency. A positive entry records income, a negative entry records an expense. The ledger supports four decimal places. Enter a product on a receipt to record a sale. A sale contributes to revenue only through its receipt. Balances are the all-time sum of active entries. There is no currency conversion, opening balance adjustment or transfer matching.
- Correcting an entry voids it and creates a replacement in one transaction. Deleting voids the active entry. The audit history and saved reports remain available. Linked sales follow the active status of the receipt.
- Reports cover an inclusive UTC date range up to ten years, one currency and optional account, category, project and record source. Standalone sales without a receipt only appear in unfiltered currency totals. Monthly and yearly groups include periods with records. Times of computation and latest transaction display in the browser's time zone.
- Expenses display as positive spending. Cash profit and net cash flow equal revenue minus expenses. Margin is 100 times profit divided by positive revenue. This cash-basis view has no accrual, tax or inventory adjustments.
- Whole months compare against the preceding equal number of calendar months. A partial month starting on day one compares to the same days in the prior month, capped at month end. Other ranges use the preceding equal number of days. Percentage growth uses 100 times the change divided by the earlier value and requires activity in both periods and a positive baseline. Missing comparisons display a dash.
- Budget usage equals spending divided by the positive spending limit. Remaining funds equal limit minus spending. Matching uses the exact category and account across the full budget cycle. Overlapping cycles for that pair are rejected. Project, origin, search or direction filters hide noncomparable budgets. Progress uses the current completed and total tasks of each active project at report time.
- Weekly, monthly and annual recurring definitions require an explicit **Post due** action. Each post advances one occurrence. Short months use the last valid date, which becomes the new anchor. There is no scheduled worker or automatic payment.
- Save or print financial reports. The interface lists the 30 most recent reports and forecasts, with older records available through pagination. Saved reports retain their original totals, periods and filter IDs.

## Import and export

Use **Transactions → Import CSV** and select the destination account. The website accepts UTF-8 CSV up to 500,000 bytes and 500 records. Required columns are `date,amount,currency,category`. Download the template for optional fields. Dates use YYYY-MM-DD. Use a decimal point and no grouping marks. Reference IDs distinguish genuinely separate entries with otherwise identical details.

```csv
date,amount,currency,category,description,reference,notes,product,project_id
2024-01-15,100.0501,INR,Retail,Receipt,R-101,,Notebook,
2024-01-16,-20.0002,INR,Shipping,Delivery,E-101,,,
```

Preview reports invalid rows and duplicates with line numbers. Download the errors, correct the file and revalidate. Confirmation rechecks the file under an account lock. Any error prevents the whole batch from being written. Duplicate detection compares references and normalized date, amount, category, description, reference, notes, product and project in that account. Original import fingerprints persist after a correction or void to prevent accidental replay.

Export downloads up to 10,000 filtered rows with account and origin. A supplied account ID must match the destination. New CSV entries always receive import origin. Text beginning with formula markers is prefixed with an apostrophe for spreadsheet safety. Review those fields before reimporting. Export records use the UTC date without time of day.

## Questions and forecasts

**AI insights** uses the selected reporting period. Choose **This month** in Reporting filters for a month-to-date question. The local model only receives the question and allowed topics. It cannot write records. The server calculates category contributions, expense changes, comparisons, margin, sales and budget balances. The panel identifies the answer source, calculation and period. Keyword matching is the fallback when local inference is unavailable. Results describe the recorded data and cannot establish causes or guarantee outcomes.

**Forecasting** fits a least-squares line to the latest 6–12 consecutive complete months ending at the last full month selected. Ledger series need ledger activity in every month. Product sales require recorded sales in every month. A gap breaks the series. Income, expense, budget and sales series require a nonzero observation. Insufficient history returns an explanation without a saved prediction.

Select 1–12 future months. The scenario adjustment adds a percentage of the absolute baseline, from −100% to +200% (cash flow caps at +100%). Only cash flow may be negative. Budget planning uses projected spending with a 0–100% buffer. Approximate 95% prediction intervals use Student's t and the residual standard error for individual future observations. Endpoints undergo the same scenario transformation. Zero residual variation gives no estimated range. The model assumes independent errors with stable variance and approximate normality. It does not model seasonality, incomplete bookkeeping or structural changes. Forecasts are stored with assumptions and a source report, separately from the ledger.

## API

All paths are relative to `/api/v1`. Send a Supabase bearer token and `X-Workspace-ID`. Use a fresh UUID in `Idempotency-Key` per write. Financial routes require owner or admin access, enforced by FastAPI and PostgreSQL. See [OpenAPI](openapi.json) for schemas and [authentication](API.md#authentication-and-authorization) for errors.

| Area | Operations |
| --- | --- |
| Accounts | GET and POST /finance/accounts, PATCH /finance/accounts/{id}, GET /finance/balances, /finance/currencies and /finance/categories |
| Entries | GET and POST /finance/transactions, PATCH and DELETE /finance/transactions/{id}. GET supports limit, offset, start, end, currency, category, account_id, project_id, origin, q and direction |
| Files | POST /finance/import/preview and /finance/import with account_id and csv_text. GET /finance/export uses the ledger filters |
| Budgets and recurrence | GET and POST /finance/budgets and /finance/recurring, PATCH and DELETE each by ID. POST /finance/recurring/{id}/post with the expected current definition |
| Analytics | POST /analytics/dashboard and /finance/reports with a period. GET /finance/reports and /finance/reports/{id} |
| Insights | POST /finance/insights with question and period. The existing expensive-request limit applies |
| Forecasts | GET /forecasting/runs and POST /forecasting/runs with period, metric, horizon, adjustment and optional budget buffer |

Example forecast request using an existing period with records

```json
{
  "period": {"currency":"INR","start":"2024-01-01","end":"2024-06-30"},
  "metric":"expenses","horizon":3,"adjustment":"0"
}
```

## Verification

Local results for the finance revision

| Check | Result |
| --- | --- |
| TypeScript and Vite production build | Passed. The finance JavaScript chunk is 83.40 kB, 23.05 kB compressed |
| PostgreSQL 16 backend suite | 64 tests passed across the plain and simulated Supabase configurations, including decimal arithmetic, partial-month comparisons, import rollback, duplicate detection, workspace isolation and forecasts |
| Connected Chrome test on PostgreSQL 17 | Passed with the real FastAPI server and local Qwen for topic selection. Verified transaction edits and reload, CSV validation and export, budgets, recurrence, report saving, filter changes, forecast intervals, saved runs and the insight calculation |
| Core website and demo | 4 core tests passed. The demo passed at 390, 820 and 1360 px. The connected finance check covered 390, 820 and 1440 px, light and dark themes, and reduced motion |
| Migration SQL preview and Python lint | Passed |

The test databases were disposable. The browser used controlled Supabase Auth responses. No live Supabase migration, hosted deployment or production account was tested.

Use a temporary PostgreSQL installation as described in [dedicated tests](README.md#dedicated-tests). From the repository root, run the following with your configured `PG_TEST_BIN` or the existing local test binaries. The browser test requires Chrome and the production build, and uses a controlled Supabase identity and a disposable database. For the AI path, run Ollama locally with qwen2.5:3b.

```powershell
npm run build
npm run test:core
Set-Location database
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
$env:FINANCE_QA='1'
.\.venv\Scripts\python.exe -m pytest -s -q -p no:cacheprovider tests/connected_live.py
```

For a manual check in an empty development workspace, create an INR account and validate the two example rows. Confirm the import and select January 2024. Verify that net cash is 80.0499, sales are 100.0501 and margin is 80.01%. Revalidate the file to see both duplicates. Save a report, correct one entry and reopen the saved report. Its numbers should be unchanged. With just this month of activity the forecast should explain the missing history.
