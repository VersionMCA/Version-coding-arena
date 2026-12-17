import { randomUUID } from 'node:crypto';
import { testDatabaseUrl } from '../integration/testDatabase.mjs';
import { testAdmin } from '../integration/adminCredentials.mjs';

const database = testDatabaseUrl();
if (!database) throw new Error('Configure and seed arena_test before running browser tests.');
Object.assign(process.env, { DATABASE_URL: database, SESSION_SECRET: randomUUID(), AUTH_DEV_SEED: 'false',
  ...testAdmin,
  API_PORT: '4127', LOG_LEVEL: 'silent', NODE_ENV: 'test' });
delete process.env.REDIS_URL;
await import('../../apps/api/dist/server.js');
