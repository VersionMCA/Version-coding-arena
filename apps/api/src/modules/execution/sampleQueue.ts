import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { EXECUTION_LEASE_MS, EXECUTION_QUEUE_WAIT_MS, QUEUE_NAMES, type ExecutionRequest, type ExecutionResult, type JudgeJob, type OfficialJudgeJob } from '@arena/shared';
import { validateChallengeFiles } from '../challenge-files/validateFiles';
import { AppError } from '../../lib/errors';
import type { CompetitionCatalog } from '../challenges/catalog';
import type { ExecutionService } from './execution.contract';

// Atomic admission across API replicas. Expired reservations never authorize a worker to run.
// The worker checks its reservation and deadline again before entering a sandbox.
const reserve = `
local now = tonumber(redis.call('TIME')[1]) * 1000
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
if redis.call('HEXISTS', KEYS[2], ARGV[1]) == 1 then
  local old = redis.call('HGET', KEYS[2], ARGV[1])
  if redis.call('ZSCORE', KEYS[1], old) then return 0 end
end
if redis.call('ZCARD', KEYS[1]) >= 150 then return -1 end
redis.call('ZADD', KEYS[1], now + tonumber(ARGV[3]), ARGV[2])
redis.call('HSET', KEYS[2], ARGV[1], ARGV[2])
return 1
`;

export class SampleQueue implements ExecutionService {
  readonly queue: Queue<JudgeJob>;
  private redis: Redis;
  constructor(url: string, private catalog: Pick<CompetitionCatalog, 'detail' | 'assertActive'>) {
    this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: true, connectTimeout: 2000, retryStrategy: times => Math.min(times * 100, 1000), lazyConnect: true });
    this.redis.on('error', () => {});
    this.queue = new Queue<JudgeJob>(QUEUE_NAMES.execution, { connection: { url, maxRetriesPerRequest: 1, enableOfflineQueue: true, retryStrategy: times => Math.min(times * 100, 1000) },
      defaultJobOptions: { attempts: 1, removeOnComplete: { age: 900, count: 300 }, removeOnFail: { age: 900, count: 300 } } });
    this.queue.on('error', () => {});
  }

  async release(participantId: string, executionId: string) {
    await this.redis.eval(`
      redis.call('ZREM', KEYS[1], ARGV[2])
      if redis.call('HGET', KEYS[2], ARGV[1]) == ARGV[2] then redis.call('HDEL', KEYS[2], ARGV[1]) end
    `, 2, 'arena:execution:slots', 'arena:execution:owners', participantId, executionId);
  }

  async enqueue(participantId: string, request: ExecutionRequest) {
    const challenge = await this.catalog.detail(request.challengeId);
    const runtime = validateChallengeFiles(challenge, request.files);
    await this.catalog.assertActive(participantId, request.challengeId);
    const executionId = await this.reserve(participantId);
    try {
      await this.queue.add('sample', { executionId, participantId, request, runtime, entryFile: challenge.runtime.entryFile,
        samples: challenge.samples }, { jobId: executionId });
      return { executionId };
    } catch (err) {
      await this.release(participantId, executionId).catch(() => {});
      if (err instanceof AppError) throw err;
      throw new AppError('SERVICE_UNAVAILABLE', 'The sample execution queue is unavailable.');
    }
  }

  async reserve(participantId: string, official = false) {
    const executionId = randomUUID();
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      if (!await this.redis.exists(official ? 'arena:judging:ready' : 'arena:execution:ready')) throw new AppError('SERVICE_UNAVAILABLE', 'The requested judge worker is offline.');
      const previous = await this.redis.hget('arena:execution:owners', participantId);
      if (previous) {
        const job = await this.queue.getJob(previous);
        const state = job ? await job.getState() : 'unknown';
        if (!job || state === 'failed' || state === 'completed') await this.release(participantId, previous);
        else if (state !== 'active' && Date.now() - job.timestamp > EXECUTION_QUEUE_WAIT_MS) {
          await job.remove();
          await this.release(participantId, previous);
        }
      }
      // Trim expired waiting jobs before admitting more work after worker outages.
      await this.queue.clean(EXECUTION_QUEUE_WAIT_MS, 150, 'wait');
      const admitted = await this.redis.eval(reserve, 2, 'arena:execution:slots', 'arena:execution:owners', participantId, executionId, EXECUTION_LEASE_MS);
      if (admitted === 0) throw new AppError('RATE_LIMITED', 'Wait for your current run to finish.');
      if (admitted !== 1) throw new AppError('SERVICE_UNAVAILABLE', 'The sample queue is full. Try again shortly.');
      return executionId;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('SERVICE_UNAVAILABLE', 'The execution queue is unavailable.');
    }
  }

  async publishSubmission(job: OfficialJudgeJob) {
    try { await this.queue.add('submission', job, { jobId: job.executionId }); }
    catch { throw new AppError('SERVICE_UNAVAILABLE', 'The official judging queue is unavailable.'); }
  }

  async jobState(executionId: string) {
    const job = await this.queue.getJob(executionId);
    if (!job) return 'unknown';
    const state = await job.getState();
    if (state !== 'active' && state !== 'completed' && state !== 'failed' &&
        Date.now() - job.timestamp > EXECUTION_QUEUE_WAIT_MS) {
      await job.remove();
      await this.release(job.data.participantId, executionId);
      return 'unknown';
    }
    return state;
  }

  async getResult(participantId: string, id: string) {
    try {
      const job = await this.queue.getJob(id);
      if (!job || 'kind' in job.data || job.data.participantId !== participantId) throw new AppError('NOT_FOUND', 'Execution not found.');
      const state = await job.getState();
      if (state === 'completed') {
        // Completion can happen between loading the hash and reading its queue state.
        const result = job.returnvalue ?? (await this.queue.getJob(id))?.returnvalue;
        if (!result) throw new AppError('SERVICE_UNAVAILABLE', 'The execution result has expired.');
        return result as ExecutionResult;
      }
      if (state === 'failed') {
        await this.release(participantId, id);
        return { id, challengeId: job.data.request.challengeId, mode: job.data.request.mode, source: 'live' as const,
          status: 'unavailable' as const, compileOutput: '', stdout: '', stderr: 'The run was interrupted. Run the samples again.',
          tests: [], durationMs: job.processedOn ? (job.finishedOn ?? Date.now()) - job.processedOn : 0,
          finishedAt: new Date(job.finishedOn ?? Date.now()).toISOString() };
      }
      if (Date.now() - job.timestamp > EXECUTION_QUEUE_WAIT_MS && state !== 'active') {
        await job.remove();
        await this.release(participantId, id);
        throw new AppError('SERVICE_UNAVAILABLE', 'The queued run expired. Run the samples again.');
      }
      return { status: state === 'active' ? 'running' as const : 'queued' as const };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('SERVICE_UNAVAILABLE', 'Execution results are temporarily unavailable.');
    }
  }

  async close() {
    // Producer connections can be disconnected after HTTP requests drain. QUIT can hang after a Redis outage.
    this.redis.disconnect();
    await this.queue.disconnect();
  }
}
