import type { Prisma, PrismaClient } from '@prisma/client';
import { ARENA_DURATION_MS, type PaginationQuery } from '@arena/shared';
import type { AdminParticipantTimers, AdminTimerReset } from '@arena/shared/admin';
import { AppError } from '../../lib/errors';

export class ParticipantTiming {
  constructor(private db: PrismaClient) {}
  async clock(db: Prisma.TransactionClient = this.db): Promise<Date> {
    const [row] = await db.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
    return row!.now;
  }
  async getOrStart(eventId: string, participantId: string, db: Prisma.TransactionClient = this.db) {
    const where = { eventId_participantId: { eventId, participantId } };
    const existing = await db.participantAttempt.findUnique({ where });
    if (existing) return existing;
    // A duplicate login must keep the first deadline. UTC avoids session-timezone casts.
    await db.$executeRaw`
      WITH tick AS (SELECT date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC') AS now)
      INSERT INTO "ParticipantAttempt" ("eventId", "participantId", "startedAt", "endsAt")
      SELECT ${eventId}, ${participantId}, now, now + INTERVAL '1 hour' FROM tick
      ON CONFLICT ("eventId", "participantId") DO NOTHING
    `;
    return db.participantAttempt.findUniqueOrThrow({ where });
  }
  async assertActive(eventId: string, participantId: string, db: Prisma.TransactionClient = this.db) {
    const event = await db.eventSession.findUnique({ where: { id: eventId }, select: { status: true } });
    if (event?.status !== 'LIVE') throw new AppError('EVENT_NOT_LIVE', 'The arena is not accepting runs or submissions.');
    await this.getOrStart(eventId, participantId, db);
    const [row] = await db.$queryRaw<Array<{ endsAt: Date; status: string; now: Date }>>`
      SELECT a."endsAt", e.status, clock_timestamp() AS now FROM "ParticipantAttempt" a
      JOIN "EventSession" e ON e.id = a."eventId"
      WHERE a."eventId" = ${eventId} AND a."participantId" = ${participantId}
      FOR SHARE OF a, e
    `;
    if (!row || row.status !== 'LIVE') throw new AppError('EVENT_NOT_LIVE', 'The arena is not accepting runs or submissions.');
    if (row.endsAt <= row.now) throw new AppError('EVENT_NOT_LIVE', 'Your one-hour arena time has ended. Ask an organizer to reset your timer.');
    return row.now;
  }
  private async eventExists(eventId: string) {
    if (!await this.db.eventSession.count({ where: { id: eventId } })) throw new AppError('NOT_FOUND', 'Event not found.');
  }
  async list(eventId: string, { page, pageSize }: PaginationQuery): Promise<AdminParticipantTimers> {
    await this.eventExists(eventId);
    const where = { role: 'PARTICIPANT' as const };
    const [rows, total] = await this.db.$transaction([
      this.db.participant.findMany({ where, select: { id: true, registrationId: true, displayName: true, isActive: true,
        attempts: { where: { eventId }, select: { startedAt: true, endsAt: true } } },
      orderBy: { registrationId: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.participant.count({ where }),
    ]);
    const now = await this.clock();
    return { serverTime: now.toISOString(), items: rows.map(({ attempts, ...participant }) => {
      const timer = attempts[0];
      return { ...participant, status: !timer ? 'not_started' : timer.endsAt > now ? 'running' : 'expired',
        timer: timer ? { startedAt: timer.startedAt.toISOString(), endsAt: timer.endsAt.toISOString() } : null };
    }), pageInfo: { page, pageSize, total } };
  }
  async reset(eventId: string, participantId?: string): Promise<AdminTimerReset> {
    await this.eventExists(eventId);
    if (participantId && !await this.db.participant.count({ where: { id: participantId, role: 'PARTICIPANT', isActive: true } })) {
      throw new AppError('NOT_FOUND', 'Active participant not found.');
    }
    const now = await this.clock();
    const result = await this.db.participantAttempt.updateMany({ where: { eventId, ...(participantId ? { participantId } : {}),
      participant: { role: 'PARTICIPANT', isActive: true } },
    data: { startedAt: now, endsAt: new Date(now.getTime() + ARENA_DURATION_MS) } });
    // Missing attempts stay unstarted, so late arrivals still receive the entire hour.
    return { updated: result.count, serverTime: now.toISOString() };
  }
}
