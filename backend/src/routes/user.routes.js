import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { createUserController } from '../controllers/user.controller.js';
import { createAuthenticateMiddleware } from '../middleware/auth.middleware.js';
import { createCsrfProtection } from '../middleware/csrf.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { objectIdParamSchema } from '../validators/common.validator.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
} from '../validators/user.validator.js';

export function createUserRouter(env) {
  const router = Router();
  const controller = createUserController();
  const authenticate = createAuthenticateMiddleware(env);
  const csrfProtection = createCsrfProtection(env.frontendUrl);

  router.use(authenticate);

  router.get(
    '/',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    validate({ query: listUsersQuerySchema }),
    asyncHandler(controller.listUsers),
  );

  router.get(
    '/:id',
    authorizeRoles(ROLES.ADMIN),
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.getUserById),
  );

  router.post(
    '/',
    authorizeRoles(ROLES.ADMIN),
    csrfProtection,
    validate({ body: createUserSchema }),
    asyncHandler(controller.createUser),
  );

  router.patch(
    '/:id',
    authorizeRoles(ROLES.ADMIN),
    csrfProtection,
    validate({ params: objectIdParamSchema, body: updateUserSchema }),
    asyncHandler(controller.updateUser),
  );

  return router;
}
