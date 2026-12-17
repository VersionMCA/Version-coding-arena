import { testAdmin, adminBody } from './adminCredentials.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { apiRequire, workspaceFixture } from './workspace-fixture.mjs';
import { testDatabaseUrl } from './testDatabase.mjs';

test('admin question authoring persists private cases and protects participant data', { skip: !testDatabaseUrl() }, async t => {
  const fixture = await workspaceFixture();
  const { db, participant } = fixture;
  const run = 'admin-' + randomUUID().slice(0, 12);
  let server;
  const ids = [];
  t.after(async () => {
    if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    await db.workspaceSnapshot.deleteMany({ where: { participantId: participant.id } });
    await db.challenge.deleteMany({ where: { id: { in: ids } } });
    await db.eventSession.deleteMany({ where: { id: run } });
    await fixture.close();
  });
  await db.eventSession.create({ data: { id: run, name: 'Temporary admin test event', status: 'LIVE',
    startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 3600000) } });
  const { createApp } = apiRequire('./dist/app.js');
  const { AdminQuestions } = apiRequire('./dist/modules/admin/questions.js');
  const { CompetitionCatalog } = apiRequire('./dist/modules/challenges/catalog.js');
  const { PrismaWorkspaces } = apiRequire('./dist/modules/challenge-files/workspaces.js');
  const { PrismaParticipantRepository } = apiRequire('./dist/modules/auth/participantRepository.js');
  const { createLogger } = apiRequire('./dist/lib/logger.js');
  const catalog = new CompetitionCatalog(db);
  server = createApp({ adminQuestions: new AdminQuestions(db), catalog, workspaces: new PrismaWorkspaces(db, catalog),
    participants: new PrismaParticipantRepository(db), logger: createLogger('silent'),
    env: { SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 1, ...testAdmin, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  async function request(path, token, body, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + path, { method, signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
    return { status: response.status, cache: response.headers.get('cache-control'), ...(await response.json()) };
  }
  const admin = (await request('/auth/admin/login', null, adminBody)).data.token;
  const owner = (await request('/auth/login', null, { registrationId: participant.registrationId })).data.token;
  const privateMarker = 'private-' + randomUUID();
  const question = { eventId: run, slug: run, title: 'Authored question', summary: 'Echo stdin', description: 'Read stdin and echo it.',
    requirements: [], instructions: [], tags: ['strings'], difficulty: 'easy', maxScore: 100, runtime: 'python', entryFile: 'main.py',
    permissions: { canCreateFiles: true, canDeleteFiles: true, canRenameFiles: true },
    files: [{ path: 'main.py', content: 'import sys\nprint(sys.stdin.read())', language: 'python', editable: true }],
    testCases: [{ name: 'Public example', input: 'example', expectedOutput: 'example', isPublic: true, weight: 1 },
      { name: privateMarker, input: privateMarker, expectedOutput: privateMarker, isPublic: false, weight: 3 }] };
  for (const path of ['/admin/events', '/admin/questions']) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, owner)).status, 403);
  }
  assert.equal((await request('/admin/questions', owner, question)).status, 403);
  const created = await request('/admin/questions', admin, question);
  assert.equal(created.status, 201);
  const id = created.data.id;
  ids.push(id);
  assert.equal(created.data.published, false);
  assert.equal(created.data.permissions.canCreateFiles, false, 'Legacy admin flags cannot enable participant file creation.');
  assert.equal((await request('/challenges/' + id, owner)).status, 404);
  const detail = await request('/admin/questions/' + id, admin);
  assert.equal(detail.cache, 'no-store');
  assert.ok(detail.data.testCases.some(test => !test.isPublic && test.input === privateMarker));
  assert.equal((await request('/admin/questions/' + id, owner)).status, 403);
  assert.equal((await request('/admin/questions', admin, question)).status, 409);
  const { id: _id, published: _published, locked: _locked, version: _version, deleted: _deleted, ...editable } = detail.data;
  const changed = await request('/admin/questions/' + id, admin, { version: 1, question: { ...editable, title: 'Updated question' } }, 'PUT');
  assert.equal(changed.status, 200);
  assert.equal(changed.data.version, 2);
  assert.equal((await request('/admin/questions/' + id, admin, { version: 1, question: editable }, 'PUT')).status, 409);
  const unsafe = { ...question, slug: 'unsafe', files: [{ ...question.files[0], path: '../escape.py' }] };
  assert.equal((await request('/admin/questions', admin, unsafe)).status, 400);
  const empty = await request('/admin/questions', admin, { ...question, slug: 'empty-' + run, testCases: [] });
  assert.equal(empty.status, 201); ids.push(empty.data.id);
  assert.equal((await request('/admin/questions/' + empty.data.id + '/publication', admin, { version: 1, published: true }, 'PUT')).status, 400);
  const published = await request('/admin/questions/' + id + '/publication', admin, { version: 2, published: true }, 'PUT');
  assert.equal(published.status, 200);
  assert.equal((await request('/admin/questions/' + id, admin, { version: 2, question: editable }, 'PUT')).status, 409);
  const visible = await request('/challenges/' + id, owner);
  assert.equal(visible.status, 200);
  assert.equal(visible.data.samples.length, 1);
  assert.ok(!JSON.stringify(visible).includes(privateMarker));
  assert.ok(!('testCases' in visible.data));
  assert.equal((await request('/workspaces/' + id, owner)).status, 200);
  const before = await db.testCase.findMany({ where: { challengeId: id }, orderBy: { id: 'asc' } });
  await request('/admin/questions/' + id + '/publication', admin, { version: 2, published: false }, 'PUT');
  assert.equal((await request('/admin/questions/' + id, admin)).data.locked, true);
  assert.equal((await request('/admin/questions/' + id, admin, { version: 2, question: editable }, 'PUT')).status, 409);
  const after = await db.testCase.findMany({ where: { challengeId: id }, orderBy: { id: 'asc' } });
  assert.ok(JSON.stringify(before) === JSON.stringify(after), 'Existing judging data must remain unchanged.');
  const large = await request('/admin/questions', admin, { ...question, slug: 'large-' + run,
    testCases: [question.testCases[0], { ...question.testCases[1], input: '7'.repeat(2400000), expectedOutput: '0' }] });
  assert.equal(large.status, 201, 'Authenticated admin authoring must support large hidden cases beyond participant request limits.');
  ids.push(large.data.id);
  const list = await request('/admin/questions?eventId=' + run + '&pageSize=1&page=1', admin);
  assert.equal(list.data.items.length, 1);
  assert.equal(list.data.pageInfo.total, 3);
  assert.ok(!JSON.stringify(list).includes(privateMarker), 'List summaries must omit private values.');
});
