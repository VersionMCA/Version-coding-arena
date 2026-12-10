import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

const base = { SESSION_SECRET: 'x'.repeat(40) };

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv({ ...base });
    expect(env).toMatchObject({ API_PORT: 4000, NODE_ENV: 'development', AUTH_DEV_SEED: false });
  });
  it('lists every problem', () => {
    expect(() => loadEnv({ API_PORT: 'abc' })).toThrow(/API_PORT[\s\S]*SESSION_SECRET/);
  });
  it('refuses insecure production settings', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', SESSION_SECRET: 'short-secret-16chars' })).toThrow(/32 characters/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, AUTH_DEV_SEED: 'true' })).toThrow(/AUTH_DEV_SEED/);
  });
});
