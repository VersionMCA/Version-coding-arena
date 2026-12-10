# AGENT_INTEGRATION

> Self-contained assignment. Read root `AGENTS.md` and your module `AGENTS.md` first. The foundation build left a working web app on mock services and an API with health/auth only. Anything described below as 'exists' was executed and tested; anything else is unverified or absent. Do not rely on another agent's conversation: everything you need is in the repository.

## 1. Agent role
Architect/integrator and owner of shared contracts.

## 2. Objective
Keep modules consistent, approve contract changes, wire the system end to end.

## 3. Background information
The foundation agent made the decisions in `docs/SYSTEM_ARCHITECTURE.md`. Some are open (see 'Decisions needed' in `AGENT_REGISTRY.md`).

## 4. Files and directories you own
- `packages/shared/**`
- root configs (`package.json`, `eslint.config.js`, `docker-compose.yml`)
- `docs/**` except task-specific handoffs

## 5. Files you must not modify
- Feature code in other agents' directories (send findings instead)

## 6. Required functionality
- Review handoffs; resolve contract change requests; maintain the changelog.
- Run the full system via compose: web → nginx → API → Postgres/Redis → workers; fix wiring.
- Verify the unverified: Docker builds, nginx routing, Prisma on real Postgres, BullMQ on real Redis.
- Maintain `AGENT_REGISTRY.md` accuracy; delete stale claims.
- Run a full rehearsal with ~150 simulated participants.

## 7. Interfaces you must implement
- Shared contracts and the registry.

## 8. Dependencies on other modules
- All other agents.

## 9. Testing requirements
- `pnpm verify`, `pnpm test:integration`, `pnpm test:e2e`, compose smoke test, rehearsal report.

## 10. Completion criteria
- Every row in the registry has an accurate status; no module is described as done without evidence; rehearsal passed or blockers listed.

## 11. Required handoff report
Write `docs/handoffs/<YYYY-MM-DD>-<agent>.md` using `docs/agent-tasks/HANDOFF_TEMPLATE.md`, update your row in `docs/AGENT_REGISTRY.md`, and paste the exact commands you ran with their results.
