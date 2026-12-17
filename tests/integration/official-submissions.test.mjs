import { adminBody } from './adminCredentials.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { openHarness, sleep, docker } from '../load/executionHarness.mjs';
import { submissionBrowser } from '../load/submissionBrowser.mjs';

test('official judging persists scores and protects hidden cases with real PostgreSQL, Redis and Docker', {
  skip: process.env.ARENA_JUDGE_INTEGRATION !== 'true', timeout: 240000,
}, async t => {
  const h = await openHarness(2, { judging: true });
  t.after(h.close);
  const challenge = h.challenges[1];
  await h.db.challenge.update({ where: { id: challenge.id }, data: { maxScore: 100 } });
  const secret = String(7000000 + Math.floor(Math.random() * 1000000));
  const privateCase = await h.db.testCase.create({ data: { challengeId: challenge.id, name: 'Private-' + randomUUID(),
    input: '1\n' + secret + '\n', expectedOutput: secret, weight: 3, position: 3 } });
  const post = (files = challenge.files, requestId = randomUUID(), token = h.tokens[0]) =>
    h.request('/submissions', token, { challengeId: challenge.id, files, requestId });
  async function terminal(id) {
    for (let i = 0; i < 180; i++) {
      const r = await h.request('/submissions/' + id, h.tokens[0]);
      assert.equal(r.status, 200);
      if (r.data.status === 'judged' || r.data.status === 'failed') return r.data;
      await sleep(500);
    }
    throw Error('Official submission never reached a terminal state.');
  }
  function privateDataAbsent(value) {
    const json = JSON.stringify(value);
    for (const marker of [secret, privateCase.id, privateCase.name]) assert.ok(!json.includes(marker), 'Hidden data leaked.');
  }
  const filesWithMain = content => challenge.files.map(f => f.path === 'main.py' ? { ...f, content } : f);
  let accepted, scoredAt;

  await t.test('authentication, file validation and server timing', async () => {
    assert.equal((await post(challenge.files, randomUUID(), null)).status, 401);
    const admin = await h.request('/auth/admin/login', null, adminBody);
    assert.equal((await post(challenge.files, randomUUID(), admin.data.token)).status, 403);
    assert.equal((await post([{ path: '../escape.py', content: '' }])).status, 400);
    assert.equal((await post([{ path: 'main.py', content: 'x'.repeat(262145) }])).status, 400);
    const js = h.challenges[2];
    const altered = js.files.map(f => f.path === 'package.json' ? { ...f, content: '{}' } : f);
    assert.equal((await h.request('/submissions', h.tokens[0], { challengeId: js.id, files: altered })).status, 403);
    for (const status of ['PAUSED', 'ENDED']) {
      await h.db.eventSession.update({ where: { id: h.event.id }, data: { status } });
      assert.equal((await post()).error.code, 'EVENT_NOT_LIVE');
    }
    await h.db.eventSession.update({ where: { id: h.event.id }, data: { status: 'LIVE', endsAt: new Date(Date.now() - 1) } });
    const timerWhere = { eventId_participantId: { eventId: h.event.id, participantId: h.participants[0].id } };
    const timer = await h.db.participantAttempt.findUniqueOrThrow({ where: timerWhere });
    const expiredEnd = new Date(Date.now() - 1);
    await h.db.participantAttempt.update({ where: timerWhere, data: { startedAt: new Date(expiredEnd.getTime() - 3600000), endsAt: expiredEnd } });
    assert.equal((await post()).error.code, 'EVENT_NOT_LIVE');
    await h.db.participantAttempt.update({ where: timerWhere, data: { startedAt: timer.startedAt, endsAt: timer.endsAt } });
    assert.equal((await h.request('/event', h.tokens[0])).data.status, 'live', 'Calendar end dates do not shorten a personal hour.');
  });

  await t.test('duplicate requests create one immutable submission and judge all cases', async () => {
    const requestId = randomUUID();
    const responses = await Promise.all([post(challenge.files, requestId), post(challenge.files, requestId)]);
    assert.ok(responses.every(r => r.status === 202), JSON.stringify(responses.map(r => r.error)));
    accepted = responses[0].data.id;
    assert.equal(responses[1].data.id, accepted);
    assert.equal(await h.db.submission.count({ where: { participantId: h.participants[0].id } }), 1);
    assert.equal((await post(filesWithMain('print(0)'), requestId)).status, 409);
    assert.equal((await h.request('/submissions/' + accepted, h.tokens[1])).status, 404);
    assert.equal((await h.request('/executions/' + (await h.db.submission.findUnique({ where: { id: accepted } })).judgeJobId, h.tokens[0])).status, 404);
    const result = await terminal(accepted);
    assert.equal(result.status, 'judged');
    assert.equal(result.score, 100);
    assert.equal(result.passedTests, 4);
    assert.equal(result.results.filter(r => r.isPublic).length, 3);
    const hidden = result.results.find(r => !r.isPublic);
    assert.equal(hidden.name, 'Hidden test 1');
    for (const field of ['input', 'expectedOutput', 'actualOutput']) assert.ok(!(field in hidden));
    privateDataAbsent(result);
    const row = await h.db.submission.findUnique({ where: { id: accepted } });
    assert.deepEqual(row.files, [...challenge.files].sort((a,b) => a.path.localeCompare(b.path)));
    const job = await h.queue.queue.getJob(row.judgeJobId);
    privateDataAbsent({ data: job.data, result: job.returnvalue });
    assert.deepEqual(Object.keys(job.data).sort(), ['executionId', 'kind', 'participantId', 'submissionId']);
    const persisted = await h.db.submissionResult.findFirst({ where: { submissionId: accepted, testCaseId: privateCase.id } });
    assert.equal(persisted.actualOutput, null);
    const score = await h.db.challengeScore.findUnique({ where: { participantId_challengeId: { participantId: row.participantId, challengeId: row.challengeId } } });
    assert.equal(score.attempts, 1);
    scoredAt = score.scoredAt.getTime();
    const require = createRequire(new URL('../../workers/judge-worker/package.json', import.meta.url));
    await require('./dist/official.js').judgeSubmission(h.db, job.data, h.image);
    assert.equal(await h.db.submissionResult.count({ where: { submissionId: accepted } }), 4);
  });

  await t.test('partial, compile-error and echoed hidden output retain the best score', async () => {
    for (const [code, expectedScore] of [['print(6)', 17], ['syntax error !', 0], ['import sys\nprint(sys.stdin.read())', 0]]) {
      const queued = await post(filesWithMain(code));
      assert.equal(queued.status, 202);
      const result = await terminal(queued.data.id);
      assert.equal(result.status, 'judged');
      assert.equal(result.score, expectedScore);
      privateDataAbsent(result);
      const rows = await h.db.submissionResult.findMany({ where: { submissionId: result.id, testCaseId: privateCase.id } });
      assert.equal(rows[0].actualOutput, null);
    }
    const mine = await h.request('/scores/me', h.tokens[0]);
    assert.equal(mine.data.total, 100);
    assert.equal(mine.data.solved, 1);
    assert.equal(mine.data.byChallenge.find(c => c.challengeId === challenge.id).attempts, 4);
    const board = await h.request('/leaderboard?page=1&pageSize=25', h.tokens[0]);
    assert.equal(board.data.items[0].participantId, h.participants[0].id);
    assert.equal(board.data.items[0].rank, 1);
    assert.equal(Date.parse(board.data.items[0].lastScoredAt), scoredAt);
    privateDataAbsent(board);
    const list = await h.request('/submissions?page=1&pageSize=2', h.tokens[0]);
    assert.equal(list.data.items.length, 2);
    assert.equal(list.data.pageInfo.total, 4);
    privateDataAbsent(list);
  });

  await t.test('worker interruption terminates safely and releases the participant slot', async () => {
    const queued = await post(filesWithMain('import time\ntime.sleep(120)'));
    assert.equal(queued.status, 202);
    let running = false;
    for (let i = 0; i < 100; i++) {
      const row = await h.db.submission.findUnique({ where: { id: queued.data.id } });
      const containers = await docker('ps', '-q', '--filter', 'name=arena-sample-');
      if (row.status === 'JUDGING' && containers) { running = true; break; }
      await sleep(250);
    }
    assert.ok(running);
    await h.stopWorker();
    await h.startWorker();
    assert.equal((await terminal(queued.data.id)).status, 'failed');
    for (let i = 0; i < 60 && await h.redis.hget('arena:execution:owners', h.participants[0].id); i++) await sleep(500);
    assert.equal(await h.redis.hget('arena:execution:owners', h.participants[0].id), null);
    await sleep(26000); // Independent sandbox watchdog must clean up a killed worker's container.
    const leftovers = (await docker('ps', '-aq', '--filter', 'name=arena-sample-')).split(/\s+/).filter(Boolean);
    assert.ok(leftovers.every(id => h.originalContainers.has(id)), 'Orphaned sandbox container.');
    const retry = await post();
    assert.equal(retry.status, 202);
    assert.equal((await terminal(retry.data.id)).score, 100);
  });

  await t.test('expired queued submissions fail without blocking the participant', async () => {
    await h.queue.queue.pause();
    try {
      const queued = await post();
      assert.equal(queued.status, 202);
      const row = await h.db.submission.findUnique({ where: { id: queued.data.id } });
      const expiredAt = Date.now() - 700000;
      await h.redis.hset(h.queue.queue.toKey(row.judgeJobId), 'timestamp', String(expiredAt));
      assert.equal((await h.queue.queue.getJob(row.judgeJobId)).timestamp, expiredAt);
      await h.db.submission.update({ where: { id: row.id }, data: { submittedAt: new Date(Date.now() - 700000) } });
      assert.equal((await terminal(row.id)).status, 'failed');
      assert.equal(await h.redis.hget('arena:execution:owners', row.participantId), null);
    } finally { await h.queue.queue.resume(); }
  });

  await t.test('C++ and JavaScript snapshots also receive official results', async () => {
    for (const challenge of [h.challenges[0], h.challenges[2]]) {
      const response = await h.request('/submissions', h.tokens[0], { challengeId: challenge.id, files: challenge.files });
      assert.equal(response.status, 202);
      const result = await terminal(response.data.id);
      assert.equal(result.status, 'judged');
      assert.equal(result.passedTests, 3);
      assert.equal(result.score, 1);
    }
  });

  await t.test('browser submit, polling, refresh, leaderboard and fresh login', {
    skip: process.env.ARENA_JUDGE_BROWSER !== 'true',
  }, () => submissionBrowser(h));
});
