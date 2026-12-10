# Database schema

Source of truth: `apps/api/prisma/schema.prisma`. **Status: written, NOT validated.** `prisma validate`/`generate` need to download engines from `binaries.prisma.sh`, which was unreachable in the build environment. First action for AGENT_DATABASE: run `pnpm --filter @arena/api prisma:validate && prisma:generate`, fix any errors, create the initial migration, then seed.

## Models
| Model | Purpose | Notes |
|---|---|---|
| Participant | Registration ID identity, role, team | `registrationId` unique; `isActive` lets organizers disable without deleting |
| EventSession | Event window, status, AI budget | One live event at a time (enforce in service) |
| Challenge | Metadata, runtime, permissions, `version` | `@@unique([eventId, slug])`, index `(eventId, isPublished)` |
| ChallengeFile | Starter files | `@@unique([challengeId, path])` |
| TestCase | Public samples and hidden tests | `isPublic=false` rows must never reach participants |
| Submission | One judged attempt + source JSON | index `(participantId, challengeId, submittedAt desc)` |
| SubmissionResult | Per-test outcome | index `submissionId` |
| ChallengeScore | Counted score per participant × challenge | PK `(participantId, challengeId)`, index `(challengeId, score desc)` |
| AIRequestLog | Budget accounting / audit | no prompt text stored, only length |
| WorkspaceSnapshot | Optional server backup of editor state | |

## Rules
- Hot-path queries must hit an index; list queries paginate.
- Leaderboard: derive from `ChallengeScore` (sum per participant); cache in Redis for a few seconds if load tests demand it.
- Budget: decrement atomically (single `UPDATE … WHERE remaining > 0` or Redis `DECR`) to prevent overspend under concurrency.
- Migrations only via Prisma Migrate; never edit applied migrations.
