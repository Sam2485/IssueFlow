import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import { createProjectController } from '../controllers/project.controller.js';
import { createAuthenticateMiddleware } from '../middleware/auth.middleware.js';
import { createCsrfProtection } from '../middleware/csrf.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { objectIdParamSchema } from '../validators/common.validator.js';
import {
  addMembersSchema,
  archiveProjectSchema,
  createProjectSchema,
  listProjectsQuerySchema,
  memberParamsSchema,
  projectActivityQuerySchema,
  updateProjectSchema,
} from '../validators/project.validator.js';

export function createProjectRouter(env) {
  const router = Router();
  const controller = createProjectController();
  const authenticate = createAuthenticateMiddleware(env);
  const csrfProtection = createCsrfProtection(env.frontendUrl);

  router.use(authenticate);

  router.get(
    '/',
    validate({ query: listProjectsQuerySchema }),
    asyncHandler(controller.listProjects),
  );

  router.post(
    '/',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ body: createProjectSchema }),
    asyncHandler(controller.createProject),
  );

  router.get(
    '/:id',
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.getProjectById),
  );

  router.patch(
    '/:id',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: objectIdParamSchema, body: updateProjectSchema }),
    asyncHandler(controller.updateProject),
  );

  router.patch(
    '/:id/archive',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: objectIdParamSchema, body: archiveProjectSchema }),
    asyncHandler(controller.setProjectArchived),
  );

  router.delete(
    '/:id',
    authorizeRoles(ROLES.ADMIN),
    csrfProtection,
    validate({ params: objectIdParamSchema }),
    asyncHandler(controller.deleteProject),
  );

  router.post(
    '/:id/members',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: objectIdParamSchema, body: addMembersSchema }),
    asyncHandler(controller.addMembers),
  );

  router.delete(
    '/:id/members/:userId',
    authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER),
    csrfProtection,
    validate({ params: memberParamsSchema }),
    asyncHandler(controller.removeMember),
  );

  router.get(
    '/:id/activity',
    validate({ params: objectIdParamSchema, query: projectActivityQuerySchema }),
    asyncHandler(controller.getProjectActivity),
  );

  return router;
}
