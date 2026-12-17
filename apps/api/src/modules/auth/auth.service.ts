import type { AuthSession, ParticipantEntryRequest } from '@arena/shared';
import { createHash, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../lib/errors';
import type { ParticipantRecord, ParticipantRepository } from './participantRepository';
import type { TokenService } from './tokens';

export class AuthService {
  private publicParticipant(record: ParticipantRecord) {
    return { id: record.id, registrationId: record.registrationId, displayName: record.displayName, role: record.role,
      ...(record.teamName ? { teamName: record.teamName } : {}) };
  }
  constructor(
    private readonly participants: ParticipantRepository,
    private readonly tokens: TokenService,
    private readonly production = false,
    private readonly beginParticipant?: (participantId: string) => Promise<void>,
    private readonly adminCredentials?: { username: string; password?: string },
  ) {}

  async login(registrationId: string): Promise<AuthSession> {
    const record = await this.participants.findByRegistrationId(registrationId);
    // Same message for unknown and deactivated IDs so the endpoint does not reveal which IDs exist.
    if (this.production || !record?.isActive || record.role === 'admin' || record.entryKeyHash) {
      throw new AppError('UNAUTHENTICATED', 'That registration ID is not registered for this event.');
    }
    if (record.role === 'participant') await this.beginParticipant?.(record.id);
    const { token, expiresAt } = this.tokens.sign({ sub: record.id, role: record.role });
    return { participant: this.publicParticipant(record), token, expiresAt: expiresAt.toISOString() };
  }

  async enter(request: ParticipantEntryRequest): Promise<AuthSession> {
    if (!this.participants.enter) throw new AppError('SERVICE_UNAVAILABLE', 'Participant enrollment is not configured.');
    if (this.production) {
      const existing = await this.participants.findByRegistrationId(request.registrationId);
      if (existing?.id.startsWith('dev-participant-')) throw new AppError('UNAUTHENTICATED', 'Development profiles are unavailable for this event.');
    }
    const record = await this.participants.enter(request.registrationId, request.displayName.replace(/\s+/g, ' '), request.entryKey);
    if (!record.isActive || record.role !== 'participant') throw new AppError('FORBIDDEN', 'Participant entry is unavailable.');
    await this.beginParticipant?.(record.id);
    const { token, expiresAt } = this.tokens.sign({ sub: record.id, role: 'participant' });
    return { participant: this.publicParticipant(record), token, expiresAt: expiresAt.toISOString() };
  }

  async adminLogin(username: string, password: string): Promise<AuthSession> {
    const configured = this.adminCredentials;
    if (!configured?.password) throw new AppError('SERVICE_UNAVAILABLE', 'Administrator access is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD privately in the backend environment.');
    const digest = (value: string) => createHash('sha256').update(value).digest();
    const validPassword = timingSafeEqual(digest(password), digest(configured.password));
    const validUsername = timingSafeEqual(digest(username.toLowerCase()), digest(configured.username.toLowerCase()));
    if (!validPassword || !validUsername) throw new AppError('UNAUTHENTICATED', 'Administrator credentials are incorrect.');
    const record = await this.participants.ensureAdministrator?.();
    if (!record?.isActive || record.role !== 'admin') throw new AppError('UNAUTHENTICATED', 'Administrator access is unavailable.');
    const { token, expiresAt } = this.tokens.sign({ sub: record.id, role: 'admin' });
    return { participant: this.publicParticipant(record), token, expiresAt: expiresAt.toISOString() };
  }

  async me(participantId: string) {
    const record = await this.participants.findById(participantId);
    if (!record || !record.isActive) throw new AppError('UNAUTHENTICATED', 'Your session is no longer valid. Sign in again.');
    return this.publicParticipant(record);
  }
}
