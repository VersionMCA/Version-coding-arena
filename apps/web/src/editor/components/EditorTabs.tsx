import { useRef, type KeyboardEvent } from 'react';
import { IconFile, IconLock, IconX } from '../../components/icons';
import { useEditor, useEditorStoreApi } from '../EditorProvider';

export function EditorTabs() {
  const storeApi = useEditorStoreApi();
  const openPaths = useEditor((s) => s.openPaths);
  const activePath = useEditor((s) => s.activePath);
  const dirty = useEditor((s) => s.dirty);
  const files = useEditor((s) => s.files);
  const listRef = useRef<HTMLDivElement>(null);

  const move = (event: KeyboardEvent, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % openPaths.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + openPaths.length) % openPaths.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = openPaths.length - 1;
    else return;
    event.preventDefault();
    const path = openPaths[next];
    if (path) {
      storeApi.getState().setActive(path);
      requestAnimationFrame(() => listRef.current?.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus());
    }
  };

  if (openPaths.length === 0) return <div className="h-9 shrink-0 border-b border-line bg-panel" />;

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Open files"
      className="flex h-9 shrink-0 overflow-x-auto border-b border-line bg-panel"
    >
      {openPaths.map((path, index) => {
        const active = path === activePath;
        const name = path.split('/').pop() ?? path;
        return (
          <div
            key={path}
            className={`group flex shrink-0 items-center border-r border-line ${
              active ? 'bg-bg font-medium text-ink shadow-[inset_0_2px_0_rgb(var(--accent))]' : 'text-dim hover:bg-raised hover:text-ink'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              title={path}
              className="flex h-full items-center gap-1.5 pl-3 pr-1.5 text-sm"
              onClick={() => storeApi.getState().setActive(path)}
              onKeyDown={(e) => move(e, index)}
              onAuxClick={(e) => {
                if (e.button === 1) storeApi.getState().closeFile(path);
              }}
            >
              {files[path]?.readOnly ? <IconLock width={12} height={12} className="text-faint" /> : <IconFile width={13} height={13} className="text-accent" />}
              <span>{name}</span>
              {dirty[path] && <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-label="unsaved changes" />}
            </button>
            <button
              type="button"
              aria-label={`Close ${path}`}
              className="mr-1 rounded p-1 text-faint hover:bg-line hover:text-ink"
              onClick={() => storeApi.getState().closeFile(path)}
            >
              <IconX width={11} height={11} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
