import type { RequestHandler } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { AppError } from '../lib/errors';

type Source = 'body' | 'query' | 'params';

/** Parses `req[source]` with a zod schema and replaces it with the parsed (stripped, coerced) value. */
export function validate<S extends ZodTypeAny>(schema: S, source: Source = 'body'): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(
        new AppError(
          'VALIDATION_ERROR',
          'The request is not valid.',
          result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        ),
      );
    }
    (req as unknown as Record<Source, z.infer<S>>)[source] = result.data;
    next();
  };
}
