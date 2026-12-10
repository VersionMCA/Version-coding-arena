import type { ExecutionRequest, ExecutionResult } from '@arena/shared';

/**
 * The API never runs participant code. It validates, enqueues an ExecutionJobPayload on QUEUE_NAMES.execution
 * and returns a handle; workers/judge-worker runs it inside an isolated sandbox.
 */
export interface ExecutionService {
  enqueue(participantId: string, request: ExecutionRequest): Promise<{ executionId: string }>;
  getResult(participantId: string, executionId: string): Promise<ExecutionResult | { status: 'queued' | 'running' }>;
}
