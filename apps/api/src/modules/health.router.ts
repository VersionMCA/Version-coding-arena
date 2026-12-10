import { Router } from 'express';

export type HealthCheck = () => Promise<unknown>;
export interface HealthChecks {
  database?: HealthCheck;
  redis?: HealthCheck;
}
type CheckState = 'up' | 'down' | 'not_configured';

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

async function run(check?: HealthCheck): Promise<CheckState> {
  if (!check) return 'not_configured';
  try {
    await withTimeout(check(), 1500);
    return 'up';
  } catch {
    return 'down';
  }
}

/** Liveness + dependency status. Returns 503 if any CONFIGURED dependency is down. */
export function healthRouter(checks: HealthChecks): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const [database, redis] = await Promise.all([run(checks.database), run(checks.redis)]);
    const healthy = database !== 'down' && redis !== 'down';
    res.status(healthy ? 200 : 503).json({
      ok: healthy,
      data: { status: healthy ? 'ok' : 'degraded', uptimeSeconds: Math.round(process.uptime()), checks: { database, redis } },
    });
  });
  return router;
}
