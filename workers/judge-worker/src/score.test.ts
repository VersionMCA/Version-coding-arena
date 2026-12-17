import { describe, expect, it } from 'vitest';
import { weightedScore } from './score';

describe('official scoring', () => {
  it('weights all tests, rounds half upward and gives no credit for timeout or errors', () => {
    expect(weightedScore(100, [{ weight: 1, status: 'PASSED' }, { weight: 5, status: 'FAILED' }])).toBe(17);
    expect(weightedScore(5, [{ weight: 1, status: 'PASSED' }, { weight: 1, status: 'TIMEOUT' }])).toBe(3);
    expect(weightedScore(100, [{ weight: 1, status: 'ERROR' }])).toBe(0);
    expect(weightedScore(100, [{ weight: 2147483647, status: 'PASSED' }])).toBe(100);
  });
  it('rejects unjudgeable configuration', () => {
    for (const weights of [[], [0], [-1], [1.5]]) {
      expect(() => weightedScore(100, weights.map(weight => ({ weight, status: 'PASSED' })))).toThrow();
    }
    expect(() => weightedScore(-1, [{ weight: 1, status: 'PASSED' }])).toThrow();
  });
});
