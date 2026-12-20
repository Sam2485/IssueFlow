import { lazy, Suspense } from 'react';
import { Activity, Settings } from 'lucide-react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell.jsx';
import { APP_ROUTES, ROLES } from '../utils/constants.js';
import { ProtectedRoute } from './ProtectedRoute.jsx';
import { PublicOnlyRoute } from './PublicOnlyRoute.jsx';
import { RoleRoute } from './RoleRoute.jsx';

const lazyNamed = (loader, exportName) =>
  lazy(() => loader().then((mod) => ({ default: mod[exportName] })));

const LoginPage = lazyNamed(() => import('../pages/auth/LoginPage.jsx'), 'LoginPage');
const OverviewPage = lazyNamed(() => import('../pages/dashboard/OverviewPage.jsx'), 'OverviewPage');
const ProjectsListPage = lazyNamed(
  () => import('../pages/projects/ProjectsListPage.jsx'),
  'ProjectsListPage',
);
const ProjectDetailPage = lazyNamed(
  () => import('../pages/projects/ProjectDetailPage.jsx'),
  'ProjectDetailPage',
);
const TasksListPage = lazyNamed(() => import('../pages/tasks/TasksListPage.jsx'), 'TasksListPage');
const TaskDetailPage = lazyNamed(
  () => import('../pages/tasks/TaskDetailPage.jsx'),
  'TaskDetailPage',
);
const KanbanPage = lazyNamed(() => import('../pages/tasks/KanbanPage.jsx'), 'KanbanPage');
const BugsListPage = lazyNamed(() => import('../pages/bugs/BugsListPage.jsx'), 'BugsListPage');
const BugDetailPage = lazyNamed(() => import('../pages/bugs/BugDetailPage.jsx'), 'BugDetailPage');
const UsersPage = lazyNamed(() => import('../pages/admin/UsersPage.jsx'), 'UsersPage');
const PlaceholderPage = lazyNamed(
  () => import('../pages/common/PlaceholderPage.jsx'),
  'PlaceholderPage',
);
const ForbiddenPage = lazyNamed(() => import('../pages/errors/ForbiddenPage.jsx'), 'ForbiddenPage');
const NotFoundPage = lazyNamed(() => import('../pages/errors/NotFoundPage.jsx'), 'NotFoundPage');

function RouteFallback() {
  return (
    <div className="loading-state" role="status">
      <span className="spinner spinner--lg" aria-hidden="true" />
      <span>Loading page...</span>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<PublicOnlyRoute />}>
          <Route path={APP_ROUTES.LOGIN} element={<LoginPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<Navigate to={APP_ROUTES.OVERVIEW} replace />} />
            <Route path={APP_ROUTES.OVERVIEW} element={<OverviewPage />} />
            <Route path={APP_ROUTES.PROJECTS} element={<ProjectsListPage />} />
            <Route path={APP_ROUTES.PROJECT_DETAIL} element={<ProjectDetailPage />} />
            <Route path={APP_ROUTES.TASKS} element={<TasksListPage />} />
            <Route path={APP_ROUTES.TASK_DETAIL} element={<TaskDetailPage />} />
            <Route path={APP_ROUTES.KANBAN} element={<KanbanPage />} />
            <Route path={APP_ROUTES.BUGS} element={<BugsListPage />} />
            <Route path={APP_ROUTES.BUG_DETAIL} element={<BugDetailPage />} />
            <Route
              path={APP_ROUTES.ACTIVITY}
              element={
                <PlaceholderPage
                  title="Activity"
                  description="Immutable workspace audit history."
                  icon={Activity}
                  heading="Global activity feed coming soon"
                  message="All audit events are recorded automatically and can be viewed inside each project's Activity tab, on task and bug detail pages, and in Recent Activity on the Overview dashboard."
                  actionLabel="View Overview"
                  actionTo={APP_ROUTES.OVERVIEW}
                />
              }
            />

            <Route element={<RoleRoute allowedRoles={[ROLES.ADMIN]} />}>
              <Route path={APP_ROUTES.ADMIN_USERS} element={<UsersPage />} />
              <Route
                path={APP_ROUTES.SETTINGS}
                element={
                  <PlaceholderPage
                    title="Settings"
                    description="Administrative workspace configuration."
                    icon={Settings}
                    heading="Workspace settings coming soon"
                    message="Centralized workspace configuration is planned for a future release. User accounts, roles, and access status can be managed under Users."
                    actionLabel="Manage Users"
                    actionTo={APP_ROUTES.ADMIN_USERS}
                  />
                }
              />
            </Route>
          </Route>

          <Route path={APP_ROUTES.FORBIDDEN} element={<ForbiddenPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
