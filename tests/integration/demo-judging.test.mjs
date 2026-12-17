import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createRequire } from 'node:module';
import { test } from 'node:test';

// Reference source is sent only to the real worker's Docker sandbox; never run it on the host.
function corrected(files) {
  return files.map(({ path, content }) => {
    if (path === 'utils.cpp') content = content.replace('i < n - 1', 'i < n');
    if (path === 'word_utils.py') content = "import re\ndef tokenize(text):\n    return re.findall(r\"[a-z']+\", text.lower())\n";
    if (path === 'ranking.py') content = 'from collections import Counter\ndef top_k(words, k):\n    return sorted(Counter(words).items(), key=lambda item: (-item[1], item[0]))[:k]\n';
    if (path === 'src/discounts.js') content = `
      'use strict';
      const COUPONS = {SAVE10: {type: 'percent', value: 10}, FIVEOFF: {type: 'fixed', value: 500}};
      function applyCoupon(subtotal, code) {
        if (!code) return subtotal;
        if (!Object.prototype.hasOwnProperty.call(COUPONS, code)) throw new Error('Unknown coupon: ' + code);
        return code === 'SAVE10' ? Math.round(subtotal * 0.9) : Math.max(0, subtotal - 500);
      }
      module.exports = {COUPONS, applyCoupon};`;
    return { path, content };
  });
}

test('live demo submissions judge public and hidden cases without changing existing participant data', {
  skip: process.env.ARENA_DEMO_VERIFICATION !== 'true', timeout: 240000,
}, async t => {
  const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
  const url = new URL(env.DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === '/arena_dev');
  const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
  const { PrismaClient } = require('@prisma/client');
  const { Redis } = require('ioredis');
  const { Queue } = require('bullmq');
  const { QUEUE_NAMES } = require('@arena/shared');
  const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on('error', () => {});
  const queue = new Queue(QUEUE_NAMES.execution, { connection: { url: env.REDIS_URL, maxRetriesPerRequest: 1 } });
  queue.on('error', () => {});
  const participant = await db.participant.create({ data: {
    registrationId: 'DEMO-CHECK-' + randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(), displayName: 'Temporary demo judge verification',
  } });
  let token;
  t.after(async () => {
    // Cleanup is restricted to the newly created verification participant, never an existing account.
    if (token) await api('/auth/logout', {}).catch(() => {});
    const rows = await db.submission.findMany({ where: { participantId: participant.id }, select: { judgeJobId: true } });
    for (const row of rows) if (row.judgeJobId) await (await queue.getJob(row.judgeJobId))?.remove();
    await db.$transaction([
      db.submission.deleteMany({ where: { participantId: participant.id } }),
      db.challengeScore.deleteMany({ where: { participantId: participant.id } }),
      db.participant.delete({ where: { id: participant.id } }),
    ]);
    redis.disconnect();
    await queue.disconnect();
    await db.$disconnect();
  });
  async function api(path, body) {
    const res = await fetch('http://127.0.0.1:4000/api/v1' + path, { method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body && JSON.stringify(body) });
    if (res.status === 204) return;
    const json = await res.json();
    assert.equal(res.ok && json.ok, true, json.error?.message || 'Demo API unavailable');
    return json.data;
  }
  async function judged(id) {
    for (let i = 0; i < 160; i++) {
      const result = await api('/submissions/' + id);
      if (result.status === 'judged' || result.status === 'failed') return result;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw Error('Demo judging did not finish.');
  }
  const session = await api('/auth/login', { registrationId: participant.registrationId });
  token = session.token;
  const event = await api('/event');
  assert.equal(event.id, 'dev-event-60m');
  assert.equal(event.status, 'live');
  assert.equal(Date.parse(event.endsAt) - Date.parse(event.startsAt), 3600000);
  assert.ok(await redis.exists('arena:judging:ready'));

  for (const id of ['ch-cpp-window', 'ch-py-topk', 'ch-js-cart']) {
    await t.test(id + ': full credit and hidden-data protection', async () => {
      const challenge = await api('/challenges/' + id);
      assert.equal(challenge.samples.length, 3);
      const hidden = await db.testCase.findMany({ where: { challengeId: id, isPublic: false }, select: { id: true, name: true } });
      assert.equal(hidden.length, 6);
      for (const row of hidden) assert.ok(!JSON.stringify(challenge).includes(row.id), 'Private test ID leaked into challenge.');
      const submitted = await api('/submissions', { challengeId: id, requestId: randomUUID(), files: corrected(challenge.files) });
      const result = await judged(submitted.id);
      assert.equal(result.status, 'judged');
      assert.equal(result.score, challenge.maxScore);
      assert.equal(result.totalTests, 9);
      assert.equal(result.passedTests, 9);
      const privateResults = result.results.filter(test => !test.isPublic);
      assert.equal(privateResults.length, 6);
      for (const row of privateResults) {
        assert.match(row.name, /^Hidden test \d+$/);
        for (const field of ['input', 'expectedOutput', 'actualOutput']) assert.ok(!(field in row));
      }
      for (const row of hidden) assert.ok(!JSON.stringify(result).includes(row.id), 'Private test ID leaked into results.');
      const stored = await db.submission.findUniqueOrThrow({ where: { id: submitted.id }, select: { status: true, score: true, judgeJobId: true } });
      assert.equal(stored.status, 'JUDGED');
      assert.equal(stored.score, challenge.maxScore);
      assert.equal(await db.submissionResult.count({ where: { submissionId: submitted.id, testCaseId: { in: hidden.map(row => row.id) }, actualOutput: { not: null } } }), 0);
      const queued = await queue.getJob(stored.judgeJobId);
      assert.deepEqual(Object.keys(queued.data).sort(), ['executionId', 'kind', 'participantId', 'submissionId']);
      assert.deepEqual(queued.returnvalue, { submissionId: submitted.id });
      t.diagnostic(`${challenge.title}: 9/9 tests passed; score ${result.score}/${challenge.maxScore}.`);
      const starter = await api('/submissions', { challengeId: id, requestId: randomUUID(),
        files: challenge.files.map(({ path, content }) => ({ path, content })) });
      const rejected = await judged(starter.id);
      assert.equal(rejected.status, 'judged');
      assert.ok(rejected.score < challenge.maxScore, 'An incomplete starter must not earn full credit.');
      assert.ok(rejected.results.some(test => !test.isPublic && test.status !== 'passed'), 'Hidden cases must catch starter bugs.');
      t.diagnostic('Incomplete starter rejected by hidden tests; best score preserved.');
    });
  }
  assert.equal((await api('/scores/me')).total, 500);
});
