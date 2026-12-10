import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z.string().optional(),
    REDIS_URL: z.string().optional(),
    SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 characters.'),
    SESSION_TTL_HOURS: z.coerce.number().min(0.1).max(72).default(12),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    AUTH_DEV_SEED: bool.default('false'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.SESSION_SECRET.length < 32) {
        ctx.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'Must be at least 32 characters in production.' });
      }
      if (env.AUTH_DEV_SEED) {
        ctx.addIssue({ code: 'custom', path: ['AUTH_DEV_SEED'], message: 'Must be false in production.' });
      }
    }
  });

export type Env = z.infer<typeof schema>;

/** Parses and validates environment variables. Throws with a readable message listing every problem. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
