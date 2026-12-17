# Agent registry

Update your own row when you start and finish. Status values: `not started` · `in progress` · `done (verified)` · `blocked`. "Verified" means tests were run and results are in your handoff.

## Agents
| Agent | Task document | Responsibility | Status | Depends on | Handoff |
|---|---|---|---|---|---|
| ARENA-001 (audit) | user-assigned; no task file existed | Repository audit and foundation stabilization | **done (verified)** | FOUNDATION | `docs/handoffs/2026-12-10-arena-001-foundation-audit.md` |
| FOUNDATION (this build) | — | Monorepo, docs, contracts, web app + editor, API skeleton | **done (verified)** except items under "Unverified" | — | `docs/handoffs/2026-12-09-foundation.md` |
| AGENT_DATABASE | `agent-tasks/AGENT_DATABASE.md` | Validate/migrate/seed Prisma schema | **in progress** | Dedicated local Postgres URLs | `docs/handoffs/2026-12-10-agent-database.md` |
| AGENT_BACKEND | `agent-tasks/AGENT_BACKEND.md` | Challenges, event, workspaces, scores, leaderboard APIs | not started | DATABASE | — |
| AGENT_JUDGE | `agent-tasks/AGENT_JUDGE.md` | Sandbox execution, submissions, scoring | not started | DATABASE, decisions D1, D3 | — |
| AGENT_AI | `agent-tasks/AGENT_AI.md` | AI gateway, worker, provider | not started | DATABASE, decision D2 | — |
| AGENT_FRONTEND | `agent-tasks/AGENT_FRONTEND.md` | HTTP adapters, UI extension | not started | BACKEND/JUDGE/AI endpoints (can start with auth) | — |
| AGENT_ADMIN | `agent-tasks/AGENT_ADMIN.md` | Organizer tools | not started | BACKEND, DATABASE | — |
| AGENT_TESTING | `agent-tasks/AGENT_TESTING.md` | CI, load, drills, security tests | not started | modules landing | — |
| AGENT_INTEGRATION | `agent-tasks/AGENT_INTEGRATION.md` | Contracts, wiring, compose, rehearsal | not started | all | — |

Recommended first agents: **DATABASE** (unblocks everything), then **FRONTEND** (auth adapter) in parallel.

## Implementation status
| Area | Status | Evidence |
|---|---|---|
| Shared contracts | done | 4 schema tests; consumed by web and API |
| Web: login/dashboard/workspace/results/leaderboard/admin shell | done on mocks | 53 unit + 10 e2e tests |
| Web: Monaco multi-file editor, autosave, restore, reset | done | 10 Playwright e2e passed against installed Chrome via `PW_CHROMIUM_PATH` |
| Web: HTTP adapters | not started | — |
| API: health, auth, validation, errors, rate limit | done | 29 supertest + 2 HTTP integration |
| API: challenges, workspaces, scores, leaderboard | contract + 501 | — |
| API: AI, execution, submissions | contract + 501 | — |
| API: admin, participants | contract + 501 | — |
| Workers (AI, judge) | not started | READMEs only |
| Socket.IO | not started | — |

## Integration status
Web ↔ API: **not connected** (web uses mock adapters; API auth is ready). Prisma schema validation/client generation and initial migration generation pass locally; live PostgreSQL migration, seed and persistence checks are pending dedicated local URLs. Redis is unavailable. Compose/Docker/Nginx: **not run** (Docker CLI unavailable).

## Unverified items (first thing to check)
1. Apply the initial migration, run the additive seed twice, and verify database constraints, persistence and hot-query plans against dedicated local databases.
2. BullMQ adapter against Redis (`infra/jobQueue.ts`); queue admission limit also needs a concurrency-safe check.
3. `docker compose` services, both Dockerfiles, `nginx.conf` (blocked in this environment: Docker CLI unavailable).

## Decisions needed (human)
| ID | Question | Why it matters |
|---|---|---|
| D1 | Sandbox technology and host OS (rootless Docker / gVisor / nsjail / Firecracker; same or separate machine) | Security of the whole event; blocks JUDGE |
| D2 | AI provider/model, streaming, policy on full-solution answers, budget per participant | Blocks AI; cost |
| D3 | Scoring: best vs latest submission, partial credit, tie-breaks, AI-use penalty | Blocks scoring; fairness. Mock challenge text currently says "latest counts" |
| D4 | Workspace authority: browser-only (today) vs server copy | Data loss if a participant switches device/clears storage |
| D5 | Sessions: stateless JWT (today) vs server-side sessions with revoke | Ability to kick a participant instantly |
| D6 | Single device per participant? Concurrent logins? | Affects D4/D5 |
| D7 | Real-time scope (timer, leaderboard push) → Socket.IO or polling | Complexity vs freshness |
| D8 | Offline/air-gapped venue? (affects CDN-free choices already made, registry mirrors, AI reachability) | Deployment |
