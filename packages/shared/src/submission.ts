import type { TestResult } from './execution';

export type SubmissionStatus = 'queued' | 'judging' | 'judged' | 'failed';

export interface Submission {
  id: string;
  challengeId: string;
  participantId: string;
  status: SubmissionStatus;
  submittedAt: string;
  /** Score awarded by SCORING_RULES; undefined until judged. */
  score?: number;
  compileOutput?: string;
  message?: string;
  maxScore: number;
  passedTests: number;
  totalTests: number;
  /** Hidden tests appear as anonymous entries (no input/expected output). */
  results: TestResult[];
  /** 'mock' fixtures are display-only and not produced by the judge. */
  source: 'live' | 'mock';
}
