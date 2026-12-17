import { describe, expect, it } from 'vitest';
import { aiRequestSchema, executionRequestSchema, loginRequestSchema } from './schemas';
import { officialSubmitSchema, officialJudgeJobSchema } from './sampleExecution';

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
  it('rejects spoofed submission ownership and ambiguous or oversized source paths', () => {
    const source = { challengeId: 'c', files: [{ path: 'main.py', content: 'print(1)' }] };
    expect(officialSubmitSchema.safeParse(source).success).toBe(true);
    expect(officialSubmitSchema.safeParse({ ...source, participantId: 'someone-else' }).success).toBe(false);
    expect(officialSubmitSchema.safeParse({ ...source, requestId: 'not-a-uuid' }).success).toBe(false);
    expect(officialSubmitSchema.safeParse({ ...source, files: [...source.files, { path: 'MAIN.py', content: '' }] }).success).toBe(false);
    expect(officialSubmitSchema.safeParse({ ...source, files: [{ path: 'main.py', content: 'é'.repeat(140000) }] }).success).toBe(false);
  });
  it('keeps official queue jobs limited to opaque identifiers', () => {
    const job = { kind: 'submission', executionId: 'a7903a82-0184-42cd-951b-af3db8c64563', participantId: 'p', submissionId: 's' };
    expect(officialJudgeJobSchema.safeParse(job).success).toBe(true);
    expect(officialJudgeJobSchema.safeParse({ ...job, samples: [] }).success).toBe(false);
    expect(officialJudgeJobSchema.safeParse({ ...job, expectedOutput: 'private' }).success).toBe(false);
  });
});
