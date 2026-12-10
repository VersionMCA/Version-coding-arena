# Performance requirements and measurements

## Targets (not yet validated end-to-end)
~150 concurrent participants · ordinary API p95 < 300 ms · no editor lag on typical files · debounced autosave · no synchronous AI/judge in handlers · indexed, paginated queries · bounded queues · lazy-loaded Monaco.

## Measured so far (foundation build, sandbox: client and server on the same machine, no DB/Redis)
Command: `node tests/load/http-load.mjs http://127.0.0.1:4130 150 20` against the compiled API.

| Probe | Result |
|---|---|
| GET /health, 3000 req, 150 concurrent | 0 errors, p50 132 ms, p95 274 ms, p99 1538 ms, ~790 req/s |
| POST /auth/login, 3000 req | 10 succeeded, 2990 correctly rate-limited (429) — latency not meaningful |

These show the HTTP skeleton is not a bottleneck. They say **nothing** about database-backed endpoints, the judge, AI, or real network conditions: the p99 is largely connection-burst cost on a shared CPU. Re-measure on target hardware with real modules, and record results here.

## Web bundle (production build)
App shell ≈ 91 kB gzip. Monaco chunk ≈ 840 kB gzip, loaded only when a workspace opens. TypeScript worker is 6 MB raw, loaded on demand for JS/TS files only.

## Not yet measured
Editor typing latency on large files; 150-client login burst against a real database; queue behavior under saturation; Socket.IO fan-out (not built).
