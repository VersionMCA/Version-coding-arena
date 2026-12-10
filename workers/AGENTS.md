# workers — AI and judge worker guide
Read the root `AGENTS.md` first. Tasks: `docs/agent-tasks/AGENT_AI.md`, `AGENT_JUDGE.md`. Docs: `AI_ARCHITECTURE.md`, `JUDGE_ARCHITECTURE.md`.

## Status
**Contract-only.** `ai-worker/` and `judge-worker/` contain a README with their job contracts and no executable code. Nothing here runs yet.

## Responsibilities
Independent Node processes that consume BullMQ queues (`QUEUE_NAMES` in `@arena/shared`), do the expensive work outside the API, and write results back through a repository/queue contract defined in their architecture doc.

## Rules
- Each worker is its own pnpm package (`@arena/ai-worker`, `@arena/judge-worker`) with its own Dockerfile under `infrastructure/docker/`.
- Depend on `@arena/shared` only. Never import from `apps/api`; share through contracts.
- **Judge:** participant code runs only inside an isolated sandbox (separate container/namespace, no network, CPU/memory/time/PID/file-size limits, read-only root, non-root user, fresh filesystem per run). The worker process itself holds no secrets participants could reach. Hidden tests are read from the database by the worker and never sent to any browser-facing path.
- **AI:** provider SDKs and API keys live here only. The core domain depends on the `AIProvider` interface (`apps/api/src/modules/ai/ai.contract.ts`), never on a vendor. Enforce per-participant budget atomically (decrement before calling the provider; refund on provider failure).
- Jobs are idempotent (same `executionId` twice must not double-count). Set per-job timeouts. Bounded concurrency from env.
- Structured logs with job id; never log source code or prompts.

## Testing
Unit-test the pure pieces (result parsing, budget math, output comparison). Sandbox and provider tests are integration tests that skip with an explicit reason when Docker/keys are absent.
