import { describe, expect, it, vi } from 'vitest';
import type { AIResponse } from '@arena/shared';
import { MockAIService } from '../../adapters/mock/mockAIService';
import type { AIService } from '../../services/types';
import { createAIStore, type AIEditorBridge } from './aiStore';

function bridge(initial = 'a\nb\nc'): AIEditorBridge & { text: string } {
  const b = {
    text: initial,
    activePath: () => 'f.js',
    readFile: (p: string) => (p === 'f.js' ? b.text : undefined),
    replaceContent: (_p: string, c: string) => {
      b.text = c;
      return { ok: true as const };
    },
  };
  return b;
}

const response: AIResponse = {
  id: 'r1',
  message: 'Try this',
  usage: { used: 1, budget: 3, remaining: 2 },
  patches: [{ id: 'pt', path: 'f.js', description: 'fix', edits: [{ startLine: 2, endLine: 2, replacement: 'B' }] }],
};

describe('aiStore', () => {
  it('shows an honest error when the service is unavailable and does not touch usage', async () => {
    const store = createAIStore({ ai: new MockAIService(), challengeId: 'c', editor: bridge() });
    await store.getState().refreshUsage();
    await store.getState().send({ prompt: 'help', includeActiveFile: true, wantsPatch: false });
    const { messages, usage, sending } = store.getState();
    expect(sending).toBe(false);
    expect(messages).toHaveLength(2);
    expect(messages[1]?.error).toMatch(/not connected/);
    expect(usage?.used).toBe(0);
  });

  it('sends only the active file when sharing is enabled', async () => {
    const ask = vi.fn().mockResolvedValue(response);
    const ai: AIService = { ask, getUsage: async () => response.usage };
    const store = createAIStore({ ai, challengeId: 'c', editor: bridge() });
    await store.getState().send({ prompt: ' hi ', includeActiveFile: true, wantsPatch: true });
    expect(ask).toHaveBeenCalledWith({ challengeId: 'c', prompt: 'hi', activePath: 'f.js', context: [{ path: 'f.js', content: 'a\nb\nc' }], wantsPatch: true });
    await store.getState().send({ prompt: 'again', includeActiveFile: false, wantsPatch: false });
    expect(ask.mock.calls[1]?.[0].context).toEqual([]);
    expect(store.getState().usage).toEqual(response.usage);
  });

  it('refuses locally when the budget is exhausted', async () => {
    const ask = vi.fn();
    const ai: AIService = { ask, getUsage: async () => ({ used: 3, budget: 3, remaining: 0 }) };
    const store = createAIStore({ ai, challengeId: 'c', editor: bridge() });
    await store.getState().refreshUsage();
    await store.getState().send({ prompt: 'x', includeActiveFile: false, wantsPatch: false });
    expect(ask).not.toHaveBeenCalled();
    expect(store.getState().messages[1]?.error).toMatch(/budget/);
  });

  it('applies and undoes a patch', async () => {
    const editor = bridge();
    const store = createAIStore({ ai: { ask: async () => response, getUsage: async () => response.usage }, challengeId: 'c', editor });
    const patch = response.patches[0]!;
    store.getState().applyPatchById(patch);
    expect(editor.text).toBe('a\nB\nc');
    expect(store.getState().applied['pt']).toBeDefined();
    store.getState().undoPatch('pt');
    expect(editor.text).toBe('a\nb\nc');
    expect(store.getState().applied['pt']).toBeUndefined();
  });

  it('reports a patch that no longer fits the file', () => {
    const editor = bridge('only one line');
    const store = createAIStore({ ai: new MockAIService(), challengeId: 'c', editor });
    store.getState().applyPatchById({ id: 'bad', path: 'f.js', description: '', edits: [{ startLine: 5, endLine: 6, replacement: 'x' }] });
    expect(store.getState().patchErrors['bad']).toMatch(/beyond the end/);
    expect(editor.text).toBe('only one line');
  });
});
