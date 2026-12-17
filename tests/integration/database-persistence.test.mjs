import assert from 'node:assert/strict';
import { testDatabaseUrl as getTestDatabaseUrl } from './testDatabase.mjs';
import { verifyCompetitionApi } from './competition-api.mjs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const testDatabaseUrl = getTestDatabaseUrl();
const skipReason = testDatabaseUrl
  ? undefined
  : 'ARENA_TEST_DATABASE_URL is unset; database migration and persistence checks were not run.';

function redactConnectionStrings(value) {
  return value.replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, '$1[redacted]@');
}

function runPnpm(args, databaseUrl, context) {
  const result = spawnSync('pnpm', args, {
    cwd: repositoryRoot,
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: databaseUrl },
    shell: process.platform === 'win32',
  });

  const command = `pnpm ${args.join(' ')}`;
  context.diagnostic(`${command}: ${result.status === 0 ? 'passed' : 'failed'}`);

  if (result.error || result.status !== 0) {
    const output = redactConnectionStrings(`${result.stdout ?? ''}${result.stderr ?? ''}`);
    throw new Error(`${command} exited with ${result.status}: ${output}`);
  }
}

test('PostgreSQL migration, seed idempotency, constraints, and persistence', { skip: skipReason }, async (context) => {
  assert.ok(testDatabaseUrl, 'ARENA_TEST_DATABASE_URL is required for this test.');
  const parsedUrl = new URL(testDatabaseUrl);
  const databaseName = decodeURIComponent(parsedUrl.pathname.slice(1));
  assert.ok(
    parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1',
    'Database tests are restricted to a local PostgreSQL server.',
  );
  assert.equal(databaseName, 'arena_test', 'Database tests are restricted to the dedicated arena_test database.');

  const apiRequire = createRequire(new URL('../../apps/api/package.json', import.meta.url));
  const { PrismaClient } = apiRequire('@prisma/client');
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl });

  try {
    await prisma.$connect();
    const [currentDatabase] = await prisma.$queryRawUnsafe('SELECT current_database() AS name');
    assert.equal(currentDatabase.name, 'arena_test', 'Connected database name must match the dedicated test database.');

    runPnpm(
      ['--filter', '@arena/api', 'exec', 'prisma', 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'],
      testDatabaseUrl,
      context,
    );
    runPnpm(['--filter', '@arena/api', 'db:seed'], testDatabaseUrl, context);
    runPnpm(['--filter', '@arena/api', 'db:seed'], testDatabaseUrl, context);

    const seededParticipantIds = [
      'dev-admin',
      ...Array.from({ length: 150 }, (_, index) => `dev-participant-${String(index + 1).padStart(3, '0')}`),
    ];
    assert.equal(
      await prisma.participant.count({ where: { id: { in: seededParticipantIds } } }),
      151,
      'Seed should retain one development admin and 150 sample participants after a second run.',
    );
    assert.equal((await prisma.participant.findUniqueOrThrow({ where: { id: 'dev-admin' } })).role, 'ADMIN');

    const event = await prisma.eventSession.findUniqueOrThrow({ where: { id: 'dev-event-60m' } });
    assert.equal(event.endsAt.getTime() - event.startsAt.getTime(), 60 * 60 * 1000);

    const challenges = await prisma.challenge.findMany({
      where: { eventId: event.id },
      select: {
        id: true,
        entryFile: true,
        files: { select: { path: true } },
        testCases: { select: { isPublic: true } },
      },
    });
    assert.equal(challenges.length, 3);
    assert.equal(challenges.reduce((total, challenge) => total + challenge.files.length, 0), 12);
    assert.equal(challenges.reduce((total, challenge) => total + challenge.testCases.filter(test => test.isPublic).length, 0), 9);
    assert.equal(challenges.reduce((total, challenge) => total + challenge.testCases.filter(test => !test.isPublic).length, 0), 18);
    for (const challenge of challenges) {
      assert.ok(challenge.files.some((file) => file.path === challenge.entryFile));
      assert.equal(challenge.testCases.filter(test => test.isPublic).length, 3);
      assert.equal(challenge.testCases.filter(test => !test.isPublic).length, 6, 'Private demo cases must seed without duplicates.');
    }

    const suffix = randomUUID();
    const registrationId = `DB-TEST-${suffix}`;
    const participantId = `db-test-${suffix}`;
    const challengeId = 'ch-cpp-window';
    const filePath = `__integration__/${suffix}.txt`;

    try {
      await prisma.participant.create({
        data: { id: participantId, registrationId, displayName: 'Temporary DB Integration Participant' },
      });
      assert.equal(
        (await prisma.participant.findUniqueOrThrow({ where: { id: participantId } })).registrationId,
        registrationId,
        'Created participant must persist and be readable.',
      );

      await assert.rejects(
        prisma.participant.create({
          data: { id: `${participantId}-duplicate`, registrationId, displayName: 'Duplicate Registration' },
        }),
        (error) => error && typeof error === 'object' && error.code === 'P2002',
        'Duplicate registration IDs must violate the unique constraint.',
      );

      await prisma.challengeFile.create({
        data: { challengeId, path: filePath, language: 'text', content: 'temporary', editable: true },
      });
      await assert.rejects(
        prisma.challengeFile.create({
          data: { challengeId, path: filePath, language: 'text', content: 'duplicate', editable: true },
        }),
        (error) => error && typeof error === 'object' && error.code === 'P2002',
        'Duplicate challenge file paths must violate the unique constraint.',
      );
    } finally {
      await prisma.challengeFile.deleteMany({ where: { challengeId, path: filePath } });
      await prisma.participant.deleteMany({ where: { id: participantId } });
    }

    const explainQueries = [
      [
        'login by registrationId',
        `EXPLAIN SELECT "id", "role", "isActive" FROM "Participant" WHERE "registrationId" = 'VAI-DEMO-001'`,
      ],
      [
        'published challenge list',
        `EXPLAIN SELECT "id", "slug", "title" FROM "Challenge" WHERE "eventId" = 'dev-event-60m' AND "isPublished" = true`,
      ],
      [
        'latest participant submission',
        `EXPLAIN SELECT "id", "status", "score", "submittedAt" FROM "Submission" WHERE "participantId" = 'dev-participant-001' AND "challengeId" = 'ch-cpp-window' ORDER BY "submittedAt" DESC LIMIT 1`,
      ],
      [
        'challenge leaderboard total',
        `EXPLAIN SELECT "participantId", SUM("score") FROM "ChallengeScore" WHERE "challengeId" = 'ch-cpp-window' GROUP BY "participantId" ORDER BY SUM("score") DESC LIMIT 20`,
      ],
    ];

    for (const [queryName, query] of explainQueries) {
      const rows = await prisma.$queryRawUnsafe(query);
      const plan = rows.map((row) => Object.values(row).join('')).join('\n');
      context.diagnostic(`EXPLAIN — ${queryName}\n${plan}`);
    }
    await context.test('real API login burst, authorization, catalog visibility and logout', () => verifyCompetitionApi(testDatabaseUrl));
  } finally {
    await prisma.$disconnect();
  }
});
