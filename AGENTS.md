# AGENTS.md — Version Coding Arena (read this first, every time)

You are one of several AI coding agents (Claude, ChatGPT, Gemini, others) building this platform. You do NOT share memory with the others. This repository and its documents are the only shared context. Read in this order, then stop reading and start working:

1. This file.
2. The `AGENTS.md` inside the directory you will touch (`apps/web`, `apps/api`, `workers`, `packages/shared`).
3. Your task document in `docs/agent-tasks/` (find yours in `docs/AGENT_REGISTRY.md`).
4. Only the architecture docs your task links to.

## 1. Project overview
AI-assisted coding competition for ~150 concurrent participants. Participants log in with a registration ID, open challenges in a browser IDE (Monaco), ask an AI assistant for help, run sample tests, submit for hidden-test judging, and watch a leaderboard. Organizers use an admin dashboard.

**Current state (honest summary; details in `docs/AGENT_REGISTRY.md`):** the web app and editor work end to end against mock services. The API has health, auth, validation, errors and rate limiting; every other API module answers `501 NOT_IMPLEMENTED`. The judge, AI service, workers, challenge/submission/score/leaderboard/admin APIs do not exist. The Prisma schema and Docker files are written but unverified.

## 2. Architecture (one paragraph)
Modular monolith API (Express) + two independent worker processes (AI, judge) communicating through BullMQ/Redis queues + React SPA. PostgreSQL via Prisma. Shared TypeScript contracts in `packages/shared`. The API never runs participant code and never calls an AI provider inline. See `docs/SYSTEM_ARCHITECTURE.md`.

## 3. Stack
React 18, Vite, TypeScript (strict), Tailwind 3, Monaco 0.52, React Router 6, Zustand 5 · Node 22, Express 4, zod, pino, jsonwebtoken · PostgreSQL, Prisma, Redis, BullMQ · Docker Compose, Nginx · Vitest, React Testing Library, Supertest, Playwright. Do not add libraries without writing the reason in your handoff report.

## 4. Commands
```bash
pnpm install
pnpm build:shared        # REQUIRED after any change in packages/shared (API consumes dist/)
pnpm dev:web             # http://localhost:5173  (mock services, no backend needed)
pnpm dev:api             # http://localhost:4000  (copy .env.example to .env first)
pnpm typecheck && pnpm lint && pnpm test && pnpm build   # == pnpm verify
pnpm test:e2e            # needs a web build; see tests/e2e/README.md
pnpm test:integration    # builds, then runs HTTP tests against the compiled API
```

## 5. Conventions
- TypeScript `strict`. No `any` (lint-enforced). Prefer `unknown` + narrowing. No `@ts-ignore`; `@ts-expect-error` only with a reason comment.
- Never disable a lint rule to get green. If a rule is wrong, change the rule in `eslint.config.js` and explain it in the handoff.
- Files: `camelCase.ts`, React components `PascalCase.tsx`, tests `*.test.ts(x)` beside the code. Types/interfaces `PascalCase`, constants `UPPER_SNAKE`.
- One responsibility per file. No file over ~400 lines without a reason.
- No business logic in React components: put it in stores/services/pure functions and test it there.
- No hardcoded sample data outside `apps/web/src/adapters/mock/`.
- Comments explain WHY, not what. No unexplained TODOs: a TODO must name the owner doc (`TODO(AGENT_JUDGE): …`) or become an entry in your handoff "Remaining tasks".

## 6. Directory ownership
| Path | Owner agent | Others may |
|---|---|---|
| `apps/web/**` | AGENT_FRONTEND | read |
| `apps/api/src/**` (except below) | AGENT_BACKEND | read |
| `apps/api/prisma/**` | AGENT_DATABASE | read; propose changes in handoff |
| `apps/api/src/modules/ai/**` | AGENT_AI | — |
| `apps/api/src/modules/{execution,submissions}/**`, `workers/judge-worker/**` | AGENT_JUDGE | — |
| `workers/ai-worker/**` | AGENT_AI | — |
| `apps/web/src/features/admin/**`, `apps/api/src/modules/{admin,participants}/**` | AGENT_ADMIN | — |
| `tests/**` | AGENT_TESTING | add tests for your own module |
| `packages/shared/**`, root configs, `docs/**` (non-task) | AGENT_INTEGRATION | request changes (§7) |

Editing outside your ownership is allowed only for the one-line wiring changes your task document lists explicitly (for example replacing a `notImplementedRouter` line in `apps/api/src/app.ts`).

## 7. Shared contracts (`packages/shared`)
- Single source of truth for cross-module types and request schemas. Never redeclare a shared type locally.
- Additive changes (new optional field, new type) are allowed to any agent: update `docs/API_CONTRACTS.md` (changelog table) in the same change.
- Breaking changes (rename, remove, tighten, change meaning) need AGENT_INTEGRATION. Write a "Contract change request" in your handoff instead of editing.
- Run `pnpm build:shared` and `pnpm typecheck` after any change here.
- Hidden test data has no shared type on purpose. Do not create one that is reachable from browser code.

## 8. API rules
- Prefix `/api/v1`. Success: `{ ok: true, data }`. Failure: `{ ok: false, error: { code, message, details?, requestId } }`. Codes live in `ErrorCode`.
- Validate every body/query/params with a zod schema from `@arena/shared` via the `validate()` middleware.
- Throw `AppError` for expected failures; anything else becomes a generic 500 (never leak internals).
- List endpoints paginate (`PaginationQuery`, max 100).
- Every non-public route sits behind `requireAuth`; admin routes also `requireRole('admin')`. Enforce ownership (participant may read only their own submissions/workspaces).
- No synchronous AI or judge work inside a request handler: enqueue and return a handle.

## 9. Database rules
- Schema changes only through `apps/api/prisma/schema.prisma` + a migration, by AGENT_DATABASE (or a request in your handoff).
- Index every column used in a `where`/`orderBy` on a hot path. Paginate. No `SELECT *` into participant responses.
- Never return `TestCase` rows where `isPublic = false` to a participant, in any query, for any reason.

## 10. Error handling and logging
- Frontend: services throw `ServiceError`; UI shows `error.message` with a retry or next step. Every async view has loading, error and empty states.
- Backend: structured pino logs, one object per event, include `requestId`. Never log tokens, source code, AI prompts or the participant list.

## 11. Security (non-negotiable)
Never execute participant code in the API process · never expose hidden tests · never expose AI provider keys to the browser · validate all input · bound request sizes and queue depth · enforce participant boundaries on every read/write · sandbox execution with CPU/memory/time/PID limits and no network.

## 12. Performance
Targets (to be validated by load tests, never claimed otherwise): API p95 < 300 ms at ~150 concurrent users; autosave debounced (never per keystroke); lazy-load Monaco; paginate; bounded queues; avoid broad Socket.IO broadcasts. Record real measurements in `docs/PERFORMANCE_REQUIREMENTS.md`.

## 13. Testing
Every behavior you add has a test at the cheapest level that proves it (unit → component → API/supertest → Playwright). A feature is not "done" because it compiles. Never mark something working that you did not run. Mock adapters must be labeled mock in the UI and must not fabricate judge/AI results.

## 14. Git workflow
Branch `agent/<agent-name>/<short-topic>`. Small commits, imperative messages (`Add bounded submission queue`). Rebase on main before handoff. Never force-push shared branches. Never commit `.env`, secrets or `node_modules`.

## 15. Definition of done
- [ ] `pnpm verify` passes (typecheck, lint, unit/integration tests, build).
- [ ] New behavior has tests; e2e updated if a user-visible flow changed.
- [ ] No files edited outside ownership except the listed wiring lines.
- [ ] Docs updated: `API_CONTRACTS.md` for contract changes, your module doc, and your row in `AGENT_REGISTRY.md`.
- [ ] Handoff report written using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, with exact commands and results, known limitations and remaining tasks.
- [ ] Nothing described as working that was not executed.
