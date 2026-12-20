import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { createBugController } from '../controllers/bug.controller.js';
import { createAuthenticateMiddleware } from '../middleware/auth.middleware.js';
import { createCsrfProtection } from '../middleware/csrf.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { objectIdParamSchema } from '../validators/common.validator.js';
import {
  createBugSchema,
  listBugsQuerySchema,
  updateBugSchema,
  updateBugStatusSchema,
} from '../validators/bug.validator.js';

export function createBugRouter(env) {
  const router = Router();
  const controller = createBugController();
  const authenticate = createAuthenticateMiddleware(env);
  const csrfProtection = createCsrfProtection(env.frontendUrl);

  router.use(authenticate);

  router.get('/', validate({ query: listBugsQuerySchema }), asyncHandler(controller.listBugs));

  router.post(
    '/',
    csrfProtection,
    validate({ body: createBugSchema }),
    asyncHandler(controller.createBug),
  );

  router.get(
    '/:id',
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.getBugById),
  );

  router.patch(
    '/:id',
    csrfProtection,
    validate({ params: objectIdParamSchema, body: updateBugSchema }),
    asyncHandler(controller.updateBug),
  );

  router.patch(
    '/:id/status',
    csrfProtection,
    validate({ params: objectIdParamSchema, body: updateBugStatusSchema }),
    asyncHandler(controller.updateBugStatus),
  );

  router.delete(
    '/:id',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.deleteBug),
  );

  return router;
}
