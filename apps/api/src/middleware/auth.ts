import type { RequestHandler } from 'express';
import type { Role } from '@arena/shared';
import { AppError } from '../lib/errors';
import type { TokenService } from '../modules/auth/tokens';

export function requireAuth(tokens: TokenService): RequestHandler {
  return (req, _res, next) => {
    const header = req.header('authorization') ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match?.[1]) return next(new AppError('UNAUTHENTICATED', 'Sign in to continue.'));
    const claims = tokens.verify(match[1]);
    if (!claims) return next(new AppError('UNAUTHENTICATED', 'Your session is invalid or has expired. Sign in again.'));
    req.auth = { participantId: claims.sub, role: claims.role };
    next();
  };
}

export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(new AppError('UNAUTHENTICATED', 'Sign in to continue.'));
    if (req.auth.role !== role) return next(new AppError('FORBIDDEN', 'You do not have access to this resource.'));
    next();
  };
}
