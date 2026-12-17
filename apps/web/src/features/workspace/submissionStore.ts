import { createStore } from 'zustand/vanilla';
import type { Submission } from '@arena/shared';
import { ServiceError, type SubmissionService } from '../../services/types';
import { submitSolution } from './submit';

export interface SubmissionStore {
  submission: Submission | null;
  submitting: boolean;
  loading: boolean;
  error: string | null;
  load(): Promise<void>;
  submit(): Promise<void>;
  refresh(): Promise<void>;
  clearError(): void;
  dispose(): void;
}

export function isJudging(submission: Submission | null) {
  return submission?.status === 'queued' || submission?.status === 'judging';
}

interface Deps {
  submissions: SubmissionService;
  participantId: string;
  eventId: string;
  challengeId: string;
  collectFiles(): Array<{ path: string; content: string }>;
}

export function createSubmissionStore(deps: Deps) {
  const key = 'arena:submission:' + JSON.stringify([deps.participantId, deps.eventId, deps.challengeId]);
  let generation = 0, disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clearTimer = () => { clearTimeout(timer); timer = undefined; };
  const current = (token: number) => !disposed && token === generation;
  function readHandle(): { id: string; submittedAt: string } | null {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (saved && typeof saved === 'object' && 'id' in saved && typeof saved.id === 'string' &&
          'submittedAt' in saved && typeof saved.submittedAt === 'string' && Number.isFinite(Date.parse(saved.submittedAt))) {
        return { id: saved.id, submittedAt: saved.submittedAt };
      }
    } catch { /* Server history also works when browser storage is unavailable or invalid. */ }
    return null;
  }
  function remember(row: Submission | null) {
    try {
      if (!row) { localStorage.removeItem(key); return; }
      const previous = readHandle();
      if (previous && Date.parse(previous.submittedAt) > Date.parse(row.submittedAt)) return;
      localStorage.setItem(key, JSON.stringify({ id: row.id, submittedAt: row.submittedAt }));
    } catch { /* The server history also recovers a submission when local storage is unavailable. */ }
  }
  return createStore<SubmissionStore>()((set, get) => {
    function apply(row: Submission, token: number) {
      if (!current(token)) return;
      if (row.participantId !== deps.participantId || row.challengeId !== deps.challengeId) {
        throw new ServiceError('NOT_FOUND', 'Submission not found in this workspace.');
      }
      remember(row);
      set({ submission: row, loading: false, error: null });
      if (isJudging(row)) timer = setTimeout(() => void poll(row.id, token), 1500);
    }
    async function poll(id: string, token: number) {
      if (!current(token)) return;
      try { apply(await deps.submissions.get(id), token); }
      catch (error) {
        if (!current(token)) return;
        if (error instanceof ServiceError && error.code === 'NOT_FOUND') {
          remember(null);
          set({ submission: null, loading: false, error: error.message });
          return;
        }
        set({ loading: false, error: error instanceof Error ? error.message : 'Could not refresh judging status.' });
        if (isJudging(get().submission)) timer = setTimeout(() => void poll(id, token), 3000);
      }
    }
    return {
      submission: null, submitting: false, loading: true, error: null,
      async load() {
        if (get().submitting) return;
        disposed = false;
        clearTimer();
        const token = ++generation;
        set({ loading: true, error: null });
        try {
          const id = readHandle()?.id;
          let row: Submission | undefined;
          if (id) {
            try { row = await deps.submissions.get(id); }
            catch (error) {
              if (!(error instanceof ServiceError && error.code === 'NOT_FOUND')) throw error;
              if (current(token)) remember(null);
            }
          }
          if (!row) {
            const history = await deps.submissions.list();
            if (!current(token)) return;
            const latest = history.filter(item => item.challengeId === deps.challengeId)
              .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))[0];
            if (latest) row = await deps.submissions.get(latest.id);
          }
          if (!current(token)) return;
          if (row) apply(row, token);
          else set({ loading: false, submission: null });
        } catch (error) {
          if (current(token)) {
            if (error instanceof ServiceError && error.code === 'NOT_FOUND') remember(null);
            set({ loading: false, error: error instanceof Error ? error.message : 'Could not restore submission results.' });
          }
        }
      },
      async submit() {
        if (get().submitting || get().loading || isJudging(get().submission)) return;
        clearTimer();
        const token = ++generation;
        set({ submitting: true, error: null });
        try {
          const outcome = await submitSolution(deps.submissions, deps.challengeId, deps.collectFiles());
          // Persist an accepted handle even if the participant switched challenges before the response arrived.
          if (outcome.ok) remember(outcome.submission);
          if (!current(token)) return;
          set({ submitting: false });
          if (outcome.ok) {
            apply(outcome.submission, token);
            // A fast or replayed terminal receipt can omit detailed test rows.
            if (!isJudging(outcome.submission)) await poll(outcome.submissionId, token);
          }
          else set({ error: outcome.message });
        } catch (error) {
          if (current(token)) set({ submitting: false, error: error instanceof Error ? error.message : 'The submission could not be sent.' });
        }
      },
      async refresh() {
        if (get().submitting) return;
        const row = get().submission;
        if (!row) return get().load();
        clearTimer();
        const token = ++generation;
        await poll(row.id, token);
      },
      clearError() { set({ error: null }); },
      dispose() { disposed = true; generation++; clearTimer(); },
    };
  });
}
