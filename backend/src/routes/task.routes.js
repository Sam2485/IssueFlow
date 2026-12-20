import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { createTaskController } from '../controllers/task.controller.js';
import { createAuthenticateMiddleware } from '../middleware/auth.middleware.js';
import { createCsrfProtection } from '../middleware/csrf.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { objectIdParamSchema } from '../validators/common.validator.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from '../validators/task.validator.js';

export function createTaskRouter(env) {
  const router = Router();
  const controller = createTaskController();
  const authenticate = createAuthenticateMiddleware(env);
  const csrfProtection = createCsrfProtection(env.frontendUrl);

  router.use(authenticate);

  router.get('/', validate({ query: listTasksQuerySchema }), asyncHandler(controller.listTasks));

  router.post(
    '/',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ body: createTaskSchema }),
    asyncHandler(controller.createTask),
  );

  router.get(
    '/:id',
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.getTaskById),
  );

  router.patch(
    '/:id',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: objectIdParamSchema, body: updateTaskSchema }),
    asyncHandler(controller.updateTask),
  );

  router.patch(
    '/:id/status',
    csrfProtection,
    validate({ params: objectIdParamSchema, body: updateTaskStatusSchema }),
    asyncHandler(controller.updateTaskStatus),
  );

  router.delete(
    '/:id',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.deleteTask),
  );

  return router;
}
