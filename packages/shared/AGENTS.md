# packages/shared — Contracts module guide
Read the root `AGENTS.md` first (especially §7). Owner: AGENT_INTEGRATION.

## Responsibilities
Types, zod request schemas and queue payloads used by more than one module. Zero runtime dependencies besides `zod`. No Node- or DOM-specific APIs.

## Rules
- Domain types are plain interfaces; request types are `z.infer` of the schema in `schemas.ts` (one definition each).
- Additive changes only, unless you are AGENT_INTEGRATION. Document every change in the changelog table of `docs/API_CONTRACTS.md`.
- Output is CommonJS in `dist/` (the API consumes it); the web app aliases `src/` directly. Run `pnpm build:shared` after edits.
- Security-relevant schemas (`filePathSchema`, size limits, prompt limit) have tests in `schemas.test.ts`; tighten, never loosen, without review.
- Never add a type that carries hidden test inputs or expected outputs.
