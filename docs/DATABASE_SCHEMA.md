# Database schema

Source of truth: `apps/api/prisma/schema.prisma`. **Status: schema validated and Prisma Client generated locally on 2026-12-10 (Prisma 6.19.3); initial migration generated from an empty PostgreSQL schema.** Live migration application, seed execution and query plans are pending a dedicated local database URL. The automated integration test targets only localhost database `arena_test` and never resets it.

## Models
| Model | Purpose | Notes |
|---|---|---|
| Participant | Registration ID identity, role, team | `registrationId` unique; `isActive` lets organizers disable without deleting |
| EventSession | Event window, status, AI budget | One live event at a time (enforce in service) |
| Challenge | Metadata, tags, requirements, instructions, runtime, permissions, `version` | `@@unique([eventId, slug])`, index `(eventId, isPublished)` |
| ChallengeFile | Starter files | `@@unique([challengeId, path])` |
| TestCase | Public samples and hidden tests | `isPublic=false` rows must never reach participants |
| Submission | One judged attempt + source JSON | index `(participantId, challengeId, submittedAt desc)` |
| SubmissionResult | Per-test outcome | index `submissionId` |
| ChallengeScore | Counted score per participant × challenge | PK `(participantId, challengeId)`, index `(challengeId, score desc)` |
| AIRequestLog | Budget accounting / audit | no prompt text stored; references participant and challenge; indexes participant/time and challenge/time |
| WorkspaceSnapshot | Optional server backup of editor state | |

## Rules
- Hot-path queries must hit an index; list queries paginate.
- Leaderboard: derive from `ChallengeScore` (sum per participant); cache in Redis for a few seconds if load tests demand it.
- Budget: decrement atomically (single `UPDATE … WHERE remaining > 0` or Redis `DECR`) to prevent overspend under concurrency.
- Migrations only via Prisma Migrate; never edit applied migrations.

## Initial migration and development seed

- Migration: `apps/api/prisma/migrations/20261210000000_init/migration.sql`, generated offline with `prisma migrate diff --from-empty`. It creates the models, enums, foreign keys, uniqueness constraints and declared indexes in the Prisma schema.
- Apply only pending migrations with `pnpm --filter @arena/api prisma:deploy`. This is safe for an existing database: it does not reset or drop it. Do not use `migrate reset`.
- Seed with `pnpm --filter @arena/api db:seed`. The seed imports the existing mock challenge fixtures, creates one scheduled 60-minute development event, one demo administrator, 150 sample participants, 12 starter files and 9 public sample tests. It creates no hidden tests or credentials.
- Reruns are additive: stable IDs plus `upsert` with empty updates and `createMany(skipDuplicates)` avoid overwriting event settings, challenge metadata, files, tests or participant work. Seeded registration IDs are development-only and must never be used for the official event.
- `DATABASE_URL` and `ARENA_TEST_DATABASE_URL` belong only in ignored root `.env`. `.env.example` contains nonfunctional placeholders. The app role is a PostgreSQL login without `CREATEDB`, `CREATEROLE` or superuser rights; grant it ownership only of `arena_dev` and `arena_test`.
- Prisma 6.19.3 warns that the required `package.json#prisma.seed` setting is deprecated and will be removed in Prisma 7. Keep the current setting while on Prisma 6; migrate it to `prisma.config.ts` when upgrading.
- Docker Compose still has development-only `arena:arena` credentials and uses that role for its API profile. The host binding is local-only; replace the database role and credentials before using the Compose app profile beyond an isolated workstation.

## Atomic AI budget approach

No AI budget endpoint or worker is implemented here. When AGENT_AI adds one, reserve a request in one PostgreSQL transaction: lock the participant row with `SELECT ... FOR UPDATE`, count that participant's `AIRequestLog` rows joined through `Challenge` for the active event, reject at `EventSession.aiBudgetPerParticipant`, then insert the request log before enqueueing work. Every request must take the same participant lock; this serializes concurrent reservations without a Redis dependency. Update the log's `succeeded` field after the provider response. The schema stores no prompt text. The exact policy for which request outcomes consume budget remains an organizer/product decision.

## Local commands

PowerShell, after creating the restricted role and dedicated databases described in `README.md`, then updating root `.env`:

```powershell
pnpm --filter @arena/api prisma:validate
pnpm --filter @arena/api prisma:generate
pnpm --filter @arena/api prisma:deploy
pnpm --filter @arena/api db:seed
pnpm test:integration
```

`pnpm test:integration` applies migrations and seeds only when `ARENA_TEST_DATABASE_URL` resolves to localhost database `arena_test`; otherwise the DB test reports a skip. Docker Compose uses host port `5433` because local PostgreSQL already listens on `5432`. Docker and Redis verification remain outstanding.
