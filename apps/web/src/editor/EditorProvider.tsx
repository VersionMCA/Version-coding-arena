import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import type { Challenge } from '@arena/shared';
import { useServices } from '../services/ServicesContext';
import type { EditorController } from './runtime/EditorController';
import { createSettingsStore, type EditorSettingsStore } from './settings';
import { createLayoutStore, type WorkspaceLayoutStore } from './layout';
import { createEditorStore } from './state/editorStore';
import type { EditorStore } from './state/types';

export interface EditorContextValue {
  store: StoreApi<EditorStore>;
  settingsStore: StoreApi<EditorSettingsStore>;
  layoutStore: StoreApi<WorkspaceLayoutStore>;
  controllerRef: MutableRefObject<EditorController | null>;
  /** Latest run/submit callbacks, read by keyboard shortcuts inside Monaco. */
  commandsRef: MutableRefObject<{ onRun: () => void }>;
}

const EditorContext = createContext<EditorContextValue | null>(null);

interface ProviderProps {
  challenge: Challenge;
  participantId: string;
  eventId: string;
  onRun?: () => void;
  autosaveDelayMs?: number;
  children: ReactNode;
}

/** Owns the editor store for one challenge. Remount (via `key`) when the challenge changes. */
export function EditorProvider({ challenge, participantId, eventId, onRun, autosaveDelayMs, children }: ProviderProps) {
  const { workspaceStorage } = useServices();
  const controllerRef = useRef<EditorController | null>(null);
  const commandsRef = useRef<{ onRun: () => void }>({ onRun: () => undefined });
  if (onRun) commandsRef.current.onRun = onRun;

  const [value] = useState<EditorContextValue>(() => ({
    store: createEditorStore({
      participantId,
      storage: workspaceStorage(participantId, eventId, challenge.id),
      readLive: (path) => controllerRef.current?.getLiveContent(path),
      autosaveDelayMs,
    }),
    settingsStore: createSettingsStore(),
    layoutStore: createLayoutStore(),
    controllerRef,
    commandsRef,
  }));

  useEffect(() => {
    void value.store.getState().load(challenge);
    const flush = () => void value.store.getState().save();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('online', flush);
    window.addEventListener('offline', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', flush);
      window.removeEventListener('offline', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      // Persist whatever is pending before the models disappear, then stop timers.
      flush();
      value.store.getState().dispose();
    };
  }, [challenge, value]);

  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useEditorContext(): EditorContextValue {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error('Editor components must be rendered inside <EditorProvider>.');
  return ctx;
}

/** Subscribe to a slice of editor state. Always pass a selector returning a stable reference or primitive. */
export function useEditor<T>(selector: (state: EditorStore) => T): T {
  return useStore(useEditorContext().store, selector);
}

export function useEditorStoreApi(): StoreApi<EditorStore> {
  return useEditorContext().store;
}

export function useEditorSettings<T>(selector: (s: EditorSettingsStore) => T): T {
  return useStore(useEditorContext().settingsStore, selector);
}
