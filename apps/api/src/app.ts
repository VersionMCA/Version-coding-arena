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

export interface AppDeps {
  env: Pick<Env, 'SESSION_SECRET' | 'SESSION_TTL_HOURS' | 'CORS_ORIGIN' | 'NODE_ENV'>;
  logger: Logger;
  participants: ParticipantRepository;
  health?: HealthChecks;
}

export function createApp({ env, logger, participants, health = {} }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // Behind nginx: trust the first proxy hop so req.ip (rate limiting) is the real client.
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).requestId, autoLogging: { ignore: (req) => req.url?.endsWith('/health') ?? false } }));
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: false }));
  // 2 MB covers ~50 typical source files; larger payloads are rejected before parsing.
  app.use(express.json({ limit: '2mb' }));

  const tokens = createTokenService(env.SESSION_SECRET, env.SESSION_TTL_HOURS);
  const auth = new AuthService(participants, tokens);
  const authed = requireAuth(tokens);

  app.use('/health', healthRouter(health));
  const api = express.Router();
  api.use('/health', healthRouter(health));
  api.use('/auth', authRouter(auth, tokens));

  // Modules below are contract-only. Each answers 501 until its owning agent replaces the router.
  api.use('/participants', authed, requireRole('admin'), notImplementedRouter('participants', 'AGENT_ADMIN.md'));
  api.use('/challenges', authed, notImplementedRouter('challenges', 'AGENT_BACKEND.md'));
  api.use('/workspaces', authed, notImplementedRouter('challenge files', 'AGENT_BACKEND.md'));
  api.use('/ai', authed, notImplementedRouter('AI', 'AGENT_AI.md'));
  api.use('/executions', authed, notImplementedRouter('execution', 'AGENT_JUDGE.md'));
  api.use('/submissions', authed, notImplementedRouter('submissions', 'AGENT_JUDGE.md'));
  api.use('/scores', authed, notImplementedRouter('scoring', 'AGENT_BACKEND.md'));
  api.use('/leaderboard', authed, notImplementedRouter('leaderboard', 'AGENT_BACKEND.md'));
  api.use('/admin', authed, requireRole('admin'), notImplementedRouter('administration', 'AGENT_ADMIN.md'));

  app.use(API_PREFIX, api);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
