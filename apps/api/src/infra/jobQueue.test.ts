import { describe, expect, it } from 'vitest';
import { BoundedJobQueue, type JobQueue } from './jobQueue';

function fake(): JobQueue<string> & { jobs: string[] } {
  const jobs: string[] = [];
  return { jobs, enqueue: async (j) => void jobs.push(j), depth: async () => jobs.length };
}

describe('BoundedJobQueue', () => {
  it('accepts work below the limit and rejects at the limit', async () => {
    const inner = fake();
    const q = new BoundedJobQueue(inner, 2, 'execution');
    await q.enqueue('a');
    await q.enqueue('b');
    await expect(q.enqueue('c')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(inner.jobs).toEqual(['a', 'b']);
  });
});
