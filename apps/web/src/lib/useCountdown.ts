import { useEffect, useState } from 'react';

/**
 * Milliseconds remaining until `endsAt`, corrected for client clock skew using the server's clock
 * at fetch time. Ticks once per second.
 */
export function useCountdown(endsAt: string | undefined, serverTime: string | undefined): number | null {
  const [skew] = useState(() => (serverTime ? new Date(serverTime).getTime() - Date.now() : 0));
  const compute = () => (endsAt ? new Date(endsAt).getTime() - (Date.now() + skew) : null);
  const [remaining, setRemaining] = useState<number | null>(compute);

  useEffect(() => {
    setRemaining(compute());
    const id = setInterval(() => setRemaining(compute()), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compute closes over endsAt and skew only
  }, [endsAt, skew]);

  return remaining;
}
