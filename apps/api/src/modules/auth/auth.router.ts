import { Router, type RequestHandler } from 'express';
import { adminLoginSchema, participantEntrySchema, loginRequestSchema, type LoginRequest } from '@arena/shared';
import { asyncHandler, sendOk } from '../../lib/http';
import { rateLimit } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';
import type { AuthService } from './auth.service';
import type { TokenService } from './tokens';

export function authRouter(auth: AuthService, tokens: TokenService, authed: RequestHandler): Router {
  const router = Router();
  router.post('/admin/login', rateLimit({ windowMs: 60000, max: 30 }), rateLimit({ windowMs: 60000, max: 10, failuresOnly: true }),
    validate(adminLoginSchema), asyncHandler(async (req, res) => sendOk(res, await auth.adminLogin(req.body.username, req.body.password))));
  const burst = rateLimit({ windowMs: 60_000, max: 350 });
  const failures = rateLimit({ windowMs: 60_000, max: 25, failuresOnly: true });
  const account = rateLimit({ windowMs: 60_000, max: 10, key: req => (req.body as LoginRequest).registrationId });
  router.post('/enter', burst, failures, validate(participantEntrySchema), account,
    asyncHandler(async (req, res) => sendOk(res, await auth.enter(req.body))));

  router.post(
    '/login',
    burst,
    failures,
    validate(loginRequestSchema),
    account,
    asyncHandler(async (req, res) => {
      const { registrationId } = req.body as LoginRequest;
      sendOk(res, await auth.login(registrationId));
    }),
  );

  router.get(
    '/me',
    authed,
    asyncHandler(async (req, res) => {
      sendOk(res, await auth.me(req.auth!.participantId));
    }),
  );

  router.post('/logout', authed, (req, res) => {
    tokens.revoke(req.header('authorization')!.slice('Bearer '.length));
    res.status(204).end();
  });

  return router;
}
