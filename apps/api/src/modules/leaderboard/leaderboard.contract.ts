import type { LeaderboardEntry, Paginated, PaginationQuery } from '@arena/shared';

export interface LeaderboardService {
  list(query: PaginationQuery): Promise<Paginated<LeaderboardEntry>>;
}
