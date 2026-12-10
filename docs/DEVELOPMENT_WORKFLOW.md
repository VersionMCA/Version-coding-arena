# Development workflow (multi-agent)

1. Pick your row in `AGENT_REGISTRY.md`; read root `AGENTS.md`, your module `AGENTS.md`, your task doc.
2. Branch `agent/<name>/<topic>`; work only in owned paths.
3. Contract needs? Additive → edit `packages/shared` + changelog. Breaking → contract change request in handoff.
4. Develop against mocks/fakes so you never wait for another agent.
5. `pnpm verify` (+ `pnpm test:e2e` if UI changed, `pnpm test:integration` if API changed).
6. Update your registry row (status + date) and write the handoff from `agent-tasks/HANDOFF_TEMPLATE.md` into `docs/handoffs/<date>-<agent>.md`.
7. The next agent starts from the repository alone.

## Merge order suggestion
DATABASE → BACKEND (challenges/workspaces/scores) → JUDGE and AI in parallel → FRONTEND http adapters → ADMIN → TESTING → INTEGRATION sweep.

## Conflict policy
Same file edited by two agents → the owner in the root §6 table wins; the other re-applies their change on top.
