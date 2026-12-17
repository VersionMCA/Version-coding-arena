import type { PrismaClient } from '@prisma/client';
import type { LeaderboardEntry, Paginated, PaginationQuery, Score } from '@arena/shared';
import type { CompetitionCatalog } from '../challenges/catalog';

export class Scoreboard {
  constructor(private db: PrismaClient, private catalog: CompetitionCatalog) {}

  async mine(participantId: string): Promise<Score> {
    const event = await this.catalog.event();
    const challenges = await this.db.challenge.findMany({ where: { eventId: event.id, isPublished: true, deletedAt: null },
      select: { id: true, maxScore: true, scores: { where: { participantId }, select: { score: true, attempts: true } } },
      orderBy: [{ title: 'asc' }, { id: 'asc' }] });
    const byChallenge = challenges.map(c => ({ challengeId: c.id, maxScore: c.maxScore,
      score: c.scores[0]?.score ?? 0, attempts: c.scores[0]?.attempts ?? 0 }));
    return { participantId, total: byChallenge.reduce((sum,c) => sum+c.score, 0),
      solved: byChallenge.filter(c => c.maxScore > 0 && c.score >= c.maxScore).length, byChallenge };
  }

  async list({ page, pageSize }: PaginationQuery): Promise<Paginated<LeaderboardEntry>> {
    const event = await this.catalog.event();
    const [rows, total] = await this.db.$transaction([
      this.db.$queryRaw<Array<{ rank: bigint; participantId: string; displayName: string; teamName: string | null;
        totalScore: bigint; solved: bigint; lastScoredAt: Date | null }>>`
        WITH scores AS (
          SELECT s."participantId", SUM(s.score)::bigint AS total,
            COUNT(*) FILTER (WHERE c."maxScore" > 0 AND s.score >= c."maxScore") AS solved,
            MAX(s."scoredAt") FILTER (WHERE s.score > 0) AS improved
          FROM "ChallengeScore" s JOIN "Challenge" c ON c.id = s."challengeId"
          WHERE c."eventId" = ${event.id} AND c."isPublished" = true AND c."deletedAt" IS NULL
          GROUP BY s."participantId"
        ), standings AS (
          SELECT p.id AS "participantId", p."displayName", p."teamName",
            COALESCE(s.total, 0)::bigint AS "totalScore", COALESCE(s.solved, 0)::bigint AS solved,
            s.improved AS "lastScoredAt",
            RANK() OVER (ORDER BY COALESCE(s.total, 0) DESC, s.improved ASC NULLS LAST, p."displayName" ASC) AS rank
          FROM "Participant" p LEFT JOIN scores s ON s."participantId" = p.id
          WHERE p."isActive" = true AND p.role = 'PARTICIPANT'
        )
        SELECT rank, "participantId", "displayName", "teamName", "totalScore", solved, "lastScoredAt" FROM standings ORDER BY rank, "participantId" OFFSET ${(page-1)*pageSize} LIMIT ${pageSize}
      `,
      this.db.participant.count({ where: { isActive: true, role: 'PARTICIPANT' } }),
    ]);
    return { items: rows.map(row => ({ rank: Number(row.rank), participantId: row.participantId, displayName: row.displayName,
      teamName: row.teamName ?? undefined, totalScore: Number(row.totalScore), solved: Number(row.solved),
      lastScoredAt: row.lastScoredAt?.toISOString() })), pageInfo: { page, pageSize, total } };
  }
}
