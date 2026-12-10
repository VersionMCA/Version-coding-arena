import { Router } from 'express';
import { loginRequestSchema, type LoginRequest } from '@arena/shared';
import { asyncHandler, sendOk } from '../../lib/http';
import { requireAuth } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';
import type { AuthService } from './auth.service';
import type { TokenService } from './tokens';

export function authRouter(auth: AuthService, tokens: TokenService): Router {
  const router = Router();
  // 10 attempts/minute/IP protects against registration-ID enumeration.
  const loginLimit = rateLimit({ windowMs: 60_000, max: 10 });

  router.post(
    '/login',
    loginLimit,
    validate(loginRequestSchema),
    asyncHandler(async (req, res) => {
      const { registrationId } = req.body as LoginRequest;
      sendOk(res, await auth.login(registrationId));
    }),
  );

  router.get(
    '/me',
    requireAuth(tokens),
    asyncHandler(async (req, res) => {
      sendOk(res, await auth.me(req.auth!.participantId));
    }),
  );

  // Tokens are stateless; logout is client-side. Kept so clients have a stable endpoint to call.
  router.post('/logout', requireAuth(tokens), (_req, res) => {
    res.status(204).end();
  });

  return router;
}
