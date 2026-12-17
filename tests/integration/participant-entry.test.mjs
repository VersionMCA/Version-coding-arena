import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { apiRequire } from './workspace-fixture.mjs';
import { testDatabaseUrl } from './testDatabase.mjs';
import { testAdmin, adminBody } from './adminCredentials.mjs';

test('self-entry creates real participants and preserves private progress and independent hours', { skip: !testDatabaseUrl(), timeout: 60000 }, async t => {
  const { PrismaClient } = apiRequire('@prisma/client');
  const { createApp } = apiRequire('./dist/app.js');
  const { PrismaParticipantRepository } = apiRequire('./dist/modules/auth/participantRepository.js');
  const { CompetitionCatalog } = apiRequire('./dist/modules/challenges/catalog.js');
  const { PrismaWorkspaces } = apiRequire('./dist/modules/challenge-files/workspaces.js');
  const { Scoreboard } = apiRequire('./dist/modules/scoring/scoreboard.js');
  const { createLogger } = apiRequire('./dist/lib/logger.js');
  const db = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const eventId = 'entry-' + randomUUID(), registrations = [], participantIds = [];
  let server, question;
  t.after(async () => {
    if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    try {
      const rows = await db.participant.findMany({ where: { registrationId: { in: registrations } }, select: { id: true } });
      const ids = rows.map(row => row.id);
      await db.aIRequestLog.deleteMany({ where: { participantId: { in: ids } } });
      await db.workspaceSnapshot.deleteMany({ where: { participantId: { in: ids } } });
      await db.challengeScore.deleteMany({ where: { participantId: { in: ids } } });
      await db.participant.deleteMany({ where: { id: { in: ids } } });
      if (question) await db.challenge.delete({ where: { id: question.id } });
      await db.eventSession.deleteMany({ where: { id: eventId } });
    } finally { await db.$disconnect(); }
  });
  await db.eventSession.create({ data: { id: eventId, name: 'Temporary self-entry check', status: 'LIVE', startsAt: new Date(), endsAt: new Date(), aiBudgetPerParticipant: 15 } });
  question = await db.challenge.create({ data: { eventId, slug: 'entry-recovery', title: 'Entry recovery fixture', summary: 'Print input.', description: 'Print the input.',
    difficulty: 'EASY', maxScore: 100, runtimeLang: 'python', runtimeLabel: 'Python 3.12', entryFile: 'main.py', isPublished: true,
    files: { create: { path: 'main.py', content: 'print(input())\n', language: 'python', editable: true } },
    testCases: { create: { name: 'Public sample', input: '1', expectedOutput: '1', isPublic: true } } } });
  const catalog = new CompetitionCatalog(db);
  server = createApp({ participants: new PrismaParticipantRepository(db), catalog, workspaces: new PrismaWorkspaces(db, catalog), scoreboard: new Scoreboard(db, catalog),
    logger: createLogger('silent'), env: { ...testAdmin, SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 1, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  async function request(path, body, token, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
    return { status: response.status, ...(response.status === 204 ? {} : await response.json()) };
  }
  function identity() {
    const registrationId = 'EN-' + randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase(); registrations.push(registrationId);
    return { displayName: 'Self Enrolled Participant', registrationId, entryKey: randomBytes(32).toString('hex') };
  }
  const body = identity();
  assert.equal(await db.participant.count({ where: { registrationId: body.registrationId } }), 0);
  const entered = await request('/auth/enter', body);
  assert.equal(entered.status, 200); const first = entered.data;
  participantIds.push(first.participant.id);
  assert.equal(first.participant.role, 'participant');
  const stored = await db.participant.findUniqueOrThrow({ where: { id: first.participant.id } });
  assert.equal(stored.displayName, body.displayName); assert.notEqual(stored.entryKeyHash, body.entryKey); assert.equal(stored.entryKeyHash.length, 64);
  assert.ok(!JSON.stringify(entered).includes('entryKey'));
  const initialTimer = (await request('/event', null, first.token)).data.timer;
  assert.equal(Date.parse(initialTimer.endsAt) - Date.parse(initialTimer.startedAt), 3600000);
  await t.test('repeat/concurrent entry and logout keep one identity and the original deadline', async () => {
    const responses = await Promise.all(Array.from({ length: 5 }, () => request('/auth/enter', body)));
    assert.ok(responses.every(result => result.status === 200 && result.data.participant.id === first.participant.id));
    assert.equal(await db.participant.count({ where: { registrationId: body.registrationId } }), 1);
    assert.equal((await request('/auth/logout', {}, first.token)).status, 204);
    assert.equal((await request('/auth/me', null, first.token)).status, 401);
    first.token = (await request('/auth/enter', body)).data.token;
    assert.deepEqual((await request('/event', null, first.token)).data.timer, initialTimer);
  });
  await t.test('saved code, score and AI usage survive repeated entry', async () => {
    const original = (await request('/workspaces/' + question.id, null, first.token)).data;
    const workspace = structuredClone(original.workspace); workspace.files[0].content += '# preserved-entry-work\n';
    assert.equal((await request('/workspaces/' + question.id, { base: original.revision, revision: randomUUID(), workspace }, first.token, 'PUT')).status, 200);
    await db.challengeScore.create({ data: { participantId: first.participant.id, challengeId: question.id, score: 60, attempts: 1 } });
    // Existing accounting state is a test fixture, not a fabricated provider response.
    await db.aIRequestLog.create({ data: { participantId: first.participant.id, challengeId: question.id, eventId, promptChars: 1, succeeded: true, charged: true, status: 'COMPLETED' } });
    const resumed = await request('/auth/enter', { ...body, displayName: 'Do not replace the original name' });
    assert.equal(resumed.data.participant.displayName, body.displayName);
    assert.equal((await request('/workspaces/' + question.id, null, resumed.data.token)).data.workspace.files[0].content, workspace.files[0].content);
    assert.equal((await db.challengeScore.findUniqueOrThrow({ where: { participantId_challengeId: { participantId: first.participant.id, challengeId: question.id } } })).score, 60);
    assert.equal(await db.aIRequestLog.count({ where: { participantId: first.participant.id, eventId, charged: true } }), 1);
  });
  await t.test('another browser cannot claim existing work or elevate participant privileges', async () => {
    assert.equal((await request('/auth/enter', { ...body, entryKey: randomBytes(32).toString('hex') })).status, 409);
    assert.equal((await request('/auth/login', { registrationId: body.registrationId })).status, 401);
    assert.equal((await request('/auth/enter', { ...identity(), role: 'admin' })).status, 400);
    assert.equal((await request('/admin/events', null, first.token)).status, 403);
    const admin = await request('/auth/admin/login', adminBody); assert.equal(admin.status, 200); assert.equal(admin.data.participant.role, 'admin');
    assert.equal((await request('/auth/enter', { ...body, registrationId: 'VAI-ADMIN-DEMO', displayName: 'Demo Administrator' })).status, 409);
    assert.equal((await request('/admin', null, admin.data.token)).status, 200);
  });
  await t.test('simultaneous different-browser claims create one participant and one owner', async () => {
    const candidate = identity();
    const results = await Promise.all([request('/auth/enter', candidate), request('/auth/enter', { ...candidate, entryKey: randomBytes(32).toString('hex') })]);
    assert.deepEqual(results.map(result => result.status).sort(), [200,409]);
    assert.equal(await db.participant.count({ where: { registrationId: candidate.registrationId } }), 1);
  });
  await t.test('150 new participants sharing one network complete real database enrollment', async () => {
    const people = Array.from({ length: 150 }, identity);
    const results = await Promise.all(people.map(person => request('/auth/enter', person)));
    assert.ok(results.every(result => result.status === 200));
    assert.equal(await db.participant.count({ where: { registrationId: { in: people.map(person => person.registrationId) } } }), 150);
    assert.equal(await db.participantAttempt.count({ where: { eventId, participantId: { in: results.map(result => result.data.participant.id) } } }), 150);
  });
});
