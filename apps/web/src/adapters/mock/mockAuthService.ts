import { loginRequestSchema, type AuthSession, type Participant } from '@arena/shared';
import { ServiceError, type AuthService } from '../../services/types';

const SESSION_KEY = 'arena:session';

export const MOCK_PARTICIPANTS: readonly Participant[] = [
  { id: 'p-1001', registrationId: 'VAI-1001', displayName: 'Aarav Mehta', role: 'participant', teamName: 'Null Pointers' },
  { id: 'p-1002', registrationId: 'VAI-1002', displayName: 'Diya Sharma', role: 'participant', teamName: 'Stack Overflowers' },
  { id: 'p-1003', registrationId: 'VAI-1003', displayName: 'Kabir Singh', role: 'participant' },
  { id: 'p-1004', registrationId: 'VAI-1004', displayName: 'Ishita Rao', role: 'participant', teamName: 'Segfault' },
  { id: 'p-1005', registrationId: 'VAI-1005', displayName: 'Vihaan Joshi', role: 'participant' },
  { id: 'p-1006', registrationId: 'VAI-1006', displayName: 'Anaya Gupta', role: 'participant', teamName: 'Null Pointers' },
  { id: 'p-1007', registrationId: 'VAI-1007', displayName: 'Reyansh Nair', role: 'participant' },
  { id: 'p-1008', registrationId: 'VAI-1008', displayName: 'Myra Kulkarni', role: 'participant', teamName: 'Segfault' },
  { id: 'p-1009', registrationId: 'VAI-1009', displayName: 'Arjun Verma', role: 'participant' },
  { id: 'p-1010', registrationId: 'VAI-1010', displayName: 'Saanvi Iyer', role: 'participant', teamName: 'Stack Overflowers' },
  { id: 'a-0001', registrationId: 'ADMIN-001', displayName: 'Event Organizer', role: 'admin' },
];

const SESSION_HOURS = 12;

export class MockAuthService implements AuthService {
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
