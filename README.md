# Version Coding Arena

React and Monaco provide the browser IDE. Express and PostgreSQL handle registration-ID authentication, event timing and published multi-file challenges. Sample execution and official hidden-test judging use a separate Docker worker. Submissions, best scores and the leaderboard persist in PostgreSQL. Admins can author questions, manage personal timers and configure Gemini mentoring. Participant import and other organizer controls remain pending. Workspaces autosave to PostgreSQL after two seconds of inactivity. The editor retains unsent edits in browser storage and retries when connectivity returns.

## Quick start

Use Node 22 and pnpm 9.15.9. On a fresh installation, run `pnpm install`, create an ignored root `.env` from `.env.example` and follow the PostgreSQL steps below. Set a private `SESSION_SECRET` and leave `AUTH_DEV_SEED=false` to use the database.

With the development database seeded, run these commands in separate terminals:

```powershell
pnpm dev:api
pnpm dev:web
```

Open http://localhost:5173 (or `/start`). Agentra's entry terminal asks for a name and registration ID, then shows the arena instructions. Selecting **Start my arena** saves the participant details, starts the first one-hour session and opens the dashboard. Reading the briefing does not start a new participant's timer; returning participants retain their original deadline. No advance registration or participant password is required. Vite forwards `/api` to http://127.0.0.1:4000; `/login` redirects to `/start` for old bookmarks.

Administrator access is separate at `/admin`. Configure `ADMIN_USERNAME` and a private `ADMIN_PASSWORD` (minimum 12 characters) in the ignored root `.env`, then restart the API. Missing credentials keep administrator login locked. The administrator identity is provisioned after successful password verification; public registration-ID login never grants the admin role. Existing administrator records are preserved.

The browser automatically keeps a random recovery key for each participant ID; only its hash is saved on the server. Return with the same browser/site data to resume code, score, AI allowance and the original one-hour deadline. Entry does not overwrite existing names, promote roles or reset progress. A different browser cannot open an already claimed ID merely by knowing its name. Clearing site data/device changes currently require organizer-assisted recovery. Names/IDs are self-reported; open entry does not verify college identity or stop someone inventing a new ID.

Existing unclaimed demo profiles can be claimed once using their stored name and ID (for example `Demo Participant 001` / `VAI-DEMO-001`); existing progress is preserved. ID-only API login is retained for unclaimed development/test fixtures, blocked for claimed profiles, and disabled in production. Production rejects development seed identities. New participant code should always use `/auth/enter`.

### Author questions

Open `/admin` and use the privately configured administrator username/password. Choose the existing competition event and **New question**. Fill in the description and maximum points, configure the runtime and multi-file starter under **Starter files**, then add stdin/expected-output pairs under **Test cases**. Choose public or hidden visibility and a positive scoring weight for each case. Hidden data is readable only through the authenticated admin API; participants receive public samples and anonymized hidden verdicts.

**Save draft** preserves unpublished work in PostgreSQL. Publishing requires a description, summary, editable starter file, public sample and hidden test. Unpublish before editing. Once participant work or submissions exist, the question is protected from edits; use **Copy as new draft** to create an independent question without changing existing work or scores. Event administration and participant import remain pending.

**Delete question** removes it from the participant arena and active scoring while retaining its saved code, tests, submission history and score records. Use **Show deleted questions** and **Restore question** to recover it as an unpublished draft. Publish it again when ready; deletion does not interrupt already accepted judging jobs.

### Personal one-hour timers

Each participant receives one hour from their first successful login to a live arena. PostgreSQL stores the deadline per participant/event. Refresh, logout, a later login or opening another challenge keeps the same deadline. Calendar start/end dates do not shorten this hour; an organizer can still explicitly pause or end the arena. Expired participants can recover and save their code, but cannot start runs or submit. Work accepted before expiry can finish judging afterward.

In **Admin → Participants & timers**, reset one timer or **Reset all timers**. Started timers receive one fresh hour immediately; bulk resets share one start timestamp. Unstarted participants still receive the full hour when they first log in. These actions preserve code, submissions, scores and AI usage. Open dashboards/editors pick up resets within ten seconds, or immediately on refresh/focus. Fresh logins always open the dashboard.

### Gemini mentor

Agentra offers four main choices: **Understand**, **Hint**, **Debug**, and **Language & Docs**. Debug groups **Find bug**, **Edge cases** and **Complexity** actions; the existing backend modes and isolated conversation histories are preserved. New conversations default to Understand. Configure the **ignored root `.env` locally**, never in frontend variables or chat:

```env
GEMINI_API_KEY=your-private-key-entered-locally
GEMINI_MODEL=gemini-3.5-flash-lite
AI_ENABLED=true
AI_CONCURRENCY=8
AI_QUEUE_LIMIT=150
AI_TIMEOUT_MS=30000
AI_INPUT_TOKENS=12000
AI_OUTPUT_TOKENS=300
```

Apply migrations with `pnpm --filter @arena/api prisma:deploy`, then run/restart `pnpm dev:api` and `pnpm dev:web`. No separate AI worker or new service is needed; `workers/ai-worker` remains an unused design placeholder. The official `@google/genai` SDK runs on the backend. The [selected model is stable](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite); its name is configurable. A missing/rejected key or exhausted quota produces an honest unavailable state.

**Admin → Participants & timers → AI assistance** controls the event allowance (initially 15), enable/disable and proctored mode. Proctored mode always disables AI; `AI_ENABLED=false` is a backend-wide kill switch. Each successful request costs one credit in every mode, shared across challenges. AI usage never changes scores. Clear chat, logout and timer resets do not restore allowance. Disabling AI cancels pending requests and refunds their credits.

`aiStore.send()` collects current Monaco text for code modes, including unsaved edits. Authenticated `POST /api/v1/ai/requests` validates mode/files, builds permitted context and atomically reserves a credit in PostgreSQL. `AIService.pump()` claims queued work outside request handlers. `GeminiProvider.generate()` counts input tokens, streams the SDK and permits at most two controlled documentation calls in Syntax. `safeAnswer()` checks the buffered response before browser delivery. The authenticated SSE endpoint sends queued/running/final states; unchecked token fragments are never displayed. Answers, history, context labels and provider token counts persist before delivery.

On temporary `*.trycloudflare.com` demo links, the frontend polls the existing authenticated AI job endpoint once per second instead of using SSE, which Cloudflare Quick Tunnels do not support. It follows the original request without spending another credit, supports cancellation and stops waiting after three minutes; refresh can recover the saved job. Other hosts retain SSE.

Email-protected demo links also require the tunnel's access cookie. API and SSE requests send same-origin cookies while retaining the application's Bearer authorization. If the email access session expires, reload the page and complete email verification; a tunnel access error does not clear the participant's app session. After a frontend rebuild, reload open demo tabs to load the updated client.

Syntax gets language/version and only its own history. Explain gets the public problem/examples. Debug gets current files and an owned public run when available. Hint gets the problem and optionally code. Optimize gets code/constraints and available public performance data; Review gets code/public requirements/examples. No AI query selects hidden cases or reference solutions. Syntax documentation search ranks a small server-owned Python/cppreference/MDN/Node catalogue, fetches only exact approved HTTPS URLs with redirects disabled, and cites successful retrievals. It never uses unrestricted internet search or a paid search service.

History is isolated by participant/event/mode/challenge; Syntax uses language/version instead of challenge. Refresh restores the selected mode and its latest 20 requests. Only eight completed exchanges (12,000 characters maximum) reach the provider. Source context is capped at 24,000 characters after full-workspace validation (50 files/1 MiB); public diagnostics are truncated. Context labels identify included/truncated files. Raw HTML, images and unverified external links are blocked. Only generic Syntax examples offer Copy; no mode has code-edit, execution or submission tools.

One request may be active per participant. Duplicate request IDs replay the same job. Provider failures, timeouts, Stop and interrupted/expired jobs refund the credit. Locally blocked prompts cost no credit; a provider-completed mentoring/refusal response counts once. Queue waits expire after two minutes; stale running leases expire after the timeout plus 15 seconds. Token counters remain separate from credits after refunds; missing upstream usage is marked unknown. Google cancellation may not stop upstream billing. Input/output filters improve prompt-injection resistance but cannot guarantee perfect prevention of solution leakage. Real capacity still depends on provider quota/latency; 150-participant load checks use mocked providers.

Build first, then run `node --test tests/integration/ai-mentor.test.mjs` for PostgreSQL/mocked-provider/Chrome checks. Live checks require `ARENA_GEMINI_LIVE=true` and `node --test tests/integration/gemini-live.test.mjs` (two requests by default). Tests use the dedicated local `arena_test` and remove only their temporary records. Never run paid live-provider load tests without explicit approval.

### Customize the editor layout

Open **Layout** in the workspace header to show or hide the problem, project files, AI and results panels. **Focus code** keeps the editor and files visible; **Reset layout** restores the default arrangement. Drag the dividers to resize panels, or focus a divider with Tab and use arrow keys (Shift moves farther). Double-click a divider to reset its size. On a phone, the file-list height is adjustable above the code. Preferences are saved in this browser and adapt to the available screen space. Layout changes preserve code; running samples or submitting reopens the results panel.

The compact editor toolbar shows Files, save status, Run and Submit. Use its settings icon for manual save, reset, compile-only and editor preferences. Participants cannot create additional files; organizers supply starter files through Admin. Rename/delete permissions remain challenge-specific. Existing saved files are retained, and Reset project can restore supplied starter files.

### PostgreSQL development setup (Windows)

Use the already installed local PostgreSQL service and create a dedicated database owner that cannot create roles or databases. In `psql -h 127.0.0.1 -U postgres -d postgres`, run these once:

```sql
CREATE ROLE arena_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password arena_app
CREATE DATABASE arena_dev OWNER arena_app;
CREATE DATABASE arena_test OWNER arena_app;
```

Set `DATABASE_URL` and `ARENA_TEST_DATABASE_URL` in the ignored root `.env` to the corresponding URLs shown in `.env.example`; URL-encode any reserved characters in the password. Then apply the versioned migration and add development fixtures:

```powershell
pnpm --filter @arena/api prisma:generate
pnpm --filter @arena/api prisma:deploy
pnpm --filter @arena/api db:seed
pnpm test:integration
```

The database integration test reads only the dedicated local `arena_test` URL, applies pending migrations, runs the additive seed twice, verifies uniqueness and persistence, and prints hot-query `EXPLAIN` plans. It skips with a reason if that URL is absent. It never resets or drops a database. The seed contains development-only registration IDs, three demo challenges, nine public samples and eighteen server-only hidden cases. It does not create passwords or official participant records, replace existing cases or restart the event timer.

Compose maps its Postgres container to host port `5433` to avoid the local Windows PostgreSQL service on `5432`. The local Linux Docker engine and isolated Redis/sandbox containers have been verified. Full Compose application deployment remains unverified.

## Verify everything
```bash
pnpm verify                       # typecheck + lint + unit/supertest + build
pnpm test:integration             # compiled API HTTP checks + PostgreSQL checks when arena_test is configured
pnpm build && pnpm test:e2e   # Playwright (see tests/e2e/README.md for browser path)
pnpm test:load                    # needs a running API; see docs/PERFORMANCE_REQUIREMENTS.md
```

## Layout
```
AGENTS.md                 rules for every agent
docs/                     architecture, contracts, registry, agent-tasks/, handoffs/
apps/web/                 React + Vite + Monaco   (src/editor, src/features, src/services, src/adapters)
apps/api/                 Express modular monolith (src/modules/*), prisma/
workers/                  ai-worker (planned), judge-worker (sample and official execution)
packages/shared/          types + zod schemas + queue payloads (@arena/shared)
packages/config/          tsconfig.base.json
infrastructure/           docker/, nginx/
tests/                    e2e (Playwright), integration (node:test), load
```

### Deviations from the requested structure (and why)
- `packages/types` omitted: types live in `packages/shared` to avoid two places for the same contract.
- `packages/config` holds only `tsconfig.base.json`; ESLint config is a single root `eslint.config.js` (flat config is simplest at repo root).
- Socket.IO dependency removed until a feature needs it.

## Configuration
See `.env.example`. The API validates env at boot and refuses insecure production settings (short secret, `AUTH_DEV_SEED=true`). Set `ARENA_API_ORIGIN` in the Vite server environment if the API uses a different origin.

## Sample and official execution setup

The API queues public samples in Redis. The separate worker requires a Linux Docker engine with cgroup v2, seccomp, memory and PID limits. Give Docker access only to the trusted worker. Use a dedicated execution host for the competition.

Build from the repository root and capture the immutable image ID. These commands work in PowerShell.

```powershell
docker build -f infrastructure/docker/sandbox.Dockerfile -t arena-sandbox:local .
$env:JUDGE_IMAGE = docker image inspect arena-sandbox:local --format '{{.Id}}'
$env:REDIS_URL = 'redis://127.0.0.1:6379'
pnpm build
pnpm dev:judge
```

Set the API's REDIS_URL in the ignored root .env to that same Redis instance. The worker reads the ignored root .env at startup and requires REDIS_URL and JUDGE_IMAGE. Set JUDGE_DATABASE_URL privately to the same local database as the API to enable official judging; leaving it unset enables samples only. Never pass database credentials or Docker access into sandbox containers. Each compile/test uses a fresh container with no network or host mounts, a read-only root, a non-root user, 1 CPU, 256 MiB RAM, 64 PIDs, a two-second program CPU limit, bounded file/output sizes and a 20-second wall limit. An independent watchdog removes the container if the worker dies.

C++ compiles once per execution job. The worker holds the bounded compiled binary in memory and supplies it to a fresh sandbox for each test, along with the workspace files. Artifacts never enter participant responses, PostgreSQL or Redis. Runtime stdout/stderr remain limited to 64 KiB. Rebuild the sandbox image, update the ignored .env's immutable JUDGE_IMAGE and restart the worker together when updating this code: startup requires sandbox protocol 2 and rejects older images. A local nine-case C++ check improved from 15.6 to 9.1 seconds of worker time; container startup and queue waiting still affect total latency.

JUDGE_CONCURRENCY defaults to two and accepts 1–4. Keep two on this 8 GB development laptop. Admission permits one outstanding sample run or official submission per participant and 150 reservations. Queued jobs expire after ten minutes. Reservations include a four-minute run budget after the ten-minute waiting budget. Completed results are retained for up to 15 minutes or 300 jobs. A missing worker or failed sandbox produces an unavailable error.

Live verification uses a disposable Redis instance on port 6381 and the dedicated arena_test database. Set ARENA_EXECUTION_TEST_REDIS_URL to that instance and JUDGE_IMAGE to the built image ID, then run the worker tests and node --test tests/integration/sample-execution.test.mjs.

## Execution reliability and load checks

Compose Redis now uses append-only persistence and a named volume, with its port bound to loopback. Start just Redis with `docker compose up -d redis`. After restoring a missing sandbox image or Docker startup failure, restart the judge worker. Redis connection interruptions recover automatically. A killed worker's active job becomes unavailable after its 30-second lock expires and the stalled checker runs.

Run `pnpm test:execution-load --recovery` after building. It creates temporary participants and multi-file C++, Python and JavaScript challenges in the dedicated local arena_test database, starts its own isolated Redis/API/worker, executes bursts of 10, 50 and 150 participants and a 60-second sustained request window, then checks interruption recovery and browser refresh. It removes its fixtures and test containers. Set JUDGE_IMAGE to the immutable sandbox image ID if using a different local image.

For a short run, use `pnpm test:execution-load --sizes=10 --sustain-seconds=0`. Set `--concurrency=2` to choose the worker limit. The script refuses unsafe initial CPU/RAM settings and pauses admissions if host available RAM drops below 256 MiB. JSON results are written under the ignored test-results directory, with queue waiting, processing and observed response p50/p95, throughput, per-job outcomes, host CPU/available RAM and sampled container CPU/RAM. Container samples can miss short peaks. Host CPU includes other laptop applications.

The local ARENA-006 run completed 10/10 and 50/50 jobs successfully. The 150-participant burst produced 149 successful jobs and one compile-stage wall timeout, with response p95 of 350 seconds. The 60-second sustained window produced 27 successful jobs, draining in 94 seconds. Keep concurrency two on this laptop. Diagnose the intermittent timeout and repeat on the intended event hardware before treating the 150-participant target as fully validated.

To isolate a runtime or compilation, use `pnpm test:execution-load --mode=compile --runtime=python --sizes=150 --sustain-seconds=0`. The default mode is sample and the default runtime selection is mixed. Timeout diagnostics record execution ID, phase, runtime, elapsed time and selected Docker container-state fields. Cleanup is issued alongside the state query.

## Official submissions and scores

In the editor, **Run samples** checks public tests only. Click **Submit** once to run official judging. The **Submission results** tab below Monaco shows queued/judging status, the awarded score, separate public/hidden pass counts and each hidden verdict without leaving the editor. Public test details can be expanded. You can keep editing while judging uses the accepted snapshot; refresh or reopen the challenge to restore its latest submission. Hidden inputs and outputs stay private. Full submission history remains available from the dashboard.

POST /api/v1/submissions stores an immutable file snapshot and queues identifiers only. The worker loads private tests directly from PostgreSQL. GET /api/v1/submissions and /submissions/:id are restricted to the owner. Public results include outputs; hidden results contain anonymized statuses only. The frontend polls pending results and restores history after refresh or login. Scores and leaderboard use the real API.

The best judged submission counts per challenge, with weighted test scores and no attempt or AI penalty. Ties use the server acceptance time of the last score improvement, then display name. See docs/SCORING_RULES.md. Demo challenges have three public and six hidden cases each. These are development fixtures; prepare reviewed private data for the actual competition.

With local services running, `pnpm demo:open` adds any missing hidden demo cases and marks the local `arena_dev` demo event live. Each participant then starts their own hour on first login. This command preserves existing personal timers, starter files, workspaces, submission history and scores; use Admin for explicit timer resets. Normal seeding also preserves timers.

To verify this live demo, run `$env:ARENA_DEMO_VERIFICATION='true'; node --test tests/integration/demo-judging.test.mjs` in PowerShell. It submits correct and incomplete multi-file solutions in Docker, checks scores and hidden-data protection, and removes only its own temporary verification account/results.

After building, opt into the local integration check (it owns a temporary Redis container and arena_test fixtures):

```powershell
$env:ARENA_JUDGE_INTEGRATION = 'true'
$env:ARENA_JUDGE_BROWSER = 'true' # also verify the production web build in installed Chrome
node --test --test-concurrency=1 tests/integration/official-submissions.test.mjs
```

It verifies authentication, timing, idempotency, weighted scoring, hidden-output protection, interruption/expiry recovery, three runtimes and browser refresh. It never resets a database. Stop local API/worker processes before prisma:generate on Windows if their loaded query-engine DLL prevents regeneration.
