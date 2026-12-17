import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import type { WorkspaceLayoutStore } from '../../editor';

export function WorkspaceLayoutMenu({ store }: { store: StoreApi<WorkspaceLayoutStore> }) {
  const layout = useStore(store);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div ref={root} className="relative shrink-0">
    <button ref={trigger} type="button" className="btn" aria-label="Workspace layout" aria-expanded={open}
      aria-controls="workspace-layout-menu" onClick={() => setOpen(value => !value)}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M5 2.5v11M11 2.5v11M5 10h6" />
      </svg>Layout
    </button>
    {open && <div id="workspace-layout-menu" role="dialog" aria-label="Workspace layout" className="absolute right-0 top-full z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-line bg-panel p-4 text-sm shadow-xl">
      <p className="font-semibold">Customize your workspace</p>
      <p className="text-xs text-dim">Drag the dividers to resize panels. You can also focus a divider and use arrow keys.</p>
      <div className="space-y-2.5">
        {([['showProblem', 'Problem statement'], ['showFiles', 'Project files'], ['showAI', 'AI assistant'], ['showResults', 'Results panel']] as const).map(([key, label]) =>
          <label key={key} className="flex cursor-pointer items-center justify-between gap-3">
            {label}<input type="checkbox" checked={layout[key]} onChange={event => layout.show(key, event.target.checked)} />
          </label>)}
      </div>
      <div className="flex gap-2 border-t border-line pt-3">
        <button type="button" className="btn flex-1" onClick={() => { layout.focus(); setOpen(false); }}>Focus code</button>
        <button type="button" className="btn btn-ghost flex-1" onClick={() => { layout.reset(); setOpen(false); }}>Reset layout</button>
      </div>
      <p className="text-xs text-dim">Your layout is saved in this browser. Double-click a divider to reset its size.</p>
    </div>}
  </div>;
}
