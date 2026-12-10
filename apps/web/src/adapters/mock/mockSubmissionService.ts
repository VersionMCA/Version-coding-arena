import type { Submission, SubmitRequest, TestResult } from '@arena/shared';
import { ServiceError, type SubmissionService } from '../../services/types';

const hidden = (n: number, status: TestResult['status']): TestResult => ({
  testId: `h${n}`,
  name: `Hidden test ${n}`,
  status,
  isPublic: false,
  durationMs: 10 + n * 3,
});

/** Display-only history so the results page has something to show. Not produced by any judge. */
const FIXTURES: Submission[] = [
  {
    id: 'sub-demo-2',
    challengeId: 'ch-cpp-window',
    participantId: 'p-1001',
    status: 'judged',
    submittedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
    score: 70,
    maxScore: 100,
    passedTests: 7,
    totalTests: 10,
    source: 'mock',
    results: [
      { testId: 's1', name: 'Increasing values', status: 'passed', isPublic: true, durationMs: 9, input: '5 2\n1 2 3 4 5\n', expectedOutput: '9', actualOutput: '9' },
      { testId: 's2', name: 'All negative', status: 'passed', isPublic: true, durationMs: 8, input: '6 3\n-1 -2 -3 -4 -5 -6\n', expectedOutput: '-6', actualOutput: '-6' },
      { testId: 's3', name: 'Large values', status: 'failed', isPublic: true, durationMs: 9, input: '3 3\n1000000000 1000000000 1000000000\n', expectedOutput: '3000000000', actualOutput: '-1294967296' },
      hidden(1, 'passed'), hidden(2, 'passed'), hidden(3, 'passed'), hidden(4, 'passed'), hidden(5, 'failed'), hidden(6, 'failed'), hidden(7, 'passed'),
    ],
  },
  {
    id: 'sub-demo-1',
    challengeId: 'ch-py-topk',
    participantId: 'p-1001',
    status: 'judged',
    submittedAt: new Date(Date.now() - 55 * 60_000).toISOString(),
    score: 0,
    maxScore: 150,
    passedTests: 0,
    totalTests: 8,
    source: 'mock',
    results: [
      { testId: 's1', name: 'Basic ranking', status: 'error', isPublic: true, durationMs: 4, input: '2\nthe cat\n', expectedOutput: 'the 1\ncat 1', actualOutput: '', message: 'NotImplementedError' },
      hidden(1, 'error'), hidden(2, 'error'),
    ],
  },
];

export class MockSubmissionService implements SubmissionService {
  async submit(_request: SubmitRequest): Promise<Submission> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'The judge is not connected in this build. Nothing was submitted and no score changed.',
    );
  }

  async list(): Promise<Submission[]> {
    return structuredClone(FIXTURES);
  }

  async get(submissionId: string): Promise<Submission> {
    const found = FIXTURES.find((s) => s.id === submissionId);
    if (!found) throw new ServiceError('NOT_FOUND', 'Submission not found.');
    return structuredClone(found);
  }
}
