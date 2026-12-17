import pino, { type Logger } from 'pino';

export type { Logger };

/**
 * Structured JSON logger. Never log tokens, registration-ID lists, file contents or AI prompts:
 * redaction below is a safety net, not permission.
 */
export function createLogger(level: string, pretty = false): Logger {
  return pino({
    level,
    base: { service: 'arena-api' },
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'req.body.password', 'req.body.entryKey',
        '*.token', '*.password', '*.apiKey', '*.entryKey', '*.entryKeyHash'],
      censor: '[redacted]',
    },
    ...(pretty ? {} : {}),
  });
}
