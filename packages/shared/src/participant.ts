export type Role = 'participant' | 'admin';

export interface Participant {
  id: string;
  /** Assigned registration ID used to log in, e.g. "VAI-1001". */
  registrationId: string;
  displayName: string;
  role: Role;
  teamName?: string;
}

export type EventStatus = 'scheduled' | 'live' | 'paused' | 'ended';
export const ARENA_DURATION_MS = 60 * 60 * 1000;
export interface ParticipantTimer { startedAt: string; endsAt: string }

export interface EventSession {
  id: string;
  name: string;
  status: EventStatus;
  /** ISO-8601 timestamps. */
  startsAt: string;
  endsAt: string;
  /** Server clock at response time; clients use it to correct local clock skew. */
  serverTime: string;
  /** AI requests each participant may make during the event. */
  aiBudgetPerParticipant: number;
  /** In participant mode, only timer contains the authenticated participant's deadline. */
  timingMode?: 'participant';
  timer?: ParticipantTimer;
}

export interface AuthSession {
  participant: Participant;
  /** Opaque bearer token. Browser stores it in memory/localStorage; never put provider keys here. */
  token: string;
  expiresAt: string;
}
