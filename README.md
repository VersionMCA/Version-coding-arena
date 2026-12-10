# Version Coding Arena

AI-assisted coding competition platform for ~150 concurrent participants. **Foundation build:** a working browser IDE (Monaco, multi-file, autosave) on mock services, a tested API skeleton, shared contracts, and a documentation system for multiple AI agents to build the rest.

> **Read `AGENTS.md` before changing anything.** Honest status is in `docs/AGENT_REGISTRY.md`.

## What works today
- Web app: login, dashboard, challenge workspace (problem, file explorer, tabs, Monaco with highlighting/folding/IntelliSense for JS/TS, output panel, AI panel), submissions page, leaderboard, admin shell. Runs entirely on **mock services**.
- Editor: open/switch/edit multiple files, create/rename/delete (when a challenge permits), unsaved tracking, debounced autosave, Ctrl+S, reset file / project, settings, restore after refresh, loading/error states.
- API: health, JWT login/me/logout, validation, error envelope, rate limiting, request IDs, structured logs. All other modules return `501 NOT_IMPLEMENTED`.

## What does NOT exist yet
Judge/sandbox, AI service, workers, challenge/submission/score/leaderboard/admin APIs, Socket.IO, web→API wiring. Mock adapters never fabricate these: sample runs are labelled "Mock result", the AI panel and Submit report the service as unavailable.
**Written but never run:** Prisma schema (engine download blocked), Docker/Compose/Nginx, BullMQ adapter.

## Quick start
Requirements: Node ≥ 20, pnpm 9 (`npm i -g pnpm@9`).
```bash
pnpm install
pnpm dev:web                      # http://localhost:5173 — no backend needed
```
Sign in with `VAI-1001` … `VAI-1010` (participants) or `ADMIN-001` (admin shell).

API (optional, not yet used by the web app):
```bash
cp .env.example .env              # AUTH_DEV_SEED=true: in-memory participants, no Postgres needed
pnpm dev:api                      # http://localhost:4000/health
```
Infrastructure (unverified): `docker compose up -d postgres redis`.

## Verify everything
```bash
pnpm verify                       # typecheck + lint + unit/supertest + build
pnpm test:integration             # compiled API over real HTTP
pnpm --filter @arena/web build && pnpm test:e2e   # Playwright (see tests/e2e/README.md for browser path)
pnpm test:load                    # needs a running API; see docs/PERFORMANCE_REQUIREMENTS.md
```

## Layout
```
AGENTS.md                 rules for every agent
docs/                     architecture, contracts, registry, agent-tasks/, handoffs/
apps/web/                 React + Vite + Monaco   (src/editor, src/features, src/services, src/adapters)
apps/api/                 Express modular monolith (src/modules/*), prisma/
workers/                  ai-worker, judge-worker  — contract READMEs only
packages/shared/          types + zod schemas + queue payloads (@arena/shared)
packages/config/          tsconfig.base.json
infrastructure/           docker/, nginx/
tests/                    e2e (Playwright), integration (node:test), load
```

### Deviations from the requested structure (and why)
- `packages/types` omitted: types live in `packages/shared` to avoid two places for the same contract.
- `packages/config` holds only `tsconfig.base.json`; ESLint config is a single root `eslint.config.js` (flat config is simplest at repo root).
- `workers/*` have no `package.json` or code yet: creating runnable stubs would imply working workers.
- Socket.IO dependency removed until a feature needs it.

## Configuration
See `.env.example`. The API validates env at boot and refuses insecure production settings (short secret, `AUTH_DEV_SEED=true`). Web: `VITE_USE_MOCKS` is reserved for the HTTP-adapter switch (adapters not written yet).
