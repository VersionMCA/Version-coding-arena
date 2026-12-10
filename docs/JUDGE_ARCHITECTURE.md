# Judge architecture (NOT IMPLEMENTED — contract and rules)

**Today:** web `MockExecutionService` returns a fixture labelled `source:'mock'` (UI shows "not an evaluation"); `MockSubmissionService.submit` refuses. Nothing runs participant code.

## Target design
API enqueues `ExecutionJobPayload` (`QUEUE_NAMES.execution`, bounded by `QUEUE_LIMITS.execution`) → `judge-worker` materialises files into a fresh temp dir → compiles/runs inside a sandbox → compares output per test → stores `ExecutionResult`/`Submission` results.

## Sandbox requirements (all mandatory)
- Separate container/namespace per run; **no network**; read-only root FS, writable tmpfs for the work dir only; non-root user; no privileged mode, no Docker socket.
- Limits: CPU time, wall time (kill on exceed → `timeout`), memory, PIDs, output size (truncate), file size, open files.
- Fresh FS per run; delete after. Never reuse a container across participants.
- The judge worker never shares a host/network with the database credentials used by the API if avoidable; hidden tests are loaded by the worker just before the run and not written to a participant-readable path.
- Compare output with a defined policy (trim trailing whitespace; exact otherwise) — see `SCORING_RULES.md`.

## Runtimes needed
C++17 (`g++`), Python 3.12, Node 20. Compile step for C++ returns `compile_error` with truncated compiler output.

## Capacity
Concurrency bounded by CPU cores; queue depth bounded. 150 participants pressing "Run" together must queue fairly (FIFO, ≤ 1 pending run per participant) and show "queued" state. Size the worker count from load tests of the real sandbox.

## Open decisions
Sandbox technology (rootless Docker, gVisor, nsjail, Firecracker) and host OS; whether the judge runs on a separate machine.
