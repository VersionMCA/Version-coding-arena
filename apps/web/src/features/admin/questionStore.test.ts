import { describe, expect, it, vi } from 'vitest';
import type { AdminQuestion } from '@arena/shared/admin';
import type { Services } from '../../services/types';
import { newQuestion } from './questionDraft';
import { createQuestionStore } from './questionStore';

const question: AdminQuestion = { ...newQuestion('e'), id: 'q', title: 'Sum', slug: 'sum', version: 1,
  published: false, locked: false, testCases: [{ id: 't', name: 'Case', input: 'x', expectedOutput: 'x', isPublic: false, weight: 1 }] };
function service(): Services['admin'] {
  return { events: vi.fn().mockResolvedValue([{ id: 'e', name: 'Event', status: 'live', startsAt: '', endsAt: '' }]),
    questions: vi.fn().mockResolvedValue({ items: [], pageInfo: { page: 1, pageSize: 25, total: 0 } }),
    getQuestion: vi.fn().mockResolvedValue(question), createQuestion: vi.fn().mockResolvedValue(question),
    updateQuestion: vi.fn().mockResolvedValue({ ...question, version: 2 }),
    publishQuestion: vi.fn().mockResolvedValue({ ...question, version: 2, published: true }),
    deleteQuestion: vi.fn().mockResolvedValue({ ...question, deleted: true }), restoreQuestion: vi.fn().mockResolvedValue(question),
    participantTimers: vi.fn(), resetTimer: vi.fn(), aiSettings: vi.fn(), configureAI: vi.fn() };
}
describe('question authoring state', () => {
  it('keeps an invalid draft in the form and does not send it to the server', async () => {
    const admin = service(), store = createQuestionStore(admin);
    await store.getState().initialize(); store.getState().create();
    const draft = { ...store.getState().draft!, description: 'Unsaved question text' };
    store.getState().change(draft);
    await store.getState().save();
    expect(store.getState().error).toBeTruthy();
    expect(store.getState().draft?.description).toBe('Unsaved question text');
    expect(admin.createQuestion).not.toHaveBeenCalled();
    store.getState().dispose();
  });
  it('saves against the current version and creates independent copies of locked questions', async () => {
    const admin = service(), store = createQuestionStore(admin);
    await store.getState().initialize(); await store.getState().open('q');
    store.getState().change({ ...store.getState().draft!, title: 'Updated' });
    await store.getState().save();
    expect(admin.updateQuestion).toHaveBeenCalledWith('q', 1, expect.objectContaining({ title: 'Updated' }));
    expect(store.getState().dirty).toBe(false);
    await store.getState().publish();
    expect(admin.publishQuestion).toHaveBeenCalledWith('q', 2, true);
    store.getState().copy();
    expect(store.getState().selected).toBeNull();
    expect(store.getState().draft?.testCases[0]?.id).toBeUndefined();
    store.getState().dispose();
  });
});
