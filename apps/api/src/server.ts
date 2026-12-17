import { createServer } from 'node:http';
import { PrismaWorkspaces } from './modules/challenge-files/workspaces';
import { CompetitionCatalog } from './modules/challenges/catalog';
import { createApp } from './app';
import { loadEnv } from './config/env';
import { createDbClient, type DbClient } from './infra/db';
import { createRedis } from './infra/redis';
import { AppError } from './lib/errors';
import { createLogger } from './lib/logger';
import {
  DEV_SEED_PARTICIPANTS,
  InMemoryParticipantRepository,
  PrismaParticipantRepository,
  type ParticipantRepository,
} from './modules/auth/participantRepository';

import { OfficialSubmissions } from './modules/submissions/submissions.service';
import { Scoreboard } from './modules/scoring/scoreboard';
import { SampleQueue } from './modules/execution/sampleQueue';
import { AdminQuestions } from './modules/admin/questions';
import { AIService } from './modules/ai/ai.service';
import { GeminiProvider } from './modules/ai/providers/gemini';

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);

  let db: DbClient | undefined;
  let participants: ParticipantRepository;
  if (env.AUTH_DEV_SEED) {
    logger.warn('AUTH_DEV_SEED=true: using in-memory participants. Do not use for a real event.');
    participants = new InMemoryParticipantRepository(DEV_SEED_PARTICIPANTS);
  } else if (env.DATABASE_URL) {
    db = createDbClient(env.DATABASE_URL);
    participants = new PrismaParticipantRepository(db);
  } else {
    const unavailable = async (): Promise<never> => {
      throw new AppError('SERVICE_UNAVAILABLE', 'No participant store is configured. Set DATABASE_URL.');
    };
    participants = { findByRegistrationId: unavailable, findById: unavailable };
  }

  const redis = env.REDIS_URL ? createRedis(env.REDIS_URL) : undefined;
  const catalog = db ? new CompetitionCatalog(db) : undefined;
  const executions = env.REDIS_URL && catalog ? new SampleQueue(env.REDIS_URL, catalog) : undefined;
  const ai = db && catalog ? new AIService(db, catalog,
    env.GEMINI_API_KEY?.trim() ? new GeminiProvider(env.GEMINI_API_KEY.trim(), env.GEMINI_MODEL, env.AI_OUTPUT_TOKENS, env.AI_INPUT_TOKENS) : undefined,
    env, executions, logger) : undefined;
  ai?.start();
  const app = createApp({
    env,
    logger,
    participants,
    ai,
    catalog,
    executions,
    submissions: db && catalog ? new OfficialSubmissions(db, catalog, executions) : undefined,
    scoreboard: db && catalog ? new Scoreboard(db, catalog) : undefined,
    adminQuestions: db ? new AdminQuestions(db) : undefined,
    workspaces: db && catalog ? new PrismaWorkspaces(db, catalog) : undefined,
    health: {
      database: db ? () => db.$queryRawUnsafe('SELECT 1') : undefined,
      redis: redis
        ? async () => {
            if (redis.status === 'wait') await redis.connect();
            return redis.ping();
          }
        : undefined,
    },
  });

  const server = createServer(app);
  server.listen(env.API_PORT, () => logger.info({ port: env.API_PORT }, 'api listening'));

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'shutting down');
    const aiStopped = Promise.resolve(ai?.close());
    server.close(() => {
      void aiStopped.finally(() => Promise.allSettled([executions?.close(), db?.$disconnect(), redis?.quit()]).then(() => process.exit(0)));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err: unknown) => {
  // Logger may not exist if env parsing failed, so write directly.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
