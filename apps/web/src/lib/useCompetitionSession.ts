import { useCallback, useEffect, useRef, useState } from 'react';
import type { EventSession } from '@arena/shared';
import { useServices } from '../services/ServicesContext';

/** Keep admin timer resets visible without remounting Monaco or clearing an offline workspace. */
export function useCompetitionSession() {
  const { event } = useServices();
  const [state, setState] = useState<{ data: EventSession | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  const refreshRef = useRef<() => void>(() => {});
  useEffect(() => {
    let cancelled = false, busy = false;
    const refresh = async () => {
      if (busy || cancelled) return;
      busy = true;
      try {
        const data = await event.getSession();
        if (!cancelled) setState({ data, loading: false, error: null });
      } catch (error) {
        if (!cancelled) setState(previous => ({ ...previous, loading: false,
          error: error instanceof Error ? error.message : 'The arena timer could not be refreshed.' }));
      } finally { busy = false; }
    };
    refreshRef.current = () => void refresh();
    void refresh();
    const interval = window.setInterval(() => void refresh(), 10000);
    const reconnect = () => void refresh();
    window.addEventListener('online', reconnect); window.addEventListener('focus', reconnect);
    return () => { cancelled = true; clearInterval(interval); window.removeEventListener('online', reconnect); window.removeEventListener('focus', reconnect); };
  }, [event]);
  const reload = useCallback(() => refreshRef.current(), []);
  return { ...state, reload };
}
