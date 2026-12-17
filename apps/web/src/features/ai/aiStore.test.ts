import { describe, expect, it, vi } from 'vitest';
import type { AIConversation, AIJob, AIMode } from '@arena/shared';
import { AI_MODES } from '@arena/shared';
import type { AIService } from '../../services/types';
import { createAIStore } from './aiStore';

function fixture() {
  const usage = { used: 0, budget: 15, remaining: 15, enabled: true };
  const job: AIJob = { id: 'j', status: 'COMPLETED', message: 'Consider the boundary.', context: ['main.py'], references: [], usage };
  const conversation: AIConversation = { messages: [], usage };
  const ai: AIService = { ask: vi.fn().mockResolvedValue(job), getUsage: vi.fn().mockResolvedValue(usage),
    conversation: vi.fn().mockResolvedValue(conversation), clear: vi.fn().mockResolvedValue(conversation),
    follow: vi.fn().mockResolvedValue(job), cancel: vi.fn().mockResolvedValue({ ...job, status: 'CANCELLED' }) };
  const editor = { activePath: () => 'main.py', collectFiles: vi.fn(() => [{ path: 'main.py', content: '# unsaved live text' }, { path: 'helper.py', content: 'x = 1' }]), latestExecutionId: () => '88888888-8888-4888-8888-888888888888' };
  return { ai, editor, usage, job, store: createAIStore({ ai, editor, challengeId: 'c' }) };
}
describe('mentoring conversation state', () => {
  it.each(AI_MODES)('sends only permitted current context in %s mode', async mode => {
    const { store, ai, editor } = fixture();
    await store.getState().switchMode(mode);
    await store.getState().send({ prompt: 'Help me understand this.' });
    const request = vi.mocked(ai.ask).mock.calls[0]![0];
    expect(request.mode).toBe(mode);
    const code = ['debug', 'optimize', 'review'].includes(mode);
    expect(request.context).toHaveLength(code ? 2 : 0);
    expect(editor.collectFiles).toHaveBeenCalledTimes(code ? 1 : 0);
    expect(!!request.executionId).toBe(['debug', 'optimize'].includes(mode));
    expect(request).not.toHaveProperty('wantsPatch');
  });
  it('loads isolated history on every mode switch and supports clear without inventing allowance', async () => {
    const { store, ai } = fixture();
    await store.getState().switchMode('debug');
    expect(ai.conversation).toHaveBeenLastCalledWith({ challengeId: 'c', mode: 'debug' });
    await store.getState().switchMode('syntax');
    expect(store.getState().messages).toEqual([]);
    await store.getState().clear();
    expect(ai.clear).toHaveBeenCalledWith({ challengeId: 'c', mode: 'syntax' });
    expect(store.getState().usage?.remaining).toBe(15);
  });
  it('keeps Syntax free of workspace and other-mode messages after a Debug conversation', async () => {
    const { store, ai } = fixture();
    await store.getState().switchMode('debug'); await store.getState().send({ prompt: 'Check my loop.' });
    await store.getState().switchMode('syntax'); await store.getState().send({ prompt: 'Explain range.' });
    expect(vi.mocked(ai.ask).mock.calls[1]![0]).toMatchObject({ mode: 'syntax', activePath: null, context: [] });
  });
  it('reuses an id after a lost admission acknowledgement', async () => {
    const { store, ai } = fixture();
    vi.mocked(ai.ask).mockRejectedValueOnce(new Error('network interruption'));
    await store.getState().send({ prompt: 'Explain a list.' });
    await store.getState().retry();
    expect(vi.mocked(ai.ask).mock.calls[1]![0].requestId).toBe(vi.mocked(ai.ask).mock.calls[0]![0].requestId);
  });
  it('uses fresh editor context when retrying a known failed generation', async () => {
    const { store, ai, job, editor } = fixture();
    await store.getState().switchMode('debug');
    vi.mocked(ai.ask).mockResolvedValueOnce({ ...job, status: 'FAILED', error: 'Credit refunded.' });
    await store.getState().send({ prompt: 'Check my expression.' });
    editor.collectFiles.mockReturnValue([{ path: 'main.py', content: '# newly edited text' }]);
    await store.getState().retry();
    const calls = vi.mocked(ai.ask).mock.calls;
    expect(calls[1]![0].requestId).not.toBe(calls[0]![0].requestId);
    expect(calls[1]![0].context[0]!.content).toBe('# newly edited text');
  });
  it('restores an active request after refresh and follows its saved result', async () => {
    const { store, ai, usage } = fixture();
    vi.mocked(ai.conversation).mockResolvedValueOnce({ messages: [], activeRequestId: 'j', usage });
    await store.getState().load();
    expect(ai.follow).toHaveBeenCalledWith('j', expect.any(Function), expect.any(AbortSignal));
    expect(ai.ask).not.toHaveBeenCalled();
    expect(store.getState().sending).toBe(false);
  });
  it('does not send when disabled or exhausted', async () => {
    const { store, ai } = fixture();
    vi.mocked(ai.getUsage).mockResolvedValue({ used: 15, budget: 15, remaining: 0 });
    await store.getState().refreshUsage(); await store.getState().send({ prompt: 'Explain.' });
    expect(ai.ask).not.toHaveBeenCalled(); expect(store.getState().error).toMatch(/allowance/);
  });
  it('ignores a slow response from a previous mode', async () => {
    const { store, ai, usage } = fixture();
    let resolve!: (value: AIConversation) => void;
    vi.mocked(ai.conversation).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const first = store.getState().load();
    await store.getState().switchMode('review' as AIMode);
    resolve({ messages: [{ id: 'old', role: 'assistant', content: 'Old mode', createdAt: '' }], usage }); await first;
    expect(store.getState().messages).toEqual([]);
  });
  it('remembers the mode only within the participant/event/challenge preference scope', async () => {
    const { ai, editor } = fixture();
    const deps = { ai, editor, challengeId: 'mode-pref', participantId: 'a', eventId: 'e' };
    await createAIStore(deps).getState().switchMode('debug');
    expect(createAIStore(deps).getState().mode).toBe('debug');
    expect(createAIStore({ ...deps, participantId: 'b' }).getState().mode).toBe('explain');
    localStorage.removeItem('arena:ai-mode:a:e:mode-pref');
  });
  it('cancels a request even when Stop is clicked before admission responds', async () => {
    const { ai, store, job } = fixture();
    let resolve!: (value: AIJob) => void;
    vi.mocked(ai.ask).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const sending = store.getState().send({ prompt: 'Explain a tuple.' });
    await store.getState().stop(); resolve({ ...job, status: 'QUEUED' }); await sending;
    expect(ai.cancel).toHaveBeenCalledWith(job.id); expect(ai.follow).not.toHaveBeenCalled();
    expect(store.getState().sending).toBe(false);
  });
});
