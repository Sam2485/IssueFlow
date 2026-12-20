import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Bug, CheckSquare, Clock, FolderKanban, RefreshCw, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DistributionCard } from '../../components/dashboard/DistributionCard.jsx';
import { OverdueTasksCard } from '../../components/dashboard/OverdueTasksCard.jsx';
import { ProjectProgressCard } from '../../components/dashboard/ProjectProgressCard.jsx';
import { RecentActivityCard } from '../../components/dashboard/RecentActivityCard.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { getDashboardRequest } from '../../services/dashboard.service.js';
import {
  APP_ROUTES,
  BUG_SEVERITIES,
  BUG_SEVERITY_CLASSES,
  BUG_SEVERITY_VALUES,
  BUG_STATUS_VALUES,
  BUG_STATUSES,
  PROJECT_STATUS_VALUES,
  ROLE_LABELS,
  ROLES,
  TASK_STATUS_VALUES,
  TASK_STATUSES,
} from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';

const SCOPE_COPY = Object.freeze({
  [ROLES.ADMIN]: {
    title: 'Admin Overview',
    description: 'Organization-wide project delivery, defect health, users, and recent activity.',
  },
  [ROLES.PROJECT_MANAGER]: {
    title: 'Project Manager Overview',
    description: 'Metrics, overdue work, and activity across projects you manage.',
  },
  [ROLES.DEVELOPER]: {
    title: 'Developer Overview',
    description: 'Your assigned tasks, bugs, deadlines, and joined-project activity.',
  },
});

export function OverviewPage() {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(
    async (signal) => {
      if (!user?.role) {
        return;
      }
      setIsLoading(true);
      setError(null);
      try {
        const data = await getDashboardRequest(
          user.role,
          { activityLimit: 8, projectLimit: 6, overdueLimit: 5 },
          { signal },
        );
        setDashboard(data);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load dashboard analytics.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [user?.role],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const copy = SCOPE_COPY[user?.role] ?? {
    title: 'Overview',
    description: 'Workspace summary and live metrics.',
  };

  if (isLoading) {
    return (
      <div>
        <PageHeader title={copy.title} description={copy.description} />
        <div className="card">
          <div className="card__body loading-state" role="status">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading dashboard metrics...</span>
          </div>
        </div>
      </div>
    );
  }

  if (error && !dashboard) {
    return (
      <div>
        <PageHeader title={copy.title} description={copy.description} />
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => loadDashboard()}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!dashboard) {
    return null;
  }

  const { summary, distributions, projectProgress, overdueTasks, recentActivity } = dashboard;
  const isAdmin = dashboard.scope === ROLES.ADMIN;
  const isDeveloper = dashboard.scope === ROLES.DEVELOPER;

  const projectStatusItems = PROJECT_STATUS_VALUES.map((status) => ({
    label: status,
    count: distributions.projectsByStatus[status] ?? 0,
    barVariant: status === 'Completed' ? 'progress-bar--success' : '',
  }));

  const taskStatusItems = TASK_STATUS_VALUES.map((status) => ({
    label: status,
    count: distributions.tasksByStatus[status] ?? 0,
    barVariant: status === TASK_STATUSES.COMPLETED ? 'progress-bar--success' : '',
  }));

  const completedVsPendingItems = [
    {
      label: 'Completed Tasks',
      count: summary.completedTasks,
      barVariant: 'progress-bar--success',
    },
    {
      label: 'Pending Tasks',
      count: summary.pendingTasks,
      barVariant: 'progress-bar--warning',
    },
  ];

  const bugStatusItems = BUG_STATUS_VALUES.map((status) => ({
    label: status,
    count: distributions.bugsByStatus[status] ?? 0,
    barVariant:
      status === BUG_STATUSES.RESOLVED || status === BUG_STATUSES.CLOSED
        ? 'progress-bar--success'
        : status === BUG_STATUSES.OPEN
          ? 'progress-bar--warning'
          : '',
  }));

  const bugSeverityItems = BUG_SEVERITY_VALUES.map((severity) => ({
    label: severity,
    count: distributions.bugsBySeverity[severity] ?? 0,
    className: `priority-indicator ${BUG_SEVERITY_CLASSES[severity] ?? ''}`,
    barVariant:
      severity === BUG_SEVERITIES.HIGH || severity === BUG_SEVERITIES.CRITICAL
        ? 'progress-bar--warning'
        : '',
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          <>
            <Link to={APP_ROUTES.PROJECTS} className="btn btn--secondary btn--sm">
              View Projects
            </Link>
            <Link to={APP_ROUTES.TASKS} className="btn btn--secondary btn--sm">
              View Tasks
            </Link>
            <Link to={APP_ROUTES.BUGS} className="btn btn--secondary btn--sm">
              View Bugs
            </Link>
            {isAdmin && (
              <Link to={APP_ROUTES.ADMIN_USERS} className="btn btn--secondary btn--sm">
                Manage Users
              </Link>
            )}
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => loadDashboard()}
              aria-label="Refresh dashboard"
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {error && (
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
      )}

      <section className="grid-stats" aria-label="Key metrics">
        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">Projects</span>
            <span className="stat-card__icon" aria-hidden="true">
              <FolderKanban size={18} />
            </span>
          </div>
          <div className="stat-card__value">{summary.totalProjects}</div>
          <span className="stat-card__meta">{summary.activeProjects} active</span>
        </div>

        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">{isDeveloper ? 'Assigned Tasks' : 'Tasks'}</span>
            <span className="stat-card__icon stat-card__icon--success" aria-hidden="true">
              <CheckSquare size={18} />
            </span>
          </div>
          <div className="stat-card__value">{summary.totalTasks}</div>
          <span className="stat-card__meta">
            {summary.completedTasks} completed ({summary.overallTaskCompletionPercent}%)
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">Overdue Tasks</span>
            <span className="stat-card__icon stat-card__icon--warning" aria-hidden="true">
              <Clock size={18} />
            </span>
          </div>
          <div className="stat-card__value">{summary.overdueTasks}</div>
          <span className="stat-card__meta">{summary.pendingTasks} pending overall</span>
        </div>

        <div className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__label">{isDeveloper ? 'Assigned Bugs' : 'Open Bugs'}</span>
            <span className="stat-card__icon stat-card__icon--danger" aria-hidden="true">
              <Bug size={18} />
            </span>
          </div>
          <div className="stat-card__value">{summary.openBugs}</div>
          <span className="stat-card__meta">{summary.totalBugs} total tracked</span>
        </div>
      </section>

      {isAdmin && summary.users && (
        <section className="card" aria-label="User summary">
          <div className="card__header">
            <div className="flex items-center gap-2">
              <Users size={18} aria-hidden="true" />
              <h2 className="card__title">Organization Users</h2>
            </div>
            <Link to={APP_ROUTES.ADMIN_USERS} className="text-link text-body-sm">
              Manage users
            </Link>
          </div>
          <div className="card__body grid-stats">
            <div>
              <div className="text-caption">Total Users</div>
              <div className="text-h2 text-tabular mt-1">{summary.users.total}</div>
              <div className="text-caption text-muted">
                {summary.users.active} active · {summary.users.inactive} inactive
              </div>
            </div>
            <div>
              <div className="text-caption">{ROLE_LABELS[ROLES.ADMIN]}s</div>
              <div className="text-h2 text-tabular mt-1">{summary.users.byRole.admin}</div>
            </div>
            <div>
              <div className="text-caption">{ROLE_LABELS[ROLES.PROJECT_MANAGER]}s</div>
              <div className="text-h2 text-tabular mt-1">
                {summary.users.byRole.project_manager}
              </div>
            </div>
            <div>
              <div className="text-caption">{ROLE_LABELS[ROLES.DEVELOPER]}s</div>
              <div className="text-h2 text-tabular mt-1">{summary.users.byRole.developer}</div>
            </div>
          </div>
        </section>
      )}

      <div className="grid-dashboard">
        <DistributionCard
          title="Completed vs Pending Tasks"
          subtitle="Overall delivery balance across scoped tasks."
          items={completedVsPendingItems}
          total={summary.totalTasks}
          emptyMessage="No tasks in this scope yet."
        />
        <DistributionCard
          title="Project Status Distribution"
          subtitle="Breakdown of projects by lifecycle status."
          items={projectStatusItems}
          total={summary.totalProjects}
          emptyMessage="No projects in this scope yet."
        />
        <DistributionCard
          title="Task Status Distribution"
          subtitle="Current workflow stage across scoped tasks."
          items={taskStatusItems}
          total={summary.totalTasks}
          emptyMessage="No tasks in this scope yet."
        />
        <div className="flex flex-col gap-4">
          <DistributionCard
            title="Bug Status Distribution"
            subtitle="Open through closed defect tracking."
            items={bugStatusItems}
            total={summary.totalBugs}
            emptyMessage="No bugs in this scope yet."
          />
          <DistributionCard
            title="Bug Severity Distribution"
            subtitle="Impact breakdown of reported defects."
            items={bugSeverityItems}
            total={summary.totalBugs}
            emptyMessage="No bugs in this scope yet."
          />
        </div>
      </div>

      <div className="grid-dashboard">
        <ProjectProgressCard projects={projectProgress} isDeveloper={isDeveloper} />
        <OverdueTasksCard tasks={overdueTasks} totalOverdue={summary.overdueTasks} />
      </div>

      <div className="grid-dashboard">
        <RecentActivityCard
          title="Recent Project Activity"
          subtitle="Project creation, updates, member changes, and archive events."
          entries={recentActivity.project}
          emptyMessage="No project activity recorded yet."
        />
        <RecentActivityCard
          title="Recent Task & Bug Activity"
          subtitle="Latest workflow transitions, assignments, and reports."
          entries={recentActivity.workItems}
          emptyMessage="No task or bug activity recorded yet."
        />
      </div>
    </div>
  );
}
