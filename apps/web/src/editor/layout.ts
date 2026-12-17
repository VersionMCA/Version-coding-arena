import { createStore } from 'zustand/vanilla';

export const LAYOUT_KEY = 'arena:workspace-layout:v1';
export const SIZE_LIMITS = {
  problemWidth: [200, 520], aiWidth: [220, 480], filesWidth: [140, 360],
  filesHeight: [80, 280], resultsHeight: [100, 600],
} as const;
export type LayoutSize = keyof typeof SIZE_LIMITS;
export type LayoutPanel = 'showProblem' | 'showAI' | 'showFiles' | 'showResults';
export type WorkspaceLayout = Record<LayoutSize, number> & Record<LayoutPanel, boolean>;
export const DEFAULT_LAYOUT: WorkspaceLayout = {
  problemWidth: 288, aiWidth: 264, filesWidth: 176, filesHeight: 128, resultsHeight: 240,
  showProblem: true, showAI: true, showFiles: true, showResults: true,
};

export function normalizeLayout(value: unknown): WorkspaceLayout {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const result = { ...DEFAULT_LAYOUT };
  for (const key of Object.keys(SIZE_LIMITS) as LayoutSize[]) {
    const n = input[key], [min, max] = SIZE_LIMITS[key];
    if (typeof n === 'number' && Number.isFinite(n)) result[key] = Math.round(Math.max(min, Math.min(max, n)));
  }
  for (const key of ['showProblem', 'showAI', 'showFiles', 'showResults'] as const) {
    if (typeof input[key] === 'boolean') result[key] = input[key];
  }
  return result;
}

/** Fit saved preferences to this screen without replacing the user's preferred dimensions. */
export function fitSidePanels(layout: WorkspaceLayout, width: number) {
  const problem = layout.showProblem ? layout.problemWidth : 0;
  const ai = layout.showAI ? layout.aiWidth : 0;
  const handles = (Number(layout.showProblem) + Number(layout.showAI)) * 12;
  const budget = Math.max(0, width - 24 - handles - 480);
  if (!width || problem + ai <= budget) return { problem, ai };
  const minProblem = layout.showProblem ? 200 : 0, minAI = layout.showAI ? 220 : 0;
  const spare = Math.max(0, budget - minProblem - minAI);
  const requested = problem + ai - minProblem - minAI;
  const ratio = requested ? Math.min(1, spare / requested) : 0;
  return { problem: minProblem + (problem - minProblem) * ratio, ai: minAI + (ai - minAI) * ratio };
}

export interface WorkspaceLayoutStore extends WorkspaceLayout {
  resize(key: LayoutSize, value: number): void;
  commit(): void;
  show(panel: LayoutPanel, visible: boolean): void;
  focus(): void;
  reset(): void;
}
export function createLayoutStore(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let initial = DEFAULT_LAYOUT;
  let backend = storage;
  try { backend ??= window.localStorage; initial = normalizeLayout(JSON.parse(backend.getItem(LAYOUT_KEY) ?? 'null')); } catch { /* Defaults survive blocked/corrupt storage. */ }
  return createStore<WorkspaceLayoutStore>()((set, get) => {
    const commit = () => {
      try { backend?.setItem(LAYOUT_KEY, JSON.stringify(normalizeLayout(get()))); } catch { /* Layout still works without storage. */ }
    };
    return { ...initial, commit,
      resize(key, value) { set(normalizeLayout({ ...get(), [key]: value })); },
      show(panel, visible) { set({ [panel]: visible }); commit(); },
      focus() { set({ showProblem: false, showAI: false, showResults: false, showFiles: true }); commit(); },
      reset() { set({ ...DEFAULT_LAYOUT }); commit(); },
    };
  });
}
