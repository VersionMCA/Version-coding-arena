import type { CSSProperties, ReactNode } from 'react';
import { useStore } from 'zustand';
import { useEditor, useEditorContext, useEditorStoreApi } from '../EditorProvider';
import { IconFolder } from '../../components/icons';
import { ResizeHandle } from '../../components/ResizeHandle';
import { useElementSize } from '../../lib/useElementSize';
import { DEFAULT_LAYOUT } from '../layout';
import { EditorPanel } from './EditorPanel';
import { EditorTabs } from './EditorTabs';
import { EditorToolbar } from './EditorToolbar';
import { FileExplorer } from './FileExplorer';

/** Keep project navigation beside the code, including when the problem panel is hidden. */
export function EditorWorkspace({ toolbarTrailing, toolbarMenu }: { toolbarTrailing?: ReactNode; toolbarMenu?: ReactNode }) {
  const storeApi = useEditorStoreApi();
  const notice = useEditor((s) => s.notice);
  const saveStatus = useEditor((s) => s.saveStatus);
  const conflict = useEditor(s => s.conflict);
  const saveError = useEditor((s) => s.saveError);
  const fileCount = useEditor(s => Object.keys(s.files).length);
  const { layoutStore } = useEditorContext();
  const layout = useStore(layoutStore);
  const [rowRef, row] = useElementSize();
  const maxWidth = Math.max(140, Math.min(360, (row.width || 880) - 330));
  const maxHeight = Math.max(80, Math.min(280, (row.height || 480) - 164));
  const filesWidth = Math.min(layout.filesWidth, maxWidth), filesHeight = Math.min(layout.filesHeight, maxHeight);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <EditorToolbar trailing={toolbarTrailing} menuActions={toolbarMenu} fileNavigation={<button type="button" className="btn btn-ghost !gap-1 !px-1 !py-1 !text-xs"
        aria-label={`${layout.showFiles ? 'Hide' : 'Show'} project files (${fileCount})`} aria-pressed={layout.showFiles}
        onClick={() => layout.show('showFiles', !layout.showFiles)}>
        <IconFolder className="text-accent" />Files <span className="rounded bg-raised px-1.5 text-xs text-accent">{fileCount}</span>
      </button>} />
      {(saveStatus === 'error' || saveStatus === 'offline') && (
        <div role="alert" className="flex shrink-0 items-center gap-2 border-b border-bad/40 bg-bad/10 px-3 py-1 text-xs text-bad">
          <span>Your changes could not be saved: {saveError}. They are still in the editor.</span>
          <button type="button" className="btn !py-0.5" onClick={() => void storeApi.getState().downloadRecovery(conflict)}>
            {conflict ? 'Download edits and load server copy' : 'Download edits'}
          </button>
          <button type="button" className="btn ml-auto !py-0.5" onClick={() => void storeApi.getState().save()}>
            Try again
          </button>
        </div>
      )}
      {notice && (
        <div role="status" className="flex shrink-0 items-center gap-2 border-b border-accent/30 bg-accent/10 px-3 py-1 text-xs text-accent">
          <span>{notice}</span>
          <button type="button" className="ml-auto text-dim hover:text-ink" onClick={() => storeApi.getState().dismissNotice()}>
            Dismiss
          </button>
        </div>
      )}
      <div ref={rowRef} className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <aside id="workspace-files" style={{ '--files-width': `${filesWidth}px`, '--files-height': `${filesHeight}px` } as CSSProperties}
          className={`${layout.showFiles ? 'flex' : 'hidden'} h-[var(--files-height)] shrink-0 flex-col bg-panel sm:h-auto sm:w-[var(--files-width)]`}>
          <FileExplorer />
        </aside>
        {layout.showFiles && <>
          <ResizeHandle label="Resize project files" controls="workspace-files" axis="x" value={filesWidth} min={140} max={maxWidth}
            className="!hidden sm:!flex" onChange={value => layout.resize('filesWidth', value)} onCommit={layout.commit}
            onReset={() => { layout.resize('filesWidth', DEFAULT_LAYOUT.filesWidth); layout.commit(); }} />
          <ResizeHandle label="Resize project files height" controls="workspace-files" axis="y" value={filesHeight} min={80} max={maxHeight}
            className="sm:!hidden" onChange={value => layout.resize('filesHeight', value)} onCommit={layout.commit}
            onReset={() => { layout.resize('filesHeight', DEFAULT_LAYOUT.filesHeight); layout.commit(); }} />
        </>}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg">
          <EditorTabs />
          <EditorPanel />
        </div>
      </div>
    </div>
  );
}
