# apps/api — Backend module guide
Read the root `AGENTS.md` first. Task: `docs/agent-tasks/AGENT_BACKEND.md`. Docs: `SYSTEM_ARCHITECTURE.md`, `API_CONTRACTS.md`, `DATABASE_SCHEMA.md`.

## Responsibilities
Express API (modular monolith): auth, participants, challenges, workspaces, AI facade, execution facade, submissions, scoring, leaderboard, admin. Enqueues work for workers; never does it inline.

## Allowed / restricted
- Allowed: `apps/api/src/**` per ownership table in root §6.
- Restricted: `apps/api/prisma/**` (AGENT_DATABASE), `packages/shared` (root §7), `apps/web`, `workers/**`.

## Module layout
`src/modules/<name>/` holds `<name>.contract.ts` (service interface, already written for unimplemented modules), router, service, repository. `app.ts` mounts routers; unimplemented modules use `notImplementedRouter(...)`. Replace that single line when you implement a module.
Layers: router (HTTP, validation) → service (rules) → repository (DB). Routers never touch Prisma. Services take dependencies through constructors so tests can pass fakes.

## Conventions
- zod schemas come from `@arena/shared`; add new ones there (additive rule, root §7).
- `asyncHandler` + `sendOk` + `AppError` for all handlers. Use `req.auth` (set by `requireAuth`) for identity; never trust a participant id from the body.
- Prisma is loaded lazily (`infra/db.ts`) and repositories depend on narrow structural interfaces, so `pnpm typecheck` and tests work without `prisma generate`. Keep that property.
- Config only via `src/config/env.ts` (zod). Add new variables there AND to `.env.example`.
- Rate limits: in-memory today (`middleware/rateLimit.ts`); switch to Redis before running more than one API instance.

## Testing
Supertest against `createApp()` with in-memory fakes (see `app.test.ts`). Anything needing Postgres/Redis gets an integration test under `tests/integration` that is skipped (with a stated reason) when the service is unreachable. `pnpm test:integration` exercises the compiled process.

## Integration requirements
Update `docs/API_CONTRACTS.md` endpoint table (status column) and your `AGENT_REGISTRY.md` row. Web adapters are written by AGENT_FRONTEND from that table, so it must be accurate.
