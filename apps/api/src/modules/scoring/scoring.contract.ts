import type { Score, Submission } from '@arena/shared';

/** Pure scoring policy described in docs/SCORING_RULES.md. Must be deterministic and unit-tested. */
export interface ScoringPolicy {
  scoreSubmission(submission: Pick<Submission, 'passedTests' | 'totalTests' | 'maxScore' | 'results'>): number;
  aggregate(participantId: string, bestPerChallenge: Array<{ challengeId: string; score: number; maxScore: number; attempts: number }>): Score;
}
