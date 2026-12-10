import { describe, expect, it } from 'vitest';
import { MOCK_CHALLENGES } from './challengeData';
import { MockAuthService } from './mockAuthService';
import { MockChallengeRepository } from './mockChallengeRepository';
import { MockExecutionService } from './mockExecutionService';
import { rankEntries } from './mockLeaderboardService';
import { MockSubmissionService } from './mockSubmissionService';
import { ServiceError } from '../../services/types';

describe('mock challenge data', () => {
  it('has the three required challenges with the required shapes', () => {
    expect(MOCK_CHALLENGES.map((c) => c.runtime.language)).toEqual(['cpp', 'python', 'javascript']);
    expect(MOCK_CHALLENGES[2]!.files.length).toBeGreaterThanOrEqual(4);
    for (const c of MOCK_CHALLENGES) {
      expect(c.samples.length).toBeGreaterThan(0);
      expect(c.files.some((f) => f.path === c.runtime.entryFile)).toBe(true);
    }
  });
  it('never carries hidden test data', () => {
    for (const c of MOCK_CHALLENGES) {
      expect(Object.keys(c)).not.toContain('hiddenTests');
      for (const sample of c.samples) expect(Object.keys(sample).sort()).toEqual(['expectedOutput', 'id', 'input', 'name']);
    }
  });
  it('returns defensive copies', async () => {
    const repo = new MockChallengeRepository();
    const a = await repo.get('ch-cpp-window');
    a.files[0]!.content = 'mutated';
    const b = await repo.get('ch-cpp-window');
    expect(b.files[0]!.content).not.toBe('mutated');
    await expect(repo.get('nope')).rejects.toBeInstanceOf(ServiceError);
  });
});

describe('mock services', () => {
  it('auth validates and rejects unknown ids', async () => {
    const auth = new MockAuthService();
    await expect(auth.login('x')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(auth.login('VAI-9999')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const s = await auth.login(' vai-1001 ');
    expect(s.participant.registrationId).toBe('VAI-1001');
    expect(auth.restore()?.token).toBe(s.token);
    await auth.logout();
    expect(auth.restore()).toBeNull();
  });
  it('execution is labelled mock and never claims to evaluate', async () => {
    const r = await new MockExecutionService().run({ challengeId: 'ch-py-topk', mode: 'sample', files: [{ path: 'solution.py', content: '' }] });
    expect(r.source).toBe('mock');
    expect(r.tests.every((t) => t.isPublic)).toBe(true);
  });
  it('submit refuses instead of faking a score', async () => {
    await expect(new MockSubmissionService().submit({ challengeId: 'c', files: [{ path: 'a', content: '' }] })).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
  it('ranks ties with equal rank', () => {
    const e = (n: string, s: number) => ({ rank: 0, participantId: n, displayName: n, totalScore: s, solved: 0 });
    expect(rankEntries([e('a', 10), e('b', 30), e('c', 30), e('d', 5)]).map((x) => x.rank)).toEqual([1, 1, 3, 4]);
  });
});
