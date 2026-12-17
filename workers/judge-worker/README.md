# Sample execution worker

This package consumes public sample jobs from BullMQ. Build from the repository root with pnpm build, then run pnpm dev:judge with REDIS_URL and an immutable JUDGE_IMAGE in the environment. Setup and verification commands are in the root README.

Only the trusted worker can use Docker. It sends files over stdin into fresh restricted Linux containers, compares stdout outside the container and publishes public results. It needs no database credentials or hidden test access. Concurrency is two. The API rejects runs when the worker heartbeat is absent.

Official judging remains pending.
