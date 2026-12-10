import type { ReactNode } from 'react';
import { useEditor, useEditorStoreApi } from '../EditorProvider';
import { EditorPanel } from './EditorPanel';
import { EditorTabs } from './EditorTabs';
import { EditorToolbar } from './EditorToolbar';

/** Center column of the workspace: toolbar, tabs and the Monaco panel. File explorer and output live elsewhere. */
export function EditorWorkspace({ toolbarTrailing }: { toolbarTrailing?: ReactNode }) {
  const storeApi = useEditorStoreApi();
  const notice = useEditor((s) => s.notice);
  const saveStatus = useEditor((s) => s.saveStatus);
  const saveError = useEditor((s) => s.saveError);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <EditorToolbar trailing={toolbarTrailing} />
      {saveStatus === 'error' && (
        <div role="alert" className="flex shrink-0 items-center gap-2 border-b border-bad/40 bg-bad/10 px-3 py-1 text-xs text-bad">
          <span>Your changes could not be saved: {saveError}. They are still in the editor.</span>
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
      <EditorTabs />
      <EditorPanel />
    </div>
  );
}
