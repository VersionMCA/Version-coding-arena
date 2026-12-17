import { Router } from 'express';
import { aiRequestSchema, aiConversationQuerySchema, aiSettingsSchema, challengeParamsSchema, type AIConversationQuery } from '@arena/shared';
import { adminEventParamsSchema } from '@arena/shared/admin';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rateLimit';
import { requireRole } from '../../middleware/auth';
import { AppError } from '../../lib/errors';
import { asyncHandler, sendOk } from '../../lib/http';
import type { AIService } from './ai.service';

export function aiRouter(service?: AIService) {
  const router = Router();
  router.use(requireRole('participant'));
  const available = () => { if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'AI service is not connected. Ask an organizer to configure Gemini.'); return service; };
  router.get('/usage', asyncHandler(async (req, res) => sendOk(res, await available().usage(req.auth!.participantId))));
  router.get('/conversation', validate(aiConversationQuerySchema, 'query'), asyncHandler(async (req, res) => sendOk(res,
    await available().conversation(req.auth!.participantId, req.query as unknown as AIConversationQuery))));
  router.post('/conversation/clear', validate(aiConversationQuerySchema), asyncHandler(async (req, res) => sendOk(res, await available().clear(req.auth!.participantId, req.body))));
  router.post('/requests', rateLimit({ windowMs: 60000, max: 10, key: req => req.auth!.participantId }), validate(aiRequestSchema),
    asyncHandler(async (req, res) => sendOk(res, await available().ask(req.auth!.participantId, req.body), 202)));
  router.get('/requests/:id', validate(challengeParamsSchema, 'params'), asyncHandler(async (req, res) => sendOk(res, await available().get(req.auth!.participantId, req.params.id!))));
  router.post('/requests/:id/cancel', validate(challengeParamsSchema, 'params'), asyncHandler(async (req, res) => sendOk(res, await available().cancel(req.auth!.participantId, req.params.id!))));
  router.get('/requests/:id/events', validate(challengeParamsSchema, 'params'), asyncHandler(async (req, res) => {
    const ai = available(), id = req.params.id!, participantId = req.auth!.participantId;
    await ai.get(participantId, id);
    let closed = false, busy = false, pending = false;
    const update = async () => {
      if (closed) return;
      if (busy) { pending = true; return; } busy = true;
      try {
        const job = await ai.get(participantId, id);
        if (closed) return;
        res.write(`data: ${JSON.stringify(job)}\n\n`);
        if (!['QUEUED', 'RUNNING'].includes(job.status)) res.end();
      } catch { res.end(); }
      finally { busy = false; if (pending) { pending = false; void update(); } }
    };
    const unsubscribe = ai.subscribe(id, () => void update());
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    res.flushHeaders();
    // Heartbeats also detect recovery performed by another process after a restart.
    const heartbeat = setInterval(() => void update(), 10000);
    const timeout = setTimeout(() => res.end(), 150000);
    res.once('close', () => { closed = true; unsubscribe(); clearInterval(heartbeat); clearTimeout(timeout); });
    await update();
  }));
  return router;
}
export function adminAIRouter(service?: AIService) {
  const router = Router();
  const available = () => { if (!service) throw new AppError('SERVICE_UNAVAILABLE', 'AI settings are unavailable.'); return service; };
  router.get('/events/:eventId/ai', validate(adminEventParamsSchema, 'params'), asyncHandler(async (req,res) => sendOk(res, await available().settings(req.params.eventId!))));
  router.put('/events/:eventId/ai', validate(adminEventParamsSchema, 'params'), validate(aiSettingsSchema), asyncHandler(async (req,res) => sendOk(res, await available().configure(req.params.eventId!, req.body))));
  return router;
}
