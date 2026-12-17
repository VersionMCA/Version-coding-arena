import { createStore, type StoreApi } from 'zustand/vanilla';
import { AI_MODES, MAX_AI_PROMPT_CHARS, type AIMessage, type AIMode, type AIUsage, type AIRequest, type AIJob } from '@arena/shared';
import type { AIService } from '../../services/types';
import { uuid } from '../../lib/uuid';

export interface AIEditorBridge {
  activePath(): string | null;
  collectFiles(): Array<{ path: string; content: string }>;
  latestExecutionId(): string | undefined;
}
export interface AIStoreDeps { ai: AIService; challengeId: string; participantId?: string; eventId?: string; editor: AIEditorBridge }
export interface AIStore {
  mode: AIMode; messages: AIMessage[]; usage: AIUsage | null;
  sending: boolean; loading: boolean; phase: string; error: string | null; context: string[];
  requestId: string | null;
  refreshUsage(): Promise<void>;
  load(): Promise<void>;
  switchMode(mode: AIMode): Promise<void>;
  send(input: { prompt: string; shareCode?: boolean }): Promise<void>;
  retry(): Promise<void>;
  stop(): Promise<void>;
  clear(): Promise<void>;
  dispose(): void;
}
export function createAIStore(deps: AIStoreDeps): StoreApi<AIStore> {
  let generation = 0, controller: AbortController | undefined, retryRequest: AIRequest | undefined;
  let retryFresh = false;
  const stopTokens = new Set<number>();
  const modeKey = deps.participantId && deps.eventId ? `arena:ai-mode:${deps.participantId}:${deps.eventId}:${deps.challengeId}` : null;
  let initialMode: AIMode = 'explain';
  try { const value = modeKey && localStorage.getItem(modeKey); if (AI_MODES.includes(value as AIMode)) initialMode = value as AIMode; } catch { /* Preferences are optional. */ }
  const errorText = (error: unknown) => error instanceof Error ? error.message : 'AI request failed. Try again.';
  return createStore<AIStore>()((set, get) => {
    const query = () => ({ challengeId: deps.challengeId, mode: get().mode });
    const update = (job: AIJob) => set({ usage: job.usage, context: job.context, requestId: job.id,
      phase: job.status === 'QUEUED' ? 'Waiting in queue…' : 'Generating…' });
    const follow = async (job: AIJob, token: number, signal: AbortSignal) => {
      const result = ['QUEUED', 'RUNNING'].includes(job.status) ? await deps.ai.follow(job.id, current => {
        if (generation === token) update(current);
      }, signal) : job;
      if (generation !== token) return;
      retryRequest = result.status === 'FAILED' || result.status === 'CANCELLED' ? retryRequest && { ...retryRequest, requestId: uuid() } : undefined;
      retryFresh = result.status === 'FAILED' || result.status === 'CANCELLED';
      const conversation = await deps.ai.conversation(query());
      if (generation === token) set({ ...conversation, sending: false, requestId: null, error: result.error ?? null, phase: '', context: result.context });
    };
    const dispatch = async (request: AIRequest) => {
      const token = ++generation;
      controller?.abort(); controller = new AbortController();
      retryRequest = request;
      retryFresh = false;
      set({ sending: true, error: null, phase: 'Sending…', requestId: null,
        messages: [...get().messages, { id: request.requestId, role: 'user', content: request.prompt, createdAt: new Date().toISOString() }] });
      try {
        let job = await deps.ai.ask(request);
        if (stopTokens.delete(token)) job = await deps.ai.cancel(job.id);
        if (generation !== token) return;
        update(job);
        await follow(job, token, controller.signal);
      } catch (error) {
        if (generation === token) set({ sending: false, requestId: null, error: errorText(error), phase: '' });
        await get().refreshUsage();
      } finally { stopTokens.delete(token); }
    };
    return {
      mode: initialMode, messages: [], usage: null, sending: false, loading: false, phase: '', error: null, context: [], requestId: null,
      async refreshUsage() {
        try { set({ usage: await deps.ai.getUsage() }); } catch { /* Keep the last known allowance. */ }
      },
      async load() {
        const token = ++generation;
        controller?.abort(); controller = new AbortController();
        set({ loading: true, error: null, context: [], messages: [] });
        try {
          const conversation = await deps.ai.conversation(query());
          if (generation !== token) return;
          set({ messages: conversation.messages, usage: conversation.usage, loading: false, sending: !!conversation.activeRequestId });
          if (conversation.activeRequestId) {
            const active: AIJob = { id: conversation.activeRequestId, status: 'RUNNING', message: '', context: [], references: [], usage: conversation.usage };
            update(active); await follow(active, token, controller.signal);
          }
        } catch (error) { if (generation === token) set({ loading: false, sending: false, error: errorText(error) }); }
      },
      async switchMode(mode) {
        if (get().sending) return;
        try { if (modeKey) localStorage.setItem(modeKey, mode); } catch { /* Preferences are optional. */ }
        retryRequest = undefined; set({ mode, messages: [], error: null, context: [] }); await get().load();
      },
      async send({ prompt, shareCode = false }) {
        const text = prompt.trim(), mode = get().mode;
        if (!text || text.length > MAX_AI_PROMPT_CHARS || get().sending || get().loading) return;
        if (get().usage?.enabled === false) { set({ error: get().usage?.reason ?? 'AI assistance is disabled.' }); return; }
        if (get().usage && get().usage!.remaining <= 0) { set({ error: 'Your AI allowance is used up.' }); return; }
        const code = ['debug', 'optimize', 'review'].includes(mode) || (mode === 'hint' && shareCode);
        const executionId = ['debug', 'optimize'].includes(mode) ? deps.editor.latestExecutionId() : undefined;
        await dispatch({ requestId: uuid(), challengeId: deps.challengeId, mode, prompt: text,
          activePath: code ? deps.editor.activePath() : null, context: code ? deps.editor.collectFiles() : [],
          ...(executionId ? { executionId } : {}) });
      },
      async retry() {
        if (retryRequest && !get().sending) {
          // A lost HTTP acknowledgement reuses its id; known provider failures receive a new id.
          const request = retryRequest;
          if (retryFresh) { await get().send({ prompt: request.prompt, shareCode: request.context.length > 0 }); return; }
          set({ messages: get().messages.filter(message => message.id !== request.requestId) });
          await dispatch(request);
        } else await get().load();
      },
      async stop() {
        stopTokens.add(generation);
        if (get().requestId) {
          try { await deps.ai.cancel(get().requestId!); } catch (error) { set({ error: errorText(error) }); }
        }
      },
      async clear() {
        stopTokens.add(generation); ++generation; controller?.abort(); retryRequest = undefined;
        set({ loading: true, error: null });
        try { const conversation = await deps.ai.clear(query()); set({ messages: conversation.messages, usage: conversation.usage, sending: false, loading: false, context: [], requestId: null }); }
        catch (error) { set({ loading: false, error: errorText(error) }); }
      },
      dispose() { ++generation; controller?.abort(); },
    };
  });
}
