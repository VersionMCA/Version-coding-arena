import { Redis } from 'ioredis';

/** Lazy-connecting client; commands fail fast instead of queueing forever when Redis is down. */
export function createRedis(url: string): Redis {
  return new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000 });
}
