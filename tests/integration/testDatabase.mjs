import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export function testDatabaseUrl() {
  const file = new URL('../../.env', import.meta.url);
  const raw = process.env.ARENA_TEST_DATABASE_URL || (existsSync(file) && parseEnv(readFileSync(file, 'utf8')).ARENA_TEST_DATABASE_URL);
  if (!raw) return null;
  const url = new URL(raw);
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.pathname !== '/arena_test' || [...url.searchParams].some(([k,v]) => k !== 'schema' || v !== 'public')) {
    throw new Error('Use a dedicated local arena_test database with the public schema.');
  }
  return raw;
}
