import type { EditorWorkspace } from '@arena/shared';
import type { WorkspaceStorage } from '../../services/types';

const key = (participantId: string, challengeId: string) => `arena:workspace:${participantId}:${challengeId}`;

/**
 * Stores each workspace under its own localStorage key. Writes are synchronous under the hood, so a
 * save issued from `pagehide` completes before the page unloads.
 */
export class LocalWorkspaceStorage implements WorkspaceStorage {
  async load(participantId: string, challengeId: string): Promise<EditorWorkspace | null> {
    try {
      const raw = window.localStorage.getItem(key(participantId, challengeId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as EditorWorkspace;
      if (!Array.isArray(parsed.files) || parsed.challengeId !== challengeId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async save(participantId: string, workspace: EditorWorkspace): Promise<void> {
    // Let quota/serialisation errors propagate: the editor surfaces them as "save failed".
    window.localStorage.setItem(key(participantId, workspace.challengeId), JSON.stringify(workspace));
  }

  async clear(participantId: string, challengeId: string): Promise<void> {
    window.localStorage.removeItem(key(participantId, challengeId));
  }
}
