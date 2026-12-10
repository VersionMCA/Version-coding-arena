import type { AIRequest, AIResponse, AIUsage } from '@arena/shared';

/** Provider-neutral boundary. Provider SDKs live in workers/ai-worker adapters, never in core domain code. */
export interface AIProvider {
  readonly name: string;
  complete(input: { system: string; prompt: string; files: AIRequest['context']; wantsPatch: boolean }): Promise<{
    message: string;
    patches: AIResponse['patches'];
  }>;
}

/** API-side facade: validates budget, enqueues work, returns the result or a job handle. */
export interface AIGateway {
  ask(participantId: string, request: AIRequest): Promise<AIResponse>;
  usage(participantId: string): Promise<AIUsage>;
}
