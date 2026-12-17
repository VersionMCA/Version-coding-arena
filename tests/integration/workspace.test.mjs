import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { apiRequire, workspaceFixture } from './workspace-fixture.mjs';
import { testDatabaseUrl } from './testDatabase.mjs';

test('authenticated workspace snapshots persist in PostgreSQL and reject unsafe or stale writes', { skip: !testDatabaseUrl() }, async t => {
  const { db, participant, close } = await workspaceFixture();
  t.after(close);
  const second = await workspaceFixture();
  t.after(second.close);
  const { createApp } = apiRequire('./dist/app.js');
  const { CompetitionCatalog } = apiRequire('./dist/modules/challenges/catalog.js');
  const { PrismaWorkspaces } = apiRequire('./dist/modules/challenge-files/workspaces.js');
  const { PrismaParticipantRepository } = apiRequire('./dist/modules/auth/participantRepository.js');
  const { createLogger } = apiRequire('./dist/lib/logger.js');
  const catalog = new CompetitionCatalog(db);
  const server = createApp({ participants: new PrismaParticipantRepository(db), catalog, workspaces: new PrismaWorkspaces(db, catalog),
    logger: createLogger('silent'), env: { SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 1, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const login = async id => (await (await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ registrationId: id }) })).json()).data.token;
  const token = await login(participant.registrationId);
  const other = await login(second.participant.registrationId);
  const js = 'ch-js-cart';
  const url = id => base + '/workspaces/' + id;
  const get = async (id, bearer = token) => (await (await fetch(url(id), { headers: { authorization: 'Bearer ' + bearer } })).json()).data;
  const save = (id, body, bearer = token) => fetch(url(id), { method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + bearer }, body: JSON.stringify(body) });
  assert.equal((await fetch(url(js))).status, 401);
  assert.equal((await fetch(url(js), { method: 'PUT' })).status, 401);
  assert.equal((await fetch(url('absent'), { headers: { authorization: 'Bearer ' + token } })).status, 404);
  const [original, simultaneous] = await Promise.all([get(js), get(js)]);
  assert.equal(original.revision, simultaneous.revision);
  assert.equal(original.initial, true);
  assert.equal(original.workspace.files.length, 6);
  assert.equal(original.workspace.activePath, 'src/index.js');
  assert.deepEqual(Object.keys(original.workspace).sort(), ['activePath','challengeId','challengeVersion','files','openPaths','updatedAt']);

  const write = (record, edit) => {
    const workspace = structuredClone(record.workspace);
    edit(workspace);
    return { base: record.revision, revision: randomUUID(), workspace };
  };
  const update = write(original, ws => {
    for (const f of ws.files.filter(f => !f.readOnly).slice(0, 2)) f.content += ' /* saved */';
  });
  assert.equal((await save(js, update)).status, 200);
  assert.equal((await save(js, update)).status, 200);
  const key = { participantId_challengeId: { participantId: participant.id, challengeId: js } };
  assert.deepEqual((await db.workspaceSnapshot.findUniqueOrThrow({ where: key })).data.workspace, update.workspace);
  const record = await get(js, await login(participant.registrationId));
  assert.deepEqual(record.workspace, update.workspace);
  assert.deepEqual((await get(js, other)).workspace.files, original.workspace.files);
  assert.equal((await save(js, update, other)).status, 409);
  assert.equal((await save(js, { ...update, participantId: participant.id }, other)).status, 400);
  const added = write(record, ws => { ws.files.push({ path: 'src/extra.js', fileId: randomUUID(), language: 'javascript', readOnly: false, content: 'custom' }); });
  assert.equal((await save(js, added)).status, 403, 'New file IDs must be rejected even when a legacy challenge allows creation.');
  const visibleChallenge = await (await fetch(base + '/challenges/' + js, { headers: { authorization: 'Bearer ' + token } })).json();
  assert.equal(visibleChallenge.data.permissions.canCreateFiles, false);

  for (const edit of [
    ws => { ws.files.find(f => f.readOnly).content += 'changed'; },
    ws => { ws.files = ws.files.filter(f => !f.readOnly); },
    ws => { ws.files.find(f => f.readOnly).readOnly = false; },
    ws => { ws.files.find(f => f.readOnly).path = 'moved.json'; },
  ]) assert.equal((await save(js, write(record, edit))).status, 403);
  for (const edit of [
    ws => { ws.files.at(-1).path = '../outside'; },
    ws => { ws.files.at(-1).content = '\0'; },
    ws => { ws.files.at(-1).path = ws.files[0].path.toUpperCase(); },
    ws => { ws.files.at(-1).content = 'é'.repeat(140000); },
    ws => { ws.files.forEach(f => { f.content = 'z'.repeat(200000); }); },
  ]) assert.equal((await save(js, write(record, edit))).status, 400);
  const restricted = await get('ch-cpp-window');
  assert.equal((await save('ch-cpp-window', write(restricted, ws => ws.files.push(update.workspace.files.at(-1))))).status, 403);

  const race = ['first.js','second.js'].map(name => write(record, ws => { ws.files.at(-1).path = name; }));
  const responses = await Promise.all(race.map(r => save(js, r)));
  assert.deepEqual(responses.map(r => r.status).sort(), [200,409]);
  const winner = await get(js);
  assert.deepEqual(winner.workspace, race[responses.findIndex(r => r.status === 200)].workspace);
  const remove = write(winner, ws => { ws.files.pop(); });
  assert.equal((await save(js, remove)).status, 200);
  assert.deepEqual((await get(js)).workspace.files, remove.workspace.files);
  const removedId = winner.workspace.files.at(-1).fileId;
  const starter = original.workspace.files.find(file => file.fileId === removedId);
  const restoredStarter = write(await get(js), ws => { ws.files.push(starter); });
  assert.equal((await save(js, restoredStarter)).status, 200, 'Reset can restore a supplied starter file without enabling new files.');

  const legacy = await get(js);
  legacy.workspace.files.push({ fileId: randomUUID(), path: 'legacy.js', content: 'existing code', language: 'javascript', readOnly: false });
  await db.workspaceSnapshot.update({ where: key, data: { data: legacy } });
  const restored = await get(js);
  assert.equal(restored.workspace.files.at(-1).content, 'existing code');
  assert.equal((await save(js, write(restored, ws => { ws.files.at(-1).content += ' preserved'; }))).status, 200);

  await t.test('150 participants open and autosave independent workspaces concurrently', async () => {
    const prefix = 'WS-' + randomUUID().slice(0, 10).toUpperCase();
    const ids = Array.from({ length: 150 }, (_, i) => prefix + '-' + i);
    const where = { participantId: { in: ids } };
    await db.participant.createMany({ data: ids.map(id => ({ id, registrationId: id, displayName: 'Workspace burst test' })) });
    try {
      const tokens = await Promise.all(ids.map(login));
      const originals = await Promise.all(tokens.map(token => get(js, token)));
      const writes = originals.map((record, i) => write(record, ws => { ws.files.find(f => !f.readOnly).content = ids[i]; }));
      const responses = await Promise.all(writes.map((body, i) => save(js, body, tokens[i])));
      assert.ok(responses.every(r => r.status === 200));
      const rows = await db.workspaceSnapshot.findMany({ where, select: { participantId: true, data: true } });
      assert.equal(rows.length, 150);
      for (const row of rows) assert.equal(row.data.workspace.files.find(f => !f.readOnly).content, row.participantId);
    } finally {
      await db.$transaction([db.workspaceSnapshot.deleteMany({ where }), db.participant.deleteMany({ where: { id: { in: ids } } })]);
    }
  });
});
