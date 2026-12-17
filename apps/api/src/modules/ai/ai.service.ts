import { EventEmitter } from 'node:events';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AIConversation, AIConversationQuery, AIJob, AIMessage, AIRequest, AISettings } from '@arena/shared';
import type { CompetitionCatalog } from '../challenges/catalog';
import type { ExecutionService } from '../execution/execution.contract';
import type { Env } from '../../config/env';
import type { Logger } from '../../lib/logger';
import { AppError } from '../../lib/errors';
import { ProviderFailure, type AIProvider, type MentorInput } from './ai.contract';
import { AIContext } from './ai.context';
import { AIUsageStore } from './ai.usage';
import { safeAnswer } from './ai.prompts';
import { approvedSource } from './tools/documentation-search';

const statusSchema = z.enum(['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED']);
const referencesSchema = z.array(z.object({ title: z.string(), url: z.string().refine(approvedSource) }));
type Config = Pick<Env, 'AI_ENABLED' | 'AI_CONCURRENCY' | 'AI_QUEUE_LIMIT' | 'AI_TIMEOUT_MS'>;
const publicFields = { id: true, participantId: true, eventId: true, status: true, responseText: true, failureMessage: true, contextLabels: true, references: true } as const;
export class AIService {
  private contexts: AIContext;
  private accounting: AIUsageStore;
  private events = new EventEmitter();
  private active = new Map<string, AbortController>();
  private workers = new Set<Promise<void>>();
  private interval?: NodeJS.Timeout;
  private pumping = false;
  private stopped = false;
  constructor(private db: PrismaClient, private catalog: CompetitionCatalog, private provider: AIProvider | undefined,
    private config: Config, executions?: ExecutionService, private logger?: Logger) {
    this.contexts = new AIContext(catalog, executions);
    this.accounting = new AIUsageStore(db, catalog, config.AI_ENABLED);
  }
  start() {
    this.interval = setInterval(() => this.kick(), 1000);
    this.interval.unref(); this.kick();
  }
  private kick() {
    void this.pump().catch(() => this.logger?.warn({ component: 'ai' }, 'AI queue temporarily unavailable'));
  }
  usage(participantId: string) { return this.accounting.usage(participantId, undefined, !!this.provider); }
  async ask(participantId: string, request: AIRequest): Promise<AIJob> {
    const context = await this.contexts.build(participantId, request);
    const row = await this.accounting.reserve(participantId, request, context, !!this.provider, this.config.AI_QUEUE_LIMIT);
    this.kick();
    return this.get(participantId, row.id);
  }
  async get(participantId: string, id: string): Promise<AIJob> {
    const row = await this.db.aIRequestLog.findFirst({ where: { id, participantId }, select: publicFields });
    if (!row) throw new AppError('NOT_FOUND', 'AI request not found.');
    return { id: row.id, status: statusSchema.parse(row.status), message: row.responseText,
      ...(row.failureMessage ? { error: row.failureMessage } : {}), context: row.contextLabels,
      references: referencesSchema.parse(row.references), usage: await this.accounting.usage(participantId, row.eventId ?? undefined, !!this.provider) };
  }
  subscribe(id: string, listener: () => void) {
    if (this.events.listenerCount(id) >= 3) throw new AppError('RATE_LIMITED', 'Too many open AI streams. Close an extra tab.');
    this.events.on(id, listener); return () => { this.events.off(id, listener); };
  }
  async conversation(participantId: string, query: AIConversationQuery): Promise<AIConversation> {
    const context = await this.contexts.scope(query.challengeId, query.mode);
    const conversation = await this.accounting.conversation(participantId, context.event.id, context.scope, query.mode);
    const rows = await this.db.aIRequestLog.findMany({ where: { participantId, conversationId: conversation.id, conversationRevision: conversation.revision },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20,
      select: { id: true, userText: true, responseText: true, failureMessage: true, createdAt: true, status: true, contextLabels: true, references: true } });
    const messages: AIMessage[] = [];
    for (const row of rows.reverse()) {
      messages.push({ id: row.id + ':user', role: 'user', content: row.userText, createdAt: row.createdAt.toISOString() });
      if (!['QUEUED', 'RUNNING'].includes(row.status)) messages.push({ id: row.id, role: 'assistant', content: row.responseText,
        createdAt: row.createdAt.toISOString(), ...(row.failureMessage ? { error: row.failureMessage } : {}), context: row.contextLabels, references: referencesSchema.parse(row.references) });
    }
    const active = rows.find(row => ['QUEUED', 'RUNNING'].includes(row.status));
    return { messages, ...(active ? { activeRequestId: active.id } : {}), usage: await this.usage(participantId) };
  }
  async clear(participantId: string, query: AIConversationQuery) {
    const context = await this.contexts.scope(query.challengeId, query.mode);
    await this.db.$transaction(async db => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(63061501)`;
      const conversation = await this.accounting.conversation(participantId, context.event.id, context.scope, query.mode, db);
      const jobs = await db.aIRequestLog.findMany({ where: { conversationId: conversation.id, participantId, status: { in: ['QUEUED', 'RUNNING'] } }, select: { id: true } });
      await db.aIRequestLog.updateMany({ where: { id: { in: jobs.map(job => job.id) } }, data: { status: 'CANCELLED', charged: false, succeeded: false,
        finishedAt: new Date(), failureMessage: 'Chat cleared. This request was refunded.', payload: Prisma.DbNull } });
      await db.aIConversation.update({ where: { id: conversation.id }, data: { revision: { increment: 1 } } });
      for (const job of jobs) { this.active.get(job.id)?.abort(); this.events.emit(job.id); }
    });
    return this.conversation(participantId, query);
  }
  async cancel(participantId: string, id: string) {
    await this.get(participantId, id);
    await this.db.aIRequestLog.updateMany({ where: { id, participantId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'CANCELLED', charged: false, succeeded: false, finishedAt: new Date(), payload: Prisma.DbNull,
        failureMessage: 'Generation stopped. This request was refunded.' } });
    this.active.get(id)?.abort(); this.events.emit(id);
    return this.get(participantId, id);
  }
  async settings(eventId: string): Promise<AISettings> {
    const event = await this.db.eventSession.findUnique({ where: { id: eventId }, select: { aiEnabled: true, proctored: true, aiBudgetPerParticipant: true } });
    if (!event) throw new AppError('NOT_FOUND', 'Event not found.');
    return { enabled: event.aiEnabled, budget: event.aiBudgetPerParticipant, proctored: event.proctored, globallyEnabled: this.config.AI_ENABLED };
  }
  async configure(eventId: string, value: Omit<AISettings, 'globallyEnabled'>) {
    await this.settings(eventId);
    await this.db.eventSession.update({ where: { id: eventId }, data: { aiEnabled: value.enabled, proctored: value.proctored, aiBudgetPerParticipant: value.budget } });
    if (!value.enabled || value.proctored) {
      const jobs = await this.db.aIRequestLog.findMany({ where: { eventId, status: { in: ['QUEUED', 'RUNNING'] } }, select: { id: true } });
      await this.db.aIRequestLog.updateMany({ where: { id: { in: jobs.map(job => job.id) }, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'CANCELLED', charged: false, succeeded: false, finishedAt: new Date(), payload: Prisma.DbNull, failureMessage: 'AI was disabled by an organizer. Credit refunded.' } });
      for (const job of jobs) { this.active.get(job.id)?.abort(); this.events.emit(job.id); }
    }
    return this.settings(eventId);
  }
  private async pump() {
    if (this.pumping || this.stopped || !this.provider) return;
    this.pumping = true;
    try {
      while (!this.stopped && this.active.size < this.config.AI_CONCURRENCY) {
        const job = await this.db.$transaction(async db => {
          await db.$executeRaw`SELECT pg_advisory_xact_lock(63061501)`;
          await db.aIRequestLog.updateMany({ where: { status: 'RUNNING', startedAt: { lt: new Date(Date.now() - this.config.AI_TIMEOUT_MS - 15000) } },
            data: { status: 'FAILED', charged: false, succeeded: false, payload: Prisma.DbNull, finishedAt: new Date(), failureMessage: 'AI generation was interrupted. Credit refunded; try again.' } });
          await db.aIRequestLog.updateMany({ where: { status: 'QUEUED', createdAt: { lt: new Date(Date.now() - 120000) } },
            data: { status: 'FAILED', charged: false, succeeded: false, payload: Prisma.DbNull, finishedAt: new Date(), failureMessage: 'The AI queue wait expired. Credit refunded; try again.' } });
          if (await db.aIRequestLog.count({ where: { status: 'RUNNING' } }) >= this.config.AI_CONCURRENCY) return null;
          const next = await db.aIRequestLog.findFirst({ where: { status: 'QUEUED' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
          if (!next) return null;
          return db.aIRequestLog.update({ where: { id: next.id }, data: { status: 'RUNNING', startedAt: new Date(), provider: this.provider!.name, model: this.provider!.model } });
        });
        if (!job) break;
        const controller = new AbortController(); this.active.set(job.id, controller);
        this.events.emit(job.id);
        const work = this.process(job, controller).catch(() => this.logger?.warn({ component: 'ai', jobId: job.id }, 'AI job cleanup pending'))
          .finally(() => { this.active.delete(job.id); this.workers.delete(work); this.events.emit(job.id); this.kick(); });
        this.workers.add(work);
      }
    } finally { this.pumping = false; }
  }
  private async process(job: Prisma.AIRequestLogGetPayload<object>, controller: AbortController) {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(this.config.AI_TIMEOUT_MS)]);
    const updates: Promise<unknown>[] = [];
    let abortListener: (() => void) | undefined;
    try {
      const event = job.eventId && await this.db.eventSession.findUnique({ where: { id: job.eventId } });
      if (!event || !this.config.AI_ENABLED || !event.aiEnabled || event.proctored) throw new AppError('FORBIDDEN', 'AI assistance is disabled for this arena.');
      await this.catalog.timing.assertActive(event.id, job.participantId);
      const input = job.payload as unknown as MentorInput;
      const output = await Promise.race([
        this.provider!.generate(input, signal, usage => {
          updates.push(this.db.aIRequestLog.update({ where: { id: job.id }, data: { inputTokens: { increment: usage.inputTokens },
            outputTokens: { increment: usage.outputTokens }, thinkingTokens: { increment: usage.thinkingTokens }, tokenUsageKnown: usage.known } }));
        }),
        new Promise<never>((_resolve, reject) => { abortListener = () => reject(new Error('cancelled')); signal.addEventListener('abort', abortListener, { once: true }); if (signal.aborted) abortListener(); }),
      ]);
      await Promise.all(updates);
      await this.db.aIRequestLog.updateMany({ where: { id: job.id, status: 'RUNNING' }, data: { status: 'COMPLETED', succeeded: true,
        responseText: safeAnswer(output.message, input.mode), references: output.references.filter(ref => approvedSource(ref.url)) as unknown as Prisma.InputJsonValue,
        payload: Prisma.DbNull, finishedAt: new Date() } });
    } catch (error) {
      await Promise.allSettled(updates);
      this.logger?.warn({ component: 'ai', jobId: job.id,
        ...(error instanceof ProviderFailure ? { providerStatus: error.status, reason: error.reason } : { reason: signal.aborted ? 'cancelled_or_timeout' : 'request_failed' }) }, 'AI generation did not complete; credit refunded');
      const message = signal.aborted ? 'AI generation stopped or timed out. Credit refunded; try again.' : error instanceof ProviderFailure ?
        error.reason === 'input_limit' ? 'AI context exceeds the input limit. Clear this mode’s chat and ask a more focused question. Credit refunded.' :
        error.kind === 'credentials' ? 'Gemini configuration was rejected. Ask an organizer to check the key and model. Credit refunded.' :
          error.kind === 'quota' ? 'Gemini quota is temporarily unavailable. Credit refunded; try later.' : 'The AI provider is unavailable. Credit refunded; try again.' :
        error instanceof AppError ? error.message + ' Credit refunded.' : 'AI generation failed. Credit refunded; try again.';
      await this.db.aIRequestLog.updateMany({ where: { id: job.id, status: 'RUNNING' }, data: { status: 'FAILED', succeeded: false, charged: false,
        tokenUsageKnown: false, failureMessage: message, payload: Prisma.DbNull, finishedAt: new Date() } });
    } finally { if (abortListener) signal.removeEventListener('abort', abortListener); }
  }
  async close() {
    this.stopped = true; clearInterval(this.interval);
    for (const controller of this.active.values()) controller.abort();
    await Promise.allSettled(this.workers);
  }
}
