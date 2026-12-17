import { PrismaClient } from '@prisma/client';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { EXECUTION_RUN_BUDGET_MS, QUEUE_NAMES, sampleJobSchema, officialJudgeJobSchema, type JudgeJob } from '@arena/shared';
import { evaluate } from './evaluate';
import { judgeSubmission, failSubmission } from './official';
import { preflight, SandboxInfrastructureError } from './sandbox';

async function main() {
  const url = process.env.REDIS_URL;
  const image = process.env.JUDGE_IMAGE;
  if (!url || !image) throw new Error('REDIS_URL and immutable JUDGE_IMAGE are required.');
  await preflight(image);
  const db = process.env.JUDGE_DATABASE_URL ? new PrismaClient({ datasourceUrl: process.env.JUDGE_DATABASE_URL }) : undefined;
  await db?.$connect();
  const redis = new Redis(url, { maxRetriesPerRequest: 1 });
  redis.on('error', () => {});
  const concurrency = Number(process.env.JUDGE_CONCURRENCY ?? 2);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('JUDGE_CONCURRENCY must be 1–4.');
  let healthy = true;
  async function release(payload: JudgeJob) {
    await redis.eval(`
      redis.call('ZREM', KEYS[1], ARGV[2])
      if redis.call('HGET', KEYS[2], ARGV[1]) == ARGV[2] then redis.call('HDEL', KEYS[2], ARGV[1]) end
    `, 2, 'arena:execution:slots', 'arena:execution:owners', payload.participantId, payload.executionId);
  }
  const worker = new Worker<JudgeJob>(QUEUE_NAMES.execution, async job => {
    const official = 'kind' in job.data;
    const payload = official ? officialJudgeJobSchema.parse(job.data) : sampleJobSchema.parse(job.data);
    try {
      const deadline = await redis.zscore('arena:execution:slots', payload.executionId);
      const clock = await redis.time();
      if (!deadline || Number(deadline) - Number(clock[0]) * 1000 < EXECUTION_RUN_BUDGET_MS) {
        throw new Error('Execution expired before its sandbox started.');
      }
      if ('kind' in payload) {
        if (!db) throw new Error('The judging database is unavailable.');
        return await judgeSubmission(db, payload, image);
      }
      return await evaluate(payload, image);
    } catch (error) {
      if ('kind' in payload && db) await failSubmission(db, payload).catch(() => {});
      if (error instanceof SandboxInfrastructureError) {
        healthy = false;
        await redis.del('arena:execution:ready', 'arena:judging:ready').catch(() => {});
        void worker.pause();
      }
      throw new Error('The judge could not complete this job.');
    } finally {
      await release(payload);
    }
  }, { connection: { url, maxRetriesPerRequest: null }, concurrency, maxStalledCount: 0, stalledInterval: 5000, lockDuration: 30000 });
  worker.on('error', () => { console.error(JSON.stringify({ event: 'execution_worker_connection_error' })); });
  worker.on('failed', job => {
    if (job) {
      void release(job.data).catch(() => {});
      if ('kind' in job.data && db) void failSubmission(db, job.data).catch(() => {});
    }
  });
  let probing = false;
  async function advertise() {
    if (probing || !healthy || redis.status !== 'ready' || worker.isPaused()) return;
    probing = true;
    try {
      await redis.set('arena:execution:ready', '1', 'EX', 15);
      if (db) {
        try {
          await db.$queryRaw`SELECT 1`;
          await redis.set('arena:judging:ready', '1', 'EX', 15);
        } catch { await redis.del('arena:judging:ready').catch(() => {}); }
      }
    } catch { /* Reconnection resumes the next readiness probe. */ }
    finally { probing = false; }
  }
  const heartbeat = setInterval(() => void advertise(), 5000);
  await advertise();
  const shutdown = async () => {
    healthy = false;
    clearInterval(heartbeat);
    await redis.del('arena:execution:ready', 'arena:judging:ready');
    await worker.close();
    await db?.$disconnect();
    redis.disconnect();
  };
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
}
void main().catch(() => { console.error('Judge worker unavailable. Check Linux sandbox, Redis and image configuration.'); process.exitCode = 1; });
