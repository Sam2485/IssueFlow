import { Activity, Settings } from 'lucide-react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell.jsx';
import { UsersPage } from '../pages/admin/UsersPage.jsx';
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { BugDetailPage } from '../pages/bugs/BugDetailPage.jsx';
import { BugsListPage } from '../pages/bugs/BugsListPage.jsx';
import { PlaceholderPage } from '../pages/common/PlaceholderPage.jsx';
import { OverviewPage } from '../pages/dashboard/OverviewPage.jsx';
import { ProjectDetailPage } from '../pages/projects/ProjectDetailPage.jsx';
import { ProjectsListPage } from '../pages/projects/ProjectsListPage.jsx';
import { KanbanPage } from '../pages/tasks/KanbanPage.jsx';
import { TaskDetailPage } from '../pages/tasks/TaskDetailPage.jsx';
import { TasksListPage } from '../pages/tasks/TasksListPage.jsx';
import { ForbiddenPage } from '../pages/errors/ForbiddenPage.jsx';
import { NotFoundPage } from '../pages/errors/NotFoundPage.jsx';
import { APP_ROUTES, ROLES } from '../utils/constants.js';
import { ProtectedRoute } from './ProtectedRoute.jsx';
import { PublicOnlyRoute } from './PublicOnlyRoute.jsx';
import { RoleRoute } from './RoleRoute.jsx';

export function AppRoutes() {
  return (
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
                phaseLabel="Phases 8–11"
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
                  phaseLabel="Future phase"
                />
              }
            />
          </Route>
        </Route>

        <Route path={APP_ROUTES.FORBIDDEN} element={<ForbiddenPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
