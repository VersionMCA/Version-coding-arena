import { describe, expect, it } from 'vitest';
import { aiRequestSchema, executionRequestSchema, loginRequestSchema } from './schemas';

describe('shared schemas', () => {
  it('normalises registration ids to upper case', () => {
    expect(loginRequestSchema.parse({ registrationId: ' vai-1001 ' }).registrationId).toBe('VAI-1001');
  });
  it('rejects malformed registration ids', () => {
    expect(loginRequestSchema.safeParse({ registrationId: 'a b' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ registrationId: '' }).success).toBe(false);
  });
  it('rejects path traversal in execution files', () => {
    const bad = { challengeId: 'c1', mode: 'sample', files: [{ path: '../etc/passwd', content: '' }] };
    expect(executionRequestSchema.safeParse(bad).success).toBe(false);
    const abs = { ...bad, files: [{ path: '/etc/passwd', content: '' }] };
    expect(executionRequestSchema.safeParse(abs).success).toBe(false);
  });
  it('bounds AI prompt length', () => {
    const r = aiRequestSchema.safeParse({ challengeId: 'c', prompt: 'x'.repeat(4001), activePath: null, context: [] });
    expect(r.success).toBe(false);
  });
});
