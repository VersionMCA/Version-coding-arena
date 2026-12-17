import { testAdmin, adminBody } from './adminCredentials.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
export async function verifyCompetitionApi(url) {
  const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
  const { PrismaClient } = require('@prisma/client');
  const { createApp } = require('./dist/app.js');
  const { CompetitionCatalog } = require('./dist/modules/challenges/catalog.js');
  const { PrismaParticipantRepository } = require('./dist/modules/auth/participantRepository.js');
  const { createLogger } = require('./dist/lib/logger.js');
  const db = new PrismaClient({ datasourceUrl: url });
  const marker = randomUUID();
  let server;
  let privateCase;
  let draft;
  try {
    const [{ name }] = await db.$queryRaw`SELECT current_database() AS name`;
    assert.equal(name, 'arena_test');
    const seed = await db.challenge.findUniqueOrThrow({ where: { id: 'ch-js-cart' } });
    privateCase = await db.testCase.create({ data: { challengeId: seed.id, name: marker, input: marker, expectedOutput: marker, isPublic: false } });
    draft = await db.challenge.create({ data: { ...seed, id: marker, slug: marker, title: marker, isPublished: false } });
    const app = createApp({ participants: new PrismaParticipantRepository(db), catalog: new CompetitionCatalog(db), logger: createLogger('silent'),
      env: { SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 1, ...testAdmin, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
    const login = registrationId => fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ registrationId }) });
    for (const path of ['/event', '/challenges', '/challenges/ch-js-cart', '/admin']) assert.equal((await fetch(base + path)).status, 401);
    assert.equal((await login('INVALID-TEST-ID')).status, 401);
    const ids = Array.from({ length: 150 }, (_, i) => 'VAI-DEMO-' + String(i + 1).padStart(3, '0'));
    const sessions = await Promise.all(ids.map(async registrationId => {
      const result = await login(registrationId);
      assert.equal(result.status, 200);
      const { data } = await result.json();
      assert.equal(data.participant.registrationId, registrationId);
      return data;
    }));
    const headers = { authorization: 'Bearer ' + sessions[0].token };
    const get = path => fetch(base + path, { headers });
    assert.equal((await get('/admin')).status, 403);
    const admin = await (await fetch(base + '/auth/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(adminBody) })).json();
    assert.equal(admin.data.participant.role, 'admin');
    assert.equal((await fetch(base + '/admin', { headers: { authorization: 'Bearer ' + admin.data.token } })).status, 200);
    const event = (await (await get('/event')).json()).data;
    assert.equal(event.id, seed.eventId);
    assert.ok(Number.isFinite(Date.parse(event.serverTime)));
    const list = (await (await get('/challenges')).json()).data;
    assert.ok(list.some(c => c.id === seed.id));
    assert.ok(!JSON.stringify(list).includes(marker));
    assert.equal((await get('/challenges/' + draft.id)).status, 404);
    const detail = (await (await get('/challenges/' + seed.id)).json()).data;
    assert.ok(!JSON.stringify(detail).includes(marker));
    assert.ok(!('testCases' in detail) && !('eventId' in detail));
    assert.equal(detail.runtime.entryFile, 'src/index.js');
    assert.ok(detail.files.some(f => f.path === 'package.json' && !f.editable));
    assert.equal(detail.samples.length, 3);
    assert.deepEqual(Object.keys(detail.samples[0]).sort(), ['expectedOutput','id','input','name']);
    assert.equal((await get('/auth/me')).status, 200);
    assert.equal((await fetch(base + '/auth/logout', { method: 'POST', headers })).status, 204);
    assert.equal((await get('/auth/me')).status, 401);
    assert.equal((await get('/challenges')).status, 401);
    // A stream of different invalid IDs hits the failure limit even below the campus burst allowance.
    let status;
    for (let i = 0; i < 30; i++) status = (await login('UNKNOWN-' + i)).status;
    assert.equal(status, 429);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    try {
      if (privateCase) await db.testCase.delete({ where: { id: privateCase.id } });
      if (draft) await db.challenge.delete({ where: { id: draft.id } });
    } finally { await db.$disconnect(); }
  }
}
