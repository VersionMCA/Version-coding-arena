import type { EventSession } from '@arena/shared';
import type { EventService } from '../../services/types';

const START_KEY = 'arena:mock:eventStart';
const DURATION_MS = 3 * 3_600_000;
export const MOCK_AI_BUDGET = 30;

/** The mock event started 20 minutes before this browser first opened it, then stays fixed across reloads. */
export class MockEventService implements EventService {
  async getSession(): Promise<EventSession> {
    let start = Date.now() - 20 * 60_000;
    try {
      const stored = window.localStorage.getItem(START_KEY);
      if (stored) start = Number(stored);
      else window.localStorage.setItem(START_KEY, String(start));
    } catch {
      /* fall back to the computed start */
    }
    const now = Date.now();
    const end = start + DURATION_MS;
    return {
      id: 'evt-mock',
      name: 'Version Coding Arena (mock event)',
      status: now >= end ? 'ended' : 'live',
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      serverTime: new Date(now).toISOString(),
      aiBudgetPerParticipant: MOCK_AI_BUDGET,
    };
  }
}
