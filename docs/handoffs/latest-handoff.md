# Handoff report — AGENT_DATABASE — 2026-12-10

**Status: implementation prepared; live PostgreSQL verification is pending local database setup. ARENA-002 is not complete yet.**

## 1. Summary

Added the initial Prisma migration, contract-compatible challenge fields, an additive development seed, and a guarded PostgreSQL integration test. Schema validation, generation, typecheck, lint, unit tests, build, HTTP integration and browser E2E checks pass. The migration has not been applied and the seed has not been run because no restricted database credentials or root `.env` are configured.

## 2. What was implemented

- Added `tags`, `requirements` and `instructions` to `Challenge` so the stored data covers the existing shared challenge contract. Added the `AIRequestLog` → `Challenge` relation and a `(challengeId, createdAt)` index to support event budget queries.
- Generated the initial PostgreSQL migration from an empty schema with Prisma 6.19.3. It includes the declared model constraints, indexes and foreign keys.
- Added a seed that uses the existing C++, Python and JavaScript multi-file fixtures, creates a scheduled 60-minute development event, a development-only admin ID, 150 development-only participant IDs, 12 starter files and 9 public sample tests. It creates no hidden tests, passwords, official participant records or scoring data. Stable IDs and additive writes make reruns safe for participant edits.
- Added a database integration test that only accepts localhost database `arena_test`, verifies `current_database()` before migration, applies pending migrations, runs the seed twice, checks persistence and uniqueness constraints, and emits `EXPLAIN` plans for the four documented hot queries. It skips with an explicit reason when the test URL is absent.
- Changed the Compose Postgres host mapping to `127.0.0.1:5433` to avoid the existing Windows PostgreSQL listener on `5432`.
- Updated setup and state documentation. Archived the ARENA-001 handoff before updating `latest-handoff.md`.

## 3. Files created

- `apps/api/prisma/migrations/20261210000000_init/migration.sql`
- `apps/api/prisma/migrations/migration_lock.toml`
- `apps/api/prisma/seed.ts`
- `apps/api/tsconfig.prisma.json`
- `tests/integration/database-persistence.test.mjs`
- `docs/handoffs/2026-12-10-arena-001-foundation-audit.md` (preserved prior handoff)
- `docs/handoffs/2026-12-10-agent-database.md`

## 4. Files modified

- `.env.example` — safe placeholders for distinct `arena_dev` and `arena_test` URLs.
- `apps/api/package.json` — Prisma env-loading scripts, deploy/seed commands, seed registration and seed-script typecheck.
- `apps/api/prisma/schema.prisma` — challenge contract fields and AI request relation/index.
- `docker-compose.yml` — local-only Postgres host port `5433`.
- `README.md`, `docs/DATABASE_SCHEMA.md`, `docs/PROJECT_STATE.md`, `docs/CURRENT_TASK.md`, `docs/AGENT_REGISTRY.md` — setup, schema, status and handoff state.
- `docs/handoffs/latest-handoff.md` — points to this task’s current report; the prior ARENA-001 report is retained in the dated archive above.

ARENA-001 changes remain present and uncommitted on `feature/foundation-audit`. No commit, push, merge, reset or stash was performed. No user-provided credential was added. The temporary `.env` copy used for Prisma validation/generation was removed; Compose retains its pre-existing development-only `arena:arena` default, documented below.

## 5. Interfaces exposed

- Root `.env`: `DATABASE_URL` for `arena_dev`; `ARENA_TEST_DATABASE_URL` for separate local database `arena_test`.
- API commands: `pnpm --filter @arena/api prisma:deploy`, `pnpm --filter @arena/api db:seed`.
- `pnpm test:integration` automatically runs the DB suite when its dedicated URL is configured; it never resets or drops a database.
- No HTTP endpoints or shared contracts changed.

## 6. Dependencies introduced

None.

## 7. Tests executed

| Command | Result |
|---|---|
| `pnpm verify` | Passed: typecheck, lint, 86 unit tests (4 shared, 29 API, 53 web), and production build. |
| `pnpm test:integration` | Passed: 2 compiled API HTTP tests; DB test skipped because `ARENA_TEST_DATABASE_URL` was absent. |
| `node --test tests/integration/*.test.mjs` | Passed after the final test edits: 2 HTTP tests passed; 1 database test skipped for the same missing URL. |
| `$env:PW_CHROMIUM_PATH='C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'; pnpm test:e2e` | Passed: 10 Playwright tests using installed Chrome. |
| `pnpm --filter @arena/api prisma:validate` | Passed with a nonconnecting placeholder URL from `.env.example`; no database connection. |
| `pnpm --filter @arena/api prisma:generate` | Passed; Prisma Client 6.19.3 generated. |
| `pnpm --filter @arena/api exec prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script --output prisma/migrations/20261210000000_init/migration.sql` | Passed; generated the versioned SQL migration offline. |
| `pnpm --filter @arena/api typecheck` | Passed, including `prisma/seed.ts`. |
| PostgreSQL `pg_isready -h 127.0.0.1 -p 5432` | Passed: server accepts connections. No login or SQL query was attempted. |
| `Test-NetConnection -ComputerName 127.0.0.1 -Port 6379 -InformationLevel Quiet` | `False`; Redis is unavailable. |
| `docker version` | Unavailable: Docker CLI is not installed. Compose healthcheck and containers were not run. |
| `git diff --check` | Passed with only Git’s existing LF/CRLF normalization warnings. |

Environment: Node `v22.20.0`, pnpm `9.15.9` (matches `packageManager`). No system software or dependencies were installed.

## 8. Known limitations and risks

- No root `.env`, `DATABASE_URL`, or `ARENA_TEST_DATABASE_URL` is configured. The running PostgreSQL listener does not establish credentials. Therefore migration application, seed execution, database constraints/persistence, and live `EXPLAIN` output remain unverified.
- A credential-like value was found in the tracked `.env.example` during final review and replaced with nonfunctional URL placeholders. If that value was a live password, rotate it.
- Docker and Redis are unavailable. Compose is unverified; its current API profile still uses the development-only `arena:arena` PostgreSQL superuser. Do not use that profile beyond an isolated workstation until it is changed to a restricted role.
- Prisma 6.19.3 warns that `package.json#prisma.seed` is deprecated for Prisma 7. Move the seed declaration to `prisma.config.ts` when upgrading Prisma.
- AI budget reservation is documented as a participant-row lock plus event-scoped request count and insert; no AI endpoint or worker was implemented.
- The seed imports the existing web mock fixtures as required by ARENA-002. It writes only public sample tests.

## 9. Remaining tasks

- **AGENT_DATABASE / local environment owner:** Create the restricted `arena_app` role and dedicated `arena_dev` / `arena_test` databases, fill ignored root `.env`, then run `prisma:deploy`, `db:seed` twice and `pnpm test:integration`. No credentials should be sent in chat.
- **AGENT_DATABASE:** Record actual persistence assertions and `EXPLAIN` plans, rerun `pnpm verify`, then mark the registry row done and update this handoff.
- **AGENT_INTEGRATION:** Restrict the Compose API database role before shared use; verify Compose when Docker is available.
- Later tasks remain unchanged: Redis/queue integration, backend modules, judge sandbox and scoring decisions, AI provider/policy, and frontend HTTP adapters.

## 10. Integration instructions

Follow the Windows PostgreSQL steps in `README.md`: copy `.env.example` to root `.env`, create the non-superuser `arena_app` login and dedicated databases, then set URL-encoded passwords in the two local URLs. Run:

```powershell
pnpm --filter @arena/api prisma:deploy
pnpm --filter @arena/api db:seed
pnpm test:integration
```

The integration runner refuses non-local hosts and database names other than `arena_test`; it checks the connected database name before applying migrations. It uses `migrate deploy` and never resets or drops databases.

## 11. Contract change requests

None. No shared contract was edited; the database now stores the existing `Challenge` fields.

## 12. Decisions needing human approval

No architecture or scoring decision is requested. The remaining required user action is local database provisioning and `.env` configuration; keep its credentials local and reply when it is ready.
