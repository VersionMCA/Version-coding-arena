# System architecture

```
Browser (React SPA, Monaco)
   │ HTTPS  /api/v1/*
   ▼
Nginx ──► API (Express, modular monolith) ──► PostgreSQL (Prisma)
              │  enqueue                       ▲
              ▼                                │ results
           Redis (BullMQ) ──► ai-worker ──► AI provider
                          └─► judge-worker ──► sandbox (isolated containers)
```

## Decisions
- **Modular monolith** for the API: one deployable, strict module boundaries (`src/modules/*`), each with a contract file. Splitting later is possible because modules talk through interfaces.
- **Workers are separate processes**, never threads in the API: AI latency and untrusted code must not share a process or event loop with request handling.
- **Queues are bounded** (`QUEUE_LIMITS`, `BoundedJobQueue`): overload becomes a fast, explicit "try again" instead of unbounded latency.
- **Shared contracts** (`packages/shared`): types + zod schemas used by web, API and workers.
- **Frontend talks only to service interfaces** with swappable adapters (mock → HTTP).
- **Workspace persistence**: the browser (localStorage) is the primary copy today; a server backup (`WorkspaceService`) is a contract only. See decisions needed.
- **Auth**: stateless HS256 JWT (12 h default), pinned algorithm, re-checks the participant record on `/me`. No server-side revocation list yet.

## Component status
| Component | Status |
|---|---|
| Web SPA | Working on mock services |
| API: health, auth, validation, errors, rate limit | Working, tested |
| API: other modules | Contract + `501` router |
| Prisma schema | Validated and Prisma Client generated locally; migrations and live Postgres integration remain unverified |
| BullMQ adapter | Written, **not tested** against Redis |
| ai-worker, judge-worker | Not implemented (README contract only) |
| Socket.IO | Not implemented (dependency removed; reintroduce with the first feature that needs it) |
| Docker/Compose/Nginx | Written, **not run** (no Docker daemon in build env) |

## Request lifecycle (API)
requestId → pino-http → helmet → cors → json(2 MB) → router → `validate()` → handler → `sendOk` | `AppError` → `errorHandler` (envelope; unexpected errors become generic 500 with logged detail).

## Planned flows
**Run samples:** web → `POST /executions` (auth, validate, bounded enqueue) → `{executionId}` → judge-worker runs public tests in sandbox → result stored → web polls `GET /executions/:id` (Socket.IO push later).
**Submit:** same, plus hidden tests; scoring policy computes score; `ChallengeScore` and leaderboard updated.
**AI:** web → `POST /ai/requests` → budget check/decrement → enqueue → ai-worker calls provider → result.
