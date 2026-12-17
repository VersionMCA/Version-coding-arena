import type { WorkspaceRecord, WorkspaceWrite } from '@arena/shared';

export interface WorkspaceService {
  load(participantId: string, challengeId: string): Promise<WorkspaceRecord>;
  save(participantId: string, challengeId: string, write: WorkspaceWrite): Promise<{ revision: string }>;
}
