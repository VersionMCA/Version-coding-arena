import type { Challenge, ChallengeSummary } from '@arena/shared';

/**
 * Participant-facing challenge access. Implementations MUST return only public sample tests:
 * never select TestCase rows with isPublic = false into these responses.
 */
export interface ChallengesService {
  listForParticipant(participantId: string): Promise<ChallengeSummary[]>;
  getForParticipant(participantId: string, challengeId: string): Promise<Challenge>;
}
