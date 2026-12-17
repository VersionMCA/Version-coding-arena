import { uuid } from '../../lib/uuid';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { starterFileId, type Challenge, type ChallengeFile, type EditorWorkspace } from '@arena/shared';
import { languageFromPath } from '../languages';
import { validateNewPath } from '../paths';
import type { ActionResult, EditorState, EditorStore, EditorStoreDeps, FileEntry } from './types';

const DEFAULT_AUTOSAVE_MS = 2000;

const initialState: EditorState = {
  status: 'idle',
  error: null,
  notice: null,
  challengeId: null,
  challengeVersion: 0,
  entryFile: null,
  permissions: { canCreateFiles: false, canDeleteFiles: false, canRenameFiles: false },
  files: {},
  starterFiles: {},
  openPaths: [],
  activePath: null,
  dirty: {},
  revisions: {},
  saveStatus: 'saved',
  saveError: null,
  conflict: false,
  lastSavedAt: null,
};

const fail = (reason: string): ActionResult => ({ ok: false, reason });
const OK: ActionResult = { ok: true };

function entryFromStarter(file: ChallengeFile): FileEntry {
  return {
    fileId: starterFileId(file.path),
    path: file.path,
    language: file.language,
    content: file.content,
    savedContent: file.content,
    baseContent: file.content,
    readOnly: !file.editable,
  };
}

/** Picks the tab to activate after `closed` disappears from `openPaths`. */
function neighbourAfterClose(openPaths: string[], closed: string): string | null {
  const index = openPaths.indexOf(closed);
  const remaining = openPaths.filter((p) => p !== closed);
  if (remaining.length === 0) return null;
  return remaining[Math.min(index, remaining.length - 1)] ?? null;
}

export function createEditorStore(deps: EditorStoreDeps): StoreApi<EditorStore> {
  const delay = deps.autosaveDelayMs ?? DEFAULT_AUTOSAVE_MS;
  const now = deps.now ?? (() => new Date());
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Incremented by load()/dispose() so late async results from a stale load are ignored. */
  let epoch = 0;
  let changed = 0;
  let acknowledged = 0;
  let saving = -1;
  let structureChanged = false;

  return createStore<EditorStore>()((set, get) => {
    /** Copies live model text into `files[*].content` without touching savedContent. */
    function flushLive(): Record<string, FileEntry> {
      const { files } = get();
      let next: Record<string, FileEntry> | null = null;
      for (const path of Object.keys(files)) {
        const entry = files[path];
        if (!entry) continue;
        const live = deps.readLive(path);
        if (live !== undefined && live !== entry.content) {
          next ??= { ...files };
          next[path] = { ...entry, content: live };
        }
      }
      if (next) set({ files: next });
      return next ?? files;
    }

    function scheduleAutosave(structure = true): void {
      changed++;
      structureChanged ||= structure;
      if (structure && get().saveStatus !== 'offline') set({ saveStatus: 'unsaved' });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        void get().save();
      }, delay);
    }

    function snapshot(): EditorWorkspace {
      const s = get();
      return {
        challengeId: s.challengeId ?? '',
        challengeVersion: s.challengeVersion,
        files: Object.values(s.files).map((f) => ({
          fileId: f.fileId,
          path: f.path,
          language: f.language,
          content: f.content,
          readOnly: f.readOnly,
        })),
        openPaths: s.openPaths,
        activePath: s.activePath,
        updatedAt: now().toISOString(),
      };
    }

    return {
      ...initialState,

      async load(challenge: Challenge) {
        const myEpoch = ++epoch;
        changed = acknowledged = 0;
        saving = -1;
        structureChanged = false;
        set({ ...initialState, status: 'loading' });

        const starterFiles = Object.fromEntries(challenge.files.map((f) => [f.path, f]));
        let stored: EditorWorkspace | null = null;
        let notice: string | null = null;
        try {
          stored = await deps.storage.load(deps.participantId, challenge.id);
        } catch (err) {
          if (myEpoch === epoch) set({ status: 'error', error: err instanceof Error ? err.message : 'Workspace load failed.' });
          return;
        }
        if (myEpoch !== epoch) return;

        const files: Record<string, FileEntry> = {};
        let openPaths: string[];
        let activePath: string | null;

        if (stored) {
          for (const f of stored.files) {
            const starter = f.fileId?.startsWith('starter:') ? starterFiles[f.fileId.slice(8)] : starterFiles[f.path];
            // Read-only files always mirror the challenge definition so they cannot drift.
            const readOnly = starter ? !starter.editable : f.readOnly;
            const content = starter && readOnly ? starter.content : f.content;
            files[f.path] = {
              fileId: f.fileId ?? (starter ? starterFileId(f.path) : uuid()),
              path: f.path,
              language: f.language,
              content,
              savedContent: content,
              baseContent: starter?.content ?? '',
              readOnly,
            };
          }
          if (stored.challengeVersion !== challenge.version) {
            for (const starter of challenge.files) {
              if (!files[starter.path] && !Object.values(files).some(f => f.fileId === starterFileId(starter.path))) {
                files[starter.path] = entryFromStarter(starter);
              }
            }
            notice = 'The organizers updated this challenge. New starter files were added; your edits are unchanged.';
          }
          openPaths = stored.openPaths.filter((p) => files[p]);
          activePath = stored.activePath && files[stored.activePath] ? stored.activePath : (openPaths[0] ?? null);
        } else {
          for (const starter of challenge.files) files[starter.path] = entryFromStarter(starter);
          const entry = files[challenge.runtime.entryFile] ? challenge.runtime.entryFile : Object.keys(files)[0];
          openPaths = entry ? [entry] : [];
          activePath = entry ?? null;
        }

        set({
          status: 'ready',
          error: null,
          notice,
          challengeId: challenge.id,
          challengeVersion: challenge.version,
          entryFile: challenge.runtime.entryFile,
          permissions: { ...challenge.permissions, canCreateFiles: false },
          files,
          starterFiles,
          openPaths,
          activePath,
          dirty: {},
          revisions: {},
          saveStatus: 'saved',
          saveError: null,
          lastSavedAt: stored?.updatedAt ?? null,
        });
        if (deps.storage.pending?.()) {
          changed++;
          set({ notice: 'Recovered your local edits. Syncing with the server.' });
          await get().save();
        }
      },

      openFile(path) {
        const s = get();
        if (!s.files[path] || s.activePath === path) return;
        set({
          openPaths: s.openPaths.includes(path) ? s.openPaths : [...s.openPaths, path],
          activePath: path,
        });
        scheduleAutosave();
      },

      closeFile(path) {
        const s = get();
        if (!s.openPaths.includes(path)) return;
        const nextActive = s.activePath === path ? neighbourAfterClose(s.openPaths, path) : s.activePath;
        set({ openPaths: s.openPaths.filter((p) => p !== path), activePath: nextActive });
        scheduleAutosave();
      },

      setActive(path) {
        const s = get();
        if (!s.files[path] || s.activePath === path) return;
        set({ activePath: path });
        scheduleAutosave();
      },

      markEdited(path) {
        const s = get();
        const entry = s.files[path];
        if (!entry) return;
        const live = deps.readLive(path);
        if (live === undefined) return;
        const isDirty = live !== entry.savedContent;
        const dirty = { ...s.dirty };
        if (isDirty) dirty[path] = true;
        else delete dirty[path];
        set({
          files: { ...s.files, [path]: { ...entry, content: live } },
          dirty,
          saveStatus: s.saveStatus === 'offline' ? 'offline' :
            Object.keys(dirty).length || structureChanged || saving >= 0 ? 'unsaved' : 'saved',
        });
        scheduleAutosave(false);
      },

      async save() {
        if (timer) clearTimeout(timer);
        timer = undefined;
        if (get().status !== 'ready' || changed === acknowledged || saving === changed) return;
        const myEpoch = epoch;
        const sequence = changed;
        saving = sequence;
        flushLive();
        const workspace = snapshot();
        set({ saveStatus: 'saving', saveError: null });
        try {
          await deps.storage.save(deps.participantId, workspace);
          if (myEpoch !== epoch || saving !== sequence) return;
          acknowledged = sequence;
          const files = { ...get().files };
          const dirty = { ...get().dirty };
          for (const saved of workspace.files) {
            const entry = files[saved.path];
            if (!entry || entry.fileId !== saved.fileId) continue;
            files[saved.path] = { ...entry, savedContent: saved.content };
            if (entry.content === saved.content) delete dirty[saved.path];
            else dirty[saved.path] = true;
          }
          if (sequence === changed) structureChanged = false;
          set({ files, dirty, conflict: false, saveStatus: sequence === changed ? 'saved' : 'unsaved', lastSavedAt: now().toISOString() });
        } catch (err) {
          if (myEpoch !== epoch || saving !== sequence) return;
          const offline = err instanceof Error && 'code' in err && err.code === 'SERVICE_UNAVAILABLE';
          const conflict = err instanceof Error && 'code' in err && err.code === 'CONFLICT';
          set({ conflict, saveStatus: offline ? 'offline' : 'error', saveError: err instanceof Error ? err.message : 'Saving failed.' });
          if (offline && !timer) timer = setTimeout(() => void get().save(), 10000);
        } finally {
          if (myEpoch === epoch && saving === sequence) saving = -1;
        }
      },

      async downloadRecovery(loadServer) {
        flushLive();
        const workspace = snapshot();
        const url = URL.createObjectURL(new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = workspace.challengeId + '-workspace.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (loadServer) {
          set({ status: 'loading' });
          await deps.storage.clear?.(deps.participantId, workspace.challengeId);
          window.location.reload();
        }
      },

      createFile(rawPath) {
        const s = get();
        if (!s.permissions.canCreateFiles) return fail('This challenge does not allow creating files.');
        const check = validateNewPath(rawPath, Object.keys(s.files));
        if (!check.ok) return fail(check.reason);
        const entry: FileEntry = {
          fileId: uuid(),
          path: check.path,
          language: languageFromPath(check.path),
          content: '',
          savedContent: '',
          baseContent: '',
          readOnly: false,
        };
        set({
          files: { ...s.files, [entry.path]: entry },
          openPaths: [...s.openPaths, entry.path],
          activePath: entry.path,
        });
        scheduleAutosave();
        return OK;
      },

      deleteFile(path) {
        const s = get();
        const entry = s.files[path];
        if (!entry) return fail('That file does not exist.');
        if (!s.permissions.canDeleteFiles) return fail('This challenge does not allow deleting files.');
        if (entry.readOnly) return fail('Read-only files cannot be deleted.');
        const { [path]: _removed, ...files } = s.files;
        const { [path]: _d, ...dirty } = s.dirty;
        const { [path]: _r, ...revisions } = s.revisions;
        set({
          files,
          dirty: dirty as Record<string, true>,
          revisions,
          openPaths: s.openPaths.filter((p) => p !== path),
          activePath: s.activePath === path ? neighbourAfterClose(s.openPaths, path) : s.activePath,
          saveStatus: Object.keys(dirty).length > 0 ? 'unsaved' : s.saveStatus,
        });
        scheduleAutosave();
        return OK;
      },

      renameFile(from, to) {
        const s = get();
        const entry = s.files[from];
        if (!entry) return fail('That file does not exist.');
        if (!s.permissions.canRenameFiles) return fail('This challenge does not allow renaming files.');
        if (entry.readOnly) return fail('Read-only files cannot be renamed.');
        const check = validateNewPath(to, Object.keys(s.files), from);
        if (!check.ok) return fail(check.reason);
        if (check.path === from) return OK;

        const live = deps.readLive(from) ?? entry.content;
        const { [from]: _removed, ...rest } = s.files;
        const { [from]: _d, ...dirty } = s.dirty;
        const { [from]: _r, ...revisions } = s.revisions;
        const renamed: FileEntry = {
          ...entry,
          path: check.path,
          language: languageFromPath(check.path),
          content: live,
          // The new name's model is built from `live`, so it counts as unsaved until the next save.
          savedContent: entry.savedContent,
        };
        const isDirty = live !== renamed.savedContent;
        set({
          files: { ...rest, [check.path]: renamed },
          dirty: (isDirty ? { ...dirty, [check.path]: true } : dirty) as Record<string, true>,
          revisions,
          openPaths: s.openPaths.map((p) => (p === from ? check.path : p)),
          activePath: s.activePath === from ? check.path : s.activePath,
        });
        scheduleAutosave();
        return OK;
      },

      resetFile(path) {
        const s = get();
        const entry = s.files[path];
        if (!entry) return fail('That file does not exist.');
        if (entry.readOnly) return fail('Read-only files cannot be modified.');
        const dirty = { ...s.dirty };
        if (entry.baseContent !== entry.savedContent) dirty[path] = true;
        else delete dirty[path];
        set({
          files: { ...s.files, [path]: { ...entry, content: entry.baseContent } },
          dirty,
          revisions: { ...s.revisions, [path]: (s.revisions[path] ?? 0) + 1 },
          saveStatus: Object.keys(dirty).length > 0 ? 'unsaved' : s.saveStatus,
        });
        scheduleAutosave();
        return OK;
      },

      replaceContent(path, content) {
        const s = get();
        const entry = s.files[path];
        if (!entry) return fail('That file does not exist.');
        if (entry.readOnly) return fail('Read-only files cannot be modified.');
        const dirty = { ...s.dirty };
        if (content !== entry.savedContent) dirty[path] = true;
        else delete dirty[path];
        set({
          files: { ...s.files, [path]: { ...entry, content } },
          dirty,
          revisions: { ...s.revisions, [path]: (s.revisions[path] ?? 0) + 1 },
          openPaths: s.openPaths.includes(path) ? s.openPaths : [...s.openPaths, path],
          activePath: path,
          saveStatus: Object.keys(dirty).length > 0 ? 'unsaved' : s.saveStatus,
        });
        scheduleAutosave();
        return OK;
      },

      async resetProject() {
        const s = get();
        if (s.status !== 'ready') return fail('The workspace is not ready.');
        const starterList = Object.values(s.starterFiles);
        if (starterList.length === 0) return fail('This challenge has no starter files.');
        const files: Record<string, FileEntry> = {};
        for (const f of starterList) files[f.path] = entryFromStarter(f);
        const revisions = { ...s.revisions };
        for (const path of Object.keys(files)) revisions[path] = (revisions[path] ?? 0) + 1;
        const entry = s.entryFile && files[s.entryFile] ? s.entryFile : (Object.keys(files)[0] ?? null);
        set({
          files,
          dirty: {},
          revisions,
          openPaths: entry ? [entry] : [],
          activePath: entry,
          notice: 'Project reset to the starter files.',
        });
        scheduleAutosave();
        await get().save();
        return OK;
      },

      collectFiles() {
        const files = flushLive();
        return Object.values(files).map((f) => ({ path: f.path, content: f.content }));
      },

      dismissNotice() {
        set({ notice: null });
      },

      dispose() {
        epoch++;
        deps.storage.detach?.();
        if (timer) clearTimeout(timer);
        timer = undefined;
      },
    };
  });
}
