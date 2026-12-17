import type { AIConversationQuery } from '@arena/shared';
import { ServiceError, type AIService } from '../../services/types';
/** Explicit unavailable adapter for isolated tests; never fabricates mentoring or token usage. */
export class MockAIService implements AIService {
  async ask(): ReturnType<AIService['ask']> { throw new ServiceError('SERVICE_UNAVAILABLE', 'AI service is not connected.'); }
  async getUsage() { return { used: 0, budget: 15, remaining: 15, enabled: false, reason: 'AI service is not connected.' }; }
  async conversation(_query: AIConversationQuery) { return { messages: [], usage: await this.getUsage() }; }
  async clear(query: AIConversationQuery) { return this.conversation(query); }
  async follow(): ReturnType<AIService['follow']> { throw new ServiceError('SERVICE_UNAVAILABLE', 'AI service is not connected.'); }
  async cancel(): ReturnType<AIService['cancel']> { throw new ServiceError('SERVICE_UNAVAILABLE', 'AI service is not connected.'); }
}
