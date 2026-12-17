import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconGear } from '../../components/icons';
import { useEditorContext, useEditorSettings } from '../EditorProvider';

export function EditorSettings({ children }: { children?: ReactNode }) {
  const { settingsStore } = useEditorContext();
  const fontSize = useEditorSettings((s) => s.fontSize);
  const tabSize = useEditorSettings((s) => s.tabSize);
  const wordWrap = useEditorSettings((s) => s.wordWrap);
  const minimap = useEditorSettings((s) => s.minimap);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const update = settingsStore.getState().update;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost !px-1.5 !py-1"
        aria-label="Editor settings"
        aria-expanded={open}
        title="Editor options and settings"
        onClick={() => setOpen((o) => !o)}
      >
        <IconGear />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Editor settings"
          className="absolute right-0 top-full z-30 mt-1 w-56 space-y-3 rounded border border-line bg-panel p-3 text-sm shadow-lg"
        >
          {children && <div className="space-y-1 border-b border-line pb-2">{children}</div>}
          <label className="flex items-center justify-between gap-2">
            <span>Font size</span>
            <select className="input !w-20" value={fontSize} onChange={(e) => update({ fontSize: Number(e.target.value) })}>
              {[11, 12, 13, 14, 16, 18, 20].map((n) => (
                <option key={n} value={n}>{n}px</option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">
            <span>Tab size</span>
            <select className="input !w-20" value={tabSize} onChange={(e) => update({ tabSize: Number(e.target.value) })}>
              {[2, 4, 8].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">
            <span>Word wrap</span>
            <input type="checkbox" checked={wordWrap} onChange={(e) => update({ wordWrap: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span>Minimap</span>
            <input type="checkbox" checked={minimap} onChange={(e) => update({ minimap: e.target.checked })} />
          </label>
          <button type="button" className="btn btn-ghost w-full justify-center" onClick={() => settingsStore.getState().reset()}>
            Restore defaults
          </button>
        </div>
      )}
    </div>
  );
}
