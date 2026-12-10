# Handoff report — FOUNDATION — 2026-12-09

## 1. Summary
Built the monorepo, contracts, a working Monaco-based participant UI on mock services, and a tested API skeleton, plus the multi-agent documentation system. Judge, AI, workers and most API modules are intentionally absent. Prisma/Docker were written but could not be run in the build environment.

## 2. What was implemented
See `README.md` "What works today" and `docs/AGENT_REGISTRY.md` "Implementation status".

## 3–4. Files
All files are new (greenfield repository). Nothing existed to modify.

## 5. Interfaces exposed
Service interfaces `apps/web/src/services/types.ts`; HTTP endpoints in `docs/API_CONTRACTS.md` (✔ rows); shared contracts `packages/shared/src`; queue names/payloads `packages/shared/src/queues.ts`.

## 6. Dependencies introduced
zod (shared validation, one schema source for web+API), zustand (editor/AI/run stores), monaco-editor 0.52.2, pino/pino-http, jsonwebtoken, helmet, cors, express 4, ioredis, bullmq (adapter), prisma/@prisma/client, tailwindcss 3. Playwright for e2e.

## 7. Tests executed (final run, see bottom of this file for the exact output summary)
| Command | Result |
|---|---|
| `pnpm verify` (typecheck, lint, tests, build; from clean state) | exit 0 |
| shared unit tests | 4 passed |
| API unit/supertest | 29 passed (3 files) |
| web unit/component | 53 passed (7 files) |
| `pnpm test:integration` (compiled API over HTTP) | 2 passed |
| `pnpm test:e2e` (Playwright, real Chromium, production build) | 10 passed |
| `node tests/load/http-load.mjs … 150 20` | /health p95 274 ms, 0 errors (see PERFORMANCE_REQUIREMENTS.md) |
| `prisma validate` / `generate` | **FAILED: engine download blocked (ENOTFOUND binaries.prisma.sh)** |
| docker compose / Dockerfiles / nginx | **not run (no Docker daemon)** |

Fixture samples were additionally verified by compiling/running reference solutions (g++, python3, node); this caught and fixed a C++ sample that did not trigger the overflow bug it was meant to.

## 8. Known limitations
- Prisma schema unvalidated; Docker/Compose/Nginx never run; BullMQ and Prisma adapters never run against real services.
- Web is not wired to the API; session, workspace and AI history are browser-side only.
- Rate limiter is in-process memory.
- JWT is stateless (no revoke); `/me` re-checks the participant record.
- C++/Python have no IntelliSense (Monaco limitation); undo history is lost on reset/patch.
- Playwright needs a matching Chromium (`PW_CHROMIUM_PATH` escape hatch documented).
- Performance numbers cover the HTTP skeleton only.

## 9. Remaining tasks
Per agent in `docs/agent-tasks/*`. Start with AGENT_DATABASE, then AGENT_FRONTEND (auth adapter) and AGENT_BACKEND.

## 10. Integration instructions
`README.md` quick start. Add HTTP adapters under `apps/web/src/adapters/http` and swap in `services/registry.ts`. Replace `notImplementedRouter` lines in `apps/api/src/app.ts` as modules land.

## 11. Contract change requests
None.

## 12. Decisions needing human approval
D1–D8 in `docs/AGENT_REGISTRY.md`.
