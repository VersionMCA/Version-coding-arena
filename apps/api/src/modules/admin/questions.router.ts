import { Router } from 'express';
import { challengeParamsSchema, paginationQuerySchema, type PaginationQuery } from '@arena/shared';
import { adminQuestionSchema, adminQuestionUpdateSchema, adminPublishSchema, adminQuestionListSchema, adminVersionSchema,
  adminEventParamsSchema, adminParticipantParamsSchema, adminResetTimerSchema, adminTimerListSchema, type AdminQuestionListQuery } from '@arena/shared/admin';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import { validate } from '../../middleware/validate';
import type { AdminQuestions } from './questions';
import type { ParticipantTiming } from '../challenges/participantTiming';

export function adminQuestionsRouter(service?: AdminQuestions, timing?: ParticipantTiming) {
  const router = Router();
  function available() { if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'The questions database is unavailable.'); return service; }
  function timers() { if (!timing) throw new AppError('SERVICE_UNAVAILABLE', 'Participant timers are unavailable.'); return timing; }
  router.get('/', (_req, res) => sendOk(res, { questions: !!service }));
  router.get('/events', validate(paginationQuerySchema, 'query'), asyncHandler(async (req, res) =>
    sendOk(res, await available().events(req.query as unknown as PaginationQuery))));
  router.get('/events/:eventId/participants', validate(adminEventParamsSchema, 'params'), validate(adminTimerListSchema, 'query'),
    asyncHandler(async (req, res) => sendOk(res, await timers().list(req.params.eventId!, req.query as unknown as PaginationQuery))));
  router.post('/events/:eventId/participants/:participantId/timer/reset', validate(adminParticipantParamsSchema, 'params'), validate(adminResetTimerSchema),
    asyncHandler(async (req, res) => sendOk(res, await timers().reset(req.params.eventId!, req.params.participantId!))));
  router.post('/events/:eventId/timers/reset-all', validate(adminEventParamsSchema, 'params'), validate(adminResetTimerSchema),
    asyncHandler(async (req, res) => sendOk(res, await timers().reset(req.params.eventId!))));
  router.get('/questions', validate(adminQuestionListSchema, 'query'), asyncHandler(async (req, res) =>
    sendOk(res, await available().list(req.query as unknown as AdminQuestionListQuery))));
  router.get('/questions/:id', validate(challengeParamsSchema, 'params'), asyncHandler(async (req, res) => sendOk(res, await available().get(req.params.id!))));
  router.post('/questions', validate(adminQuestionSchema), asyncHandler(async (req, res) => sendOk(res, await available().create(req.body), 201)));
  router.put('/questions/:id', validate(challengeParamsSchema, 'params'), validate(adminQuestionUpdateSchema), asyncHandler(async (req, res) =>
    sendOk(res, await available().update(req.params.id!, req.body.version, req.body.question))));
  router.put('/questions/:id/publication', validate(challengeParamsSchema, 'params'), validate(adminPublishSchema), asyncHandler(async (req, res) =>
    sendOk(res, await available().publish(req.params.id!, req.body.version, req.body.published))));
  router.delete('/questions/:id', validate(challengeParamsSchema, 'params'), validate(adminVersionSchema), asyncHandler(async (req, res) =>
    sendOk(res, await available().archive(req.params.id!, req.body.version, true))));
  router.put('/questions/:id/restoration', validate(challengeParamsSchema, 'params'), validate(adminVersionSchema), asyncHandler(async (req, res) =>
    sendOk(res, await available().archive(req.params.id!, req.body.version, false))));
  return router;
}
