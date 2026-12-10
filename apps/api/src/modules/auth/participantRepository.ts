import type { Participant } from '@arena/shared';

export interface ParticipantRecord extends Participant {
  isActive: boolean;
}

export interface ParticipantRepository {
  findByRegistrationId(registrationId: string): Promise<ParticipantRecord | null>;
  findById(id: string): Promise<ParticipantRecord | null>;
}

/** Dev/test adapter. Only constructed when AUTH_DEV_SEED=true (rejected in production by env validation). */
export class InMemoryParticipantRepository implements ParticipantRepository {
  constructor(private readonly rows: readonly ParticipantRecord[]) {}
  async findByRegistrationId(registrationId: string) {
    return this.rows.find((r) => r.registrationId === registrationId) ?? null;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
}

export const DEV_SEED_PARTICIPANTS: readonly ParticipantRecord[] = [
  { id: 'p-1001', registrationId: 'VAI-1001', displayName: 'Aarav Mehta', role: 'participant', teamName: 'Null Pointers', isActive: true },
  { id: 'p-1002', registrationId: 'VAI-1002', displayName: 'Diya Sharma', role: 'participant', isActive: true },
  { id: 'p-1003', registrationId: 'VAI-1003', displayName: 'Kabir Singh', role: 'participant', isActive: false },
  { id: 'a-0001', registrationId: 'ADMIN-001', displayName: 'Event Organizer', role: 'admin', isActive: true },
];

/** Narrow structural view of the Prisma delegate we use, so typecheck does not need a generated client. */
export interface PrismaParticipantDelegate {
  participant: {
    findUnique(args: { where: { registrationId: string } | { id: string } }): Promise<{
      id: string;
      registrationId: string;
      displayName: string;
      teamName: string | null;
      role: 'PARTICIPANT' | 'ADMIN';
      isActive: boolean;
    } | null>;
  };
}

/** UNTESTED against a live database in the foundation build (no Postgres available). See docs/DATABASE_SCHEMA.md. */
export class PrismaParticipantRepository implements ParticipantRepository {
  constructor(private readonly db: PrismaParticipantDelegate) {}

  private toRecord(row: NonNullable<Awaited<ReturnType<PrismaParticipantDelegate['participant']['findUnique']>>>): ParticipantRecord {
    return {
      id: row.id,
      registrationId: row.registrationId,
      displayName: row.displayName,
      teamName: row.teamName ?? undefined,
      role: row.role === 'ADMIN' ? 'admin' : 'participant',
      isActive: row.isActive,
    };
  }

  async findByRegistrationId(registrationId: string) {
    const row = await this.db.participant.findUnique({ where: { registrationId } });
    return row ? this.toRecord(row) : null;
  }

  async findById(id: string) {
    const row = await this.db.participant.findUnique({ where: { id } });
    return row ? this.toRecord(row) : null;
  }
}
