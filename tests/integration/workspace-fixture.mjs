import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { testDatabaseUrl } from './testDatabase.mjs';

export const apiRequire = createRequire(new URL('../../apps/api/package.json', import.meta.url));

export async function workspaceFixture() {
  const url = testDatabaseUrl();
  if (!url) throw new Error('Configure the dedicated arena_test database for workspace tests.');
  const { PrismaClient } = apiRequire('@prisma/client');
  const db = new PrismaClient({ datasourceUrl: url });
  const registrationId = 'WS-' + randomUUID().slice(0, 18).toUpperCase();
  try {
    const participant = await db.participant.create({ data: { registrationId, displayName: 'Workspace test' } });
    return { db, participant, async close() {
      try {
        await db.$transaction([
          db.workspaceSnapshot.deleteMany({ where: { participantId: participant.id } }),
          db.participant.delete({ where: { id: participant.id } }),
        ]);
      } finally { await db.$disconnect(); }
    } };
  } catch (err) { await db.$disconnect(); throw err; }
}
