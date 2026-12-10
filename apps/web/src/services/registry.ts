import { LocalWorkspaceStorage } from '../adapters/local/localWorkspaceStorage';
import { MockAIService } from '../adapters/mock/mockAIService';
import { MockAuthService } from '../adapters/mock/mockAuthService';
import { MockChallengeRepository } from '../adapters/mock/mockChallengeRepository';
import { MockEventService } from '../adapters/mock/mockEventService';
import { MockExecutionService } from '../adapters/mock/mockExecutionService';
import { MockLeaderboardService } from '../adapters/mock/mockLeaderboardService';
import { MockSubmissionService } from '../adapters/mock/mockSubmissionService';
import type { Services } from './types';

/**
 * The only place that decides which adapter backs each service. When a backend module lands, add its
 * HTTP adapter under adapters/http and swap the line here. UI code never imports an adapter directly.
 */
export function createServices(): Services {
  return {
    auth: new MockAuthService(),
    challenges: new MockChallengeRepository(),
    event: new MockEventService(),
    execution: new MockExecutionService(),
    ai: new MockAIService(),
    submissions: new MockSubmissionService(),
    leaderboard: new MockLeaderboardService(),
    workspaceStorage: new LocalWorkspaceStorage(),
  };
}
