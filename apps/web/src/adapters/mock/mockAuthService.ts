import { loginRequestSchema, type AuthSession, type Participant } from '@arena/shared';
import { ServiceError, type AuthService } from '../../services/types';

import { sampleProfiles } from './sampleStandings';

const SESSION_KEY = 'arena:session';

export const MOCK_PARTICIPANTS: readonly Participant[] = [
  ...sampleProfiles.map((p, i) => ({ ...p, registrationId: 'VAI-' + (1001 + i), role: 'participant' as const })),
  { id: 'a-0001', registrationId: 'ADMIN-001', displayName: 'Event Organizer', role: 'admin' },
];

const SESSION_HOURS = 12;

export class MockAuthService implements AuthService {
  async enter(displayName: string, registrationId: string): Promise<AuthSession> {
    const parsed = loginRequestSchema.safeParse({ registrationId });
    if (!parsed.success || displayName.trim().length < 2) throw new ServiceError('VALIDATION_ERROR', 'Check your name and registration ID.');
    const participant: Participant = { id: 'mock-entry-' + parsed.data.registrationId, registrationId: parsed.data.registrationId, displayName: displayName.trim(), role: 'participant' };
    const session: AuthSession = { participant, token: 'mock-entry-token', expiresAt: new Date(Date.now() + SESSION_HOURS * 3600000).toISOString() };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session)); return session;
  }
  async adminLogin(): Promise<AuthSession> { throw new ServiceError('SERVICE_UNAVAILABLE', 'Mock administrator login is unavailable.'); }
  async login(registrationId: string): Promise<AuthSession> {
    const parsed = loginRequestSchema.safeParse({ registrationId });
    if (!parsed.success) {
      throw new ServiceError('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid registration ID.');
    }
    const participant = MOCK_PARTICIPANTS.find((p) => p.registrationId === parsed.data.registrationId);
    if (!participant) {
      throw new ServiceError('UNAUTHENTICATED', 'That registration ID is not registered for this event.');
    }
    const session: AuthSession = {
      participant,
      token: `mock-${participant.id}`,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000).toISOString(),
    };
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      /* storage may be unavailable (private mode); session then lasts until reload */
    }
    return session;
  }

  async logout(): Promise<void> {
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      /* nothing to clear */
    }
  }

  restore(): AuthSession | null {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw) as AuthSession;
      if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
      return session;
    } catch {
      return null;
    }
  }
}
