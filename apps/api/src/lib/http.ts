import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ApiSuccess } from '@arena/shared';

/** Express 4 does not catch rejected promises; this forwards them to the error middleware. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function sendOk<T>(res: Response, data: T, status = 200): void {
  const body: ApiSuccess<T> = { ok: true, data };
  res.status(status).json(body);
}
