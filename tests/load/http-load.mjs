#!/usr/bin/env node
/**
 * Minimal dependency-free load probe for the foundation endpoints.
 *   node tests/load/http-load.mjs [baseUrl] [concurrency] [requestsPerWorker]
 * Prints p50/p95/p99 and error rate for GET /health and POST /api/v1/auth/login.
 * It measures the API foundation only. It is NOT a substitute for load-testing the judge or AI paths,
 * which do not exist yet. Note: the login route is rate-limited per IP (10/min), so login 429s are
 * reported separately and excluded from latency stats.
 */
const base = process.argv[2] ?? 'http://localhost:4000';
const concurrency = Number(process.argv[3] ?? 150);
const perWorker = Number(process.argv[4] ?? 20);

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : NaN);

async function probe(name, makeRequest) {
  const latencies = [];
  let errors = 0;
  let limited = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let i = 0; i < perWorker; i++) {
        const t0 = performance.now();
        try {
          const res = await makeRequest();
          await res.arrayBuffer();
          if (res.status === 429) limited++;
          else if (res.status >= 500) errors++;
          else latencies.push(performance.now() - t0);
        } catch {
          errors++;
        }
      }
    }),
  );
  const wall = (performance.now() - started) / 1000;
  latencies.sort((a, b) => a - b);
  const total = concurrency * perWorker;
  console.log(
    `${name.padEnd(12)} n=${total} ok=${latencies.length} 429=${limited} errors=${errors} ` +
      `p50=${pct(latencies, 50).toFixed(1)}ms p95=${pct(latencies, 95).toFixed(1)}ms p99=${pct(latencies, 99).toFixed(1)}ms ` +
      `throughput=${(total / wall).toFixed(0)} req/s`,
  );
}

console.log(`target=${base} concurrency=${concurrency} requests/worker=${perWorker}`);
await probe('GET /health', () => fetch(`${base}/health`));
await probe('POST login', () =>
  fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ registrationId: 'VAI-1001' }),
  }),
);
