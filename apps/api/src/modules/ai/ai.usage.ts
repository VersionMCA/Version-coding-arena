import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { AIRequest, AIUsage } from '@arena/shared';
import type { CompetitionCatalog } from '../challenges/catalog';
import type { AIContext } from './ai.context';
import { AppError } from '../../lib/errors';
import { RESTRICTION } from './ai.prompts';

export class AIUsageStore {
  constructor(private db: PrismaClient, private catalog: CompetitionCatalog, private globallyEnabled: boolean) {}
  async usage(participantId: string, eventId?: string, available = true): Promise<AIUsage> {
    const id = eventId ?? (await this.catalog.event()).id;
    const event = await this.db.eventSession.findUniqueOrThrow({ where: { id } });
    const used = await this.db.aIRequestLog.count({ where: { participantId, eventId: id, charged: true } });
    const attempt = event.status === 'LIVE' ? await this.catalog.timing.getOrStart(id, participantId) : null;
    const live = !!attempt && attempt.endsAt > await this.catalog.timing.clock();
    const enabled = this.globallyEnabled && event.aiEnabled && !event.proctored && available && live;
    return { used, budget: event.aiBudgetPerParticipant, remaining: Math.max(0, event.aiBudgetPerParticipant - used), enabled,
      ...(!enabled ? { reason: !available ? 'AI service is not connected. Ask an organizer to configure Gemini.' : !live ? 'Your arena time is not active.' : 'AI assistance is disabled for this arena.' } : {}) };
  }
  async conversation(participantId: string, eventId: string, scope: string, mode: string, db: Prisma.TransactionClient = this.db) {
    const key = { eventId, participantId, scope, mode };
    return db.aIConversation.upsert({ where: { eventId_participantId_scope_mode: key }, create: key, update: {} });
  }
  async reserve(participantId: string, request: AIRequest, context: Awaited<ReturnType<AIContext['build']>>, available: boolean, queueLimit: number) {
    const fingerprint = createHash('sha256').update(JSON.stringify({ ...request, requestId: undefined,
      context: [...request.context].sort((a,b) => a.path.localeCompare(b.path)) })).digest('hex');
    return this.db.$transaction(async db => {
      // Same lock order across admission, recovery and claims. PostgreSQL is the authoritative limiter.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(63061501)`;
      const existing = await db.aIRequestLog.findUnique({ where: { participantId_requestId: { participantId, requestId: request.requestId } } });
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw new AppError('CONFLICT', 'This AI request ID was already used for different content.');
        return existing;
      }
      const event = await db.eventSession.findUniqueOrThrow({ where: { id: context.eventId } });
      if (!this.globallyEnabled || !event.aiEnabled || event.proctored) throw new AppError('FORBIDDEN', 'AI assistance is disabled for this arena.');
      await this.catalog.timing.assertActive(event.id, participantId, db);
      if (!available) throw new AppError('SERVICE_UNAVAILABLE', 'AI service is not connected. Ask an organizer to configure Gemini.');
      if (await db.aIRequestLog.count({ where: { participantId, status: { in: ['QUEUED', 'RUNNING'] } } })) throw new AppError('RATE_LIMITED', 'Wait for your active AI request or stop it first.');
      const used = await db.aIRequestLog.count({ where: { participantId, eventId: event.id, charged: true } });
      if (used >= event.aiBudgetPerParticipant) throw new AppError('AI_BUDGET_EXHAUSTED', 'Your AI allowance is used up.');
      if (await db.aIRequestLog.count({ where: { status: { in: ['QUEUED', 'RUNNING'] } } }) >= queueLimit) throw new AppError('RATE_LIMITED', 'The AI queue is full. Try again shortly.');
      const conversation = await this.conversation(participantId, context.eventId, context.scope, request.mode, db);
      const history = await db.aIRequestLog.findMany({ where: { conversationId: conversation.id, conversationRevision: conversation.revision, status: 'COMPLETED' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 8, select: { userText: true, responseText: true } });
      let left = 12000;
      context.input.history = history.reverse().flatMap(row => [{ role: 'user' as const, content: row.userText }, { role: 'assistant' as const, content: row.responseText }])
        .reverse().flatMap(message => { const content = message.content.slice(0, Math.max(0, left)); left -= content.length; return content ? [{ ...message, content }] : []; }).reverse();
      return db.aIRequestLog.create({ data: { participantId, eventId: event.id, challengeId: request.challengeId, requestId: request.requestId, fingerprint,
        promptChars: request.prompt.length, userText: request.prompt, mode: request.mode, conversationId: conversation.id, conversationRevision: conversation.revision,
        contextLabels: context.labels, succeeded: context.refused, status: context.refused ? 'COMPLETED' : 'QUEUED', charged: !context.refused,
        responseText: context.refused ? RESTRICTION : '', payload: context.refused ? Prisma.DbNull : context.input as unknown as Prisma.InputJsonValue,
        ...(context.refused ? { finishedAt: new Date() } : {}) } });
    }, { maxWait: 10000, timeout: 10000 });
  }
}
