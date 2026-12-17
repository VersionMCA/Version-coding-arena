import { beforeEach, expect, it, vi } from 'vitest';
import type { Challenge, ExecutionResult } from '@arena/shared';
import { SampleQueue } from './sampleQueue';

const mock = vi.hoisted(() => ({
  getJob: vi.fn(), eval: vi.fn(), hget: vi.fn(), exists: vi.fn(), clean: vi.fn(), add: vi.fn(), disconnect: vi.fn(),
}));
vi.mock('bullmq', () => ({ Queue: class {
  getJob = mock.getJob;
  clean = mock.clean;
  add = mock.add;
  disconnect = mock.disconnect;
  on() { return this; }
} }));
vi.mock('ioredis', () => ({ Redis: class {
  status = 'ready';
  eval = mock.eval;
  hget = mock.hget;
  exists = mock.exists;
  disconnect = mock.disconnect;
  on() { return this; }
} }));
const challenge: Challenge = {
  id: 'ch', slug: 'ch', title: 'Test', summary: '', description: '', difficulty: 'easy', tags: [], version: 1, maxScore: 1,
  runtime: { language: 'python', label: 'Python', entryFile: 'main.py' }, requirements: [], instructions: [],
  permissions: { canCreateFiles: false, canRenameFiles: false, canDeleteFiles: false },
  files: [{ path: 'main.py', content: 'print(1)', language: 'python', editable: true }], samples: [],
};
const build = () => new SampleQueue('redis://localhost', { detail: vi.fn().mockResolvedValue(challenge), assertActive: vi.fn().mockResolvedValue(new Date()) });
beforeEach(() => { vi.resetAllMocks(); mock.eval.mockResolvedValue(1); mock.exists.mockResolvedValue(1); });

it('reloads the result when completion races with the first hash read', async () => {
  const result = { id: 'execution', status: 'completed' } as ExecutionResult;
  mock.getJob.mockResolvedValueOnce({ data: { participantId: 'p' }, getState: async () => 'completed', returnvalue: null })
    .mockResolvedValueOnce({ returnvalue: result });
  expect(await build().getResult('p', 'execution')).toBe(result);
});
it('releases a failed reservation and returns a valid terminal unavailable result', async () => {
  mock.getJob.mockResolvedValue({ data: { participantId: 'p', request: { challengeId: 'ch', mode: 'sample' } },
    getState: async () => 'failed', processedOn: 100, finishedOn: 200 });
  const result = await build().getResult('p', 'execution');
  expect(result).toMatchObject({ status: 'unavailable', tests: [], stdout: '', durationMs: 100 });
  expect(mock.eval).toHaveBeenCalled();
});
it('reconciles a crashed worker slot before admitting the participant again', async () => {
  mock.hget.mockResolvedValue('old');
  mock.getJob.mockResolvedValue({ getState: async () => 'failed' });
  const response = await build().enqueue('p', { challengeId: 'ch', mode: 'sample', files: [{ path: 'main.py', content: 'print(1)' }] });
  expect(response.executionId).toBeTruthy();
  expect(mock.eval).toHaveBeenCalledTimes(2);
});
it('disconnects cleanly when Redis is unavailable during shutdown', async () => {
  await expect(build().close()).resolves.toBeUndefined();
  expect(mock.disconnect).toHaveBeenCalled();
});
