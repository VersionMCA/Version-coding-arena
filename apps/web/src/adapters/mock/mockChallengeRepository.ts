import type { Challenge, ChallengeSummary } from '@arena/shared';
import { ServiceError, type ChallengeRepository } from '../../services/types';
import { MOCK_CHALLENGES } from './challengeData';

const clone = <T>(value: T): T => structuredClone(value);

function toSummary(c: Challenge): ChallengeSummary {
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    summary: c.summary,
    difficulty: c.difficulty,
    maxScore: c.maxScore,
    runtime: c.runtime,
    tags: c.tags,
  };
}

export class MockChallengeRepository implements ChallengeRepository {
  async list(): Promise<ChallengeSummary[]> {
    return MOCK_CHALLENGES.map(toSummary);
  }

  async get(challengeId: string): Promise<Challenge> {
    const found = MOCK_CHALLENGES.find((c) => c.id === challengeId);
    if (!found) throw new ServiceError('NOT_FOUND', `Challenge "${challengeId}" does not exist.`);
    return clone(found);
  }
}
