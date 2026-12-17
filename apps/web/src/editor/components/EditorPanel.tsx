import { useEffect, useRef, useState } from 'react';
import { useEditor, useEditorContext } from '../EditorProvider';
import { EditorController, type ControllerSyncInput } from '../runtime/EditorController';
import { loadMonaco } from '../runtime/loadMonaco';

type Phase = 'loading' | 'ready' | 'error';

/**
 * Hosts the Monaco instance. Monaco is created exactly once per mount; file switches, resets and renames
 * are applied by EditorController.sync() driven from a store subscription, not by React renders.
 */
export function EditorPanel() {
  const { store, settingsStore, controllerRef, commandsRef } = useEditorContext();
  const containerRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [attempt, setAttempt] = useState(0);
  const status = useEditor((s) => s.status);
  const error = useEditor((s) => s.error);
  const openCount = useEditor((s) => s.openPaths.length);

  useEffect(() => {
    let cancelled = false;
    let controller: EditorController | null = null;
    let unsubscribe: (() => void) | null = null;
    let unsubscribeSettings: (() => void) | null = null;
    setPhase('loading');

    loadMonaco()
      .then((monaco) => {
        const container = containerRef.current;
        if (cancelled || !container) return;
        controller = new EditorController(monaco, container, settingsStore.getState(), {
          onEdited: (path) => store.getState().markEdited(path),
          onSave: () => void store.getState().save(),
          onRun: () => commandsRef.current.onRun(),
        });
        controllerRef.current = controller;

        let last: Pick<ControllerSyncInput, 'files' | 'openPaths' | 'activePath' | 'dirty' | 'revisions'> | null = null;
        const push = () => {
          const s = store.getState();
          if (s.status !== 'ready' || !s.challengeId) return;
          if (
            last &&
            last.files === s.files &&
            last.openPaths === s.openPaths &&
            last.activePath === s.activePath &&
            last.dirty === s.dirty &&
            last.revisions === s.revisions
          ) {
            return;
          }
          last = { files: s.files, openPaths: s.openPaths, activePath: s.activePath, dirty: s.dirty, revisions: s.revisions };
          controller?.sync({ challengeId: s.challengeId, ...last });
        };
        push();
        unsubscribe = store.subscribe(push);
        unsubscribeSettings = settingsStore.subscribe((s) => controller?.applySettings(s));
        setPhase('ready');
      })
      .catch(() => {
        if (!cancelled) setPhase('error');
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
      unsubscribeSettings?.();
      // Flush while the models still exist: save() reads live text synchronously before awaiting storage.
      void store.getState().save();
      controller?.dispose();
      controllerRef.current = null;
    };
  }, [attempt, store, settingsStore, controllerRef, commandsRef]);

  return (
    <div className="relative min-h-0 flex-1" data-testid="editor-panel">
      {/* The Monaco container stays mounted so the instance survives state changes around it. */}
      <div ref={containerRef} className="absolute inset-0" aria-label="Code editor" />

      {phase === 'loading' && <Overlay>Loading editor…</Overlay>}
      {phase === 'error' && (
        <Overlay>
          <p className="text-bad">The code editor failed to load.</p>
          <p className="mt-1 text-dim">Check your connection, then try again. Your files are safe.</p>
          <button type="button" className="btn btn-primary mt-3" onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </button>
        </Overlay>
      )}
      {phase === 'ready' && status === 'loading' && <Overlay>Loading your workspace…</Overlay>}
      {phase === 'ready' && status === 'error' && (
        <Overlay>
          <p className="text-bad">{error ?? 'The workspace could not be loaded.'}</p>
          <button type="button" className="btn mt-3" onClick={() => window.location.reload()}>Retry</button>
        </Overlay>
      )}
      {phase === 'ready' && status === 'ready' && openCount === 0 && (
        <Overlay>
          <p>No file is open.</p>
          <p className="mt-1 text-dim">Pick a file from the explorer to start editing.</p>
        </Overlay>
      )}
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-bg/90 text-center text-sm"
      role="status"
    >
      {children}
    </div>
  );
}
