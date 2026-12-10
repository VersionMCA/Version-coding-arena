import type { Monaco } from './monacoEntry';

let pending: Promise<Monaco> | null = null;

/** Loads Monaco once per page. A failed load is not cached so the UI can retry. */
export function loadMonaco(): Promise<Monaco> {
  if (!pending) {
    pending = import('./monacoEntry')
      .then((m) => m.monaco)
      .catch((error: unknown) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

export type { Monaco };
