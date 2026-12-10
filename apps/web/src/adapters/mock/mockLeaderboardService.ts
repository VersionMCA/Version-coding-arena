import type { LeaderboardEntry, Paginated, Score } from '@arena/shared';
import type { LeaderboardService } from '../../services/types';
import { MOCK_PARTICIPANTS } from './mockAuthService';

const SCORES = [480, 455, 410, 390, 390, 340, 300, 250, 175, 100];

const ENTRIES: LeaderboardEntry[] = MOCK_PARTICIPANTS.filter((p) => p.role === 'participant').map((p, i) => ({
  rank: 0,
  participantId: p.id,
  displayName: p.displayName,
  teamName: p.teamName,
  totalScore: SCORES[i] ?? 0,
  solved: Math.min(3, Math.floor((SCORES[i] ?? 0) / 150)),
  lastScoredAt: new Date(Date.now() - (i + 1) * 7 * 60_000).toISOString(),
}));

/** Competition ranking: equal scores share a rank (1,2,2,4). */
export function rankEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => b.totalScore - a.totalScore || a.displayName.localeCompare(b.displayName));
  const ranked: LeaderboardEntry[] = [];
  sorted.forEach((entry, index) => {
    const prev = ranked[index - 1];
    const rank = prev && prev.totalScore === entry.totalScore ? prev.rank : index + 1;
    ranked.push({ ...entry, rank });
  });
  return ranked;
}

export class MockLeaderboardService implements LeaderboardService {
  async list(page: number, pageSize: number): Promise<Paginated<LeaderboardEntry>> {
    const ranked = rankEntries(ENTRIES);
    const start = (page - 1) * pageSize;
    return { items: ranked.slice(start, start + pageSize), pageInfo: { page, pageSize, total: ranked.length } };
  }

  async myScore(): Promise<Score> {
    return {
      participantId: 'p-1001',
      total: 70,
      solved: 0,
      byChallenge: [
        { challengeId: 'ch-cpp-window', score: 70, maxScore: 100, attempts: 1 },
        { challengeId: 'ch-py-topk', score: 0, maxScore: 150, attempts: 1 },
        { challengeId: 'ch-js-cart', score: 0, maxScore: 250, attempts: 0 },
      ],
    };
  }
}
