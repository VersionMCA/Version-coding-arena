import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { API_PREFIX } from '@arena/shared';
import type { Env } from './config/env';
import type { Logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestId } from './middleware/requestId';
import { AuthService } from './modules/auth/auth.service';
import { authRouter } from './modules/auth/auth.router';
import type { ParticipantRepository } from './modules/auth/participantRepository';
import { createTokenService } from './modules/auth/tokens';
import { healthRouter, type HealthChecks } from './modules/health.router';
import { notImplementedRouter } from './modules/notImplemented';
import { requireAuth, requireRole } from './middleware/auth';

import type { CompetitionCatalog } from './modules/challenges/catalog';
import { catalogRouter } from './modules/challenges/catalog.router';

import type { WorkspaceService } from './modules/challenge-files/workspace.contract';
import { workspaceRouter } from './modules/challenge-files/workspace.router';

import type { ExecutionService } from './modules/execution/execution.contract';
import { executionRouter } from './modules/execution/execution.router';

import type { SubmissionsService } from './modules/submissions/submissions.contract';
import { submissionsRouter } from './modules/submissions/submissions.router';
import type { Scoreboard } from './modules/scoring/scoreboard';
import { scoreboardRouter } from './modules/scoring/scoreboard.router';
import { adminQuestionsRouter } from './modules/admin/questions.router';
import type { AdminQuestions } from './modules/admin/questions';
import type { AIService } from './modules/ai/ai.service';
import { aiRouter, adminAIRouter } from './modules/ai/ai.router';

export interface AppDeps {
  ai?: AIService;
  adminQuestions?: AdminQuestions;
  submissions?: SubmissionsService;
  scoreboard?: Scoreboard;
  executions?: ExecutionService;
  workspaces?: WorkspaceService;
  catalog?: CompetitionCatalog;
  env: Pick<Env, 'SESSION_SECRET' | 'SESSION_TTL_HOURS' | 'CORS_ORIGIN' | 'NODE_ENV'> & Partial<Pick<Env, 'ADMIN_USERNAME' | 'ADMIN_PASSWORD'>>;
  logger: Logger;
  participants: ParticipantRepository;
  health?: HealthChecks;
}

export function createApp({ env, logger, participants, catalog, workspaces, executions, submissions, scoreboard, adminQuestions, ai, health = {} }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // Limit the connecting peer. Direct clients cannot choose their IP bucket via headers.

  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).requestId, autoLogging: { ignore: (req) => req.url?.endsWith('/health') ?? false } }));
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: false }));
  const tokens = createTokenService(env.SESSION_SECRET, env.SESSION_TTL_HOURS);
  const auth = new AuthService(participants, tokens, env.NODE_ENV === 'production', catalog ? id => catalog.beginParticipant(id) : undefined,
    { username: env.ADMIN_USERNAME ?? 'admin', password: env.ADMIN_PASSWORD });
  const authed = requireAuth(tokens, participants);

  // Private test data can be larger than participant workspaces. Authenticate before parsing it.
  app.use(API_PREFIX + '/admin', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); },
    authed, requireRole('admin'), express.json({ limit: '16mb' }));
  app.use(express.json({ limit: '2mb' }));

  app.use('/health', healthRouter(health));
  const api = express.Router();
  api.use('/health', healthRouter(health));
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use('/auth', authRouter(auth, tokens, authed));

  // Modules below are contract-only. Each answers 501 until its owning agent replaces the router.
  api.use('/participants', authed, requireRole('admin'), notImplementedRouter('participants', 'AGENT_ADMIN.md'));
  api.use(['/event', '/challenges'], authed);
  api.use(catalogRouter(catalog));
  api.use('/workspaces', authed, requireRole('participant'), workspaceRouter(workspaces));
  api.use('/ai', authed, aiRouter(ai));
  api.use('/executions', authed, requireRole('participant'), executionRouter(executions));
  api.use('/submissions', authed, requireRole('participant'), submissionsRouter(submissions));
  api.use(['/scores', '/leaderboard'], authed);
  api.use(scoreboardRouter(scoreboard));
  api.use('/admin', authed, requireRole('admin'), adminQuestionsRouter(adminQuestions, catalog?.timing));
  api.use('/admin', authed, requireRole('admin'), adminAIRouter(ai));

  app.use(API_PREFIX, api);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
