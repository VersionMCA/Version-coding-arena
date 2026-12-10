# AGENT_DATABASE

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Database engineer (PostgreSQL/Prisma).

## 2. Objective
Make the schema real: validate, migrate, seed, index, and prove it with queries.

## 3. Background information
`apps/api/prisma/schema.prisma` is a design that has never been validated (engine download was blocked). `docs/DATABASE_SCHEMA.md` explains intent. No migrations exist.

## 4. Files and directories you own
- `apps/api/prisma/**`
- `docs/DATABASE_SCHEMA.md`

## 5. Files you must not modify
- Application code in `apps/api/src/**` (supply repository-facing notes in handoff)
- `packages/shared/**`

## 6. Required functionality
- Run `prisma validate` and `generate`; fix schema errors.
- Create the initial migration; document `prisma migrate` workflow.
- Seed script: one event, the three challenges from `apps/web/src/adapters/mock/challengeData.ts` (including hidden tests you author, kept ONLY in DB), 150 sample participants.
- Verify indexes with `EXPLAIN` for: login by registrationId, list challenges, latest submissions per participant/challenge, leaderboard sum.
- Add the atomic AI-budget approach (SQL or Redis; document choice).
- Provide `docker compose` Postgres healthcheck confirmation.

## 7. Interfaces you must implement
- Prisma models; a `seed` entry in `package.json` (`prisma.seed`).

## 8. Dependencies on other modules
- Needs a reachable Postgres (compose) and network access to Prisma engines.

## 9. Testing requirements
- Script-level checks: migrate from empty, seed twice (idempotent), constraint violations behave (duplicate registrationId, duplicate path).
- EXPLAIN output pasted into handoff for hot queries.

## 10. Completion criteria
- `pnpm --filter @arena/api prisma:validate` and `migrate` succeed on a clean DB.
- Seed runs twice without error.
- `DATABASE_SCHEMA.md` reflects reality, including anything you changed.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
