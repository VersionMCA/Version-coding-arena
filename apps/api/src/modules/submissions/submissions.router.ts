import { Router } from 'express';
import { officialSubmitSchema, paginationQuerySchema, submissionParamsSchema, type PaginationQuery } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import { validate } from '../../middleware/validate';
import type { SubmissionsService } from './submissions.contract';

export function submissionsRouter(service?: SubmissionsService) {
  const router = Router();
  function available() {
    if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'The submissions database is unavailable.');
    return service;
  }
  router.post('/', validate(officialSubmitSchema), asyncHandler(async (req, res) =>
    sendOk(res, await available().submit(req.auth!.participantId, req.body), 202)));
  router.get('/', validate(paginationQuerySchema, 'query'), asyncHandler(async (req, res) =>
    sendOk(res, await available().list(req.auth!.participantId, req.query as unknown as PaginationQuery))));
  router.get('/:id', validate(submissionParamsSchema, 'params'), asyncHandler(async (req, res) =>
    sendOk(res, await available().get(req.auth!.participantId, req.params.id!))));
  return router;
}
