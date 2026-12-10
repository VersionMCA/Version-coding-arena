import type { AuthSession } from '@arena/shared';
import { AppError } from '../../lib/errors';
import type { ParticipantRepository } from './participantRepository';
import type { TokenService } from './tokens';

export class AuthService {
  constructor(
    private readonly participants: ParticipantRepository,
    private readonly tokens: TokenService,
  ) {}

  async login(registrationId: string): Promise<AuthSession> {
    const record = await this.participants.findByRegistrationId(registrationId);
    // Same message for unknown and deactivated IDs so the endpoint does not reveal which IDs exist.
    if (!record || !record.isActive) {
      throw new AppError('UNAUTHENTICATED', 'That registration ID is not registered for this event.');
    }
    const { token, expiresAt } = this.tokens.sign({ sub: record.id, role: record.role });
    const { isActive: _isActive, ...participant } = record;
    return { participant, token, expiresAt: expiresAt.toISOString() };
  }

  async me(participantId: string) {
    const record = await this.participants.findById(participantId);
    if (!record || !record.isActive) throw new AppError('UNAUTHENTICATED', 'Your session is no longer valid. Sign in again.');
    const { isActive: _isActive, ...participant } = record;
    return participant;
  }
}
