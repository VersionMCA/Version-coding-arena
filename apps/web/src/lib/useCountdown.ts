import { useEffect, useState } from 'react';

/**
 * Milliseconds remaining until `endsAt`, corrected for client clock skew using the server's clock
 * at fetch time. Ticks once per second.
 */
export function useCountdown(endsAt: string | undefined, serverTime: string | undefined): number | null {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const skew = serverTime ? Date.parse(serverTime) - Date.now() : 0;
    const compute = () => endsAt ? Date.parse(endsAt) - (Date.now() + skew) : null;
    setRemaining(compute());
    const id = setInterval(() => setRemaining(compute()), 1000);
    return () => clearInterval(id);
  }, [endsAt, serverTime]);

  return remaining;
}
