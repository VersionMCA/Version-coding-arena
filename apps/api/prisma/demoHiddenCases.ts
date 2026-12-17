import type { PrismaClient } from '@prisma/client';

// Development judge data only. Never import this module from shared contracts or browser code.
const cases = [
  ['ch-cpp-window', [
    ['Singleton', '1 1\n-7\n', '-7'],
    ['Unit window', '4 1\n-9 -2 -11 -3\n', '-2'],
    ['Whole array overflow', '4 4\n1000000000 1000000000 1000000000 1000000000\n', '4000000000'],
    ['Final window', '5 2\n-8 2 3 40 50\n', '90'],
    ['Negative windows', '7 3\n-7 -3 -9 -2 -8 -1 -5\n', '-11'],
    ['Maximum input', '200000 100000\n' + '-1000000000 '.repeat(100000) + '1000000000 '.repeat(100000) + '\n', '100000000000000'],
  ]],
  ['ch-py-topk', [
    ['Empty vocabulary', '5\n123 !!!\n\n', ''],
    ['Fewer than K', '10\nMango mango pear.\n', 'mango 2\npear 1'],
    ['Tied cutoff', '3\nzebra Yak apple banana zebra yak APPLE banana\n', 'apple 2\nbanana 2\nyak 2'],
    ['Multiline separators', '3\nRed-blue red42BLUE\nGreen green GREEN.\n', 'green 3\nblue 2\nred 2'],
    ['Frequency then name', '2\necho echo echo delta delta charlie charlie bravo alpha\n', 'echo 3\ncharlie 2'],
    ['Alphabetical truncation', '4\necho delta charlie bravo alpha\n', 'alpha 1\nbravo 1\ncharlie 1\ndelta 1'],
  ]],
  ['ch-js-cart', [
    ['Empty cart', '{"items":[],"coupon":"SAVE10"}', '$0.00'],
    ['Exact fixed discount', '{"items":[{"sku":"A","price":500,"qty":1}],"coupon":"FIVEOFF"}', '$0.00'],
    ['One cent remainder', '{"items":[{"sku":"A","price":501,"qty":1}],"coupon":"FIVEOFF"}', '$0.01'],
    ['Percent and tax rounding', '{"items":[{"sku":"A","price":106,"qty":1}],"coupon":"SAVE10"}', '$1.03'],
    ['Multiple quantities', '{"items":[{"sku":"A","price":1999,"qty":3},{"sku":"B","price":250,"qty":2},{"sku":"FREE","price":0,"qty":8}],"coupon":"SAVE10"}', '$63.15'],
    ['No coupon large total', '{"items":[{"sku":"BULK","price":12345,"qty":20}]}', '$2666.52'],
  ]],
] as const;

export const DEMO_HIDDEN_CASES = cases.flatMap(([challengeId, tests]) => tests.map(([name, input, expectedOutput], index) => ({
  id: `${challengeId}-demo-hidden-${index + 1}`, challengeId, name, input, expectedOutput,
  isPublic: false, weight: 1, position: 100 + index,
})));

export async function seedDemoHiddenCases(db: Pick<PrismaClient, 'challenge' | 'testCase' | 'submission'>) {
  const challengeIds = cases.map(([id]) => id);
  const challenges = await db.challenge.findMany({ where: { id: { in: challengeIds }, eventId: 'dev-event-60m' }, select: { id: true } });
  if (challenges.length !== challengeIds.length) throw new Error('The three existing development challenges are required.');
  const existing = await db.testCase.findMany({ where: { id: { in: DEMO_HIDDEN_CASES.map(test => test.id) } },
    select: { id: true, challengeId: true, isPublic: true } });
  for (const row of existing) {
    if (row.isPublic || DEMO_HIDDEN_CASES.find(test => test.id === row.id)?.challengeId !== row.challengeId) {
      throw new Error('A demo test identifier conflicts with existing data. No tests were replaced.');
    }
  }
  const ids = new Set(existing.map(test => test.id));
  const missing = DEMO_HIDDEN_CASES.filter(test => !ids.has(test.id));
  if (!missing.length) return 0;
  if (await db.submission.count({ where: { challengeId: { in: challengeIds }, status: { in: ['QUEUED', 'JUDGING'] } } })) {
    throw new Error('Wait for pending demo submissions to finish before adding judging cases.');
  }
  return (await db.testCase.createMany({ data: missing, skipDuplicates: true })).count;
}
