# AGENTS.md — Version Coding Arena

This is a solo-developed college competition platform, not an enterprise SaaS product. Follow the latest user instructions first. They override older agent task files, registries, handoff templates and workflow requirements when they conflict. Read this file and any directly relevant local instructions; consult other documentation only when it helps the current task.

## Current development rules

- Prefer the simplest working implementation. Reuse existing code and prioritize functional, secure and reliable application behavior over process overhead.
- Keep the existing React SPA, Express modular monolith, PostgreSQL and Prisma architecture. Do not rewrite it to simplify. Use Redis and workers where they solve real queueing or isolated-execution needs; start with one AI provider.
- Avoid speculative features and dependencies. Make routine technical choices independently. Ask before destructive operations, significant architecture changes, security-sensitive decisions or major changes to competition requirements.
- Continue on the current branch and preserve uncommitted changes. Do not require a clean tree or create branches, commits, pull requests or routine rebases. Never push, merge, reset, stash or discard changes without explicit approval.
- Keep `docs/PROJECT_STATE.md` as the concise progress record. Update `README.md` when setup or usage changes. Preserve useful documentation; do not routinely update registries, handoffs, architecture documents or separate task documents.
- Run tests relevant to the change. Use broader verification for shared contracts, infrastructure, critical functionality or major milestones. Never claim checks that did not run.
- At task end, report only: what was implemented, important files changed, test results, remaining blockers and recommended next task.

## 1. Project overview
AI-assisted coding competition for ~150 concurrent participants. Participants log in with a registration ID, open challenges in a browser IDE (Monaco), ask an AI assistant for help, run sample tests, submit for hidden-test judging, and watch a leaderboard. Organizers use an admin dashboard.

**Current state:** the web app and editor work against mock services. The API has health and authentication foundations; most other modules remain unimplemented. Prisma validation, client generation, an initial migration and a development seed exist; live PostgreSQL migration/seed verification is pending local database setup. Docker and Redis are unavailable in the current environment.

## 2. Architecture (one paragraph)
React SPA with a modular monolith API (Express), PostgreSQL via Prisma, and shared contracts in `packages/shared`. Keep AI and judge work out of request handlers; use background workers/queues when those features are implemented. The API never executes participant code. See `docs/SYSTEM_ARCHITECTURE.md` when architectural context is needed.

## 3. Stack
React 18, Vite, TypeScript (strict), Tailwind 3, Monaco 0.52, React Router 6, Zustand 5 · Node 22, Express 4, zod, pino, jsonwebtoken · PostgreSQL, Prisma, Redis, BullMQ · Docker Compose, Nginx · Vitest, React Testing Library, Supertest, Playwright. Add a library only when it solves a practical need.

## 4. Commands
```bash
pnpm install
pnpm build:shared        # REQUIRED after any change in packages/shared (API consumes dist/)
pnpm dev:web             # http://localhost:5173  (mock services, no backend needed)
pnpm dev:api             # http://localhost:4000  (copy .env.example to .env first)
pnpm typecheck && pnpm lint && pnpm test && pnpm build   # pnpm verify; use broadly for milestones/cross-cutting changes
pnpm test:e2e            # needs a web build; see tests/e2e/README.md
pnpm test:integration    # builds and runs HTTP checks; PostgreSQL checks run when arena_test is configured
```

## 5. Conventions
- TypeScript `strict`. No `any` (lint-enforced). Prefer `unknown` + narrowing. No `@ts-ignore`; `@ts-expect-error` only with a reason comment.
- Never disable a lint rule to get green. If a rule is wrong, change the rule in `eslint.config.js` and explain why in code or `docs/PROJECT_STATE.md`.
- Files: `camelCase.ts`, React components `PascalCase.tsx`, tests `*.test.ts(x)` beside the code. Types/interfaces `PascalCase`, constants `UPPER_SNAKE`.
- One responsibility per file. No file over ~400 lines without a reason.
- No business logic in React components: put it in stores/services/pure functions and test it there.
- Keep frontend mock data in `apps/web/src/adapters/mock/`; database development seeds may reuse those fixtures instead of copying them.
- Comments explain WHY, not what. Track important unresolved work in `docs/PROJECT_STATE.md`.

## 6. Working in the repository

This is a solo project; there are no agent ownership boundaries or required handoffs. Make focused changes in the relevant application files and preserve unrelated existing work.

## 7. Shared contracts (`packages/shared`)
- Single source of truth for cross-module types and request schemas. Never redeclare a shared type locally.
- Make contract changes only after inspecting their consumers. Update contract documentation only when it is needed to keep the interface understandable to the next implementation.
- Review breaking changes for impact and ask before major or security-sensitive changes.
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
- Make schema changes through `apps/api/prisma/schema.prisma` and a versioned migration. Check affected consumers and preserve existing data.
- Index every column used in a `where`/`orderBy` on a hot path. Paginate. No `SELECT *` into participant responses.
- Never return `TestCase` rows where `isPublic = false` to a participant, in any query, for any reason.

## 10. Error handling and logging
- Frontend: services throw `ServiceError`; UI shows `error.message` with a retry or next step. Every async view has loading, error and empty states.
- Backend: structured pino logs, one object per event, include `requestId`. Never log tokens, source code, AI prompts or the participant list.

## 11. Security (non-negotiable)
Never execute participant code in the API process · never expose hidden tests · never expose AI provider keys to the browser · validate all input · bound request sizes and queue depth · enforce participant boundaries on every read/write · sandbox execution with CPU/memory/time/PID limits and no network.

## 12. Performance
Targets to validate when load testing is practical: API p95 < 300 ms at ~150 concurrent users; debounced autosave; lazy-loaded Monaco; pagination; bounded queues; no broad Socket.IO broadcasts. Never claim performance targets without measurements.

## 13. Testing
Test new behavior at the cheapest level that proves it (unit → component → API → Playwright). A feature is not done because it compiles. Mock adapters must be labeled mock and must not fabricate judge/AI results.

## 14. Git workflow
Stay on the current branch and preserve the working tree. Do not create routine branches or commits. Never commit `.env`, secrets or `node_modules`; do not push, merge, reset, stash or discard without explicit approval.

## 15. Definition of done
Finish the requested task, preserve unrelated work, run relevant checks, and report implementation, changed files, results, blockers and the next task. Keep ongoing progress in `docs/PROJECT_STATE.md`; update setup instructions in `README.md` when they change.
