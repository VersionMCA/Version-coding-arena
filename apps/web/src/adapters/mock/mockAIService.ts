import type { AIRequest, AIResponse, AIUsage } from '@arena/shared';
import { ServiceError, type AIService } from '../../services/types';
import { MOCK_AI_BUDGET } from './mockEventService';

/**
 * The AI backend does not exist yet (see docs/AI_ARCHITECTURE.md). This adapter deliberately does NOT
 * fabricate answers: it reports the service as unavailable so the UI shows its real error state.
 */
export class MockAIService implements AIService {
  async ask(_request: AIRequest): Promise<AIResponse> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'The AI service is not connected in this build. No request was sent and no budget was used.',
    );
  }

  async getUsage(): Promise<AIUsage> {
    return { used: 0, budget: MOCK_AI_BUDGET, remaining: MOCK_AI_BUDGET };
  }
}
