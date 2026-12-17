import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors';

interface Options {
  windowMs: number;
  max: number;
  /** Bucket key; defaults to the client IP. Authenticated routes should key by participant. */
  key?: (req: Parameters<RequestHandler>[0]) => string;
  now?: () => number;
  failuresOnly?: boolean;
}

/**
 * Fixed-window limiter held in process memory. Adequate for a single API instance; with several
 * instances replace the Map with Redis INCR+EXPIRE behind the same signature.
 */
export function rateLimit({ windowMs, max, key, failuresOnly, now = Date.now }: Options): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const t = now();
    const k = key ? key(req) : (req.ip ?? 'unknown');
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(k, entry);
      // Opportunistic cleanup keeps the map bounded.
      if (hits.size > 5000) for (const [hk, v] of hits) if (v.resetAt <= t) hits.delete(hk);
    }
    if (entry.count >= max) {
      res.setHeader('retry-after', String(Math.ceil((entry.resetAt - t) / 1000)));
      return next(new AppError('RATE_LIMITED', 'Too many requests. Wait a moment and try again.'));
    }
    if (failuresOnly) {
      const bucket = entry;
      res.once('finish', () => { if (res.statusCode >= 400 && res.statusCode < 500) bucket.count++; });
    } else entry.count++;
    next();
  };
}
