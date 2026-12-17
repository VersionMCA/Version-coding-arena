import type { ApiResponse, AuthSession, Challenge, ChallengeSummary, EventSession, Participant, ExecutionResponse, Submission, Paginated, LeaderboardEntry, Score, AISettings } from '@arena/shared';
import { EXECUTION_LEASE_MS } from '@arena/shared';
import type { AdminEvent, AdminQuestion, AdminQuestionSummary, AdminParticipantTimers, AdminTimerReset } from '@arena/shared/admin';
import { ServiceError, type AuthService, type Services } from '../../services/types';

import { uuid } from '../../lib/uuid';
import { workspaceStorage } from './workspace';
import { httpAI } from './ai';
import { participantEntrySchema } from '@arena/shared';

const key = 'arena:api-session';
type Ticket = Pick<AuthSession, 'token' | 'expiresAt'>;

function checkDemoAccess(response: Response) {
  if (response.status === 401 && !response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    throw new ServiceError('SERVICE_UNAVAILABLE', 'Your demo link needs email verification. Reload this page, verify the allowed email and try again.');
  }
}

function readTicket(): Ticket | null {
  try {
    const ticket: Ticket | null = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (ticket && typeof ticket.token === 'string' && Date.parse(ticket.expiresAt) > Date.now()) return ticket;
  } catch { /* An invalid or expired ticket requires a new login. */ }
  return null;
}

export function competitionServices(): Services {
  let ticket = readTicket();
  const changes = new EventTarget();
  function save(next: Ticket | null) {
    ticket = next;
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* In restricted browsers the session lasts until this page closes. */ }
    if (!next) changes.dispatchEvent(new Event('signedOut'));
  }

  async function request<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
    const start = ticket;
    const headers = new Headers(init.headers);
    if (authenticated && start) headers.set('Authorization', 'Bearer ' + start.token);
    if (init.body) headers.set('Content-Type', 'application/json');
    let res: Response;
    try {
      const timeout = AbortSignal.timeout(15000);
      const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
      // Email-protected tunnels need their access cookie as well as the application's Bearer token.
      res = await fetch('/api/v1' + path, { ...init, headers, cache: 'no-store', credentials: 'same-origin', signal });
    } catch {
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Cannot reach the competition server. Try again.');
    }
    checkDemoAccess(res);
    if (res.status === 401 && authenticated && start === ticket) save(null);
    if (res.status === 204) return undefined as T;
    const envelope: ApiResponse<T> | null = await res.json().catch(() => null);
    if (envelope?.ok === false) throw new ServiceError(envelope.error.code, envelope.error.message);
    if (!res.ok || !envelope?.ok) throw new ServiceError('SERVICE_UNAVAILABLE', 'The competition server returned an unexpected response. Try again.');
    return envelope.data;
  }

  const auth: AuthService = {
    async enter(displayName, registrationId) {
      const registration = registrationId.trim().toUpperCase();
      const storageKey = 'arena:entry-key:' + registration;
      let entryKey: string;
      try {
        const saved = localStorage.getItem(storageKey);
        entryKey = saved && /^[a-f0-9]{64}$/.test(saved) ? saved : Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(storageKey, entryKey);
      } catch { throw new ServiceError('SERVICE_UNAVAILABLE', 'Enable browser site storage to keep secure access to your saved arena.'); }
      const checked = participantEntrySchema.safeParse({ displayName, registrationId, entryKey });
      if (!checked.success) throw new ServiceError('VALIDATION_ERROR', checked.error.issues[0]?.message ?? 'Check your details.');
      const session = await request<AuthSession>('/auth/enter', { method: 'POST', body: JSON.stringify(checked.data) }, false);
      localStorage.setItem(storageKey, entryKey);
      save({ token: session.token, expiresAt: session.expiresAt }); return session;
    },
    async adminLogin(username, password) {
      const session = await request<AuthSession>('/auth/admin/login', { method: 'POST', body: JSON.stringify({ username, password }) }, false);
      save({ token: session.token, expiresAt: session.expiresAt }); return session;
    },
    async login(registrationId) {
      const session = await request<AuthSession>('/auth/login', { method: 'POST', body: JSON.stringify({ registrationId }) }, false);
      save({ token: session.token, expiresAt: session.expiresAt });
      return session;
    },
    async restore() {
      const start = ticket;
      if (!start) return null;
      try {
        const participant = await request<Participant>('/auth/me');
        return ticket === start ? { ...start, participant } : null;
      } catch (err) {
        if (err instanceof ServiceError && err.code === 'UNAUTHENTICATED') return null;
        throw err;
      }
    },
    async logout() {
      try {
        await request<void>('/auth/logout', { method: 'POST' });
      } catch (err) {
        if (!(err instanceof ServiceError && err.code === 'UNAUTHENTICATED')) throw err;
      }
      save(null);
    },
    onSignedOut(listener) {
      changes.addEventListener('signedOut', listener);
      return () => changes.removeEventListener('signedOut', listener);
    },
  };
  return {
    ai: httpAI(request, async (path, signal) => {
      const start = ticket;
      const response = await fetch('/api/v1' + path, { headers: start ? { Authorization: 'Bearer ' + start.token } : {},
        signal, cache: 'no-store', credentials: 'same-origin' });
      checkDemoAccess(response);
      if (response.status === 401 && start === ticket) save(null);
      return response;
    }),
    auth,
    admin: {
      aiSettings: eventId => request<AISettings>('/admin/events/' + encodeURIComponent(eventId) + '/ai'),
      configureAI: (eventId, settings) => request<AISettings>('/admin/events/' + encodeURIComponent(eventId) + '/ai', { method: 'PUT', body: JSON.stringify(settings) }),
      async events() {
        const rows: AdminEvent[] = [];
        for (let page = 1; ; page++) {
          const result = await request<Paginated<AdminEvent>>('/admin/events?pageSize=100&page=' + page);
          rows.push(...result.items);
          if (page * 100 >= result.pageInfo.total) return rows;
        }
      },
      questions: (eventId, page, deleted = false) => request<Paginated<AdminQuestionSummary>>('/admin/questions?eventId=' + encodeURIComponent(eventId) + '&pageSize=25&page=' + page + '&deleted=' + deleted),
      getQuestion: id => request<AdminQuestion>('/admin/questions/' + encodeURIComponent(id)),
      createQuestion: question => request<AdminQuestion>('/admin/questions', { method: 'POST', body: JSON.stringify(question) }),
      updateQuestion: (id, version, question) => request<AdminQuestion>('/admin/questions/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify({ version, question }) }),
      publishQuestion: (id, version, published) => request<AdminQuestion>('/admin/questions/' + encodeURIComponent(id) + '/publication', { method: 'PUT', body: JSON.stringify({ version, published }) }),
      deleteQuestion: (id, version) => request<AdminQuestion>('/admin/questions/' + encodeURIComponent(id), { method: 'DELETE', body: JSON.stringify({ version }) }),
      restoreQuestion: (id, version) => request<AdminQuestion>('/admin/questions/' + encodeURIComponent(id) + '/restoration', { method: 'PUT', body: JSON.stringify({ version }) }),
      participantTimers: (eventId, page) => request<AdminParticipantTimers>('/admin/events/' + encodeURIComponent(eventId) + '/participants?pageSize=50&page=' + page),
      resetTimer: (eventId, participantId) => request<AdminTimerReset>('/admin/events/' + encodeURIComponent(eventId) +
        (participantId ? '/participants/' + encodeURIComponent(participantId) + '/timer/reset' : '/timers/reset-all'),
      { method: 'POST', body: JSON.stringify({ confirm: true }) }),
    },
    workspaceStorage(participantId, eventId, challengeId) {
      const session = ticket;
      return workspaceStorage(participantId, eventId, challengeId, (path, init) => {
        if (!session || session !== ticket) throw new ServiceError('UNAUTHENTICATED', 'Sign in again to save your workspace.');
        return request(path, init);
      });
    },
    execution: {
      async run(input) {
        const session = ticket;
        const { executionId } = await request<{ executionId: string }>('/executions', {
          method: 'POST', body: JSON.stringify(input),
        });
        const started = Date.now();
        while (Date.now() - started < EXECUTION_LEASE_MS) {
          if (!session || session !== ticket) throw new ServiceError('UNAUTHENTICATED', 'Sign in again to view the run.');
          const result = await request<ExecutionResponse>('/executions/' + encodeURIComponent(executionId));
          if ('source' in result) return result;
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
        throw new ServiceError('SERVICE_UNAVAILABLE', 'The run did not finish in time. Try again.');
      },
    },
    submissions: {
      submit: input => request<Submission>('/submissions', { method: 'POST', body: JSON.stringify({ ...input, requestId: input.requestId ?? uuid() }) }),
      async list() {
        const rows: Submission[] = [];
        for (let page = 1; ; page++) {
          const next = await request<Paginated<Submission>>('/submissions?pageSize=100&page=' + page);
          rows.push(...next.items);
          if (page * next.pageInfo.pageSize >= next.pageInfo.total) return rows;
        }
      },
      get: id => request<Submission>('/submissions/' + encodeURIComponent(id)),
    },
    leaderboard: {
      list: (page, pageSize) => request<Paginated<LeaderboardEntry>>('/leaderboard?page=' + page + '&pageSize=' + pageSize),
      myScore: () => request<Score>('/scores/me'),
    },
    event: { getSession: () => request<EventSession>('/event') },
    challenges: {
      async list() {
        const rows: ChallengeSummary[] = [];
        for (let page = 1; ; page++) {
          const next = await request<ChallengeSummary[]>('/challenges?pageSize=100&page=' + page);
          rows.push(...next);
          if (next.length < 100) return rows;
        }
      },
      get: id => request<Challenge>('/challenges/' + encodeURIComponent(id)),
    },
  };
}
