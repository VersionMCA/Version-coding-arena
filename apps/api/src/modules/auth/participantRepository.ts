import type { Participant } from '@arena/shared';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../lib/errors';

export interface ParticipantRecord extends Participant {
  isActive: boolean;
  entryKeyHash?: string | null;
}

export interface ParticipantRepository {
  findByRegistrationId(registrationId: string): Promise<ParticipantRecord | null>;
  findById(id: string): Promise<ParticipantRecord | null>;
  ensureAdministrator?(): Promise<ParticipantRecord | null>;
  enter?(registrationId: string, displayName: string, entryKey: string): Promise<ParticipantRecord>;
}

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
const sameKey = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const sameName = (a: string, b: string) => a.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() === b.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
function entryDenied(): never { throw new AppError('CONFLICT', 'This registration ID cannot be resumed here. Use the original browser or ask an organizer for help.'); }

/** Dev/test adapter. Only constructed when AUTH_DEV_SEED=true (rejected in production by env validation). */
export class InMemoryParticipantRepository implements ParticipantRepository {
  private rows: ParticipantRecord[];
  constructor(rows: readonly ParticipantRecord[]) { this.rows = rows.map(row => ({ ...row })); }
  async findByRegistrationId(registrationId: string) {
    return this.rows.find((r) => r.registrationId === registrationId) ?? null;
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async ensureAdministrator() { return this.rows.find(row => row.role === 'admin' && row.isActive) ?? null; }
  async enter(registrationId: string, displayName: string, entryKey: string) {
    let row = this.rows.find(item => item.registrationId === registrationId);
    const hash = hashKey(entryKey);
    if (!row) { row = { id: randomUUID(), registrationId, displayName, role: 'participant', isActive: true, entryKeyHash: hash }; this.rows.push(row); }
    if (!row.isActive || row.role !== 'participant') return entryDenied();
    if (!row.entryKeyHash && sameName(row.displayName, displayName)) row.entryKeyHash = hash;
    if (!row.entryKeyHash || !sameKey(row.entryKeyHash, hash)) return entryDenied();
    return row;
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
    upsert?(args: { where: { registrationId: string }; create: { registrationId: string; displayName: string; role: 'ADMIN' | 'PARTICIPANT'; entryKeyHash?: string }; update: Record<string, never> }): ReturnType<PrismaParticipantDelegate['participant']['findUnique']>;
    updateMany?(args: { where: { id: string; entryKeyHash: null; isActive: true; role: 'PARTICIPANT' }; data: { entryKeyHash: string } }): Promise<{ count: number }>;
    findUnique(args: { where: { registrationId: string } | { id: string } }): Promise<{
      id: string;
      registrationId: string;
      displayName: string;
      teamName: string | null;
      role: 'PARTICIPANT' | 'ADMIN';
      isActive: boolean;
      entryKeyHash?: string | null;
    } | null>;
  };
}

/** Persistent identities; public DTOs are projected by AuthService, never returned as database rows. */
export class PrismaParticipantRepository implements ParticipantRepository {
  constructor(private readonly db: PrismaParticipantDelegate) {}
  private async findOrCreate(create: { registrationId: string; displayName: string; role: 'ADMIN' | 'PARTICIPANT'; entryKeyHash?: string }) {
    if (!this.db.participant.upsert) throw new AppError('SERVICE_UNAVAILABLE', 'Participant enrollment is unavailable.');
    try { return await this.db.participant.upsert({ where: { registrationId: create.registrationId }, create, update: {} }); }
    catch (error) {
      // Prisma can implement an empty-update upsert as read/create. A simultaneous winner is
      // authoritative: load it and verify its ownership instead of returning 500 or replacing it.
      if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') {
        return this.db.participant.findUnique({ where: { registrationId: create.registrationId } });
      }
      throw error;
    }
  }

  private toRecord(row: NonNullable<Awaited<ReturnType<PrismaParticipantDelegate['participant']['findUnique']>>>): ParticipantRecord {
    return {
      id: row.id,
      registrationId: row.registrationId,
      displayName: row.displayName,
      teamName: row.teamName ?? undefined,
      role: row.role === 'ADMIN' ? 'admin' : 'participant',
      isActive: row.isActive,
      entryKeyHash: row.entryKeyHash,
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
  async ensureAdministrator() {
    if (!this.db.participant.upsert) return null;
    // Outside the public registration-ID alphabet, so public entry cannot claim this identity.
    const row = await this.findOrCreate({ registrationId: '__ARENA_ADMIN__', displayName: 'Arena Administrator', role: 'ADMIN' });
    return row ? this.toRecord(row) : null;
  }
  async enter(registrationId: string, displayName: string, entryKey: string) {
    if (!this.db.participant.upsert || !this.db.participant.updateMany) throw new AppError('SERVICE_UNAVAILABLE', 'Participant enrollment is unavailable.');
    const hash = hashKey(entryKey);
    let row = await this.findOrCreate({ registrationId, displayName, role: 'PARTICIPANT', entryKeyHash: hash });
    if (!row?.isActive || row.role !== 'PARTICIPANT') return entryDenied();
    if (!row.entryKeyHash && sameName(row.displayName, displayName)) {
      // Compare-and-set prevents simultaneous first entries from replacing another browser's key.
      await this.db.participant.updateMany({ where: { id: row.id, entryKeyHash: null, isActive: true, role: 'PARTICIPANT' }, data: { entryKeyHash: hash } });
      row = await this.db.participant.findUnique({ where: { id: row.id } });
    }
    if (!row?.entryKeyHash || !sameKey(row.entryKeyHash, hash)) return entryDenied();
    return this.toRecord(row);
  }
}
