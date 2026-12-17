import { Router } from 'express';
import { paginationQuerySchema, type PaginationQuery } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import { validate } from '../../middleware/validate';
import type { Scoreboard } from './scoreboard';

export function scoreboardRouter(service?: Scoreboard) {
  const router = Router();
  function available() {
    if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'The scores database is unavailable.');
    return service;
  }
  router.get('/scores/me', asyncHandler(async (req, res) => sendOk(res, await available().mine(req.auth!.participantId))));
  router.get('/leaderboard', validate(paginationQuerySchema, 'query'), asyncHandler(async (req, res) =>
    sendOk(res, await available().list(req.query as unknown as PaginationQuery))));
  return router;
}
