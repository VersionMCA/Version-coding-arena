import { createStore, type StoreApi } from 'zustand/vanilla';

export interface EditorSettingsState {
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
}

export const DEFAULT_EDITOR_SETTINGS: EditorSettingsState = {
  fontSize: 14,
  tabSize: 4,
  wordWrap: false,
  minimap: false,
};

const KEY = 'arena:editor-settings';

export function clampSettings(input: Partial<EditorSettingsState>): EditorSettingsState {
  const merged = { ...DEFAULT_EDITOR_SETTINGS, ...input };
  return {
    fontSize: Math.min(24, Math.max(10, Math.round(Number(merged.fontSize)) || DEFAULT_EDITOR_SETTINGS.fontSize)),
    tabSize: [2, 4, 8].includes(Number(merged.tabSize)) ? Number(merged.tabSize) : DEFAULT_EDITOR_SETTINGS.tabSize,
    wordWrap: Boolean(merged.wordWrap),
    minimap: Boolean(merged.minimap),
  };
}

function read(): EditorSettingsState {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? clampSettings(JSON.parse(raw) as Partial<EditorSettingsState>) : DEFAULT_EDITOR_SETTINGS;
  } catch {
    return DEFAULT_EDITOR_SETTINGS;
  }
}

export interface EditorSettingsStore extends EditorSettingsState {
  update(patch: Partial<EditorSettingsState>): void;
  reset(): void;
}

export function createSettingsStore(): StoreApi<EditorSettingsStore> {
  return createStore<EditorSettingsStore>()((set, get) => {
    const persist = () => {
      const { fontSize, tabSize, wordWrap, minimap } = get();
      try {
        window.localStorage.setItem(KEY, JSON.stringify({ fontSize, tabSize, wordWrap, minimap }));
      } catch {
        /* settings simply won't persist */
      }
    };
    return {
      ...read(),
      update(patch) {
        set(clampSettings({ ...get(), ...patch }));
        persist();
      },
      reset() {
        set(DEFAULT_EDITOR_SETTINGS);
        persist();
      },
    };
  });
}
