export type ExecutionMode = 'compile' | 'sample';
export type ExecutionStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'compile_error'
  | 'runtime_error'
  | 'timeout'
  | 'unavailable';

export type TestStatus = 'passed' | 'failed' | 'error' | 'timeout';

export interface TestResult {
  testId: string;
  name: string;
  status: TestStatus;
  isPublic: boolean;
  durationMs: number;
  /** Only present for public tests. Hidden test data is never returned. */
  input?: string;
  expectedOutput?: string;
  actualOutput?: string;
  message?: string;
}

export interface ExecutionFile {
  path: string;
  content: string;
}

export interface ExecutionResult {
  id: string;
  challengeId: string;
  mode: ExecutionMode;
  status: ExecutionStatus;
  /**
   * 'live' = produced by the judge worker. 'mock' = fixture from the frontend mock adapter;
   * the UI must label mock results and must never treat them as evaluation.
   */
  source: 'live' | 'mock';
  compileOutput: string;
  stdout: string;
  stderr: string;
  tests: TestResult[];
  durationMs: number;
  finishedAt: string;
}
