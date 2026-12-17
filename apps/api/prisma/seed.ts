import { PrismaClient, type Difficulty as PrismaDifficulty, type Prisma } from '@prisma/client';
import { MOCK_CHALLENGES } from '../../web/src/adapters/mock/challengeData';
import { seedDemoHiddenCases } from './demoHiddenCases';

const EVENT_ID = 'dev-event-60m';
const ADMIN_ID = 'dev-admin';
const PARTICIPANT_COUNT = 150;
const COMPETITION_DURATION_MS = 60 * 60 * 1000;

const DIFFICULTY: Record<'easy' | 'medium' | 'hard', PrismaDifficulty> = {
  easy: 'EASY',
  medium: 'MEDIUM',
  hard: 'HARD',
};

async function seedEvent(prisma: PrismaClient): Promise<void> {
  const startsAt = new Date();

  await prisma.eventSession.upsert({
    where: { id: EVENT_ID },
    create: {
      id: EVENT_ID,
      name: 'VERSION Coding Arena — Development Event',
      status: 'LIVE',
      startsAt,
      endsAt: new Date(startsAt.getTime() + COMPETITION_DURATION_MS),
      aiBudgetPerParticipant: 15,
    },
    update: {},
  });
}

async function seedParticipants(prisma: PrismaClient): Promise<void> {
  const participants: Prisma.ParticipantCreateManyInput[] = [
    {
      id: ADMIN_ID,
      registrationId: 'VAI-ADMIN-DEMO',
      displayName: 'Demo Administrator',
      teamName: 'VERSION Demo',
      role: 'ADMIN',
    },
    ...Array.from({ length: PARTICIPANT_COUNT }, (_, index) => {
      const sampleNumber = index + 1;
      const paddedNumber = String(sampleNumber).padStart(3, '0');
      const teamNumber = String(Math.floor(index / 3) + 1).padStart(2, '0');

      return {
        id: `dev-participant-${paddedNumber}`,
        registrationId: `VAI-DEMO-${paddedNumber}`,
        displayName: `Demo Participant ${paddedNumber}`,
        teamName: `Demo Team ${teamNumber}`,
      };
    }),
  ];

  await prisma.participant.createMany({ data: participants, skipDuplicates: true });
}

async function seedChallenges(prisma: PrismaClient): Promise<void> {
  for (const fixture of MOCK_CHALLENGES) {
    await prisma.challenge.upsert({
      where: { id: fixture.id },
      create: {
        id: fixture.id,
        eventId: EVENT_ID,
        slug: fixture.slug,
        title: fixture.title,
        summary: fixture.summary,
        description: fixture.description,
        tags: fixture.tags,
        requirements: fixture.requirements,
        instructions: fixture.instructions,
        difficulty: DIFFICULTY[fixture.difficulty],
        maxScore: fixture.maxScore,
        runtimeLang: fixture.runtime.language,
        runtimeLabel: fixture.runtime.label,
        entryFile: fixture.runtime.entryFile,
        canCreate: fixture.permissions.canCreateFiles,
        canDelete: fixture.permissions.canDeleteFiles,
        canRename: fixture.permissions.canRenameFiles,
        version: fixture.version,
        isPublished: true,
      },
      update: {},
    });

    await prisma.challengeFile.createMany({
      data: fixture.files.map((file) => ({
        challengeId: fixture.id,
        path: file.path,
        language: file.language,
        content: file.content,
        editable: file.editable,
      })),
      skipDuplicates: true,
    });

    await prisma.testCase.createMany({
      data: fixture.samples.map((sample, position) => ({
        id: `${fixture.id}-${sample.id}`,
        challengeId: fixture.id,
        name: sample.name,
        input: sample.input,
        expectedOutput: sample.expectedOutput,
        isPublic: true,
        weight: 1,
        position,
      })),
      skipDuplicates: true,
    });
  }
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('Set DATABASE_URL to the dedicated arena_dev database before seeding.');
  }

  const prisma = new PrismaClient();
  try {
    await seedEvent(prisma);
    await seedParticipants(prisma);
    await seedChallenges(prisma);
    await seedDemoHiddenCases(prisma);
    process.stdout.write('Development seed completed. Existing records were left unchanged.\n');
  } finally {
    await prisma.$disconnect();
  }
}

void main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown seed failure';
    console.error(message.replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, '$1[redacted]@'));
    process.exitCode = 1;
  });
