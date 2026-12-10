# AGENT_ADMIN

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Admin/organizer tooling engineer.

## 2. Objective
Turn the admin shell into working organizer tools.

## 3. Background information
`/admin` is a layout shell listing six areas as 'not implemented'. API admin and participants routes return 501 and are restricted to the admin role already.

## 4. Files and directories you own
- `apps/web/src/features/admin/**`
- `apps/api/src/modules/{admin,participants}/**`

## 5. Files you must not modify
- Other web features
- Auth internals
- `apps/api/prisma/**`

## 6. Required functionality
- Event control: start/pause/end, extend time (`AdminService`).
- Participants: import CSV of registration IDs (idempotent), activate/deactivate, list with pagination.
- Judge/AI dashboards: queue depth, worker status, AI usage (read-only).
- Leaderboard freeze/unfreeze and CSV export.
- Audit log of admin actions.

## 7. Interfaces you must implement
- `AdminService`, `ParticipantsService` from contract files.

## 8. Dependencies on other modules
- AGENT_BACKEND (event), AGENT_DATABASE, AGENT_JUDGE/AGENT_AI for queue metrics.

## 9. Testing requirements
- Supertest: every admin route rejects participants (403) and anonymous (401).
- Component tests for forms; e2e for event control and CSV import.

## 10. Completion criteria
- `pnpm verify` + e2e pass; destructive actions require explicit confirmation in the UI; actions are audit-logged.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
