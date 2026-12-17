import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Submission } from '@arena/shared';
import { ServiceError, type SubmissionService } from '../../services/types';
import { createSubmissionStore } from './submissionStore';

const queued: Submission = { id: 's1', participantId: 'p', challengeId: 'c', status: 'queued', source: 'live',
  submittedAt: '2026-12-14T06:00:00Z', maxScore: 100, passedTests: 0, totalTests: 0, results: [] };
const judged: Submission = { ...queued, status: 'judged', score: 100, passedTests: 9, totalTests: 9 };
const stores: ReturnType<typeof createSubmissionStore>[] = [];
function setup(service: Partial<SubmissionService> = {}, scope = { participantId: 'p', eventId: 'e', challengeId: 'c' }) {
  const submissions: SubmissionService = {
    list: vi.fn().mockResolvedValue([]), submit: vi.fn().mockResolvedValue(queued), get: vi.fn().mockResolvedValue(judged), ...service,
  };
  const collectFiles = vi.fn(() => [{ path: 'main.cpp', content: 'unsaved editor text' }]);
  const store = createSubmissionStore({ submissions, ...scope, collectFiles });
  stores.push(store);
  return { store, submissions, collectFiles };
}
afterEach(() => { stores.splice(0).forEach(store => store.getState().dispose()); vi.useRealTimers(); });

describe('editor submission monitoring', () => {
  it('sends current editor files once, polls without overlap, and stops after the final result', async () => {
    vi.useFakeTimers();
    let accept!: (value: Submission) => void;
    const post = vi.fn(() => new Promise<Submission>(resolve => { accept = resolve; }));
    const { store, submissions } = setup({ submit: post });
    await store.getState().load();
    const first = store.getState().submit();
    await store.getState().submit();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith({ challengeId: 'c', files: [{ path: 'main.cpp', content: 'unsaved editor text' }] });
    accept(queued);
    await first;
    expect(store.getState().submission?.status).toBe('queued');
    await store.getState().submit();
    expect(post).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.getState().submission?.score).toBe(100);
    await vi.advanceTimersByTimeAsync(10000);
    expect(submissions.get).toHaveBeenCalledTimes(1);
  });

  it('restores a pending submission after refresh without sending the code again', async () => {
    vi.useFakeTimers();
    const first = setup();
    await first.store.getState().load();
    await first.store.getState().submit();
    first.store.getState().dispose();
    const resumed = setup({ get: vi.fn().mockResolvedValueOnce(queued).mockResolvedValue(judged) });
    await resumed.store.getState().load();
    expect(resumed.store.getState().submission?.id).toBe('s1');
    expect(resumed.submissions.list).not.toHaveBeenCalled();
    expect(resumed.submissions.submit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(resumed.store.getState().submission?.score).toBe(100);
  });

  it('recovers the latest challenge result from server history when no local handle exists', async () => {
    const { store, submissions } = setup({ list: vi.fn().mockResolvedValue([
      { ...judged, id: 'other', challengeId: 'different' }, judged,
    ]) });
    await store.getState().load();
    expect(submissions.get).toHaveBeenCalledWith('s1');
    expect(store.getState().submission).toEqual(judged);
  });

  it('keeps challenge and participant results separate and ignores responses after switching away', async () => {
    let finish!: (value: Submission[]) => void;
    const old = setup({ list: () => new Promise(resolve => { finish = resolve; }) });
    const loading = old.store.getState().load();
    old.store.getState().dispose();
    const next = setup({}, { participantId: 'someone-else', eventId: 'e', challengeId: 'different' });
    await next.store.getState().load();
    finish([judged]);
    await loading;
    expect(next.store.getState().submission).toBeNull();
    expect(old.store.getState().submission).toBeNull();
    expect(old.submissions.get).not.toHaveBeenCalled();
  });

  it('retries failed status reads without resubmitting and clears the error on recovery', async () => {
    vi.useFakeTimers();
    const { store, submissions } = setup({ get: vi.fn()
      .mockRejectedValueOnce(new ServiceError('SERVICE_UNAVAILABLE', 'Offline'))
      .mockResolvedValue(judged) });
    await store.getState().load();
    await store.getState().submit();
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.getState().error).toBe('Offline');
    expect(store.getState().submission?.status).toBe('queued');
    await store.getState().refresh();
    expect(store.getState().error).toBeNull();
    expect(store.getState().submission?.score).toBe(100);
    expect(submissions.submit).toHaveBeenCalledTimes(1);
  });

  it('reports failed submission requests without fabricating a result or changing editor files', async () => {
    const { store, collectFiles } = setup({ submit: vi.fn().mockRejectedValue(new ServiceError('EVENT_NOT_LIVE', 'Event ended')) });
    await store.getState().load();
    await store.getState().submit();
    expect(store.getState().error).toBe('Event ended');
    expect(store.getState().submission).toBeNull();
    expect(collectFiles()).toEqual([{ path: 'main.cpp', content: 'unsaved editor text' }]);
  });

  it('does not let an older status response overwrite a completed result', async () => {
    vi.useFakeTimers();
    let finish!: (value: Submission) => void;
    const get = vi.fn().mockImplementationOnce(() => new Promise<Submission>(resolve => { finish = resolve; }))
      .mockResolvedValue(judged);
    const { store } = setup({ get });
    await store.getState().load();
    await store.getState().submit();
    await vi.advanceTimersByTimeAsync(1500);
    await store.getState().refresh();
    finish({ ...queued, status: 'judging' });
    await Promise.resolve();
    expect(store.getState().submission?.status).toBe('judged');
    expect(store.getState().submission?.score).toBe(100);
    await vi.advanceTimersByTimeAsync(10000);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('fetches detailed test rows when the accepted receipt already reports completion', async () => {
    const { store, submissions } = setup({ submit: vi.fn().mockResolvedValue(judged) });
    await store.getState().load();
    await store.getState().submit();
    expect(submissions.get).toHaveBeenCalledWith(judged.id);
    expect(store.getState().submission?.score).toBe(100);
  });
});
