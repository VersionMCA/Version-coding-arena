import type { AIMode, AIReference } from '@arena/shared';
export interface MentorInput {
  mode: AIMode; system: string; context: string; prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}
export interface ProviderUsage { inputTokens: number; outputTokens: number; thinkingTokens: number; known: boolean }
export class ProviderFailure extends Error {
  constructor(public readonly kind: 'credentials' | 'quota' | 'unavailable', public readonly status = 0,
    public readonly reason: 'upstream' | 'timeout' | 'input_limit' | 'empty' | 'tool' = 'upstream') { super(kind); }
}
export interface AIProvider {
  readonly name: string;
  readonly model: string;
  generate(input: MentorInput, signal: AbortSignal, account: (usage: ProviderUsage) => void): Promise<{ message: string; references: AIReference[] }>;
}
