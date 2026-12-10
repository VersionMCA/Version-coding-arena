# Deployment

**Status: UNVERIFIED.** `docker-compose.yml`, `infrastructure/docker/*.Dockerfile` and `infrastructure/nginx/nginx.conf` were written without a Docker daemon available and have never been run.

## Local development (verified path, no Docker)
```bash
pnpm install
cp .env.example .env            # AUTH_DEV_SEED=true lets login work without Postgres
pnpm dev:api & pnpm dev:web
```
Web currently uses mock services; it does not call the API yet.

## With infrastructure (unverified)
```bash
docker compose up -d postgres redis
pnpm --filter @arena/api prisma:generate && pnpm --filter @arena/api prisma:migrate
docker compose --profile app up --build   # api + web + nginx on http://localhost:8080
```

## Production checklist
- `NODE_ENV=production`, `SESSION_SECRET` ≥ 32 random chars, `AUTH_DEV_SEED=false` (the API refuses to start otherwise).
- TLS at the edge; restrict `CORS_ORIGIN`.
- Judge on isolated hosts/containers per `JUDGE_ARCHITECTURE.md`.
- Backups for Postgres; Redis may be treated as ephemeral except queued jobs.
- Run a load test of the real modules before the event (`tests/load`).
- Rehearse: login burst, AI outage, judge saturation, API restart mid-event (browser workspaces survive; timers resync from `serverTime`).
