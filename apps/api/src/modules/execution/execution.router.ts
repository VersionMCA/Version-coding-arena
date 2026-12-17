import { Router } from 'express';
import { executionParamsSchema, sampleExecutionSchema } from '@arena/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import { validate } from '../../middleware/validate';
import type { ExecutionService } from './execution.contract';

export function executionRouter(service?: ExecutionService) {
  const router = Router();
  function available() {
    if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'Sample execution is unavailable. The sandbox worker is offline.');
    return service;
  }
  router.post('/', validate(sampleExecutionSchema), asyncHandler(async (req, res) => {
    sendOk(res, await available().enqueue(req.auth!.participantId, req.body), 202);
  }));
  router.get('/:id', validate(executionParamsSchema, 'params'), asyncHandler(async (req, res) =>
    sendOk(res, await available().getResult(req.auth!.participantId, req.params.id!))));
  return router;
}
