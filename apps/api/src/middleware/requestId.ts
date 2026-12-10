import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the supported way to augment Express's Request
  namespace Express {
    interface Request {
      requestId: string;
      auth?: { participantId: string; role: 'participant' | 'admin' };
    }
  }
}

export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.header('x-request-id');
  // Accept a caller-supplied id only if it is short and benign; otherwise mint one.
  req.requestId = incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', req.requestId);
  next();
};
