# AGENT_JUDGE

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Execution/judging engineer. Highest security risk in the project.

## 2. Objective
Run participant code safely, evaluate sample and hidden tests, and produce scores.

## 3. Background information
No judge exists. The web UI shows mock results labelled as such and the submit button reports the judge as unavailable. Requirements are in `docs/JUDGE_ARCHITECTURE.md` and `docs/SCORING_RULES.md` (draft).

## 4. Files and directories you own
- `apps/api/src/modules/{execution,submissions,scoring}/**`
- `workers/judge-worker/**`
- `infrastructure/docker/judge*`

## 5. Files you must not modify
- `apps/web/**`
- `apps/api/prisma/**` (request changes)
- other API modules

## 6. Required functionality
- `POST /executions`, `GET /executions/:id`, `POST /submissions`, `GET /submissions[/:id]` with ownership checks and bounded queue (`QUEUE_LIMITS.execution`), ≤ 1 pending run per participant.
- Sandbox runner for C++ (g++17), Python 3.12, Node 20: no network, CPU/wall/memory/PID/output limits, read-only root, non-root, fresh FS per run.
- Compile errors → `compile_error`; timeouts → `timeout`; output comparison per policy.
- Hidden tests: loaded server-side by the worker; results anonymised before storing for participant reads.
- Scoring per `SCORING_RULES.md` once approved; update `ChallengeScore`.

## 7. Interfaces you must implement
- `ExecutionService`, `SubmissionsService`, `ScoringPolicy`; `ExecutionJobPayload`.

## 8. Dependencies on other modules
- AGENT_DATABASE schema + seed hidden tests; Redis; organizer decision on sandbox technology and scoring policy.

## 9. Testing requirements
- Adversarial tests that MUST be contained and pass: fork bomb, infinite loop, memory bomb, huge output, network call, reading `/etc`, writing outside workdir, reading another run's files.
- Unit: comparison and scoring policy.
- Load test: 150 simultaneous submissions queue fairly; record results in `PERFORMANCE_REQUIREMENTS.md`.

## 10. Completion criteria
- All adversarial tests contained; no participant code ever runs in the API or worker process itself.
- Hidden test data never appears in any API response (test asserts it).
- Real measurements recorded; none claimed without them.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
