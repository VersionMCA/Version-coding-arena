import type { Paginated, Participant, PaginationQuery } from '@arena/shared';

/** Admin-only participant management. Owner: AGENT_ADMIN / AGENT_BACKEND. */
export interface ParticipantsService {
  list(query: PaginationQuery): Promise<Paginated<Participant>>;
  /** Bulk-import registration IDs. Must be idempotent on registrationId. */
  importMany(rows: Array<Pick<Participant, 'registrationId' | 'displayName' | 'teamName'>>): Promise<{ created: number; skipped: number }>;
  setActive(participantId: string, isActive: boolean): Promise<void>;
}
