# Current task — ARENA-002: Database Infrastructure and Persistence Foundation

**Status:** Implementation in progress; live PostgreSQL verification is waiting for the ignored root `.env` to contain a restricted `arena_dev` URL and a separate local `arena_test` URL.

## Completed in this task so far

- Added contract-compatible challenge metadata fields and an AI request to challenge relation in Prisma.
- Generated the initial migration, added the fixture-backed additive seed, and created a DB integration test guarded to localhost database `arena_test`.
- Updated Windows setup and database documentation. ARENA-001 handoff is archived at [`2026-12-10-arena-001-foundation-audit.md`](handoffs/2026-12-10-arena-001-foundation-audit.md).
- `pnpm verify` passes; the database integration case skips explicitly until `ARENA_TEST_DATABASE_URL` is configured. `pnpm test:e2e` passed all 10 tests using installed Chrome.

## Remaining work

- Configure restricted local PostgreSQL credentials in ignored root `.env` without sharing them in chat.
- Apply the migration to dedicated `arena_dev`; run the seed twice and inspect resulting records.
- Run `pnpm test:integration` with `ARENA_TEST_DATABASE_URL`; record migration, persistence, constraint and EXPLAIN results.
- After live DB verification, rerun full typecheck, lint, test, build and integration checks and update the final handoff.
- Complete the dated handoff and update the registry row when the live verification is finished.
