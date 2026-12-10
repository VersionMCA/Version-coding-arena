import { Router } from 'express';
import { AppError } from '../lib/errors';

/**
 * Placeholder router for a module whose implementation is assigned to another agent.
 * It answers every request with 501 NOT_IMPLEMENTED naming the task document, so no caller can mistake
 * a missing module for a working one. Replace the router in app.ts when the module lands.
 */
export function notImplementedRouter(moduleName: string, taskDoc: string): Router {
  const router = Router();
  router.use((_req, _res, next) => {
    next(new AppError('NOT_IMPLEMENTED', `The ${moduleName} module is not implemented yet (see docs/agent-tasks/${taskDoc}).`));
  });
  return router;
}
