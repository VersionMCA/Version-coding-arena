import { describe, expect, it } from 'vitest';
import type { AdminQuestion } from '@arena/shared/admin';
import { adminQuestionSchema } from '@arena/shared/admin';
import { changeQuestionRuntime, copyQuestion, newQuestion } from './questionDraft';

describe('admin question drafts', () => {
  it('chooses appropriate starter files without replacing custom code on runtime changes', () => {
    const draft = newQuestion('e');
    expect(changeQuestionRuntime(draft, 'python').entryFile).toBe('main.py');
    draft.files[0]!.content = 'custom participant starter';
    expect(changeQuestionRuntime(draft, 'python').files[0]?.content).toBe('custom participant starter');
  });
  it('copies test data without reusing database IDs or mutating the original question', () => {
    const source: AdminQuestion = { ...newQuestion('e'), id: 'q', slug: 'sum', title: 'Sum', version: 2, published: true, locked: true,
      testCases: [{ id: 'old-case', name: 'Private', input: 'input', expectedOutput: 'output', weight: 3, isPublic: false }] };
    const copy = copyQuestion(source);
    expect(copy.testCases[0]?.id).toBeUndefined();
    copy.testCases[0]!.input = 'changed';
    expect(source.testCases[0]?.input).toBe('input');
    expect(adminQuestionSchema.safeParse(copy).success).toBe(true);
  });
});
