import type { PrismaClient, TestStatus } from '@prisma/client';
import { sampleJobSchema, type OfficialJudgeJob } from '@arena/shared';
import { prepare } from './prepare';
import { normalizedOutput } from './evaluate';
import { weightedScore } from './score';

interface Outcome {
  testCaseId: string;
  weight: number;
  status: TestStatus;
  durationMs: number;
  message?: string;
  actualOutput?: string;
}

export async function failSubmission(db: PrismaClient, job: OfficialJudgeJob) {
  await db.submission.updateMany({ where: { id: job.submissionId, participantId: job.participantId,
    judgeJobId: job.executionId, status: { in: ['QUEUED', 'JUDGING'] } },
    data: { status: 'FAILED', judgedAt: new Date(), failureMessage: 'Judging was interrupted. Submit again.' } });
}

export async function judgeSubmission(db: PrismaClient, job: OfficialJudgeJob, image: string) {
  const where = { id: job.submissionId, participantId: job.participantId, judgeJobId: job.executionId };
  const claimed = await db.submission.updateMany({ where: { ...where, status: 'QUEUED' }, data: { status: 'JUDGING' } });
  if (!claimed.count) return { submissionId: job.submissionId };
  const row = await db.submission.findFirstOrThrow({ where, select: {
    id: true, files: true, challengeId: true, challengeVersion: true, maxScore: true, submittedAt: true,
    challenge: { select: { version: true, runtimeLang: true, entryFile: true,
      testCases: { orderBy: [{ position: 'asc' }, { id: 'asc' }], take: 101,
        select: { id: true, input: true, expectedOutput: true, isPublic: true, weight: true } } } },
  } });
  const cases = row.challenge.testCases;
  if (!cases.length || cases.length > 100 || row.challengeVersion !== row.challenge.version) throw new Error('Grading configuration changed.');
  // Hidden cases stay in this server-only module. The sandbox gets one input at a time.
  const context = sampleJobSchema.parse({ executionId: job.executionId, participantId: job.participantId,
    request: { challengeId: row.challengeId, mode: 'sample', files: row.files },
    runtime: row.challenge.runtimeLang, entryFile: row.challenge.entryFile, samples: [] });
  weightedScore(row.maxScore, cases.map(test => ({ weight: test.weight, status: 'FAILED' })));
  const started = Date.now();
  const prepared = await prepare(image, context);
  const compiled = prepared.compiled;
  const compileFailed = compiled.code !== 0 || compiled.timeout || compiled.limited;
  const results: Outcome[] = [];
  for (const test of cases) {
    const began = Date.now();
    let status: TestStatus;
    let message: string | undefined;
    let actualOutput: string | undefined;
    if (compileFailed) {
      status = compiled.timeout ? 'TIMEOUT' : 'ERROR';
      message = compiled.timeout ? 'Compilation time limit exceeded.' : 'Compilation failed.';
    } else if (Date.now() - started > 180000) {
      status = 'TIMEOUT';
      message = 'Submission execution budget exceeded.';
    } else {
      const output = await prepared.run(test.input);
      status = output.timeout || output.code === 137 || output.code === 152 ? 'TIMEOUT' :
        output.code || output.limited ? 'ERROR' :
          normalizedOutput(output.stdout) === normalizedOutput(test.expectedOutput) ? 'PASSED' : 'FAILED';
      message = output.limited ? 'Output limit exceeded.' : status === 'TIMEOUT' ? 'Time limit exceeded.' :
        status === 'ERROR' ? 'Program exited unsuccessfully.' : undefined;
      if (test.isPublic) actualOutput = output.stdout;
      // Hidden stdout/stderr are discarded even when a program echoes the input.
    }
    results.push({ testCaseId: test.id, weight: test.weight, status, durationMs: Date.now() - began, message, actualOutput });
  }
  const score = weightedScore(row.maxScore, results);
  const passedTests = results.filter(r => r.status === 'PASSED').length;
  await db.$transaction(async tx => {
    const changed = await tx.submission.updateMany({ where: { ...where, status: 'JUDGING' },
      data: { status: 'JUDGED', score, passedTests, totalTests: results.length, judgedAt: new Date(),
        compileOutput: compiled.stdout + compiled.stderr, failureMessage: null } });
    if (!changed.count) return;
    await tx.submissionResult.createMany({ data: results.map(({ weight: _weight, ...result }) => ({ ...result, submissionId: row.id })) });
    // Submission status and best score commit together. A repeated job cannot score twice.
    await tx.$executeRaw`
      INSERT INTO "ChallengeScore" ("participantId", "challengeId", "score", "attempts", "scoredAt")
      VALUES (${job.participantId}, ${row.challengeId}, ${score}, 1, ${row.submittedAt})
      ON CONFLICT ("participantId", "challengeId") DO UPDATE SET
        "score" = GREATEST("ChallengeScore"."score", EXCLUDED."score"),
        "scoredAt" = CASE
          WHEN EXCLUDED."score" > "ChallengeScore"."score" THEN EXCLUDED."scoredAt"
          WHEN EXCLUDED."score" = "ChallengeScore"."score" AND EXCLUDED."score" > 0
            THEN LEAST("ChallengeScore"."scoredAt", EXCLUDED."scoredAt")
          ELSE "ChallengeScore"."scoredAt" END
    `;
  });
  return { submissionId: job.submissionId };
}
