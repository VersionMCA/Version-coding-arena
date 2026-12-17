import type { RequestHandler } from 'express';
import type { Role } from '@arena/shared';
import { AppError } from '../lib/errors';
import type { TokenService } from '../modules/auth/tokens';

import type { ParticipantRepository } from '../modules/auth/participantRepository';
import { asyncHandler } from '../lib/http';

export function requireAuth(tokens: TokenService, participants: ParticipantRepository): RequestHandler {
  return asyncHandler(async (req, _res, next) => {
    const header = req.header('authorization') ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match?.[1]) return next(new AppError('UNAUTHENTICATED', 'Sign in to continue.'));
    const claims = tokens.verify(match[1]);
    if (!claims) return next(new AppError('UNAUTHENTICATED', 'Your session is invalid or has expired. Sign in again.'));
    const record = await participants.findById(claims.sub);
    if (!record?.isActive || record.role !== claims.role) throw new AppError('UNAUTHENTICATED', 'Your account has changed. Sign in again.');
    req.auth = { participantId: claims.sub, role: record.role };
    next();
  });
}

export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(new AppError('UNAUTHENTICATED', 'Sign in to continue.'));
    if (req.auth.role !== role) return next(new AppError('FORBIDDEN', 'You do not have access to this resource.'));
    next();
  };
}
