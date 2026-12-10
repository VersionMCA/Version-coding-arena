# AGENT_AI

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
AI integration engineer.

## 2. Objective
Deliver the AI assistant backend: budgeted requests, queue, worker, provider adapter, structured patches.

## 3. Background information
The web UI (chat, budget bar, patch cards with apply/undo) exists and talks to `AIService`. Its mock adapter reports the service unavailable. Design is in `docs/AI_ARCHITECTURE.md`. No provider has been chosen.

## 4. Files and directories you own
- `apps/api/src/modules/ai/**`
- `workers/ai-worker/**`
- `infrastructure/docker/ai-worker.Dockerfile`

## 5. Files you must not modify
- `apps/web/**` (give AGENT_FRONTEND the endpoint contract)
- `apps/api/prisma/**`
- other API modules

## 6. Required functionality
- `POST /ai/requests`, `GET /ai/usage`; budget reserved atomically before enqueue, refunded on provider failure.
- `AIProvider` adapter for the chosen provider (key from env, server-side only).
- Prompt builder: shares only supplied files; never includes hidden tests; configurable policy on full-solution answers.
- Patch parser/validator (`AIPatch`) with range checks against the file as sent.
- Timeouts, one retry on provider 5xx, per-participant concurrency 1, bounded queue.
- Never log prompts/files.

## 7. Interfaces you must implement
- `AIGateway` and `AIProvider` from `ai.contract.ts`; queue payload `AIJobPayload`.

## 8. Dependencies on other modules
- Redis/BullMQ; AGENT_DATABASE for `AIRequestLog`; AGENT_BACKEND for event/budget values.

## 9. Testing requirements
- Unit: budget math under concurrency, prompt builder, patch validator, provider error mapping (fake provider).
- Integration (skipped without keys/Redis, with reason): end-to-end request.

## 10. Completion criteria
- `pnpm verify` passes; web with the HTTP adapter shows real answers and honest errors.
- No provider key reachable from browser bundles (grep the web build).
- Budget cannot be exceeded by parallel requests (test).

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
