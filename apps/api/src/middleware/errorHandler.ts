import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiFailure } from '@arena/shared';
import { AppError } from '../lib/errors';
import type { Logger } from '../lib/logger';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError('NOT_FOUND', `No route for ${req.method} ${req.path}.`));
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  // The 4-argument signature is how Express recognises error middleware, so `_next` must stay.
  return (err, req, res, _next) => {
    let appError: AppError;
    if (err instanceof AppError) {
      appError = err;
    } else if (isHttpError(err, 413)) {
      appError = new AppError('VALIDATION_ERROR', 'The request body is too large.');
    } else if (isHttpError(err, 400)) {
      appError = new AppError('VALIDATION_ERROR', 'The request body is not valid JSON.');
    } else {
      // Unexpected: log the real error, return a generic message (no stack, no internals).
      logger.error({ err, requestId: req.requestId, path: req.path }, 'unhandled error');
      appError = new AppError('INTERNAL_ERROR', 'Something went wrong on our side. Try again.');
    }
    if (appError.status >= 500 && appError.code !== 'INTERNAL_ERROR') {
      logger.warn({ code: appError.code, requestId: req.requestId }, appError.message);
    }
    const body: ApiFailure = {
      ok: false,
      error: { code: appError.code, message: appError.message, details: appError.details, requestId: req.requestId },
    };
    res.status(appError.status).json(body);
  };
}

function isHttpError(err: unknown, status: number): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === status;
}
