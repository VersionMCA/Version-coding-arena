import { describe, expect, it } from 'vitest';
import * as participant from './index';
import { adminQuestionSchema, type AdminQuestionInput } from './admin';

const base: AdminQuestionInput = { eventId: 'e', slug: 'sum', title: 'Sum', summary: 'Sum integers', description: 'Read integers and print their sum.',
  requirements: [], instructions: [], tags: [], difficulty: 'easy', maxScore: 100, runtime: 'cpp', entryFile: 'main.cpp',
  permissions: { canCreateFiles: true, canRenameFiles: true, canDeleteFiles: true },
  files: [{ path: 'main.cpp', content: '', language: 'cpp', editable: true }], testCases: [] };
describe('admin-only question validation', () => {
  it('keeps private schemas out of participant exports', () => {
    expect('adminQuestionSchema' in participant).toBe(false);
    expect(adminQuestionSchema.safeParse(base).success).toBe(true);
  });
  it('rejects unsafe paths, duplicates and runtime mismatches', () => {
    for (const files of [[{ ...base.files[0]!, path: '../secret' }], [...base.files, { ...base.files[0]!, path: 'MAIN.cpp' }]]) {
      expect(adminQuestionSchema.safeParse({ ...base, files }).success).toBe(false);
    }
    expect(adminQuestionSchema.safeParse({ ...base, runtime: 'python' }).success).toBe(false);
  });
  it('permits bounded large hidden inputs while enforcing public/output/weight limits', () => {
    const test = { name: 'Case', input: '1 '.repeat(150000), expectedOutput: '1', isPublic: false, weight: 1 };
    expect(adminQuestionSchema.safeParse({ ...base, testCases: [test] }).success).toBe(true);
    for (const bad of [{ ...test, isPublic: true }, { ...test, weight: 0 }, { ...test, expectedOutput: 'x'.repeat(65537) }]) {
      expect(adminQuestionSchema.safeParse({ ...base, testCases: [bad] }).success).toBe(false);
    }
    expect(adminQuestionSchema.safeParse({ ...base, testCases: [{ ...test, id: 'same' }, { ...test, id: 'same' }] }).success).toBe(false);
  });
});
