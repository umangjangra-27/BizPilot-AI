# BizPilot AI | Codex Evidence Pack

[Live demo](https://bizpilot-ai-pearl.vercel.app/demo/overview) · [Connected assistant](https://bizpilot-ai-pearl.vercel.app/connected#assistant) · [Public history](https://github.com/umangjangra-27/BizPilot-AI/commits/main/) · [AGENTS.md](AGENTS.md) · [PDF](output/pdf/BizPilot-Codex-Evidence.pdf)

**A founder’s question** — Can a small bakery test office deliveries before committing to a launch? BizPilot keeps the evidence, the proposed action and the recorded cost in one workspace. A founder can inspect an excerpt, turn a risk into a task and check the effect of a new expense. Model suggestions remain editable. The ledger is the source of actuals.

## Two minutes to review

1. Open the **live demo** without an account. In **Business Planner**, choose **New draft**, give it the title *Office delivery pilot*, enter an idea and save. Create a task from the plan. Mark it **Done** in **Tasks**.
2. In **Finance**, use **Add entry** to record sample income of 15,200. The default demo's **Overview** revenue should reach ₹2,49,200. Refresh to reset sample changes.
3. For persistent AI, sign in to the **connected assistant** with your own workspace. Ask “Give two customer interview questions for a new bakery. Keep it brief.” Refresh, open the saved conversation and ask “Give one follow-up question for this business.” Review the answer for relevance. The [browser evidence](docs/assistant-qa.png) uses an isolated test workspace and a real model.

## Development stages

The project owner specified the workflow and reviewed the site. Codex used Git diffs to isolate changes, Playwright to reproduce browser behavior, pytest with temporary PostgreSQL for data checks, and Vercel logs to diagnose deployment failures. The links lead to the actual history. The first commit bundles several early stages. The [operating guide](AGENTS.md) was added during submission preparation.

| Stage and user requirement | Codex work and decision | Inspect |
| --- | --- | --- |
| Define a usable founder dashboard | Kept a resettable sample experience alongside authenticated workspaces. Added a documented walkthrough. | [Initial application](https://github.com/umangjangra-27/BizPilot-AI/commit/ab59bec494c6308b3cfedd75581b181c436bf883) · [Walkthrough](https://github.com/umangjangra-27/BizPilot-AI/commit/513fb119e2dd8514074382f465849176497258ee) |
| Design persistent workspaces | Used relational migrations, restricted database roles and membership checks. A dedicated fixture creates disposable databases. | [Schema](database/SCHEMA.md) · [Authorization tests](database/tests/test_access.py) |
| Keep research traceable | Bound findings to retrieved excerpts. Kept manual competitor snapshots dated so a saved comparison cannot imply live monitoring. | [Research change](https://github.com/umangjangra-27/BizPilot-AI/commit/b420ac4a1f12ee7053a6d36e8d54ae3edc07d8b0) · [Selection code](database/api/services/findings.py) |
| Turn an idea into work | Added versioned sections, previews, SWOT actions and exports. The user decides whether to apply a proposed change. | [Planner change](https://github.com/umangjangra-27/BizPilot-AI/commit/1057a6cd56d16cfa2099f52930c6294ad08825c7) · [Tests](database/tests/test_planning.py) |
| Measure the decision | Separated decimal ledger calculations from projections. Forecasts need six complete consecutive months of activity. | [Finance change](https://github.com/umangjangra-27/BizPilot-AI/commit/8b5ca843089c159681bd15b185b138231ebb0007) · [Calculation rules](database/FINANCE.md) |
| Ship and respond to reports | Configured Vercel and Supabase, investigated an unexpected query.path field in production and kept strict validation for actual transaction fields. | [Deployment](https://github.com/umangjangra-27/BizPilot-AI/commit/4d2a473dc0888386eb6c3f3666a9137f4c9818b7) · [Identity](https://github.com/umangjangra-27/BizPilot-AI/commit/23d36057f72397ad80f31165c338a801a2908705) · [Routing fix](https://github.com/umangjangra-27/BizPilot-AI/commit/9f1822c28ba262de776c807bb028423c7f8f307c) |
| Iterate on visible behavior | The founder asked for charts at the bottom and a visible transition after sign-in. The final fix keeps the transition visible until the workspace renders. | [Chart placement](https://github.com/umangjangra-27/BizPilot-AI/commit/c5a705bc546bb84f646fb6bf409983d69c9eb3dd) · [Transition](https://github.com/umangjangra-27/BizPilot-AI/commit/81395f8d9708174fa1dd55c3e8866d1b564ccedd) |
| Make AI work on the hosted site | Packaged a CPU model for FastAPI. Tested generated text, interruption handling, reopening and permission failures. | [AI revision](https://github.com/umangjangra-27/BizPilot-AI/commit/3910098e3c63d1127a01255d174161fed50d9531) · [Streaming tests](database/tests/test_api.py) |

## Models and effort

| Role | Observed configuration | Evidence and limits |
| --- | --- | --- |
| Development in Codex | **gpt-6.3-astra**, reasoning effort **high** | Observed in Codex thread metadata during submission preparation. Historical per-turn settings were unavailable. This documents the observed session setting only. |
| Connected assistant | **Qwen3 0.6B**, Q4_K_M, llama.cpp, 4,096-token context | [Pinned weights and SHA-256 verification](database/api/services/embedded.py) · [Model source](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF). A single CPU thread was selected on Vercel after a latency test. |
| Other paths | Optional Ollama configuration and a separate Gemini adapter in the original app | No Gemini call is counted as a success in this submission. The hosted assistant uses Qwen. |

**Where extra reasoning helped.** A successful build hid three different failures. Native libraries needed versioned names, the model exceeded temporary storage, and two inference threads took longer than the chat timeout. Codex isolated each cause with a fixed public question on protected previews. The final implementation loads verified weights into memory on Vercel.

**Where deterministic checks sufficed.** Git supplied revision IDs. PostgreSQL counted persisted rows. Playwright compared the reopened answer with the original. The backend computes monetary totals and validates citation indices. The model can propose wording or select evidence, while those checks remain repeatable.

## A reproducible failure and fix

- **Reported symptom.** A member opened the signed-in dashboard and saw “Invalid request fields” for query.path.
- **Isolation.** Compare the direct API route with the Vercel rewrite. The platform appended a routing field that collided with strict query validation.
- **Change.** [Scope the workaround to the Vercel entrypoint](https://github.com/umangjangra-27/BizPilot-AI/commit/9f1822c28ba262de776c807bb028423c7f8f307c). The browser fixture reproduces the extra field. The backend still validates user filters.
- **Regression checks.** Inspect [the connected test](database/tests/connected_live.py), [finance tests](database/tests/test_financial.py) and [release checks](verify-release.mjs). These cover different boundaries. The public release check verifies an unauthenticated rejection, while authorized requests run against isolated data.

## Results and limitations

| Check | Result | Scope |
| --- | --- | --- |
| TypeScript and Vite | Passed | Production frontend build |
| Node core | 4 passed | Sessions, workspace isolation, email safeguards and client behavior |
| Backend | 72 passed | Temporary PostgreSQL, migrations, API, negative tests and business logic. Some external calls are substituted. |
| Chrome demo | 3 widths passed | 1,360, 820 and 390 px. Includes reduced motion, WebGL fallback, navigation and the plan-to-task flow. |
| Connected assistant | 1 passed | Real local Qwen, simulated identity, temporary PostgreSQL. Two exchanges produced four stored messages. |
| Vercel preview | 97.72 s → 4.34 s | One run per configuration. Includes model loading. Same fixed question, measured inside the server. No claim about typical latency. |
| Published application | Passed at [3910098](https://github.com/umangjangra-27/BizPilot-AI/commit/3910098e3c63d1127a01255d174161fed50d9531) | Public Chrome demo displayed ₹2,34,000 before edits. The signed-out assistant opened sign-in. Conversation history, streaming and finance returned 401 without authentication. Health, release metadata and signup/recovery redirects passed. The temporary test route returned 404. |

The preview question was “Why should a small business interview customers before building its product?” The final preview answered “A small business should interview customers before building its product to better understand their needs and improve the product's effectiveness.” The temporary diagnostic route was excluded from the release and its automated preview credential was revoked.

An early browser check mistook a previously rendered answer for a completed follow-up. The database showed two messages where four were expected. The [revised check](https://github.com/umangjangra-27/BizPilot-AI/commit/95d5683c5ea5e37e65e7a55dd42c53d96972c0ce) waits for the restored answer before sending the follow-up and verifies persistence independently. In the bakery example the model asked about running a bakery instead of what a buyer wants. That illustrates why generated drafts need human review.

**Boundaries.** Live production sign-in and AI generation with a real customer account, sustained concurrency, paid billing and email delivery were outside this verification. Cold workers download approximately 397 MB. One worker handles one generation at a time. Chat has no live web search. The research tool handles retrieval independently.

## Reproduction

Use Node 24 and Chrome. Start with a clean checkout. The public demo requires no model credentials.

```sh
npm ci
npm run build
npm run test:core
npm run test:demo
```

For database checks, follow the [PostgreSQL setup](database/README.md). Activate the Python 3.12 environment in the database directory. Set PG_TEST_BIN to your PostgreSQL binaries if necessary. The tests start an isolated server.

```sh
cd database
python -m pip install -r requirements-dev.txt
python -m pytest -q tests
```

For the real-model test, install llama-cpp-python 0.3.19 as described in the [API guide](database/API.md). Windows requires a current Microsoft Visual C++ x64 runtime. With the frontend built and the Python environment active, run the following in PowerShell from the database directory.

```powershell
$env:EMBEDDED_QA = "1"
$env:BIZPILOT_QA_SCREENSHOT = "1"
python -m pytest -q -s tests/connected_live.py
```

The screenshot is written to `database/.local/assistant-qa.png` relative to the repository root. Check it for sensitive content before sharing. The sample screenshot in this pack contains synthetic data only.

From the root, `node verify-release.mjs 3910098e3c63d1127a01255d174161fed50d9531` checks this specific deployed application revision. Later documentation and test-only commits can be newer than the application. A later application deployment will intentionally fail this historical revision check.
