# AGENT_TESTING

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Test and quality engineer.

## 2. Objective
Raise confidence for event day: coverage of critical flows, load and failure rehearsals.

## 3. Background information
Existing: shared 4, web 53, API 29 unit/supertest, 2 HTTP integration, 10 Playwright; `tests/load/http-load.mjs` measures only health/login.

## 4. Files and directories you own
- `tests/**`
- CI configuration (`.github/**` if added)

## 5. Files you must not modify
- Production code (report bugs in a handoff instead of fixing them silently)

## 6. Required functionality
- CI pipeline running `pnpm verify`, integration and e2e.
- Load scenarios (k6 or Node) for: 150 logins, workspace loads, run/submit bursts, AI bursts — against real modules as they land.
- Failure drills: Redis down, DB down, worker crash mid-job, API restart mid-event (workspaces must survive).
- Cross-browser e2e (Chromium, Firefox) for the editor.
- Accessibility checks (axe) on main pages.
- Security tests: authz matrix (participant A vs B), token tampering, oversized payloads, path traversal, hidden-test leakage scan of every API response.

## 7. Interfaces you must implement
- None; produce reports in `docs/PERFORMANCE_REQUIREMENTS.md`.

## 8. Dependencies on other modules
- Real modules from other agents for meaningful results.

## 9. Testing requirements
- Tests for the tests: each new check must be shown failing against a deliberately broken build once.

## 10. Completion criteria
- CI is green; load and drill results with raw numbers are recorded; every failure found is filed in a handoff with reproduction steps.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
