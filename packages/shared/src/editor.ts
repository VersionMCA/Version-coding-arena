import type { Language } from './common';

export interface EditorFile {
  /** Stable across renames. Older browser-only snapshots can omit it. */
  fileId?: string;
  path: string;
  language: Language;
  content: string;
  readOnly: boolean;
}

/** Persistable snapshot of a participant's workspace for one challenge. */
export interface EditorWorkspace {
  challengeId: string;
  challengeVersion: number;
  files: EditorFile[];
  openPaths: string[];
  activePath: string | null;
  /** ISO-8601 time of the last successful save. */
  updatedAt: string;
}
