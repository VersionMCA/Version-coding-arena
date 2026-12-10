import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { createLogger } from './lib/logger';
import { DEV_SEED_PARTICIPANTS, InMemoryParticipantRepository } from './modules/auth/participantRepository';
import { createTokenService } from './modules/auth/tokens';

const SECRET = 'test-secret-test-secret-test-secret-1234';
const env = { SESSION_SECRET: SECRET, SESSION_TTL_HOURS: 1, CORS_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test' as const };
const logger = createLogger('silent');

const build = (health = {}) =>
  createApp({ env, logger, participants: new InMemoryParticipantRepository(DEV_SEED_PARTICIPANTS), health });

async function tokenFor(app: ReturnType<typeof build>, registrationId: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ registrationId });
  return (res.body as { data: { token: string } }).data.token;
}

describe('health', () => {
  it('reports ok with unconfigured dependencies', async () => {
    const res = await request(build()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, data: { status: 'ok', checks: { database: 'not_configured', redis: 'not_configured' } } });
  });
  it('is also served under the versioned prefix', async () => {
    expect((await request(build()).get('/api/v1/health')).status).toBe(200);
  });
  it('returns 503 when a configured dependency is down', async () => {
    const res = await request(build({ redis: async () => Promise.reject(new Error('down')) })).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.data.checks.redis).toBe('down');
  });
  it('treats a hanging dependency as down instead of hanging the probe', async () => {
    const res = await request(build({ database: () => new Promise(() => undefined) })).get('/health');
    expect(res.status).toBe(503);
  }, 5000);
});

describe('conventions', () => {
  it('sets a request id and security headers', async () => {
    const res = await request(build()).get('/health');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
  it('echoes a safe incoming request id and replaces an unsafe one', async () => {
    const app = build();
    expect((await request(app).get('/health').set('x-request-id', 'abc-12345678')).headers['x-request-id']).toBe('abc-12345678');
    expect((await request(app).get('/health').set('x-request-id', 'bad id <script>')).headers['x-request-id']).not.toContain('<');
  });
  it('returns the error envelope for unknown routes', async () => {
    const res = await request(build()).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });
  it('rejects malformed JSON with a validation error, not a stack trace', async () => {
    const res = await request(build()).post('/api/v1/auth/login').set('content-type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.js/);
  });
  it('rejects oversized bodies', async () => {
    const res = await request(build()).post('/api/v1/auth/login').send({ registrationId: 'x'.repeat(3 * 1024 * 1024) });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/too large/);
  });
});

describe('auth', () => {
  it('logs in an active participant and normalises the id', async () => {
    const res = await request(build()).post('/api/v1/auth/login').send({ registrationId: ' vai-1001 ' });
    expect(res.status).toBe(200);
    expect(res.body.data.participant).toMatchObject({ id: 'p-1001', registrationId: 'VAI-1001', role: 'participant' });
    expect(res.body.data.participant.isActive).toBeUndefined();
    expect(typeof res.body.data.token).toBe('string');
  });
  it('rejects unknown and deactivated ids with the same message', async () => {
    const app = build();
    const unknown = await request(app).post('/api/v1/auth/login').send({ registrationId: 'VAI-9999' });
    const inactive = await request(app).post('/api/v1/auth/login').send({ registrationId: 'VAI-1003' });
    expect(unknown.status).toBe(401);
    expect(inactive.status).toBe(401);
    expect(inactive.body.error.message).toBe(unknown.body.error.message);
  });
  it('validates the payload shape', async () => {
    const res = await request(build()).post('/api/v1/auth/login').send({ registrationId: '!!' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('registrationId');
  });
  it('rate-limits login attempts', async () => {
    const app = build();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await request(app).post('/api/v1/auth/login').send({ registrationId: 'VAI-9999' })).status;
    expect(last).toBe(429);
  });
  it('/me requires a valid bearer token', async () => {
    const app = build();
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('authorization', 'Bearer garbage')).status).toBe(401);
    const token = await tokenFor(app, 'VAI-1001');
    const me = await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.displayName).toBe('Aarav Mehta');
  });
  it('rejects tokens signed with another secret and expired tokens', async () => {
    const app = build();
    const forged = createTokenService('another-secret-another-secret-123456', 1).sign({ sub: 'a-0001', role: 'admin' }).token;
    expect((await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${forged}`)).status).toBe(401);
    const expired = createTokenService(SECRET, 0.0000001).sign({ sub: 'p-1001', role: 'participant' }).token;
    await new Promise((r) => setTimeout(r, 1100));
    expect((await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${expired}`)).status).toBe(401);
  });
  it('rejects unsigned (alg=none) tokens', async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'a-0001', role: 'admin' })}.`;
    expect((await request(build()).get('/api/v1/auth/me').set('authorization', `Bearer ${none}`)).status).toBe(401);
  });
  it('a participant whose account was deactivated after login loses access', async () => {
    const repo = new InMemoryParticipantRepository([{ ...DEV_SEED_PARTICIPANTS[0]!, isActive: true }]);
    const app = createApp({ env, logger, participants: repo });
    const token = await tokenFor(app, 'VAI-1001');
    const deactivated = new InMemoryParticipantRepository([{ ...DEV_SEED_PARTICIPANTS[0]!, isActive: false }]);
    const app2 = createApp({ env, logger, participants: deactivated });
    expect((await request(app2).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`)).status).toBe(401);
  });
});

describe('contract-only modules', () => {
  let app: ReturnType<typeof build>;
  beforeEach(() => {
    app = build();
  });
  it.each(['challenges', 'workspaces', 'ai', 'executions', 'submissions', 'scores', 'leaderboard'])('/%s requires auth then answers 501', async (path) => {
    expect((await request(app).get(`/api/v1/${path}`)).status).toBe(401);
    const token = await tokenFor(app, 'VAI-1002');
    const res = await request(app).get(`/api/v1/${path}`).set('authorization', `Bearer ${token}`);
    expect(res.status).toBe(501);
    expect(res.body.error.code).toBe('NOT_IMPLEMENTED');
    expect(res.body.error.message).toMatch(/agent-tasks/);
  });
  it('admin routes are forbidden to participants', async () => {
    const token = await tokenFor(app, 'VAI-1001');
    for (const path of ['admin', 'participants']) {
      expect((await request(app).get(`/api/v1/${path}`).set('authorization', `Bearer ${token}`)).status).toBe(403);
    }
    const admin = await tokenFor(app, 'ADMIN-001');
    expect((await request(app).get('/api/v1/admin').set('authorization', `Bearer ${admin}`)).status).toBe(501);
  });
});
