export interface ChallengeScore {
  challengeId: string;
  score: number;
  maxScore: number;
  attempts: number;
}

export interface Score {
  participantId: string;
  total: number;
  solved: number;
  byChallenge: ChallengeScore[];
}

export interface LeaderboardEntry {
  rank: number;
  participantId: string;
  displayName: string;
  teamName?: string;
  totalScore: number;
  solved: number;
  lastScoredAt?: string;
}
