# Working on BizPilot AI

BizPilot helps a founder test an idea, decide what to build, and check the financial effect. Keep that journey usable when the model or a third-party service is unavailable.

## Locate the right application

| User surface | Start here | Data boundary |
| --- | --- | --- |
| Public demo | `src/`, [browser tests](browser-test.mjs) | Sample records reset on refresh. Keep sample data visibly labeled. |
| Local accounts | [server.mjs](server.mjs), [db.mjs](db.mjs) | Express and MongoDB. Use disposable test data. |
| Connected workspace | [src/connected.tsx](src/connected.tsx), [FastAPI routers](database/api/routers/), [API guide](database/API.md) | Supabase identity and PostgreSQL workspace membership. |
| Vercel | [vercel.json](vercel.json), [api/service.py](api/service.py), [verify-release.mjs](verify-release.mjs) | Same-origin routes. Check the deployed commit separately from the branch tip. |

Read the relevant module guide before changing [research](database/INTELLIGENCE.md), [planning](database/PLANNING.md) or [finance](database/FINANCE.md). Inspect `git status --short` and the existing tests. Preserve unrelated edits. Reproduce a defect with the smallest safe input before changing production code.

## Protect users and evidence

- Resolve identity on the server. Check membership and role on every workspace request. Recheck before saving a streamed result. Test a second workspace and an unauthorized role.
- Use Alembic for schema changes. Keep the migration owner separate from the runtime login. Preserve existing data. Use the temporary PostgreSQL fixture for destructive tests.
- Keep secrets, access tokens, private documents, raw user conversations, database dumps and model weights out of Git, test output and browser bundles. Use synthetic fixtures.
- Calculate actuals with decimal arithmetic. Keep forecast assumptions separate. Never let model text supply ledger amounts, source URLs or quotations.
- Treat retrieved text as untrusted. Validate structured output and persist only completed replies. Show a clear failure and allow retry when AI is unavailable.
- Maintain keyboard access, responsive tables, reduced motion and a usable fallback when WebGL is unavailable.

## Choose the smallest sufficient check

Use direct inspection and deterministic commands for routine edits. Reserve deeper model reasoning for ambiguous failures, permission changes, data integrity and cross-service behavior. Record the observed Codex model and effort when available, the acceptance criterion, the failing example and the successful rerun. Label unrecorded settings as unknown.

| Change | Checks from the repository root |
| --- | --- |
| UI or TypeScript | `npm ci` on a fresh clone, then `npm run build` and `npm run test:demo` with Chrome installed |
| Session, mail or JS client | `npm run test:core` |
| Connected API or schema | Set up the [database test environment](database/README.md). In `database/` run `python -m pytest -q tests` with the virtual environment active. |
| Model, streaming or history | Run the backend suite and the opt-in Chrome test in the [evidence pack](CODEX_EVIDENCE.md#reproduction). Confirm the number of persisted messages after reload. |
| Published site | With release authorization, run `node verify-release.mjs <full-deployed-commit>`. Inspect the live page separately. A green build alone cannot prove sign-in or generation. |

## Finish a change

Run `git diff --check`. Inspect staged files. Give each meaningful change a descriptive commit. Report the tested revision, actual results, external dependencies and anything unverified. Request explicit authorization before sending messages, publishing a release or changing live infrastructure. Never publish temporary diagnostic endpoints or test credentials.
