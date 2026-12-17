import { PrismaClient } from '@prisma/client';
import { seedDemoHiddenCases } from './demoHiddenCases';

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      url.pathname !== '/arena_dev' || [...url.searchParams].some(([key, value]) => key !== 'schema' || value !== 'public')) {
    throw new Error('demo:open is restricted to the dedicated local arena_dev database.');
  }
  const db = new PrismaClient();
  try {
    const [database] = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (database?.name !== 'arena_dev') throw new Error('Unexpected database.');
    const result = await db.$transaction(async tx => {
      const added = await seedDemoHiddenCases(tx);
      const event = await tx.eventSession.update({ where: { id: 'dev-event-60m' },
        data: { status: 'LIVE' }, select: { id: true } });
      return { added, ...event };
    });
    process.stdout.write(`Added ${result.added} hidden demo cases. Existing records were preserved.\n`);
    process.stdout.write('Demo LIVE. Each participant gets one hour from first login. Existing personal timers are preserved; use Admin to reset them.\n');
  } finally { await db.$disconnect(); }
}

void main().catch(() => {
  console.error('Demo setup failed. Check the local arena_dev configuration, demo challenges and pending submissions. No data was reset.');
  process.exitCode = 1;
});
