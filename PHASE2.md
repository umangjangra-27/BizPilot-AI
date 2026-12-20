# BizPilot AI · Phase 2 frontend

The implementation lives in the existing React and Express workspace. The Antigravity directory specified in the brief was absent. The app continues to use its MongoDB users and session cookies. No Supabase Auth project was configured.

## What changed

| Area | Implementation | Source |
| --- | --- | --- |
| Public site | Hero, interactive preview, product features, audience tabs, plan comparison, FAQ and account links | [Landing](src/landing.tsx) |
| 3D | Procedural sphere shader, pointer movement, floating geometry, stars, glass panels and a static SVG alternative | [Scene](src/scene.tsx), [orb](src/orb.tsx) |
| Navigation | Browser history, protected routes, direct links, workspace switcher, search, open-task notifications and profile menu | [Application](src/main.tsx) |
| Styling | Persistent light and dark themes, Tailwind utilities, a locally adapted shadcn-style Button, Radix dialogs and Framer Motion | [Theme](src/premium.css), [Button](src/ui/button.tsx) |
| Workspace | Revenue and expenses, task breakdown, project progress, research and reports, activity and links to the decision advisor | [Dashboard](src/dashboard.tsx), [overview](src/overview.tsx) |
| Tools | Existing shared editor and project, finance, research, document, marketing and planning workflows plus SWOT, business model canvas and integration status | [Modules](src/modules.tsx), [tools](src/tools.tsx) |
| Assistant | Streaming text, Markdown, file selection, history search, cancellation, retry, regeneration and local feedback | [Chat](src/chat.tsx), [Gemini adapter](ai.mjs) |
| Authentication | Login, signup, reset and verification forms with validation. Email links expire after 30 minutes. Verification is optional. | [Forms](src/auth.tsx), [email routes](accounts.mjs) |
| Data | HTTP-only session cookie, configurable base URL, request timeouts, TanStack Query reads and shared typed record operations | [Client](src/api/client.ts) |

## Boundaries and configuration

- The public preview and demo use illustrative data. Real workspaces start with their own records. No AI response is prefilled.
- Gemini requires a server API key. Google Search also requires access through that account. The advisor panel links to saved analyses or opens a prompt for review. It does not generate insights in the background.
- SMTP delivery and Stripe subscriptions require server configuration. The Integrations view reports configuration presence, not successful external connections. There is no invented price or plan entitlement.
- Contact-form style email drafts and on-demand automation do not send messages or schedule external jobs. Chat feedback is stored in this browser. Shared workspace members can read chats and files.
- The WebGL scene loads separately, uses capped resolution and targets 30 frames per second while visible. A Three.js dependency emits a Clock deprecation warning. Vite flags the main and 3D chunks above its 500 kB minified threshold.
- The site runs locally. Public hosting, live provider acceptance tests and a full accessibility audit are outside the verified scope.

## Reproducing the checks

Use Node.js 24 and Google Chrome. Run the build before the browser suites. Keep the build directory stable while they run.

| Command | Coverage |
| --- | --- |
| `npm run build` | TypeScript and the Vite production bundle |
| `npm test` | MongoDB account and workspace isolation, membership, files, deletion and the search citation guard |
| `npm run test:demo` | Demo navigation, financial changes, task conversion, SWOT and responsive layout |
| `npm run test:browser` | The same browser workflows with real accounts and a disposable MongoDB instance |
| `npm run test:phase2` | Tablet layout, protected pages, reset, verification, streamed chat, failure handling, cancellation, history and static fallbacks. Only email delivery and Gemini are simulated. |

See the [setup instructions](README.md) and [environment variable template](.env.example) before enabling external integrations.
