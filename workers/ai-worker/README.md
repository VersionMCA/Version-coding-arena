# ai-worker — NOT IMPLEMENTED
Contract only. Owner: AGENT_AI (`docs/agent-tasks/AGENT_AI.md`). Design: `docs/AI_ARCHITECTURE.md`.

- Consumes queue `QUEUE_NAMES.ai` ("arena-ai") with payload `AIJobPayload` (`packages/shared/src/queues.ts`).
- Implements `AIProvider` (`apps/api/src/modules/ai/ai.contract.ts`); provider SDK and key live only here.
- Produces `AIResponse` (message + validated `AIPatch[]` + `AIUsage`).
- Must refund budget on provider failure and never log prompts or file contents.
