# Phase 4 verification

The [FastAPI backend](API.md) was tested with Alembic head `0003_api`. This revision adds workspace discovery, API request guards, upload status, soft deletion for conversations and documents, and financial voids. It preserves the 46 domain tables and adds one internal counter table. Both the complete and incremental offline SQL previews compiled. No hosted database was changed.

| Check | Result |
| --- | --- |
| PostgreSQL 16.2 with pgvector | 42 passed in 46.92 seconds |
| PostgreSQL 17.12 without pgvector | 42 passed in 48.13 seconds |
| Alembic comparison | No model drift in either configuration |
| FastAPI contracts | 64 protected operations under /api/v1. Saved OpenAPI matches the running service |
| Live process smoke test | /docs and /health returned 200. An unauthenticated /api/v1/auth/me request returned 401 |
| Web client | Session handling and retry headers passed the Node test |
| Website | Build passed without bundle warnings. Demo and disposable MongoDB browser suites passed at widths of 1360 and 390 pixels |

Tests exercised Supabase Auth and Storage through mocked HTTP responses, PostgreSQL authorization and simulated Storage RLS, cross-workspace access, finance corrections, private chat, upload rejection, timeouts, background analysis, rate limits and database failure handling. The PostgreSQL counter was used for rate limits. Hosted Supabase, Redis and optional model inference remain unverified. The running documentation server has no configured database credentials. The existing site continues using Express and MongoDB.

## Historical Phase 3 verification

## Migration inventory

| Revision | Result |
| --- | --- |
| 0001_core | 46 UUID application tables, 86 foreign keys, 87 explicit indexes plus constraint indexes, RLS on all 46 tables and protected Alembic metadata. Supabase adds a profile FK and seven Storage policies when its schemas exist. |
| 0002_vector | Uses one 768-dimensional real array per embedded chunk and builds a cosine HNSW expression index when pgvector is available. No duplicate embedding column. |

Both revisions were applied with Alembic, followed by another upgrade to head and a metadata drift check. Offline SQL generation also passed. The schema inventory and relationships are in [SCHEMA.md](SCHEMA.md).

## Local test results

| Isolated server | Outcome | Vector behavior |
| --- | --- | --- |
| PostgreSQL 16.2, pgvector 0.6.2 | 26 passed in 42.06 seconds | Index created and a scoped similarity query returned the expected chunk |
| PostgreSQL 17.12, extension unavailable | 26 passed in 40.90 seconds | Chunk storage works and vector search reports unavailable |

Each run used a plain database, a database with simulated Supabase Auth and Storage schemas, and a database containing an unrelated populated table. Tests covered connectivity, repeated migrations, ORM relationships, UUID ownership, RLS, isolation for multi-workspace users, role escalation, FK violations, CRUD, validation, atomic rollback, audit writes, connection reuse, private chat, finance, subscriptions and Storage authorization including unrelated broad policies. The unrelated table survived the rejected upgrade. Destructive downgrade was refused. Auth and bucket HTTP calls were mocked. No production database was used.

## Deployment limits

- No hosted Supabase connection, production migration, bucket creation or real sign-in was attempted. Verify deployed grants, Auth, object upload and download with two test tenants before rollout.
- The website still uses MongoDB. No dual writes, credential migration, account mapping or data transfer were performed. Deploy the Python backend separately before migrating routes.
- Optional integration detection happens at upgrade time. If vector becomes available later, review and apply the idempotent 0002_vector.sql in a new migration. Add a reviewed migration for Auth or Storage if they appear later. Similarity search requires pgvector. Evaluate recall and latency under real tenant sizes.
- Financial entries are corrected by additional entries. Archive workspaces and projects instead of removing their histories. Archiving is metadata, not access revocation. Remove memberships to revoke access and unassign tasks first. Profile and workspace deletions are restricted. Ownership transfer and erasure need explicit procedures.
- Audit entries contain identifiers, action and time. They exclude private chats, profile edits and chunk contents. Retention periods, object cleanup, backup recovery drills, workload tuning and privileged ingestion jobs remain deployment responsibilities.

