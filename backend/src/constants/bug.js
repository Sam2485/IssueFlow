import { ROLES } from './roles.js';

export const BUG_STATUSES = Object.freeze({
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
});

export const BUG_STATUS_VALUES = Object.freeze(Object.values(BUG_STATUSES));

export const BUG_SEVERITIES = Object.freeze({
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
});

export const BUG_SEVERITY_VALUES = Object.freeze(Object.values(BUG_SEVERITIES));

/**
 * Approved Bug Workflow (role-gated transitions):
 * - Developers: Open -> In Progress -> In Review -> Resolved
 * - PM & Admin: also close Resolved -> Closed, send back In Review -> In Progress /
 *   In Progress -> Open, and reopen Resolved/Closed -> Open.
 */
export const BUG_TRANSITIONS = Object.freeze({
  [BUG_STATUSES.OPEN]: Object.freeze({
    [BUG_STATUSES.IN_PROGRESS]: Object.freeze([
      ROLES.ADMIN,
      ROLES.PROJECT_MANAGER,
      ROLES.DEVELOPER,
    ]),
  }),
  [BUG_STATUSES.IN_PROGRESS]: Object.freeze({
    [BUG_STATUSES.IN_REVIEW]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER]),
    [BUG_STATUSES.OPEN]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
  [BUG_STATUSES.IN_REVIEW]: Object.freeze({
    [BUG_STATUSES.RESOLVED]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER]),
    [BUG_STATUSES.IN_PROGRESS]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
  [BUG_STATUSES.RESOLVED]: Object.freeze({
    [BUG_STATUSES.CLOSED]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
    [BUG_STATUSES.OPEN]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
  [BUG_STATUSES.CLOSED]: Object.freeze({
    [BUG_STATUSES.OPEN]: Object.freeze([ROLES.ADMIN, ROLES.PROJECT_MANAGER]),
  }),
});
