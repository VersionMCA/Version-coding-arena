import type { ExecutionRequest, ExecutionResult, TestResult } from '@arena/shared';
import { ServiceError, type ExecutionService } from '../../services/types';
import { MOCK_CHALLENGES } from './challengeData';

/**
 * NOT a judge. This adapter never runs participant code. It returns a fixed fixture shaped like a real
 * ExecutionResult so the output UI can be built and tested. Every result is tagged source: 'mock' and
 * the UI must say so. The real implementation lives in workers/judge-worker (see docs/JUDGE_ARCHITECTURE.md).
 */
export class MockExecutionService implements ExecutionService {
  async run(request: ExecutionRequest): Promise<ExecutionResult> {
    const challenge = MOCK_CHALLENGES.find((c) => c.id === request.challengeId);
    if (!challenge) throw new ServiceError('NOT_FOUND', `Challenge "${request.challengeId}" does not exist.`);

    await new Promise((resolve) => setTimeout(resolve, 450));

    const lastIndex = challenge.samples.length - 1;
    const tests: TestResult[] =
      request.mode === 'compile'
        ? []
        : challenge.samples.map((sample, index) => {
            const failed = index === lastIndex;
            return {
              testId: sample.id,
              name: sample.name,
              status: failed ? 'failed' : 'passed',
              isPublic: true,
              durationMs: 12 + index * 7,
              input: sample.input,
              expectedOutput: sample.expectedOutput,
              actualOutput: failed ? '(mock fixture output)' : sample.expectedOutput,
              message: failed ? 'Mock fixture: this row exists to preview the failure layout.' : undefined,
            };
          });

    return {
      id: `mock-run-${Date.now()}`,
      challengeId: challenge.id,
      mode: request.mode,
      status: 'completed',
      source: 'mock',
      compileOutput: `[mock] ${challenge.runtime.label}: no compiler was invoked.`,
      stdout: '',
      stderr: '',
      tests,
      durationMs: 450,
      finishedAt: new Date().toISOString(),
    };
  }
}
