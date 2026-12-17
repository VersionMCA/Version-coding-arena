import type { ReactNode } from 'react';
import { ConfirmAction } from '../../components/ConfirmAction';
import { IconLock, IconSave } from '../../components/icons';
import { useEditor, useEditorStoreApi } from '../EditorProvider';
import { EditorSettings } from './EditorSettings';

const SAVE_LABEL = {
  offline: 'Offline',
  saved: 'Saved',
  unsaved: 'Unsaved',
  saving: 'Saving…',
  error: 'Save failed',
} as const;

const SAVE_TONE = { offline: 'text-warn', saved: 'text-ok', unsaved: 'text-warn', saving: 'text-dim', error: 'text-bad' } as const;

export function EditorToolbar({ trailing, fileNavigation, menuActions }: { trailing?: ReactNode; fileNavigation?: ReactNode; menuActions?: ReactNode }) {
  const storeApi = useEditorStoreApi();
  const activePath = useEditor((s) => s.activePath);
  const active = useEditor((s) => (s.activePath ? s.files[s.activePath] : undefined));
  const saveStatus = useEditor((s) => s.saveStatus);
  const saveError = useEditor((s) => s.saveError);

  return (
    <div aria-label="Editor toolbar" role="toolbar" className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-panel px-2">
      <div className="flex min-w-0 items-center gap-2 overflow-hidden">
        {fileNavigation}
        {active?.readOnly && <span className="chip shrink-0 gap-1 !px-1 !text-[10px]" title="Read-only"><IconLock width={10} height={10} /><span className="hidden sm:inline">Read-only</span></span>}
      </div>
      <span
        className={`flex shrink-0 items-center gap-1 whitespace-nowrap text-xs ${SAVE_TONE[saveStatus]}`}
        role="status"
        aria-live="polite"
        title={saveError ?? undefined}
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" /><span className="sr-only min-[380px]:not-sr-only">{SAVE_LABEL[saveStatus]}</span>
      </span>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {trailing}
        <EditorSettings>
          <button
            type="button"
            className="btn btn-ghost w-full justify-start"
            title="Save now (Ctrl+S)"
            aria-label="Save"
            disabled={saveStatus === 'saving'}
            onClick={() => void storeApi.getState().save()}
          >
            <IconSave /> Save now
          </button>
          <ConfirmAction
            label="Reset file"
            confirmLabel="Reset this file"
            title="Restore the active file to its starter content"
            className="btn btn-ghost w-full justify-start"
            disabled={!active || active.readOnly}
            onConfirm={() => activePath && storeApi.getState().resetFile(activePath)}
          />
          <ConfirmAction
            label="Reset project"
            confirmLabel="Reset all files"
            title="Discard all your changes and restore the starter files"
            className="btn btn-ghost w-full justify-start"
            onConfirm={() => void storeApi.getState().resetProject()}
          />
          {menuActions}
        </EditorSettings>
      </div>
    </div>
  );
}
