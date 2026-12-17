import { adminBody } from './adminCredentials.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { openHarness, sleep } from '../load/executionHarness.mjs';
import { adminBrowser } from '../load/adminBrowser.mjs';

test('admin-authored questions run with compile-once C++ and protected hidden cases', {
  skip: process.env.ARENA_JUDGE_INTEGRATION !== 'true', timeout: 180000,
}, async t => {
  const h = await openHarness(2, { judging: true });
  t.after(h.close);
  const admin = (await h.request('/auth/admin/login', null, adminBody)).data.token;
  const fixture = h.challenges[0];
  const samples = await h.db.testCase.findMany({ where: { challengeId: fixture.id, isPublic: true }, orderBy: { position: 'asc' },
    select: { name: true, input: true, expectedOutput: true } });
  const input = { eventId: h.event.id, title: 'Compiled benchmark', slug: 'benchmark-' + h.run, summary: 'Sum integers', description: 'Read the integers and print their sum.',
    requirements: [], instructions: [], tags: [], difficulty: 'easy', maxScore: 100, runtime: 'cpp', entryFile: 'main.cpp',
    permissions: { canCreateFiles: false, canDeleteFiles: false, canRenameFiles: false },
    files: fixture.files.map(file => ({ ...file, language: 'cpp', editable: true })),
    testCases: [...samples.map(test => ({ ...test, isPublic: true, weight: 1 })), ...Array.from({ length: 6 }, (_, i) => ({
      name: 'Private benchmark ' + i, input: '1\n' + (71 + i) + '\n', expectedOutput: String(71 + i), isPublic: false, weight: 1 }))] };
  const created = await h.request('/admin/questions', admin, input);
  assert.equal(created.status, 201);
  h.challenges.push({ id: created.data.id });
  const publication = await fetch(h.base + '/admin/questions/' + created.data.id + '/publication', { method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + admin }, body: JSON.stringify({ version: 1, published: true }) });
  assert.equal(publication.status, 200);
  const started = performance.now();
  const accepted = await h.request('/submissions', h.tokens[0], { challengeId: created.data.id, files: fixture.files });
  assert.equal(accepted.status, 202);
  let result;
  for (let i = 0; i < 160; i++) {
    result = await h.request('/submissions/' + accepted.data.id, h.tokens[0]);
    if (['judged', 'failed'].includes(result.data?.status)) break;
    await sleep(500);
  }
  assert.equal(result.data.status, 'judged');
  assert.equal(result.data.score, 100);
  assert.equal(result.data.passedTests, 9);
  assert.equal(result.data.results.filter(test => !test.isPublic).length, 6);
  assert.equal(result.data.compileOutput, '');
  const row = await h.db.submission.findUnique({ where: { id: accepted.data.id }, select: { judgeJobId: true } });
  let job;
  for (let i = 0; i < 40; i++) {
    job = await h.queue.queue.getJob(row.judgeJobId);
    if (await job.getState() === 'completed') { job = await h.queue.queue.getJob(row.judgeJobId); break; }
    await sleep(50);
  }
  assert.ok(job.finishedOn, 'The benchmark must measure a completed job.');
  assert.deepEqual(Object.keys(job.data).sort(), ['executionId', 'kind', 'participantId', 'submissionId']);
  const report = { tests: 9, passed: 9, queueWaitMs: job.processedOn - job.timestamp,
    workerMs: job.finishedOn - job.processedOn, endToEndMs: Math.round(performance.now() - started), caseMs: result.data.results.map(test => test.durationMs) };
  writeFileSync('test-results/compile-after.json', JSON.stringify(report));
  t.diagnostic('Compile-once C++ benchmark: ' + JSON.stringify(report));
  await t.test('browser authoring, saved private cases, publication and participant judging', {
    skip: process.env.ARENA_JUDGE_BROWSER !== 'true',
  }, () => adminBrowser(h));
});
