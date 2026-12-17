import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { once } from 'node:events';
import { apiRequire } from './workspace-fixture.mjs';
import { testDatabaseUrl } from './testDatabase.mjs';

test('authorized live Gemini mentoring completes through the authenticated API and persists usage', {
  skip: process.env.ARENA_GEMINI_LIVE !== 'true' ? 'Opt-in only: two live requests use provider quota.' : !testDatabaseUrl(), timeout: 120000,
}, async t => {
  const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
  assert.ok(env.GEMINI_API_KEY?.trim(), 'Configure GEMINI_API_KEY privately in root .env.');
  const { PrismaClient } = apiRequire('@prisma/client');
  const { GeminiProvider } = apiRequire('./dist/modules/ai/providers/gemini.js');
  const { AIService } = apiRequire('./dist/modules/ai/ai.service.js');
  const { CompetitionCatalog } = apiRequire('./dist/modules/challenges/catalog.js');
  const { PrismaParticipantRepository } = apiRequire('./dist/modules/auth/participantRepository.js');
  const { createApp } = apiRequire('./dist/app.js');
  const { createLogger } = apiRequire('./dist/lib/logger.js');
  const db = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  let participant, event, question, ai, server;
  t.after(async () => {
    await ai?.close();
    if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    try {
      if (participant) { await db.aIRequestLog.deleteMany({ where: { participantId: participant.id } }); await db.participant.delete({ where: { id: participant.id } }); }
      if (question) await db.challenge.delete({ where: { id: question.id } });
      if (event) await db.eventSession.delete({ where: { id: event.id } });
    } finally { await db.$disconnect(); }
  });
  participant = await db.participant.create({ data: { registrationId: ('GEM-' + randomUUID().slice(0, 16)).toUpperCase(), displayName: 'Temporary Gemini verification' } });
  event = await db.eventSession.create({ data: { name: 'Temporary Gemini check', status: 'LIVE', startsAt: new Date(), endsAt: new Date(), aiBudgetPerParticipant: 15 } });
  question = await db.challenge.create({ data: { eventId: event.id, slug: 'gemini-check', title: 'Temporary parser exercise', summary: 'Print an integer.',
    description: 'Read an integer and print it.', requirements: ['Print one integer.'], difficulty: 'EASY', maxScore: 100, runtimeLang: 'python', runtimeLabel: 'Python 3.12', entryFile: 'main.py', isPublished: true,
    files: { create: { path: 'main.py', content: 'print(value)\n', language: 'python', editable: true } },
    testCases: { create: [{ name: 'Public', input: '3', expectedOutput: '3', isPublic: true }, { name: 'Never sent', input: 'LIVE_HIDDEN_MARKER', expectedOutput: 'LIVE_HIDDEN_MARKER', isPublic: false }] } } });
  const model = env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const catalog = new CompetitionCatalog(db);
  ai = new AIService(db, catalog, new GeminiProvider(env.GEMINI_API_KEY.trim(), model, 300, 12000),
    { AI_ENABLED: true, AI_CONCURRENCY: 1, AI_QUEUE_LIMIT: 4, AI_TIMEOUT_MS: 45000 }, undefined, createLogger('warn')); ai.start();
  server = createApp({ ai, catalog, participants: new PrismaParticipantRepository(db), logger: createLogger('silent'),
    env: { SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 1, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const login = await (await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ registrationId: participant.registrationId }) })).json();
  const headers = { 'content-type': 'application/json', authorization: 'Bearer ' + login.data.token };
  const modes = process.env.ARENA_GEMINI_MODES === 'debug' ? ['debug'] : ['syntax', 'debug'];
  for (const mode of modes) {
    const body = { requestId: randomUUID(), challengeId: question.id, mode,
      prompt: mode === 'syntax' ? 'Briefly explain Python list.append. Consult approved documentation if useful.' : 'Is the variable in the supplied file defined? Give a targeted diagnosis, without replacement code.',
      context: mode === 'debug' ? [{ path: 'main.py', content: 'print(value)\n' }] : [], activePath: mode === 'debug' ? 'main.py' : null };
    const queued = await (await fetch(base + '/ai/requests', { method: 'POST', headers, body: JSON.stringify(body) })).json();
    assert.equal(queued.ok, true, JSON.stringify(queued.error));
    const response = await fetch(base + '/ai/requests/' + queued.data.id + '/events', { headers, signal: AbortSignal.timeout(60000) });
    const frames = (await response.text()).split('\n\n').filter(frame => frame.startsWith('data: ')).map(frame => JSON.parse(frame.slice(6)));
    const final = frames.at(-1);
    assert.equal(final.status, 'COMPLETED', final.error);
    assert.ok(final.message.length > 30); assert.ok(!JSON.stringify(final).includes('LIVE_HIDDEN_MARKER'));
    const row = await db.aIRequestLog.findUniqueOrThrow({ where: { id: queued.data.id } });
    assert.equal(row.charged, true); assert.ok(row.inputTokens > 0); assert.ok(row.outputTokens > 0); assert.equal(row.tokenUsageKnown, true);
    t.diagnostic(`${mode}: ${model}; input ${row.inputTokens}, output ${row.outputTokens}, thinking ${row.thinkingTokens}; ${final.references.length} retrieved documentation reference(s).`);
  }
  assert.equal((await ai.usage(participant.id)).used, modes.length);
});
