import { createServer } from 'node:http';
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
  const app = createApp({
    env,
    logger,
    participants,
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
    server.close(() => {
      void Promise.allSettled([db?.$disconnect(), redis?.quit()]).then(() => process.exit(0));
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
