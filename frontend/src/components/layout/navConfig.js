import {
  Activity,
  Bug,
  Columns3,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  Settings,
  Users,
} from 'lucide-react';
import { APP_ROUTES, ROLES } from '../../utils/constants.js';

export const NAV_SECTIONS = Object.freeze([
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      {
        label: 'Overview',
        to: APP_ROUTES.OVERVIEW,
        icon: LayoutDashboard,
        roles: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
      },
      {
        label: 'Projects',
        to: APP_ROUTES.PROJECTS,
        icon: FolderKanban,
        roles: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
      },
      {
        label: 'Tasks',
        to: APP_ROUTES.TASKS,
        icon: ListTodo,
        roles: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
      },
      {
        label: 'Kanban',
        to: APP_ROUTES.KANBAN,
        icon: Columns3,
        roles: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
      },
      {
        label: 'Bugs',
        to: APP_ROUTES.BUGS,
        icon: Bug,
        roles: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
      },
      {
        label: 'Activity',
        to: APP_ROUTES.ACTIVITY,
        icon: Activity,
        roles: [ROLES.ADMIN, ROLES.PROJECT_MANAGER, ROLES.DEVELOPER],
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      {
        label: 'Users',
        to: APP_ROUTES.ADMIN_USERS,
        icon: Users,
        roles: [ROLES.ADMIN],
      },
      {
        label: 'Settings',
        to: APP_ROUTES.SETTINGS,
        icon: Settings,
        roles: [ROLES.ADMIN],
      },
    ],
  },
]);

export function getVisibleNavSections(role) {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.roles.includes(role)),
  })).filter((section) => section.items.length > 0);
}
