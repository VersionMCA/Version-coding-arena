import { adminBody } from './adminCredentials.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { openHarness, sleep } from '../load/executionHarness.mjs';
import { timerAdminBrowser } from '../load/timerAdminBrowser.mjs';

test('personal hours, admin resets and recoverable question deletion work with real services', {
  skip: process.env.ARENA_JUDGE_INTEGRATION !== 'true', timeout: 180000,
}, async t => {
  const h = await openHarness(2, { judging: true });
  t.after(h.close);
  const [first, second] = h.participants;
  const admin = (await h.request('/auth/admin/login', null, adminBody)).data.token;
  const adminEvent = '/admin/events/' + h.event.id;
  const key = participantId => ({ eventId_participantId: { eventId: h.event.id, participantId } });
  async function request(path, body, method = 'POST', token = admin) {
    const response = await fetch(h.base + path, { method, headers: { 'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
    return { status: response.status, ...(await response.json()) };
  }
  async function terminal(id, token) {
    for (let i = 0; i < 150; i++) {
      const result = await h.request('/submissions/' + id, token);
      if (['judged', 'failed'].includes(result.data?.status)) {
        const row = await h.db.submission.findUniqueOrThrow({ where: { id }, select: { judgeJobId: true } });
        const job = await h.queue.queue.getJob(row.judgeJobId);
        if (!job || ['completed', 'failed'].includes(await job.getState())) return result.data;
      }
      await sleep(300);
    }
    throw Error('Judging did not reach a terminal state.');
  }
  await t.test('login starts one persisted hour; calendar dates and repeated logins cannot change it', async () => {
    const initial = await h.db.participantAttempt.findUniqueOrThrow({ where: key(first.id) });
    assert.equal(initial.endsAt - initial.startedAt, 3600000);
    const logins = await Promise.all(Array.from({ length: 5 }, () => h.request('/auth/login', null, { registrationId: first.registrationId })));
    assert.ok(logins.every(result => result.status === 200));
    const after = await h.db.participantAttempt.findUniqueOrThrow({ where: key(first.id) });
    assert.equal(after.endsAt.getTime(), initial.endsAt.getTime());
    assert.equal(await h.db.participantAttempt.count({ where: { eventId: h.event.id, participantId: first.id } }), 1);
    await h.db.eventSession.update({ where: { id: h.event.id }, data: { endsAt: new Date(Date.now() - 86400000) } });
    const event = await h.request('/event', h.tokens[0]);
    assert.equal(event.data.status, 'live');
    assert.equal(event.data.timingMode, 'participant');
    assert.equal(event.data.timer.endsAt, initial.endsAt.toISOString());
    assert.equal((await fetch(h.base + '/auth/logout', { method: 'POST', headers: { authorization: 'Bearer ' + h.tokens[0] } })).status, 204);
    const again = await h.request('/auth/login', null, { registrationId: first.registrationId });
    h.tokens[0] = again.data.token;
    assert.equal((await h.request('/event', h.tokens[0])).data.timer.endsAt, initial.endsAt.toISOString());
  });
  await t.test('expiry blocks sample execution and official submissions only for that participant', async () => {
    const end = new Date(Date.now() - 1000);
    await h.db.participantAttempt.update({ where: key(first.id), data: { startedAt: new Date(end.getTime() - 3600000), endsAt: end } });
    assert.equal((await h.request('/event', h.tokens[0])).data.status, 'ended');
    assert.equal((await h.request('/event', h.tokens[1])).data.status, 'live');
    const challenge = h.challenges[1];
    const files = challenge.files;
    const sample = await h.request('/executions', h.tokens[0], { challengeId: challenge.id, files, mode: 'sample' });
    assert.equal(sample.status, 409);
    assert.equal(sample.error.code, 'EVENT_NOT_LIVE');
    const submission = await h.request('/submissions', h.tokens[0], { challengeId: challenge.id, files });
    assert.equal(submission.error.code, 'EVENT_NOT_LIVE');
    assert.equal((await h.request('/auth/login', null, { registrationId: first.registrationId })).status, 200);
    assert.ok((await h.db.participantAttempt.findUniqueOrThrow({ where: key(first.id) })).endsAt <= new Date());
  });
  await t.test('only admins reset timers; one-person reset does not change anybody else', async () => {
    const path = adminEvent + '/participants/' + first.id + '/timer/reset';
    assert.equal((await request(path, { confirm: true }, 'POST', null)).status, 401);
    assert.equal((await request(path, { confirm: true }, 'POST', h.tokens[1])).status, 403);
    assert.equal((await request(path, { confirm: false })).status, 400);
    const before = await h.db.participantAttempt.findUniqueOrThrow({ where: key(second.id) });
    const result = await request(path, { confirm: true });
    assert.equal(result.data.updated, 1);
    const timer = await h.db.participantAttempt.findUniqueOrThrow({ where: key(first.id) });
    assert.equal(timer.endsAt - timer.startedAt, 3600000);
    assert.equal((await h.request('/event', h.tokens[0])).data.status, 'live');
    assert.equal((await h.db.participantAttempt.findUniqueOrThrow({ where: key(second.id) })).endsAt.getTime(), before.endsAt.getTime());
    const accepted = await h.request('/submissions', h.tokens[0], { challengeId: h.challenges[1].id, files: h.challenges[1].files });
    assert.equal(accepted.status, 202);
    assert.equal((await terminal(accepted.data.id, h.tokens[0])).status, 'judged');
  });
  await t.test('bulk reset is simultaneous and leaves unstarted participants with a full hour on login', async () => {
    const unstarted = await h.db.participant.create({ data: { registrationId: ('TIMING-' + randomUUID().slice(0, 16)).toUpperCase(), displayName: 'Not started timer fixture' } });
    h.participants.push(unstarted);
    const result = await request(adminEvent + '/timers/reset-all', { confirm: true });
    assert.equal(result.status, 200);
    const attempts = await h.db.participantAttempt.findMany({ where: { eventId: h.event.id } });
    assert.equal(new Set(attempts.map(row => row.startedAt.toISOString())).size, 1);
    assert.ok(attempts.every(row => row.endsAt - row.startedAt === 3600000));
    assert.equal(await h.db.participantAttempt.count({ where: { eventId: h.event.id, participantId: unstarted.id } }), 0);
    const firstLogins = await Promise.all(Array.from({ length: 5 }, () => h.request('/auth/login', null, { registrationId: unstarted.registrationId })));
    assert.ok(firstLogins.every(login => login.status === 200));
    const login = firstLogins[0];
    assert.equal(login.status, 200);
    const own = await h.request('/event', login.data.token);
    assert.equal(Date.parse(own.data.timer.endsAt) - Date.parse(own.data.timer.startedAt), 3600000);
    assert.ok(Date.parse(own.data.timer.startedAt) >= attempts[0].startedAt.getTime());
    assert.equal(await h.db.participantAttempt.count({ where: { eventId: h.event.id, participantId: unstarted.id } }), 1);
  });
  await t.test('deletion hides a question but preserves code, cases, accepted judging and scores; restore is unpublished', async () => {
    const challenge = h.challenges[2];
    await h.request('/workspaces/' + challenge.id, h.tokens[0]);
    const workspace = await h.db.workspaceSnapshot.findUniqueOrThrow({ where: { participantId_challengeId: { participantId: first.id, challengeId: challenge.id } } });
    const cases = await h.db.testCase.count({ where: { challengeId: challenge.id } });
    assert.equal((await request('/admin/questions/' + challenge.id, { version: 1 }, 'DELETE', h.tokens[1])).status, 403);
    assert.equal((await request('/admin/questions/' + challenge.id, { version: 999 }, 'DELETE')).status, 409);
    const accepted = await h.request('/submissions', h.tokens[0], { challengeId: challenge.id, files: challenge.files });
    assert.equal(accepted.status, 202);
    const deleted = await request('/admin/questions/' + challenge.id, { version: 1 }, 'DELETE');
    assert.equal(deleted.data.deleted, true);
    assert.equal((await h.request('/challenges/' + challenge.id, h.tokens[0])).status, 404);
    assert.equal((await h.request('/workspaces/' + challenge.id, h.tokens[0])).status, 404);
    const result = await terminal(accepted.data.id, h.tokens[0]);
    assert.equal(result.status, 'judged', 'Accepted jobs keep their immutable grading configuration after deletion.');
    assert.equal(result.passedTests, 3);
    assert.equal(await h.db.testCase.count({ where: { challengeId: challenge.id } }), cases);
    assert.deepEqual((await h.db.workspaceSnapshot.findUniqueOrThrow({ where: { participantId_challengeId: { participantId: first.id, challengeId: challenge.id } } })).data, workspace.data);
    assert.ok(await h.db.challengeScore.findUnique({ where: { participantId_challengeId: { participantId: first.id, challengeId: challenge.id } } }));
    const visible = await h.request('/challenges', h.tokens[0]);
    assert.ok(!visible.data.some(row => row.id === challenge.id));
    const archived = await h.request('/admin/questions?eventId=' + h.event.id + '&deleted=true', admin);
    assert.ok(archived.data.items.some(row => row.id === challenge.id));
    const restored = await request('/admin/questions/' + challenge.id + '/restoration', { version: 1 }, 'PUT');
    assert.equal(restored.data.deleted, false);
    assert.equal(restored.data.published, false);
  });
  await t.test('browser dashboard redirect, reset propagation, reset-all and question management', {
    skip: process.env.ARENA_JUDGE_BROWSER !== 'true',
  }, () => timerAdminBrowser(h));
});
