import type { Prisma, PrismaClient } from '@prisma/client';
import type { Challenge, ChallengeSummary, EventSession, Language, PaginationQuery } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { ParticipantTiming } from './participantTiming';

const eventFields = { id: true, name: true, startsAt: true, endsAt: true, status: true, aiBudgetPerParticipant: true } as const;
const summaryFields = {
  id: true, slug: true, title: true, summary: true, difficulty: true, maxScore: true, tags: true,
  runtimeLang: true, runtimeLabel: true, entryFile: true,
} as const;

function language(value: string): Language {
  switch (value) {
    case 'cpp': case 'python': case 'javascript': case 'typescript': case 'json': case 'markdown': case 'plaintext':
      return value;
    default: throw new Error('Unsupported language in stored challenge.');
  }
}

function summary(row: Prisma.ChallengeGetPayload<{ select: typeof summaryFields }>): ChallengeSummary {
  return {
    id: row.id, slug: row.slug, title: row.title, summary: row.summary, maxScore: row.maxScore, tags: row.tags,
    difficulty: ({ EASY: 'easy', MEDIUM: 'medium', HARD: 'hard' } as const)[row.difficulty],
    runtime: { language: language(row.runtimeLang), label: row.runtimeLabel, entryFile: row.entryFile },
  };
}

export class CompetitionCatalog {
  readonly timing: ParticipantTiming;
  constructor(private readonly db: PrismaClient) { this.timing = new ParticipantTiming(db); }

  // Keep the newest configured arena current even when paused/ended. Falling back to an older
  // LIVE event would reopen the wrong competition. Calendar dates do not gate personal hours.
  private async current() {
    const events = this.db.eventSession;
    return events.findFirst({ select: eventFields, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
  }

  async beginParticipant(participantId: string) {
    const row = await this.current();
    if (row?.status === 'LIVE') await this.timing.getOrStart(row.id, participantId);
  }

  async assertActive(participantId: string, challengeId: string, db: Prisma.TransactionClient = this.db) {
    const row = await db.challenge.findFirst({ where: { id: challengeId, deletedAt: null, isPublished: true }, select: { eventId: true } });
    if (!row) throw new AppError('NOT_FOUND', 'Challenge not found.');
    return this.timing.assertActive(row.eventId, participantId, db);
  }

  async event(participantId?: string): Promise<EventSession> {
    const row = await this.current();
    if (!row) throw new AppError('NOT_FOUND', 'No competition has been scheduled.');
    const timer = participantId ? (row.status === 'LIVE' ? await this.timing.getOrStart(row.id, participantId) :
      await this.db.participantAttempt.findUnique({ where: { eventId_participantId: { eventId: row.id, participantId } } })) : null;
    const now = await this.timing.clock();
    const status = row.status === 'ENDED' || (row.status === 'LIVE' && timer && timer.endsAt <= now) ? 'ended' :
      row.status === 'PAUSED' ? 'paused' : row.status === 'SCHEDULED' ? 'scheduled' : 'live';
    return { id: row.id, name: row.name, status, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
      serverTime: now.toISOString(), aiBudgetPerParticipant: row.aiBudgetPerParticipant, timingMode: 'participant',
      ...(timer ? { timer: { startedAt: timer.startedAt.toISOString(), endsAt: timer.endsAt.toISOString() } } : {}) };
  }

  async list({ page, pageSize }: PaginationQuery): Promise<ChallengeSummary[]> {
    const event = await this.current();
    if (!event) return [];
    const rows = await this.db.challenge.findMany({
      where: { eventId: event.id, isPublished: true, deletedAt: null }, select: summaryFields,
      orderBy: [{ title: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize,
    });
    return rows.map(summary);
  }

  async workspaceChallenge(id: string) {
    const event = await this.current();
    const row = event && await this.db.challenge.findFirst({
      where: { id, eventId: event.id, isPublished: true, deletedAt: null },
      select: { id: true, version: true, entryFile: true, canCreate: true, canRename: true, canDelete: true,
        files: { orderBy: { path: 'asc' }, select: { path: true, content: true, editable: true, language: true } } },
    });
    if (!row) throw new AppError('NOT_FOUND', 'Challenge not found.');
    return { ...row, canCreate: false, files: row.files.map(f => ({ ...f, language: language(f.language) })) };
  }

  async detail(id: string): Promise<Challenge> {
    const event = await this.current();
    const row = event && await this.db.challenge.findFirst({
      where: { id, eventId: event.id, isPublished: true, deletedAt: null },
      select: { ...summaryFields, description: true, requirements: true, instructions: true, version: true,
        canCreate: true, canDelete: true, canRename: true,
        files: { orderBy: { path: 'asc' }, select: { path: true, content: true, editable: true, language: true } },
        testCases: { where: { isPublic: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }],
          select: { id: true, name: true, input: true, expectedOutput: true } },
      },
    });
    if (!row) throw new AppError('NOT_FOUND', 'Challenge not found.');
    return { ...summary(row), description: row.description, requirements: row.requirements, instructions: row.instructions,
      version: row.version, permissions: { canCreateFiles: false, canDeleteFiles: row.canDelete, canRenameFiles: row.canRename },
      files: row.files.map(file => ({ ...file, language: language(file.language) })), samples: row.testCases };
  }
}
