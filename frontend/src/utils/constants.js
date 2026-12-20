export const ROLES = Object.freeze({
  ADMIN: 'admin',
  PROJECT_MANAGER: 'project_manager',
  DEVELOPER: 'developer',
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.ADMIN]: 'Admin',
  [ROLES.PROJECT_MANAGER]: 'Project Manager',
  [ROLES.DEVELOPER]: 'Developer',
});

export const ROLE_BADGE_VARIANTS = Object.freeze({
  [ROLES.ADMIN]: 'badge--indigo',
  [ROLES.PROJECT_MANAGER]: 'badge--info',
  [ROLES.DEVELOPER]: 'badge--neutral',
});

export const PROJECT_STATUSES = Object.freeze({
  PLANNING: 'Planning',
  ACTIVE: 'Active',
  ON_HOLD: 'On Hold',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
});

export const PROJECT_STATUS_VALUES = Object.freeze(Object.values(PROJECT_STATUSES));

export const PROJECT_EDITABLE_STATUS_VALUES = Object.freeze(
  PROJECT_STATUS_VALUES.filter((s) => s !== PROJECT_STATUSES.ARCHIVED),
);

export const PROJECT_STATUS_BADGE_VARIANTS = Object.freeze({
  [PROJECT_STATUSES.PLANNING]: 'badge--neutral',
  [PROJECT_STATUSES.ACTIVE]: 'badge--info',
  [PROJECT_STATUSES.ON_HOLD]: 'badge--warning',
  [PROJECT_STATUSES.COMPLETED]: 'badge--success',
  [PROJECT_STATUSES.ARCHIVED]: 'badge--neutral',
});

export const TASK_STATUSES = Object.freeze({
  TODO: 'Todo',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  COMPLETED: 'Completed',
});

export const TASK_STATUS_VALUES = Object.freeze(Object.values(TASK_STATUSES));

export const TASK_STATUS_BADGE_VARIANTS = Object.freeze({
  [TASK_STATUSES.TODO]: 'badge--neutral',
  [TASK_STATUSES.IN_PROGRESS]: 'badge--info',
  [TASK_STATUSES.IN_REVIEW]: 'badge--indigo',
  [TASK_STATUSES.COMPLETED]: 'badge--success',
});

export const TASK_PRIORITIES = Object.freeze({
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
});

export const TASK_PRIORITY_VALUES = Object.freeze(Object.values(TASK_PRIORITIES));

export const TASK_PRIORITY_CLASSES = Object.freeze({
  [TASK_PRIORITIES.LOW]: 'priority-indicator--low',
  [TASK_PRIORITIES.MEDIUM]: 'priority-indicator--medium',
  [TASK_PRIORITIES.HIGH]: 'priority-indicator--high',
  [TASK_PRIORITIES.CRITICAL]: 'priority-indicator--critical',
});

const TASK_TRANSITION_RULES = {
  [TASK_STATUSES.TODO]: {
    [TASK_STATUSES.IN_PROGRESS]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
  },
  [TASK_STATUSES.IN_PROGRESS]: {
    [TASK_STATUSES.IN_REVIEW]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
    [TASK_STATUSES.TODO]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
  [TASK_STATUSES.IN_REVIEW]: {
    [TASK_STATUSES.COMPLETED]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
    [TASK_STATUSES.IN_PROGRESS]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
  [TASK_STATUSES.COMPLETED]: {
    [TASK_STATUSES.IN_REVIEW]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
};

export function getAllowedNextTaskStatuses(currentStatus, role) {
  const options = TASK_TRANSITION_RULES[currentStatus] ?? {};
  return Object.entries(options)
    .filter(([, roles]) => roles.includes(role))
    .map(([nextStatus]) => nextStatus);
}

export const BUG_STATUSES = Object.freeze({
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
});

export const BUG_STATUS_VALUES = Object.freeze(Object.values(BUG_STATUSES));

export const BUG_STATUS_BADGE_VARIANTS = Object.freeze({
  [BUG_STATUSES.OPEN]: 'badge--warning',
  [BUG_STATUSES.IN_PROGRESS]: 'badge--info',
  [BUG_STATUSES.IN_REVIEW]: 'badge--indigo',
  [BUG_STATUSES.RESOLVED]: 'badge--success',
  [BUG_STATUSES.CLOSED]: 'badge--neutral',
});

export const BUG_SEVERITIES = Object.freeze({
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
});

export const BUG_SEVERITY_VALUES = Object.freeze(Object.values(BUG_SEVERITIES));

export const BUG_SEVERITY_CLASSES = Object.freeze({
  [BUG_SEVERITIES.LOW]: 'priority-indicator--low',
  [BUG_SEVERITIES.MEDIUM]: 'priority-indicator--medium',
  [BUG_SEVERITIES.HIGH]: 'priority-indicator--high',
  [BUG_SEVERITIES.CRITICAL]: 'priority-indicator--critical',
});

const BUG_TRANSITION_RULES = {
  [BUG_STATUSES.OPEN]: {
    [BUG_STATUSES.IN_PROGRESS]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
  },
  [BUG_STATUSES.IN_PROGRESS]: {
    [BUG_STATUSES.IN_REVIEW]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
    [BUG_STATUSES.OPEN]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
  [BUG_STATUSES.IN_REVIEW]: {
    [BUG_STATUSES.RESOLVED]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
    [BUG_STATUSES.IN_PROGRESS]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
  [BUG_STATUSES.RESOLVED]: {
    [BUG_STATUSES.CLOSED]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
    [BUG_STATUSES.OPEN]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
  [BUG_STATUSES.CLOSED]: {
    [BUG_STATUSES.OPEN]: [ROLES.ADMIN, ROLES.PROJECT_MANAGER],
  },
};

export function getAllowedNextBugStatuses(currentStatus, role) {
  const options = BUG_TRANSITION_RULES[currentStatus] ?? {};
  return Object.entries(options)
    .filter(([, roles]) => roles.includes(role))
    .map(([nextStatus]) => nextStatus);
}

export const CSRF_HEADER_NAME = 'X-Requested-With';
export const CSRF_HEADER_VALUE = 'IssueFlow';

export const APP_ROUTES = Object.freeze({
  LOGIN: '/login',
  OVERVIEW: '/overview',
  PROJECTS: '/projects',
  PROJECT_DETAIL: '/projects/:id',
  TASKS: '/tasks',
  TASK_DETAIL: '/tasks/:id',
  KANBAN: '/kanban',
  BUGS: '/bugs',
  BUG_DETAIL: '/bugs/:id',
  ACTIVITY: '/activity',
  ADMIN_USERS: '/admin/users',
  SETTINGS: '/settings',
  FORBIDDEN: '/forbidden',
});
