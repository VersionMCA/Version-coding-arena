import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AIMessage, AIPatch, AIUsage } from '@arena/shared';
import { MAX_AI_PROMPT_CHARS } from '@arena/shared';
import type { AIService } from '../../services/types';
import { applyPatch } from './patch';

export interface AIEditorBridge {
  activePath(): string | null;
  /** Current text of a file, or undefined if it does not exist. */
  readFile(path: string): string | undefined;
  replaceContent(path: string, content: string): { ok: true } | { ok: false; reason: string };
}

export interface AIStoreDeps {
  ai: AIService;
  challengeId: string;
  editor: AIEditorBridge;
  newId?: () => string;
  now?: () => Date;
}

export interface AppliedPatch {
  path: string;
  previousContent: string;
}

export interface AIStore {
  messages: AIMessage[];
  usage: AIUsage | null;
  sending: boolean;
  /** patchId -> info needed to undo it. Present only while the patch is applied. */
  applied: Record<string, AppliedPatch>;
  patchErrors: Record<string, string>;
  refreshUsage(): Promise<void>;
  send(input: { prompt: string; includeActiveFile: boolean; wantsPatch: boolean }): Promise<void>;
  applyPatchById(patch: AIPatch): void;
  undoPatch(patchId: string): void;
}

let counter = 0;
const defaultId = () => `m-${Date.now().toString(36)}-${++counter}`;

export function createAIStore(deps: AIStoreDeps): StoreApi<AIStore> {
  const newId = deps.newId ?? defaultId;
  const now = deps.now ?? (() => new Date());

  return createStore<AIStore>()((set, get) => ({
    messages: [],
    usage: null,
    sending: false,
    applied: {},
    patchErrors: {},

    async refreshUsage() {
      try {
        set({ usage: await deps.ai.getUsage() });
      } catch {
        /* usage stays unknown; the panel shows "unavailable" */
      }
    },

    async send({ prompt, includeActiveFile, wantsPatch }) {
      const text = prompt.trim();
      if (!text || get().sending) return;
      if (text.length > MAX_AI_PROMPT_CHARS) return;
      const usage = get().usage;
      const userMessage: AIMessage = { id: newId(), role: 'user', content: text, createdAt: now().toISOString() };
      if (usage && usage.remaining <= 0) {
        set((s) => ({
          messages: [
            ...s.messages,
            userMessage,
            { id: newId(), role: 'assistant', content: '', createdAt: now().toISOString(), error: 'Your AI budget is used up.' },
          ],
        }));
        return;
      }
      set((s) => ({ messages: [...s.messages, userMessage], sending: true }));

      const activePath = deps.editor.activePath();
      const context =
        includeActiveFile && activePath
          ? [{ path: activePath, content: deps.editor.readFile(activePath) ?? '' }]
          : [];
      try {
        const response = await deps.ai.ask({ challengeId: deps.challengeId, prompt: text, activePath, context, wantsPatch });
        set((s) => ({
          sending: false,
          usage: response.usage,
          messages: [
            ...s.messages,
            { id: response.id, role: 'assistant', content: response.message, createdAt: now().toISOString(), patches: response.patches },
          ],
        }));
      } catch (error) {
        set((s) => ({
          sending: false,
          messages: [
            ...s.messages,
            {
              id: newId(),
              role: 'assistant',
              content: '',
              createdAt: now().toISOString(),
              error: error instanceof Error ? error.message : 'The AI request failed.',
            },
          ],
        }));
      }
    },

    applyPatchById(patch) {
      const current = deps.editor.readFile(patch.path);
      if (current === undefined) {
        set((s) => ({ patchErrors: { ...s.patchErrors, [patch.id]: `${patch.path} no longer exists.` } }));
        return;
      }
      const result = applyPatch(current, patch);
      if (!result.ok) {
        set((s) => ({ patchErrors: { ...s.patchErrors, [patch.id]: result.reason } }));
        return;
      }
      const write = deps.editor.replaceContent(patch.path, result.content);
      if (!write.ok) {
        set((s) => ({ patchErrors: { ...s.patchErrors, [patch.id]: write.reason } }));
        return;
      }
      set((s) => {
        const { [patch.id]: _gone, ...errors } = s.patchErrors;
        return { applied: { ...s.applied, [patch.id]: { path: patch.path, previousContent: current } }, patchErrors: errors };
      });
    },

    undoPatch(patchId) {
      const info = get().applied[patchId];
      if (!info) return;
      deps.editor.replaceContent(info.path, info.previousContent);
      set((s) => {
        const { [patchId]: _gone, ...rest } = s.applied;
        return { applied: rest };
      });
    },
  }));
}
