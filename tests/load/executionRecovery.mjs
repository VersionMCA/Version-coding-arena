import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { browserRefresh } from './executionBrowser.mjs';
import { docker, sleep } from './executionHarness.mjs';

async function failureImage(base) {
  const tag = 'arena006-fixture:' + randomUUID();
  await docker('tag', base, tag);
  try { return await new Promise((resolve, reject) => {
    const child = spawn('docker', ['build', '-q', '-f', '-', '.'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.on('error', reject);
    child.on('close', code => code ? reject(new Error('Could not prepare startup-failure image.')) : resolve(output.trim().split('\n').at(-1)));
    child.stdin.end('FROM ' + tag + '\nUSER 0\nRUN rm /usr/bin/python3\nUSER 65534:65534\n');
  }); } finally { await docker('image', 'rm', tag); }
}

export async function recoveries(h, { enqueue, wait }) {
  const results = [];
  async function check(name, fn) {
    const started = Date.now();
    try { await fn(); results.push({ name, passed: true, durationMs: Date.now() - started }); }
    catch (err) { results.push({ name, passed: false, error: err.message, durationMs: Date.now() - started }); }
    console.log(JSON.stringify(results.at(-1)));
  }
  function python(code) {
    const challenge = h.challenges[1];
    return { challengeId: challenge.id, mode: 'sample', files: challenge.files.map(f => f.path === challenge.entryFile ? { ...f, content: code } : f) };
  }
  async function runningContainer() {
    for (let i = 0; i < 60; i++) {
      const ids = (await docker('ps', '-q', '--filter', 'name=arena-sample-')).split(/\s+/).filter(id => id && !h.originalContainers.has(id));
      if (ids.length) return ids;
      await sleep(250);
    }
    throw new Error('No active sandbox was observed.');
  }
  async function resubmit(index) {
    const next = await enqueue(index);
    assert.equal(next.response.status, 202, 'Participant slot must be released.');
    assert.equal((await wait(next)).successful, true);
  }
  await check('duplicate request and disconnected polling client', async () => {
    const first = await enqueue(0);
    assert.equal(first.response.status, 202);
    assert.equal((await enqueue(0)).response.status, 429);
    await sleep(5000);
    assert.equal((await wait(first)).successful, true);
    assert.equal((await h.request('/auth/me', h.tokens[0])).status, 200);
    assert.equal(await h.redis.zcard('arena:execution:slots'), 0);
  });
  await check('worker kill, stalled-job terminal state, slot release and watchdog cleanup', async () => {
    const first = await enqueue(1, python('import time\ntime.sleep(120)'));
    assert.equal(first.response.status, 202);
    const id = first.response.data.executionId;
    await runningContainer();
    await h.stopWorker();
    await sleep(1000);
    await h.startWorker();
    const outcome = await wait(first, 70000);
    assert.ok(['completed', 'unavailable'].includes(outcome.status), outcome.status);
    const job = await h.queue.queue.getJob(id);
    assert.ok(['completed', 'failed'].includes(await job.getState()));
    await resubmit(1);
    const ids = (await docker('ps', '-aq', '--filter', 'name=arena-sample-')).split(/\s+/).filter(id => id && !h.originalContainers.has(id));
    assert.equal(ids.length, 0, 'Watchdog must remove orphaned sandboxes.');
  });
  await check('Redis interruption during execution and automatic readiness recovery', async () => {
    const challenge = h.challenges[2];
    const first = await enqueue(2, { challengeId: challenge.id, mode: 'sample', files: challenge.files.map(f =>
      f.path === challenge.entryFile ? { ...f, content: 'setTimeout(() => {' + f.content + '}, 1500);' } : f) });
    assert.equal(first.response.status, 202);
    await runningContainer();
    await docker('restart', '-t', '1', h.container);
    await sleep(8000);
    const outcome = await wait(first, 70000);
    assert.ok(['completed', 'unavailable'].includes(outcome.status), outcome.status);
    await resubmit(2);
  });
  await check('CPU timeout is terminal and permits another run', async () => {
    const first = await enqueue(1, python('while True: pass'));
    assert.equal(first.response.status, 202);
    assert.equal((await wait(first)).status, 'timeout');
    await resubmit(1);
  });
  await check('expired queued entry terminates without stopping a healthy worker', async () => {
    await h.queue.queue.pause();
    let first;
    try {
      first = await enqueue(1);
      assert.equal(first.response.status, 202);
      await h.redis.zadd('arena:execution:slots', 1, first.response.data.executionId);
    } finally { await h.queue.queue.resume(); }
    assert.equal((await wait(first)).status, 'unavailable');
    await resubmit(1);
  });
  await check('container startup failure is terminal, cleaned and recoverable by restarting the worker', async () => {
    const bad = await failureImage(h.image);
    try {
      await h.startWorker(bad);
      const first = await enqueue(2);
      assert.equal(first.response.status, 202);
      assert.equal((await wait(first)).status, 'unavailable');
    } finally {
      await h.startWorker();
      await docker('image', 'rm', bad);
    }
    await resubmit(2);
  });
  await check('browser refresh during a run and subsequent successful retry', () => browserRefresh(h, wait));
  if (results.some(result => !result.passed)) process.exitCode = 1;
  return results;
}
