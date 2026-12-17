import type { Prisma, PrismaClient } from '@prisma/client';
import type { Paginated, PaginationQuery } from '@arena/shared';
import { adminQuestionSchema, type AdminEvent, type AdminQuestion, type AdminQuestionInput,
  type AdminQuestionSummary, type AdminQuestionListQuery } from '@arena/shared/admin';
import { AppError } from '../../lib/errors';

const fields = { id: true, eventId: true, slug: true, title: true, summary: true, description: true,
  requirements: true, instructions: true, tags: true, difficulty: true, maxScore: true, runtimeLang: true, entryFile: true,
  canCreate: true, canRename: true, canDelete: true, version: true, isPublished: true, deletedAt: true,
  files: { orderBy: { path: 'asc' }, select: { path: true, language: true, content: true, editable: true } },
  testCases: { orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, input: true, expectedOutput: true, isPublic: true, weight: true } },
} satisfies Prisma.ChallengeSelect;
type Row = Prisma.ChallengeGetPayload<{ select: typeof fields }>;
const difficulty = { easy: 'EASY', medium: 'MEDIUM', hard: 'HARD' } as const;
const labels = { cpp: 'C++17', python: 'Python 3', javascript: 'Node.js 20' };

function data(question: AdminQuestionInput) {
  return { slug: question.slug, title: question.title, summary: question.summary, description: question.description,
    requirements: question.requirements, instructions: question.instructions, tags: question.tags,
    difficulty: difficulty[question.difficulty], maxScore: question.maxScore, runtimeLang: question.runtime,
    runtimeLabel: labels[question.runtime], entryFile: question.entryFile, canCreate: false,
    canRename: question.permissions.canRenameFiles, canDelete: question.permissions.canDeleteFiles };
}
function dto(row: Row, locked: boolean): AdminQuestion {
  // This DTO is used only by the admin router; private data never enters CompetitionCatalog.
  // Build a strict input object separately so database metadata is never accepted as editable fields.
  const editable = { eventId: row.eventId, slug: row.slug, title: row.title, summary: row.summary, description: row.description,
    requirements: row.requirements, instructions: row.instructions, tags: row.tags, difficulty: row.difficulty.toLowerCase(),
    maxScore: row.maxScore, runtime: row.runtimeLang, entryFile: row.entryFile,
    permissions: { canCreateFiles: false, canRenameFiles: row.canRename, canDeleteFiles: row.canDelete }, files: row.files, testCases: row.testCases };
  const checked = adminQuestionSchema.safeParse(editable);
  if (!checked.success) throw new AppError('CONFLICT', 'This question has unsupported configuration. Existing data was preserved.');
  return { ...checked.data, id: row.id, version: row.version, published: row.isPublished, locked, deleted: !!row.deletedAt };
}

export class AdminQuestions {
  constructor(private db: PrismaClient) {}
  private async safe<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof AppError) throw error;
      // Prisma errors can include private request values. Never forward/log those errors.
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
        throw new AppError('CONFLICT', 'That slug already exists in this event. Choose a different slug.');
      }
      throw new AppError('SERVICE_UNAVAILABLE', 'Question management is temporarily unavailable. Your saved data was preserved.');
    }
  }
  private async hasWork(db: Prisma.TransactionClient, id: string) {
    const [submissions, workspaces] = await Promise.all([
      db.submission.count({ where: { challengeId: id } }), db.workspaceSnapshot.count({ where: { challengeId: id } }),
    ]);
    return submissions > 0 || workspaces > 0;
  }
  async events({ page, pageSize }: PaginationQuery): Promise<Paginated<AdminEvent>> {
    return this.safe(async () => {
      const [rows, total] = await this.db.$transaction([
        this.db.eventSession.findMany({ select: { id: true, name: true, startsAt: true, endsAt: true, status: true },
          orderBy: [{ startsAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }), this.db.eventSession.count(),
      ]);
      return { items: rows.map(row => ({ ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() })),
        pageInfo: { page, pageSize, total } };
    });
  }
  async list({ page, pageSize, eventId, deleted }: AdminQuestionListQuery): Promise<Paginated<AdminQuestionSummary>> {
    return this.safe(async () => {
      const where: Prisma.ChallengeWhereInput = { ...(eventId ? { eventId } : {}), deletedAt: deleted ? { not: null } : null };
      const [rows, total] = await this.db.$transaction([
        this.db.challenge.findMany({ where, select: { id: true, eventId: true, title: true, slug: true, runtimeLang: true,
          version: true, isPublished: true, deletedAt: true, testCases: { select: { isPublic: true } }, _count: { select: { submissions: true } } },
          orderBy: [{ title: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }), this.db.challenge.count({ where }),
      ]);
      const workspaces = await this.db.workspaceSnapshot.groupBy({ by: ['challengeId'], where: { challengeId: { in: rows.map(row => row.id) } } });
      const active = new Set(workspaces.map(row => row.challengeId));
      return { items: rows.map(row => ({ id: row.id, eventId: row.eventId, title: row.title, slug: row.slug, runtime: row.runtimeLang,
        version: row.version, published: row.isPublished, deleted: !!row.deletedAt, publicTests: row.testCases.filter(test => test.isPublic).length,
        hiddenTests: row.testCases.filter(test => !test.isPublic).length, locked: active.has(row.id) || row._count.submissions > 0 })), pageInfo: { page, pageSize, total } };
    });
  }
  async get(id: string): Promise<AdminQuestion> {
    return this.safe(async () => {
      const row = await this.db.challenge.findUnique({ where: { id }, select: fields });
      if (!row) throw new AppError('NOT_FOUND', 'Question not found.');
      return dto(row, await this.hasWork(this.db, id));
    });
  }
  async create(question: AdminQuestionInput): Promise<AdminQuestion> {
    return this.safe(async () => {
      if (question.testCases.some(test => test.id)) throw new AppError('VALIDATION_ERROR', 'New test cases cannot reuse saved case IDs.');
      if (!await this.db.eventSession.count({ where: { id: question.eventId } })) throw new AppError('NOT_FOUND', 'Event not found.');
      const row = await this.db.challenge.create({ data: { ...data(question), eventId: question.eventId,
        files: { create: question.files }, testCases: { create: question.testCases.map((test, position) => ({ ...test, position })) } }, select: fields });
      return dto(row, false);
    });
  }
  async update(id: string, version: number, question: AdminQuestionInput): Promise<AdminQuestion> {
    return this.safe(() => this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Challenge" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.challenge.findUnique({ where: { id }, select: fields });
      if (!row) throw new AppError('NOT_FOUND', 'Question not found.');
      if (row.version !== version) throw new AppError('CONFLICT', 'This question changed in another tab. Reload it before saving.');
      if (row.deletedAt) throw new AppError('CONFLICT', 'Restore this deleted question before editing it.');
      if (row.isPublished) throw new AppError('CONFLICT', 'Unpublish this question before editing it.');
      if (await this.hasWork(tx, id)) throw new AppError('CONFLICT', 'Participant work exists. Copy this question into a new draft to change it safely.');
      if (row.eventId !== question.eventId) throw new AppError('CONFLICT', 'An existing question cannot move between events. Create a copy instead.');
      const oldIds = new Set(row.testCases.map(test => test.id));
      if (question.testCases.some(test => test.id && !oldIds.has(test.id))) throw new AppError('FORBIDDEN', 'A test case does not belong to this question.');
      await tx.challenge.update({ where: { id }, data: { ...data(question), version: { increment: 1 } } });
      await tx.challengeFile.deleteMany({ where: { challengeId: id, path: { notIn: question.files.map(file => file.path) } } });
      for (const file of question.files) await tx.challengeFile.upsert({ where: { challengeId_path: { challengeId: id, path: file.path } },
        create: { ...file, challengeId: id }, update: file });
      await tx.testCase.deleteMany({ where: { challengeId: id, id: { notIn: question.testCases.flatMap(test => test.id ? [test.id] : []) } } });
      for (const [position, test] of question.testCases.entries()) {
        const { id: caseId, ...values } = test;
        if (caseId) await tx.testCase.update({ where: { id: caseId }, data: { ...values, position } });
        else await tx.testCase.create({ data: { ...values, position, challengeId: id } });
      }
      return dto(await tx.challenge.findUniqueOrThrow({ where: { id }, select: fields }), false);
    }, { timeout: 15000 }));
  }
  async publish(id: string, version: number, published: boolean): Promise<AdminQuestion> {
    return this.safe(() => this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Challenge" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.challenge.findUnique({ where: { id }, select: fields });
      if (!row) throw new AppError('NOT_FOUND', 'Question not found.');
      if (row.version !== version) throw new AppError('CONFLICT', 'This question changed. Reload it before publishing.');
      if (row.deletedAt) throw new AppError('CONFLICT', 'Restore this deleted question before publishing it.');
      if (published && (!row.description.trim() || !row.summary.trim() || !row.files.some(file => file.editable) ||
          !row.testCases.some(test => test.isPublic) || !row.testCases.some(test => !test.isPublic))) {
        throw new AppError('VALIDATION_ERROR', 'Publishing requires a summary, description, editable starter file, public sample and hidden test.');
      }
      dto(row, false); // Validate stored paths, limits and runtime before exposing a question.
      await tx.challenge.update({ where: { id }, data: { isPublished: published } });
      return dto({ ...row, isPublished: published }, await this.hasWork(tx, id));
    }));
  }

  async archive(id: string, version: number, deleted: boolean): Promise<AdminQuestion> {
    return this.safe(() => this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Challenge" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.challenge.findUnique({ where: { id }, select: fields });
      if (!row) throw new AppError('NOT_FOUND', 'Question not found.');
      if (row.version !== version) throw new AppError('CONFLICT', 'This question changed. Reload it before deleting or restoring it.');
      // Keep version/tests immutable so already-accepted judging jobs can still finish.
      const updated = await tx.challenge.update({ where: { id }, data: { deletedAt: deleted ? (row.deletedAt ?? new Date()) : null,
        isPublished: false }, select: fields });
      return dto(updated, await this.hasWork(tx, id));
    }));
  }
}
