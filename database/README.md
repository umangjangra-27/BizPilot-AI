# BizPilot PostgreSQL data layer

[Schema, models and ER diagrams](SCHEMA.md) · [Migration report and test results](REPORT.md)

[FastAPI setup and API reference](API.md) covers the current application backend. The current Alembic head is `0006_finance`. The [finance guide](FINANCE.md) explains cash reporting, recurring definitions, CSV validation and forecasts. See the [planning guide](PLANNING.md) for the new versioned workspace. See [research and competitor migration notes](INTELLIGENCE.md) for the new tables and verification steps. Revision `0003_api` reserves the private bizpilot_internal schema for request guards.

This Python backend package is independent of the Express/MongoDB site. It creates no MongoDB connections and does not import existing accounts. Use a fresh development database or a dedicated Supabase staging project before a cutover.

## Local development

Use Python 3.12 and a PostgreSQL 16 or 17 installation. Run PowerShell from the database directory.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m alembic history
python -m alembic upgrade head --sql | Out-File -Encoding utf8 preview.sql
```

Offline SQL is for review from an empty schema. Use online Alembic for execution. For a persistent local database, create a dedicated database with a login that can create roles and schemas.

```powershell
createdb -h 127.0.0.1 -U postgres bizpilot_dev
```

Provide the following values through the process environment. The [.env.example](.env.example) file is a checklist. Neither Alembic nor the package auto-loads it. Keep all keys out of Vite, SQL migrations and Git.

| Variable | Consumer | Value |
| --- | --- | --- |
| MIGRATION_DATABASE_URL | Alembic only | Direct PostgreSQL URL for the schema owner, e.g. postgresql://postgres@127.0.0.1:5432/bizpilot_dev with a password file |
| DATABASE_URL | Python backend | URL for a dedicated login such as bizpilot_api, never the migration owner |
| SUPABASE_URL | Auth and storage | HTTPS project origin |
| SUPABASE_PUBLISHABLE_KEY | Auth | Project publishable key for verifying access tokens |
| SUPABASE_SECRET_KEY | Provisioning only | Secret key for creating or inspecting the private bucket |
| PG_TEST_BIN | Tests only | Path to PostgreSQL bin with initdb, pg_ctl and postgres |

For remote URLs include sslmode=verify-full and sslrootcert pointing at the trusted CA certificate. URL-encode reserved characters in credentials and file paths. Use a direct or session-mode connection for migration. See [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres).

## Migrate and inspect

1. Confirm the project, database and login with `SELECT current_database(), current_user`. Inspect existing schemas, roles, Storage bucket configuration and extensions. Reserve the bizpilot schema and bizpilot_app group for this deployment. Back up and verify restore separately. Never stamp a populated schema to skip a failure.
2. Use the schema owner with CREATEROLE or pre-provision bizpilot_app as a plain NOLOGIN group. On Supabase the migration also needs permission to reference auth.users, add Storage policies and enable vector. Install vector 0.5 or newer on the host if HNSW is wanted. Keep the application schema outside exposed API schemas.
3. Run the following with MIGRATION_DATABASE_URL configured. The online runner takes a transaction advisory lock and uses a five-second lock timeout. Only the upgrade applies the model revisions. Online inspection can initialize the empty schema.

```powershell
python -m alembic upgrade head
python -m alembic current
python -m alembic check
```

4. As an operator, provision a separate runtime login once. Assign its password through your secret manager or the interactive psql command `\password bizpilot_api`. Never put it into a migration. Supply DATABASE_URL only to the backend.

```sql
CREATE ROLE bizpilot_api LOGIN NOINHERIT;
GRANT bizpilot_app TO bizpilot_api;
```

5. For Supabase, migrate after Auth and Storage exist. Confirm the FK and policies below, then run `python -m bizdb.provision_storage` in a separate process with SUPABASE_URL and SUPABASE_SECRET_KEY. It refuses public or mismatched buckets. Remove the provisioning secret from that environment afterwards.

```sql
SELECT version_num FROM bizpilot.alembic_version;
SELECT count(*) FROM pg_tables WHERE schemaname='bizpilot' AND tablename<>'alembic_version' AND rowsecurity;
SELECT conname FROM pg_constraint WHERE conrelid='bizpilot.profiles'::regclass AND conname='fk_profiles_supabase_user';
SELECT policyname FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'bizpilot%';
SELECT to_regclass('bizpilot.ix_chunk_vector_cosine');
```

Create a documents row first. Upload to the private bizpilot-documents bucket using its storage_key, exactly workspace UUID/document UUID. Use the signed-in user's access token with no upsert. Storage downloads require membership. Do not provide a public URL or use an administrative client for user requests. See [Storage access control](https://supabase.com/docs/guides/storage/security/access-control).

For new changes, generate a separate revision with `python -m alembic revision --autogenerate -m "describe change"`. Review the SQL and supply explicit policies, grants and triggers. Autogeneration does not maintain those. Keep earlier revisions immutable. Use a corrective revision or restore into a different database for recovery. The included downgrades refuse destructive rollback.

## Backend usage

```python
from uuid import UUID
from sqlalchemy import select
from bizdb.access import runtime_engine, verify_user, workspace_session, create_workspace
from bizdb.models.operations import Project

engine = runtime_engine()  # create once per worker

def onboard(bearer_token, display_name, workspace_name):
    user = verify_user(bearer_token)
    return create_workspace(engine, user, display_name, workspace_name)

def list_projects(bearer_token, workspace):
    user = verify_user(bearer_token)
    wid = UUID(workspace)
    with workspace_session(engine, user, wid, "viewer") as session:
        return session.scalars(select(Project.title).where(Project.workspace_id == wid)).all()
```

Verify every access token server-side. Never accept a profile UUID, role or claims from request data as proof of identity. Only trusted application code can hold the SQL login. It can set transaction-local identity claims, so arbitrary client SQL must never reach it. Close the context to commit or raise to roll back. Do not commit or change roles inside the context. Treat permission failures as denied requests and Auth outages as unavailable. Never log tokens, connection strings, document contents or payment credentials.

| Operation | Allowed roles |
| --- | --- |
| Read shared projects, marketing, research and documents | All current members including viewers |
| Change collaborative records, upload documents | Member, admin, owner |
| Personal profile and private chat | Self only, with workspace membership for chat and editor rights for chat writes |
| Finance, workflows and generated reports | Admin, owner |
| Read audit and usage summaries | Admin, owner |
| Manage invitations, membership and workspace name | Owner |
| Read subscription, limits and billing events | Owner only |

Original transaction amounts are immutable. Corrections mark the original voided and insert a replacement. Sales and several reports are append-only for the runtime role. Audit, usage, execution logs and billing are read-only for it. Use a separately reviewed ingestion service for privileged writes. No secrets, raw tokens, card information or provider credentials belong in JSON or text columns. Use external secret references in workflow configuration.

## Dedicated tests

Set PG_TEST_BIN to a local PostgreSQL installation. The tests start a new loopback-only server with a random password, use independent test databases and stop the server on exit. They ignore external database URLs. Run as a normal OS user. No existing server is needed.

```powershell
python -m pytest -q
ruff check bizdb migrations tests schema_docs.py
python schema_docs.py
```

To reproduce the Windows test matrix in a disposable development environment, the first build includes pgvector and the second exercises the fallback. These are test binaries only.

```powershell
python -m pip install pgserver==0.1.4
$env:PG_TEST_BIN=(Resolve-Path .venv/Lib/site-packages/pgserver/pginstall/bin).Path
python -m pytest -q
npm install --prefix .local --ignore-scripts --no-audit --no-fund "@embedded-postgres/windows-x64@17.12.0-beta.19"
$env:PG_TEST_BIN=(Resolve-Path .local/node_modules/@embedded-postgres/windows-x64/native/bin).Path
python -m pytest -q
```

