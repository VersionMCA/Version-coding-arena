import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AIJob } from '@arena/shared';
import { httpAI } from './ai';

const job = (status: AIJob['status']): AIJob => ({ id: 'owned-job', status, message: status === 'COMPLETED' ? 'Check the boundary.' : '',
  context: ['main.py'], references: [], usage: { used: 1, budget: 15, remaining: 14 } });

afterEach(() => vi.useRealTimers());

describe('AI transport through a Quick Tunnel', () => {
  it('polls an existing job to completion without opening SSE or submitting another request', async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockResolvedValueOnce(job('QUEUED')).mockResolvedValueOnce(job('RUNNING')).mockResolvedValueOnce(job('COMPLETED'));
    const stream = vi.fn(), update = vi.fn(), signal = new AbortController().signal;
    const result = httpAI(request, stream, true).follow('owned-job', update, signal);
    await vi.runAllTimersAsync();
    expect((await result).status).toBe('COMPLETED');
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls.every(([path, init]) => path === '/ai/requests/owned-job' && init.signal === signal && !init.method)).toBe(true);
    expect(stream).not.toHaveBeenCalled();
    expect(update.mock.calls.map(([value]) => value.status)).toEqual(['QUEUED', 'RUNNING', 'COMPLETED']);
  });

  it('stops polling when the participant leaves or cancels', async () => {
    vi.useFakeTimers();
    const controller = new AbortController(), request = vi.fn().mockResolvedValue(job('RUNNING'));
    const result = httpAI(request, vi.fn(), true).follow('owned-job', vi.fn(), controller.signal);
    const stopped = expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await Promise.resolve(); controller.abort();
    await stopped; await vi.runAllTimersAsync();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('keeps provider failures terminal instead of retrying the generation', async () => {
    const request = vi.fn().mockResolvedValue({ ...job('FAILED'), error: 'Credit refunded.' });
    expect((await httpAI(request, vi.fn(), true).follow('owned-job', vi.fn(), new AbortController().signal)).status).toBe('FAILED');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('bounds waiting and lets the participant recover an already accepted job', async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockResolvedValue(job('RUNNING'));
    const result = httpAI(request, vi.fn(), true).follow('owned-job', vi.fn(), new AbortController().signal);
    const timedOut = expect(result).rejects.toThrow('Refresh to recover');
    await vi.runAllTimersAsync(); await timedOut;
    expect(request).toHaveBeenCalledTimes(180);
  });

  it('preserves SSE outside Quick Tunnels', async () => {
    const request = vi.fn(), stream = vi.fn().mockResolvedValue(new Response(`data: ${JSON.stringify(job('COMPLETED'))}\n\n`));
    expect((await httpAI(request, stream, false).follow('owned-job', vi.fn(), new AbortController().signal)).status).toBe('COMPLETED');
    expect(stream).toHaveBeenCalledTimes(1); expect(request).not.toHaveBeenCalled();
  });
});
