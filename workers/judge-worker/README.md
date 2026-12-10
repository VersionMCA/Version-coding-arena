# judge-worker — NOT IMPLEMENTED
Contract only. Owner: AGENT_JUDGE (`docs/agent-tasks/AGENT_JUDGE.md`). Design: `docs/JUDGE_ARCHITECTURE.md`.

- Consumes queue `QUEUE_NAMES.execution` ("arena-execution") with `ExecutionJobPayload`.
- Runs participant code ONLY inside an isolated sandbox (no network; CPU/wall/memory/PID/output limits; read-only root; non-root; fresh FS per run).
- Produces `ExecutionResult` / `Submission` results; hidden tests are read by the worker and returned anonymised.
- Idempotent per `executionId`; bounded concurrency.
