import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { apiRequire, workspaceFixture } from './workspace-fixture.mjs';

const url = process.env.ARENA_EXECUTION_TEST_REDIS_URL;
const image = process.env.JUDGE_IMAGE;
test('real authenticated API → Redis → Docker sample worker', { skip: !url || !image, timeout: 180000 }, async t => {
  const parsed = new URL(url);
  assert.ok(['localhost', '127.0.0.1'].includes(parsed.hostname) && parsed.port === '6381' && !parsed.username && !parsed.password);
  const { db, participant, close } = await workspaceFixture();
  t.after(close);
  const { createApp } = apiRequire('./dist/app.js');
  const { CompetitionCatalog } = apiRequire('./dist/modules/challenges/catalog.js');
  const { SampleQueue } = apiRequire('./dist/modules/execution/sampleQueue.js');
  const { PrismaParticipantRepository } = apiRequire('./dist/modules/auth/participantRepository.js');
  const { createLogger } = apiRequire('./dist/lib/logger.js');
  const catalog = new CompetitionCatalog(db);
  const queue = new SampleQueue(url, catalog);
  t.after(() => queue.close());
  const worker = spawn(process.execPath, ['workers/judge-worker/dist/main.js'], {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, USERPROFILE: process.env.USERPROFILE, APPDATA: process.env.APPDATA, REDIS_URL: url, JUDGE_IMAGE: image },
    stdio: 'ignore', windowsHide: true,
  });
  t.after(async () => {
    if (worker.exitCode === null) { worker.kill(); await once(worker, 'exit'); }
  });
  const server = createApp({ executions: queue, catalog, participants: new PrismaParticipantRepository(db), logger: createLogger('silent'),
    env: { SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 1, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const auth = await (await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ registrationId: participant.registrationId }) })).json();
  const headers = { 'content-type': 'application/json', authorization: 'Bearer ' + auth.data.token };
  const detail = await catalog.detail('ch-cpp-window');
  const files = detail.files.map(f => ({ path: f.path, content: f.content.replace('i < n - 1', 'i < n') }));
  const post = (source, mode = 'sample') => fetch(base + '/executions', { method: 'POST', headers,
    body: JSON.stringify({ challengeId: detail.id, mode, files: source }) });
  let response;
  for (let i = 0; i < 60; i++) {
    response = await post(files);
    if (response.status === 202) break;
    if (worker.exitCode !== null) throw new Error('Sandbox worker failed preflight.');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal(response.status, 202, JSON.stringify(await response.clone().json()));
  const first = (await response.json()).data.executionId;
  assert.equal((await post(files)).status, 429);
  const poll = async id => {
    for (let i = 0; i < 180; i++) {
      const response = await fetch(base + '/executions/' + id, { headers });
      assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
      const { data } = await response.json();
      if (data.source) return data;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('Worker did not finish.');
  };
  const result = await poll(first);
  assert.equal(result.source, 'live');
  assert.equal(result.status, 'completed');
  assert.equal(result.tests.length, 3);
  assert.ok(result.tests.every(test => test.status === 'passed' && test.isPublic === true));
  const bad = files.map(f => ({ ...f, content: f.path === 'main.cpp' ? 'invalid C++' : f.content }));
  const second = await post(bad);
  assert.equal(second.status, 202);
  assert.equal((await poll((await second.json()).data.executionId)).status, 'compile_error');

  await t.test('atomic admission caps a concurrent burst at 150 and blocks duplicate participants', async () => {
    const { Redis } = apiRequire('ioredis');
    const redis = new Redis(url);
    const request = { challengeId: detail.id, mode: 'sample', files };
    const admitted = [];
    await queue.queue.pause();
    try {
      const burst = await Promise.allSettled(Array.from({ length: 160 }, (_, i) => queue.enqueue(participant.id + '-quota-' + i, request)));
      for (const [i, entry] of burst.entries()) {
        if (entry.status === 'fulfilled') admitted.push({ owner: participant.id + '-quota-' + i, id: entry.value.executionId });
      }
      assert.equal(admitted.length, 150);
      assert.equal(burst.filter(e => e.status === 'rejected').length, 10);
      await assert.rejects(queue.enqueue(admitted[0].owner, request), err => err.code === 'RATE_LIMITED');
    } finally {
      for (const entry of admitted) {
        await (await queue.queue.getJob(entry.id))?.remove();
        await redis.zrem('arena:execution:slots', entry.id);
        await redis.hdel('arena:execution:owners', entry.owner);
      }
      await queue.queue.resume();
      redis.disconnect();
    }
  });
});
