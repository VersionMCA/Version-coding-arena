# AI architecture (NOT IMPLEMENTED — contract and rules)

**Today:** the web `MockAIService` throws `SERVICE_UNAVAILABLE` ("not connected… no budget was used"). The UI renders that honestly. There is no fake assistant.

## Target design
`POST /ai/requests` → validate (`aiRequestSchema`) → reserve budget atomically → enqueue `AIJobPayload` (`QUEUE_NAMES.ai`, bounded by `QUEUE_LIMITS.ai`) → `ai-worker` builds the prompt, calls an `AIProvider`, parses patches → result stored; client polls (or receives a push). Provider failure refunds the budget.

## Rules
- Provider SDKs and keys exist only in `workers/ai-worker` (env), never in the browser or core domain. `AIProvider` interface: `apps/api/src/modules/ai/ai.contract.ts`.
- Budget: per participant from `EventSession.aiBudgetPerParticipant`; enforced server-side; the UI indicator is informational.
- Context: only files the participant chose to share (≤ 10, size-limited). System prompt must forbid revealing hidden tests (the model never receives them) and should discourage full-solution dumps if organizers want that — **policy decision needed**.
- Patches: `AIPatch { path, description, edits[{startLine,endLine,replacement}] }`, line numbers relative to the file as sent. Validate server-side (ranges within file, no overlaps) before returning; the web `applyPatch` re-validates.
- Timeouts (e.g. 30 s), per-participant concurrency 1, retry only on provider 5xx once.
- Never log prompts or file contents.

## Open decisions
Provider and model; whether answers stream; moderation; whether conversation history is stored server-side.
