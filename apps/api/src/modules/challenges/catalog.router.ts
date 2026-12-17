import { Router } from 'express';
import { challengeParamsSchema, paginationQuerySchema, type PaginationQuery } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import { validate } from '../../middleware/validate';
import type { CompetitionCatalog } from './catalog';

export function catalogRouter(catalog?: CompetitionCatalog) {
  const router = Router();
  function repository() {
    if (!catalog) throw new AppError('SERVICE_UNAVAILABLE', 'The competition database is unavailable.');
    return catalog;
  }
  router.get('/event', asyncHandler(async (req, res) => sendOk(res, await repository().event(req.auth!.role === 'participant' ? req.auth!.participantId : undefined))));
  router.get('/challenges', validate(paginationQuerySchema, 'query'), asyncHandler(async (req, res) =>
    sendOk(res, await repository().list(req.query as unknown as PaginationQuery))));
  router.get('/challenges/:id', validate(challengeParamsSchema, 'params'), asyncHandler(async (req, res) =>
    sendOk(res, await repository().detail(req.params.id!))));
  return router;
}
