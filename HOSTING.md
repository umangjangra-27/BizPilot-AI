# BizPilot AI hosted workspace

[Open the private site](https://bizpilot-ai-workspace.orangedell65536.chatgpt.site) · [Open the dashboard](https://bizpilot-ai-workspace.orangedell65536.chatgpt.site/app/overview)

This deployment uses ChatGPT sign-in. Its Cloudflare Worker serves the React application and a private account-scoped API. D1 stores profiles and records. R2 holds uploaded documents. The hosted workspace starts empty. No local accounts, database contents, credentials or documents were copied. The sample demo resets when closed or reloaded.

The local Express/MongoDB app and optional FastAPI/PostgreSQL service remain separate. The hosted version does not include those servers, password authentication, shared team access, hosted email, AI generation or payments. Keep this deployment owner-only. A multi-user rollout needs separate integration and security review.

## Release

- Project `appgprj_6b27a7f5dc94819191a46990e4e8efa1`
- Source revision `408f080bb79b69101274651d42646ba901130ac9`
- Deployment `appgdep_6b27a95ac26c8191838e0f833b5b4367`
- The [hosted](hosted/) directory contains the source from the deployed revision, including the hosting manifest. The hosting service keeps separate Git history.
- In `hosted/`, run `npm ci`, `npm run build` and `npm test` with Node 24 and Google Chrome installed. Smoke tests use SQLite, an in-memory file store and synthetic request identities. They do not modify the live site.
- Updating the root project does not republish the hosted version. Apply compatible updates in the hosted checkout and publish a new version of the same private site.

