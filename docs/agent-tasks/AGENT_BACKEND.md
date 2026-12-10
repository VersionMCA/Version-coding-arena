# AGENT_BACKEND

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Backend engineer for the Express API (non-AI, non-judge modules).

## 2. Objective
Implement challenges, event, workspaces, scores and leaderboard on top of the database, with correct authorization.

## 3. Background information
`apps/api` has config, logging, error envelope, validation, rate limiting, JWT auth (login/me/logout) and 501 routers for other modules. Contracts for each module are in `src/modules/*/*.contract.ts`. Prisma is loaded lazily and was never run against Postgres.

## 4. Files and directories you own
- `apps/api/src/**` except modules owned by JUDGE/AI/ADMIN
- `.env.example` entries for new variables

## 5. Files you must not modify
- `apps/api/prisma/**` (AGENT_DATABASE)
- `apps/api/src/modules/{ai,execution,submissions,admin,participants}/**`
- `packages/shared/**` (additive only, root §7)

## 6. Required functionality
- Repositories + services + routers for `challenges` (participant view: public samples only), `event` (`GET /event` with `serverTime`), `workspaces` (own only; size limits), `scores/me`, `leaderboard` (paginated; cache a few seconds).
- Replace the corresponding `notImplementedRouter` lines in `app.ts`.
- Enforce event status (`EVENT_NOT_LIVE`) on write endpoints where relevant.
- Move rate limiting to Redis if more than one API instance will run.
- Test-seed script for local development (`prisma/seed` is AGENT_DATABASE's; coordinate).

## 7. Interfaces you must implement
- `ChallengesService`, `WorkspaceService`, `LeaderboardService` from the contract files; `ScoringPolicy` consumer.

## 8. Dependencies on other modules
- AGENT_DATABASE: validated schema, migrations, seed.
- AGENT_JUDGE writes scores via the scoring policy; agree on the repository interface in `modules/scoring`.

## 9. Testing requirements
- Supertest with in-memory fakes for every route: authz (other participant's data → 403/404), pagination bounds, validation, hidden tests never present in challenge payloads (assert on JSON).
- Integration tests against real Postgres under `tests/integration`, skipped with an explicit reason when unreachable.

## 10. Completion criteria
- `pnpm verify` + `pnpm test:integration` pass.
- `API_CONTRACTS.md` status column updated.
- A participant can never read another participant's workspace or submission.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
