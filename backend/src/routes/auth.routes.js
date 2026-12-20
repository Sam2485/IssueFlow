import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { createAuthenticateMiddleware } from '../middleware/auth.middleware.js';
import { createCsrfProtection } from '../middleware/csrf.middleware.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loginSchema } from '../validators/auth.validator.js';

export function createAuthRouter(env) {
  const router = Router();
  const controller = createAuthController(env);
  const authenticate = createAuthenticateMiddleware(env);
  const csrfProtection = createCsrfProtection(env.frontendUrl);
  const authRateLimiter = createAuthRateLimiter({ skip: env.isTest });

  router.post(
    '/login',
    authRateLimiter,
    csrfProtection,
    validate({ body: loginSchema }),
    asyncHandler(controller.login),
  );

  router.post('/refresh', authRateLimiter, csrfProtection, asyncHandler(controller.refresh));

  router.post('/logout', csrfProtection, asyncHandler(controller.logout));

  router.get('/me', authenticate, asyncHandler(controller.me));

  return router;
}
