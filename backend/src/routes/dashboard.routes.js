import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { createDashboardController } from '../controllers/dashboard.controller.js';
import { createAuthenticateMiddleware } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { dashboardQuerySchema } from '../validators/dashboard.validator.js';

export function createDashboardRouter(env) {
  const router = Router();
  const controller = createDashboardController();
  const authenticate = createAuthenticateMiddleware(env);

  router.use(authenticate);

  router.get(
    '/admin',
    authorizeRoles(ROLES.ADMIN),
    validate({ query: dashboardQuerySchema }),
    asyncHandler(controller.getAdminDashboard),
  );

  router.get(
    '/manager',
    authorizeRoles(ROLES.PROJECT_MANAGER),
    validate({ query: dashboardQuerySchema }),
    asyncHandler(controller.getManagerDashboard),
  );

  router.get(
    '/developer',
    authorizeRoles(ROLES.DEVELOPER),
    validate({ query: dashboardQuerySchema }),
    asyncHandler(controller.getDeveloperDashboard),
  );

  return router;
}
