# AGENT_FRONTEND

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Frontend engineer. Owns the React app and the editor.

## 2. Objective
Replace mock adapters with HTTP adapters as backend modules land, and extend the UI without regressing the editor invariants.

## 3. Background information
Everything in `apps/web` works on mock services and is covered by 53 unit tests and 10 Playwright tests. The editor design and its invariants are in `docs/EDITOR_ARCHITECTURE.md` (read it before touching `src/editor`). Known gaps: no HTTP adapters, conversation history is not persisted, no server-driven timer, no WebSocket client.

## 4. Files and directories you own
- `apps/web/**`

## 5. Files you must not modify
- `packages/shared/**` (request changes per root §7)
- `apps/api/**`, `workers/**`
- `tests/**` except e2e specs for flows you change

## 6. Required functionality
- Create `src/adapters/http/` with a typed fetch client (envelope parsing → `ServiceError`, bearer token, 401 → sign-out) and implement `AuthService`, `ChallengeRepository`, `EventService`, `ExecutionService`, `AIService`, `SubmissionService`, `LeaderboardService` against `docs/API_CONTRACTS.md` as each endpoint becomes ✔.
- Switch adapters in `src/services/registry.ts` by module using `VITE_USE_MOCKS`/per-module flags; keep mocks for tests.
- Execution/submission: show `queued → running → done` using polling (and push later); keep the 'mock' banner logic keyed on `source`.
- Persist AI conversation per challenge (optional) and surface budget exhaustion (`AI_BUDGET_EXHAUSTED`).
- Resync the countdown from the server periodically (`serverTime`).
- Resizable panels and a collapse toggle for the output panel (nice-to-have).

## 7. Interfaces you must implement
- Implement every interface in `apps/web/src/services/types.ts` without changing it (propose changes in handoff).

## 8. Dependencies on other modules
- AGENT_BACKEND: auth ✔, then challenges/event/scores/leaderboard.
- AGENT_JUDGE: executions/submissions.
- AGENT_AI: `/ai/*`.
- You can build every adapter against the contract and test it with a fake `fetch` before the backend exists.

## 9. Testing requirements
- Unit tests per adapter with mocked `fetch` (success, envelope error, network failure, 401).
- Keep all existing tests green; add Playwright coverage for any changed flow (`pnpm test:e2e`).
- Do not test Monaco in jsdom.

## 10. Completion criteria
- `pnpm verify` and `pnpm test:e2e` pass.
- With `VITE_USE_MOCKS=false` and a running API the implemented modules work end to end; unimplemented ones show the API's 501 message, not a crash.
- No hardcoded data outside `adapters/mock`.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
