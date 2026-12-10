import type { ReactNode } from 'react';
import { ConfirmAction } from '../../components/ConfirmAction';
import { IconLock, IconSave } from '../../components/icons';
import { useEditor, useEditorStoreApi } from '../EditorProvider';
import { LANGUAGE_LABEL } from '../languages';
import { EditorSettings } from './EditorSettings';

const SAVE_LABEL = {
  saved: 'Saved',
  unsaved: 'Unsaved',
  saving: 'Saving…',
  error: 'Save failed',
} as const;

const SAVE_TONE = { saved: 'text-dim', unsaved: 'text-warn', saving: 'text-dim', error: 'text-bad' } as const;

export function EditorToolbar({ trailing }: { trailing?: ReactNode }) {
  const storeApi = useEditorStoreApi();
  const activePath = useEditor((s) => s.activePath);
  const active = useEditor((s) => (s.activePath ? s.files[s.activePath] : undefined));
  const saveStatus = useEditor((s) => s.saveStatus);
  const saveError = useEditor((s) => s.saveError);

  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line bg-panel px-2">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        {active && (
          <>
            <span className="chip shrink-0" title="Language of the active file">{LANGUAGE_LABEL[active.language]}</span>
            <span className="truncate font-mono text-xs text-dim">{activePath}</span>
            {active.readOnly && (
              <span className="chip shrink-0 gap-1"><IconLock width={10} height={10} />Read-only</span>
            )}
          </>
        )}
      </div>
      <span
        className={`ml-1 whitespace-nowrap text-xs ${SAVE_TONE[saveStatus]}`}
        role="status"
        aria-live="polite"
        title={saveError ?? undefined}
      >
        {SAVE_LABEL[saveStatus]}
      </span>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          className="btn btn-ghost"
          title="Save now (Ctrl+S)"
          aria-label="Save"
          disabled={saveStatus === 'saving'}
          onClick={() => void storeApi.getState().save()}
        >
          <IconSave />
        </button>
        <ConfirmAction
          label="Reset file"
          confirmLabel="Reset this file"
          title="Restore the active file to its starter content"
          disabled={!active || active.readOnly}
          onConfirm={() => activePath && storeApi.getState().resetFile(activePath)}
        />
        <ConfirmAction
          label="Reset project"
          confirmLabel="Reset all files"
          title="Discard all your changes and restore the starter files"
          onConfirm={() => void storeApi.getState().resetProject()}
        />
        <EditorSettings />
        {trailing}
      </div>
    </div>
  );
}
