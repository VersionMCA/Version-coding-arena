// HTTP-level integration test of the COMPILED API process (not supertest). Run after `pnpm build`:
//   node --test tests/integration/*.test.mjs
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const port = 4120;
const base = `http://127.0.0.1:${port}`;
let child;

before(async () => {
  child = spawn('node', ['apps/api/dist/server.js'], {
    cwd: root,
    env: { ...process.env, API_PORT: String(port), AUTH_DEV_SEED: 'true', SESSION_SECRET: 'integration-secret-integration-secret', LOG_LEVEL: 'silent' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`${base}/health`)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('API did not start');
});

after(async () => {
  child.kill('SIGTERM');
  await once(child, 'exit');
});

test('login then /me over real HTTP', async () => {
  const login = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ registrationId: 'VAI-1002' }),
  });
  assert.equal(login.status, 200);
  const { data } = await login.json();
  const me = await fetch(`${base}/api/v1/auth/me`, { headers: { authorization: `Bearer ${data.token}` } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).data.registrationId, 'VAI-1002');
});

test('unimplemented modules fail loudly, never with fake data', async () => {
  const login = await (await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ registrationId: 'VAI-1001' }) })).json();
  const res = await fetch(`${base}/api/v1/submissions`, { headers: { authorization: `Bearer ${login.data.token}` } });
  assert.equal(res.status, 501);
});
