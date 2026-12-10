import type { AIRequest, ExecutionRequest } from './index';

/** BullMQ queue names. Workers and API must import these, never hardcode strings. */
export const QUEUE_NAMES = {
  ai: 'arena-ai',
  execution: 'arena-execution',
} as const;

export interface AIJobPayload {
  requestId: string;
  participantId: string;
  request: AIRequest;
}

export interface ExecutionJobPayload {
  executionId: string;
  participantId: string;
  request: ExecutionRequest;
  /** Submissions run hidden tests in addition to public samples. */
  submissionId?: string;
}

/** Upper bound of waiting jobs per queue; enqueue beyond this returns SERVICE_UNAVAILABLE. */
export const QUEUE_LIMITS = { ai: 300, execution: 150 } as const;
