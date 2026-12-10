# API contracts (v1)

Types and schemas: `packages/shared/src`. Base path `/api/v1`. Auth: `Authorization: Bearer <token>`.

## Envelope
```ts
{ ok: true,  data: T }
{ ok: false, error: { code: ErrorCode, message: string, details?: {path,message}[], requestId?: string } }
```
HTTP status by code: VALIDATION_ERROR 400 · UNAUTHENTICATED 401 · FORBIDDEN 403 · NOT_FOUND 404 · CONFLICT/EVENT_NOT_LIVE 409 · RATE_LIMITED/AI_BUDGET_EXHAUSTED 429 · NOT_IMPLEMENTED 501 · SERVICE_UNAVAILABLE 503 · INTERNAL_ERROR 500.

## Endpoints
Status: ✔ implemented+tested · ◌ contract only (currently `501`).

| Method & path | Auth | Request → Response | Status |
|---|---|---|---|
| GET `/health` , `/api/v1/health` | none | → `{status, uptimeSeconds, checks:{database,redis}}` (503 if a configured dependency is down) | ✔ |
| POST `/auth/login` | none, 10/min/IP | `LoginRequest` → `AuthSession` | ✔ |
| GET `/auth/me` | user | → `Participant` | ✔ |
| POST `/auth/logout` | user | → 204 (client discards token) | ✔ |
| GET `/participants`, POST `/participants/import` | admin | `PaginationQuery` → `Paginated<Participant>` | ◌ |
| GET `/event` | user | → `EventSession` (incl. `serverTime`) | ◌ (not yet routed) |
| GET `/challenges` | user | → `ChallengeSummary[]` | ◌ |
| GET `/challenges/:id` | user | → `Challenge` (public samples only) | ◌ |
| GET/PUT `/workspaces/:challengeId` | user (own) | `EditorWorkspace` | ◌ |
| POST `/ai/requests` | user | `AIRequest` → `AIResponse` (or job handle) | ◌ |
| GET `/ai/usage` | user | → `AIUsage` | ◌ |
| POST `/executions` | user | `ExecutionRequest` → `{executionId}` (202) | ◌ |
| GET `/executions/:id` | user (own) | → `ExecutionResult` or `{status}` | ◌ |
| POST `/submissions` | user | `SubmitRequest` → `Submission` (202, status queued) | ◌ |
| GET `/submissions`, `/submissions/:id` | user (own) | `Paginated<Submission>` / `Submission` | ◌ |
| GET `/scores/me` | user | → `Score` | ◌ |
| GET `/leaderboard` | user | `PaginationQuery` → `Paginated<LeaderboardEntry>` | ◌ |
| `/admin/*` | admin | event control, queues, usage | ◌ |

The paths marked ◌ are the **intended** contract; the router prefixes are mounted in `app.ts` today (`/participants /challenges /workspaces /ai /executions /submissions /scores /leaderboard /admin`). `/event` is not mounted yet; add it with the first module that needs it.

## Invariants
- `ExecutionResult.source` and `Submission.source` are `'live'` only when produced by the judge. `'mock'` is frontend-only and must be labelled in the UI.
- Hidden tests appear only as `TestResult { isPublic:false }` with no `input/expectedOutput/actualOutput`.
- File paths: relative POSIX, no `..`, no leading `/`, ≤ 200 chars; each file ≤ 256 KB; ≤ 50 files per request; AI prompt ≤ 4000 chars; AI context ≤ 10 files.

## Changelog
| Date | Change | By |
|---|---|---|
| foundation | Initial v1 contracts | foundation agent |
| foundation | `FileEntry.savedContent` etc. are web-internal and not part of contracts | — |
