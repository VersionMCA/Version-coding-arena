import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { Paginated, PaginationQuery, Submission, SubmitRequest, TestResult } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { validateChallengeFiles } from '../challenge-files/validateFiles';
import type { CompetitionCatalog } from '../challenges/catalog';
import type { SampleQueue } from '../execution/sampleQueue';
import type { SubmissionsService } from './submissions.contract';

const fields = { id: true, participantId: true, challengeId: true, status: true, score: true, maxScore: true,
  passedTests: true, totalTests: true, submittedAt: true, compileOutput: true, failureMessage: true, judgeJobId: true } as const;
type Row = Prisma.SubmissionGetPayload<{ select: typeof fields }>;

function response(row: Row, results: TestResult[] = []): Submission {
  return { id: row.id, participantId: row.participantId, challengeId: row.challengeId, status: row.status.toLowerCase() as Submission['status'],
    submittedAt: row.submittedAt.toISOString(), score: row.score ?? undefined, maxScore: row.maxScore,
    passedTests: row.passedTests, totalTests: row.totalTests, source: 'live', results,
    compileOutput: row.compileOutput ?? undefined, message: row.failureMessage ?? undefined };
}

export class OfficialSubmissions implements SubmissionsService {
  constructor(private db: PrismaClient, private catalog: CompetitionCatalog, private queue?: SampleQueue) {}

  private async reconcile(row: Row): Promise<Row> {
    if (row.status !== 'QUEUED' && row.status !== 'JUDGING') return row;
    if (!row.judgeJobId) {
      await this.db.submission.updateMany({ where: { id: row.id, status: { in: ['QUEUED', 'JUDGING'] } },
        data: { status: 'FAILED', failureMessage: 'No judging job is available. Submit again.', judgedAt: new Date() } });
      return this.db.submission.findUniqueOrThrow({ where: { id: row.id }, select: fields });
    }
    if (!this.queue) return row;
    // During a Redis interruption retain the pending state until its status can be checked.
    const state = await this.queue.jobState(row.judgeJobId).catch(() => 'unreachable');
    if (state !== 'failed' && state !== 'unknown' && state !== 'completed') return row;
    if (state === 'unknown' && Date.now() - row.submittedAt.getTime() < 10000) return row;
    await this.db.submission.updateMany({ where: { id: row.id, status: { in: ['QUEUED', 'JUDGING'] } },
      data: { status: 'FAILED', failureMessage: 'Judging was interrupted. Submit again.', judgedAt: new Date() } });
    await this.queue.release(row.participantId, row.judgeJobId).catch(() => {});
    return this.db.submission.findUniqueOrThrow({ where: { id: row.id }, select: fields });
  }

  async submit(participantId: string, request: SubmitRequest): Promise<Submission> {
    const source = [...request.files].sort((a,b) => a.path.localeCompare(b.path));
    const requestId = request.requestId ?? randomUUID();
    const pending = await this.db.submission.findMany({ where: { participantId, status: { in: ['QUEUED', 'JUDGING'] } }, select: fields, take: 100 });
    await Promise.all(pending.map(row => this.reconcile(row)));
    const challenge = await this.catalog.detail(request.challengeId);
    validateChallengeFiles(challenge, source);
    let reserved: string | undefined;
    let created = false;
    let row: Row;
    try {
      row = await this.db.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'arena-submit:' + participantId}, 0))`;
        const existing = await tx.submission.findUnique({ where: { participantId_requestId: { participantId, requestId } },
          select: { ...fields, files: true } });
        if (existing) {
          if (existing.challengeId !== request.challengeId || !isDeepStrictEqual(existing.files, source)) {
            throw new AppError('CONFLICT', 'This submission request ID was already used for different files.');
          }
          return existing;
        }
        const active = await tx.submission.findFirst({ where: { participantId, status: { in: ['QUEUED', 'JUDGING'] } }, select: { id: true } });
        if (active) throw new AppError('RATE_LIMITED', 'Wait for your current submission to finish judging.');
        await tx.$queryRaw`SELECT id FROM "Challenge" WHERE id = ${challenge.id} FOR SHARE`;
        const current = await tx.challenge.findFirst({ where: { id: challenge.id, isPublished: true, version: challenge.version, deletedAt: null }, select: { id: true } });
        if (!current) throw new AppError('EVENT_NOT_LIVE', 'Submissions are accepted only while the competition is live.');
        const now = await this.catalog.assertActive(participantId, challenge.id, tx);
        if (!this.queue) throw new AppError('SERVICE_UNAVAILABLE', 'Official judging is unavailable.');
        reserved = await this.queue.reserve(participantId, true);
        const submission = await tx.submission.create({ data: { participantId, challengeId: challenge.id, requestId,
          judgeJobId: reserved, files: source, submittedAt: now, challengeVersion: challenge.version, maxScore: challenge.maxScore }, select: fields });
        await tx.challengeScore.upsert({ where: { participantId_challengeId: { participantId, challengeId: challenge.id } },
          create: { participantId, challengeId: challenge.id, score: 0, attempts: 1 },
          update: { attempts: { increment: 1 } } });
        created = true;
        return submission;
      }, { maxWait: 10000, timeout: 10000 });
    } catch (err) {
      if (reserved) await this.queue?.release(participantId, reserved).catch(() => {});
      throw err;
    }
    if (created && reserved) {
      try { await this.queue!.publishSubmission({ kind: 'submission', executionId: reserved, participantId, submissionId: row.id }); }
      catch {
        await this.db.submission.updateMany({ where: { id: row.id, status: { in: ['QUEUED', 'JUDGING'] } },
          data: { status: 'FAILED', judgedAt: new Date(), failureMessage: 'Judging could not be queued. Submit again.' } });
        await this.queue!.release(participantId, reserved).catch(() => {});
        // A committed judge result wins if only the queue acknowledgement was lost.
        const latest = await this.db.submission.findUniqueOrThrow({ where: { id: row.id }, select: fields });
        if (latest.status === 'JUDGED') return response(latest);
        throw new AppError('SERVICE_UNAVAILABLE', 'The submission was saved but judging could not start. Check submission history.');
      }
    }
    return response(row);
  }

  async list(participantId: string, { page, pageSize }: PaginationQuery): Promise<Paginated<Submission>> {
    const where = { participantId };
    const [rows, total] = await this.db.$transaction([
      this.db.submission.findMany({ where, select: fields, orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }], skip: (page-1)*pageSize, take: pageSize }),
      this.db.submission.count({ where }),
    ]);
    const items = await Promise.all(rows.map(async row => response(await this.reconcile(row))));
    return { items, pageInfo: { page, pageSize, total } };
  }

  async get(participantId: string, id: string): Promise<Submission> {
    const original = await this.db.submission.findFirst({ where: { id, participantId }, select: fields });
    if (!original) throw new AppError('NOT_FOUND', 'Submission not found.');
    const row = await this.reconcile(original);
    const results = await this.db.submissionResult.findMany({ where: { submissionId: id }, orderBy: { id: 'asc' },
      select: { id: true, testCaseId: true, status: true, durationMs: true, message: true, actualOutput: true } });
    // This is the only TestCase query used for participant responses.
    const publicCases = await this.db.testCase.findMany({ where: { challengeId: row.challengeId, isPublic: true },
      select: { id: true, name: true, input: true, expectedOutput: true } });
    const publicById = new Map(publicCases.map(test => [test.id, test]));
    let hidden = 0;
    return response(row, results.map(result => {
      const sample = publicById.get(result.testCaseId);
      const status = result.status.toLowerCase() as TestResult['status'];
      if (sample) return { testId: sample.id, name: sample.name, status, isPublic: true, durationMs: result.durationMs,
        input: sample.input, expectedOutput: sample.expectedOutput, actualOutput: result.actualOutput ?? undefined,
        message: result.message ?? undefined };
      hidden++;
      return { testId: 'hidden-' + hidden, name: 'Hidden test ' + hidden, status, isPublic: false,
        durationMs: result.durationMs, message: status === 'timeout' ? 'Time limit exceeded.' : status === 'error' ? 'Program error.' : undefined };
    }));
  }
}
