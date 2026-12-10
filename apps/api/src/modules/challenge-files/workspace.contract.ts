import type { EditorWorkspace } from '@arena/shared';

/** Optional server-side workspace backup. The browser holds the primary copy until this is built. */
export interface WorkspaceService {
  load(participantId: string, challengeId: string): Promise<EditorWorkspace | null>;
  /** Must reject payloads over MAX_FILES_PER_REQUEST / MAX_FILE_BYTES and unsafe paths. */
  save(participantId: string, workspace: EditorWorkspace): Promise<void>;
}
