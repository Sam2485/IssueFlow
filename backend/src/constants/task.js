import { ROLES } from './roles.js';

export const TASK_STATUSES = Object.freeze({
  TODO: 'Todo',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  COMPLETED: 'Completed',
});

export const TASK_STATUS_VALUES = Object.freeze(Object.values(TASK_STATUSES));

export const TASK_PRIORITIES = Object.freeze({
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
});

export const TASK_PRIORITY_VALUES = Object.freeze(Object.values(TASK_PRIORITIES));

/**
 * Approved Task Workflow (role-gated transitions):
 * - Developers: Todo -> In Progress -> In Review
 * - PM & Admin: also approve In Review -> Completed, return In Review -> In Progress,
 *   move In Progress -> Todo, and reopen Completed -> In Review.
 */
export const TASK_TRANSITIONS = Object.freeze({
  [TASK_STATUSES.TODO]: Object.freeze({
    [TASK_STATUSES.IN_PROGRESS]: Object.freeze([
      ROLES.ADMIN,
      ROLES.PROJECT_MANAGER,
      ROLES.DEVELOPER,
    ]),
  }),
  [TASK_STATUSES.IN_PROGRESS]: Object.freeze({
    [TASK_STATUSES.IN_REVIEW]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER]),
    [TASK_STATUSES.TODO]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
  [TASK_STATUSES.IN_REVIEW]: Object.freeze({
    [TASK_STATUSES.COMPLETED]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
    [TASK_STATUSES.IN_PROGRESS]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
  [TASK_STATUSES.COMPLETED]: Object.freeze({
    [TASK_STATUSES.IN_REVIEW]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
});
