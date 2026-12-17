import type { PrismaClient } from '@prisma/client';

export type DbClient = PrismaClient;

/**
 * Creates the Prisma client lazily so the API (and its tests) can run without `prisma generate`.
 * Requires `pnpm --filter @arena/api prisma:generate` to have run when a real database is used.
 */
export function createDbClient(databaseUrl: string): DbClient {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberate lazy load, see doc comment
  const { PrismaClient } = require('@prisma/client') as { PrismaClient: new (o: { datasourceUrl: string }) => DbClient };
  return new PrismaClient({ datasourceUrl: databaseUrl });
}
