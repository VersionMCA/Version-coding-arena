import { AppError } from '../lib/errors';

export interface JobQueue<T> {
  enqueue(job: T): Promise<void>;
  /** Jobs waiting or active. */
  depth(): Promise<number>;
}

/**
 * Rejects work once the queue is `limit` deep instead of letting it grow without bound, so a burst from
 * 150 participants degrades into a clear "try again" message rather than minutes of silent latency.
 */
export class BoundedJobQueue<T> implements JobQueue<T> {
  constructor(
    private readonly inner: JobQueue<T>,
    private readonly limit: number,
    private readonly label: string,
  ) {}

  async enqueue(job: T): Promise<void> {
    if ((await this.inner.depth()) >= this.limit) {
      throw new AppError('SERVICE_UNAVAILABLE', `The ${this.label} queue is full. Wait a few seconds and try again.`);
    }
    await this.inner.enqueue(job);
  }

  depth(): Promise<number> {
    return this.inner.depth();
  }
}

/** BullMQ adapter. UNTESTED against live Redis in the foundation build. Workers consume QUEUE_NAMES from @arena/shared. */
export async function createBullQueue<T>(name: string, redisUrl: string): Promise<JobQueue<T>> {
  const { Queue } = await import('bullmq');
  const queue = new Queue(name, {
    connection: { url: redisUrl, maxRetriesPerRequest: null },
    defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 1000, attempts: 1 },
  });
  return {
    async enqueue(job: T) {
      await queue.add(name, job as object);
    },
    async depth() {
      const counts = await queue.getJobCounts('waiting', 'active', 'delayed');
      return (counts.waiting ?? 0) + (counts.active ?? 0) + (counts.delayed ?? 0);
    },
  };
}
