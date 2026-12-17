import { createStore } from 'zustand/vanilla';
import { adminQuestionSchema, type AdminEvent, type AdminQuestion, type AdminQuestionInput, type AdminQuestionSummary } from '@arena/shared/admin';
import type { Paginated } from '@arena/shared';
import type { Services } from '../../services/types';
import { copyQuestion, editableQuestion, newQuestion } from './questionDraft';

interface State {
  events: AdminEvent[]; eventId: string; page: number; questions: Paginated<AdminQuestionSummary> | null;
  selected: AdminQuestion | null; draft: AdminQuestionInput | null; dirty: boolean;
  busy: boolean; loading: boolean; error: string | null; notice: string | null;
  showDeleted: boolean;
  initialize(): Promise<void>; list(page?: number): Promise<void>; selectEvent(id: string): Promise<void>;
  open(id: string): Promise<void>; create(): void; copy(): void; discard(): void; change(value: AdminQuestionInput): void;
  save(): Promise<void>; publish(): Promise<void>; dispose(): void;
  deletedList(deleted: boolean): Promise<void>; archive(deleted: boolean): Promise<void>;
}
export function createQuestionStore(admin: Services['admin']) {
  let generation = 0, listGeneration = 0, disposed = false;
  return createStore<State>()((set, get) => {
    const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Question management is unavailable.';
    const current = (token: number) => !disposed && token === generation;
    async function list(page = get().page) {
      const eventId = get().eventId;
      if (!eventId) return;
      const token = generation, requestId = ++listGeneration;
      set({ loading: true, error: null });
      try {
        const questions = await admin.questions(eventId, page, get().showDeleted);
        if (current(token) && requestId === listGeneration && eventId === get().eventId && page === get().page) set({ questions, loading: false });
      } catch (error) { if (current(token) && requestId === listGeneration) set({ loading: false, error: errorMessage(error) }); }
    }
    return {
      events: [], eventId: '', page: 1, questions: null, selected: null, draft: null, dirty: false,
      busy: false, loading: true, error: null, notice: null, showDeleted: false,
      async initialize() {
        disposed = false;
        const token = ++generation;
        set({ loading: true, error: null });
        try {
          const events = await admin.events();
          if (!current(token)) return;
          set({ events, eventId: events[0]?.id ?? '', loading: false });
          await list(1);
        } catch (error) { if (current(token)) set({ loading: false, error: errorMessage(error) }); }
      },
      async list(page = get().page) { set({ page }); await list(page); },
      async selectEvent(eventId) {
        generation++;
        set({ eventId, page: 1, questions: null, selected: null, draft: null, dirty: false, notice: null, error: null, showDeleted: false });
        await list(1);
      },
      async open(id) {
        const token = ++generation;
        set({ busy: true, error: null, notice: null });
        try {
          const selected = await admin.getQuestion(id);
          if (current(token)) set({ selected, draft: editableQuestion(selected), dirty: false, busy: false });
        } catch (error) { if (current(token)) set({ busy: false, error: errorMessage(error) }); }
      },
      create() { generation++; set({ selected: null, draft: newQuestion(get().eventId), dirty: false, busy: false, error: null, notice: null }); },
      copy() {
        const selected = get().selected;
        if (selected) set({ selected: null, draft: copyQuestion(selected), dirty: true, error: null, notice: 'Copy created. Choose a unique slug and save it as a draft.' });
      },
      discard() { set({ draft: get().selected ? editableQuestion(get().selected!) : newQuestion(get().eventId), dirty: false, error: null, notice: null }); },
      change(draft) { set({ draft, dirty: true, error: null, notice: null }); },
      async save() {
        const { draft, selected, busy } = get();
        if (!draft || busy) return;
        const parsed = adminQuestionSchema.safeParse(draft);
        if (!parsed.success) { set({ error: parsed.error.issues.slice(0, 8).map(issue => `${issue.path.join('.')}: ${issue.message}`).join('\n') }); return; }
        const token = ++generation;
        set({ busy: true, error: null });
        try {
          const saved = selected ? await admin.updateQuestion(selected.id, selected.version, parsed.data) : await admin.createQuestion(parsed.data);
          if (!current(token)) return;
          set({ selected: saved, draft: editableQuestion(saved), dirty: false, busy: false, notice: 'Draft saved.' });
          await list();
        } catch (error) { if (current(token)) set({ busy: false, error: errorMessage(error) }); }
      },
      async publish() {
        const { selected, busy, dirty } = get();
        if (!selected || busy || dirty) { set({ error: 'Save your changes before changing publication.' }); return; }
        const token = ++generation;
        set({ busy: true, error: null });
        try {
          const saved = await admin.publishQuestion(selected.id, selected.version, !selected.published);
          if (!current(token)) return;
          set({ selected: saved, draft: editableQuestion(saved), busy: false,
            notice: saved.published ? 'Question published. Participants can open it in this event.' : 'Question unpublished.' });
          await list();
        } catch (error) { if (current(token)) set({ busy: false, error: errorMessage(error) }); }
      },
      async deletedList(showDeleted) {
        generation++;
        set({ showDeleted, page: 1, questions: null, selected: null, draft: null, dirty: false, error: null, notice: null });
        await list(1);
      },
      async archive(deleted) {
        const { selected, busy, dirty } = get();
        if (!selected || busy || dirty) return;
        const token = ++generation;
        set({ busy: true, error: null });
        try {
          const saved = deleted ? await admin.deleteQuestion(selected.id, selected.version) : await admin.restoreQuestion(selected.id, selected.version);
          if (!current(token)) return;
          set({ selected: saved, draft: editableQuestion(saved), busy: false,
            notice: deleted ? 'Question deleted from the arena. Saved work, submissions and scores are preserved.' : 'Question restored as an unpublished draft.' });
          await list();
        } catch (error) { if (current(token)) set({ busy: false, error: errorMessage(error) }); }
      },
      dispose() { disposed = true; generation++; set({ draft: null, selected: null }); },
    };
  });
}
