/** Exact integer rounding avoids drift for large configured weights. */
export function weightedScore(maxScore: number, results: readonly { weight: number; status: string }[]): number {
  if (!Number.isInteger(maxScore) || maxScore < 0 || !results.length ||
      results.some(r => !Number.isInteger(r.weight) || r.weight <= 0)) throw new Error('Invalid grading configuration.');
  let total = 0n, passed = 0n;
  for (const result of results) {
    total += BigInt(result.weight);
    if (result.status === 'PASSED') passed += BigInt(result.weight);
  }
  return Number((2n * BigInt(maxScore) * passed + total) / (2n * total));
}
