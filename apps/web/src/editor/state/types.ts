import type { Challenge, ChallengeFile, ChallengePermissions, EditorWorkspace, Language } from '@arena/shared';
import type { WorkspaceStorage } from '../../services/types';

export interface FileEntry {
  fileId: string;
  path: string;
  language: Language;
  /** Latest content synced from the editor model. The live model may be ahead of it between flushes. */
  content: string;
  /** Content as of the last successful save. A file is dirty when its live text differs from this. */
  savedContent: string;
  /** Starter content from the challenge; used by "reset file". Empty for participant-created files. */
  baseContent: string;
  readOnly: boolean;
}

export type EditorStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'offline' | 'error';

export type ActionResult = { ok: true } | { ok: false; reason: string };

export interface EditorState {
  status: EditorStatus;
  error: string | null;
  /** One-off message such as "Restored from your last save". Cleared by dismissNotice. */
  notice: string | null;

  challengeId: string | null;
  challengeVersion: number;
  /** Path of the runtime entry file; opened first and restored by reset project. */
  entryFile: string | null;
  permissions: ChallengePermissions;

  files: Record<string, FileEntry>;
  starterFiles: Record<string, ChallengeFile>;
  openPaths: string[];
  activePath: string | null;

  /** Paths whose live text differs from `savedContent` (not yet persisted). */
  dirty: Record<string, true>;
  /** Bumped when store content changes outside the editor (reset), so the controller reloads the model. */
  revisions: Record<string, number>;

  saveStatus: SaveStatus;
  saveError: string | null;
  conflict: boolean;
  lastSavedAt: string | null;
}

export interface EditorActions {
  load(challenge: Challenge): Promise<void>;
  openFile(path: string): void;
  closeFile(path: string): void;
  setActive(path: string): void;
  /** Called by the editor controller on every model change. Cheap: only flips dirty flags. */
  markEdited(path: string): void;
  save(): Promise<void>;
  downloadRecovery(loadServer: boolean): Promise<void>;
  createFile(path: string): ActionResult;
  deleteFile(path: string): ActionResult;
  renameFile(from: string, to: string): ActionResult;
  resetFile(path: string): ActionResult;
  /** Replaces a file's whole content from outside the editor (e.g. applying an AI patch). */
  replaceContent(path: string, content: string): ActionResult;
  resetProject(): Promise<ActionResult>;
  /** Flushes live content and returns every file, for execution or submission. */
  collectFiles(): Array<{ path: string; content: string }>;
  dismissNotice(): void;
  dispose(): void;
}

export type EditorStore = EditorState & EditorActions;

export interface EditorStoreDeps {
  participantId: string;
  storage: WorkspaceStorage;
  /** Returns the live model value, or undefined when no model is loaded for that path. */
  readLive: (path: string) => string | undefined;
  autosaveDelayMs?: number;
  now?: () => Date;
}

export type SnapshotSource = Pick<EditorState, 'challengeId' | 'challengeVersion' | 'files' | 'openPaths' | 'activePath'>;

export type { EditorWorkspace };
