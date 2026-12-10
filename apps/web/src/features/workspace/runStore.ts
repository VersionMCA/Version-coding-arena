import { createStore, type StoreApi } from 'zustand/vanilla';
import type { OutputState } from '../../editor';
import { ServiceError, type ExecutionService } from '../../services/types';

export interface RunStoreDeps {
  execution: ExecutionService;
  challengeId: string;
  /** Returns the current files, flushing unsaved editor text first. */
  collectFiles: () => Array<{ path: string; content: string }>;
}

export interface RunStore {
  output: OutputState;
  run(mode: 'compile' | 'sample'): Promise<void>;
}

/** Holds the latest execution outcome. Ignores a new run while one is in flight. */
export function createRunStore(deps: RunStoreDeps): StoreApi<RunStore> {
  return createStore<RunStore>()((set, get) => ({
    output: { status: 'idle' },
    async run(mode) {
      if (get().output.status === 'running') return;
      set({ output: { status: 'running', mode } });
      try {
        const result = await deps.execution.run({
          challengeId: deps.challengeId,
          mode,
          files: deps.collectFiles(),
        });
        set({ output: { status: 'done', result } });
      } catch (error) {
        const message =
          error instanceof ServiceError || error instanceof Error ? error.message : 'The run failed unexpectedly.';
        set({ output: { status: 'error', message } });
      }
    },
  }));
}
