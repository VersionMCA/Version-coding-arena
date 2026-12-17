import { Router } from 'express';
import { challengeParamsSchema, saveWorkspaceSchema } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import { validate } from '../../middleware/validate';
import type { WorkspaceService } from './workspace.contract';

export function workspaceRouter(service?: WorkspaceService) {
  const router = Router();
  function repository() {
    if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'The workspace database is unavailable.');
    return service;
  }
  router.route('/:id')
    .all(validate(challengeParamsSchema, 'params'))
    .get(asyncHandler(async (req, res) => sendOk(res, await repository().load(req.auth!.participantId, req.params.id!))))
    .put(validate(saveWorkspaceSchema), asyncHandler(async (req, res) =>
      sendOk(res, await repository().save(req.auth!.participantId, req.params.id!, req.body))));
  return router;
}
