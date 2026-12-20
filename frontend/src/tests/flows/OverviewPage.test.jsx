import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { AppRoutes } from '../../routes/AppRoutes.jsx';
import * as authService from '../../services/auth.service.js';
import * as dashboardService from '../../services/dashboard.service.js';

vi.mock('../../services/auth.service.js', () => ({
  getCurrentUserRequest: vi.fn(),
  loginRequest: vi.fn(),
  logoutRequest: vi.fn(),
  refreshRequest: vi.fn(),
}));

vi.mock('../../services/dashboard.service.js', () => ({
  getDashboardRequest: vi.fn(),
}));

const EMPTY_DISTRIBUTIONS = {
  projectsByStatus: { Planning: 0, Active: 0, 'On Hold': 0, Completed: 0, Archived: 0 },
  tasksByStatus: { Todo: 0, 'In Progress': 0, 'In Review': 0, Completed: 0 },
  bugsByStatus: { Open: 0, 'In Progress': 0, 'In Review': 0, Resolved: 0, Closed: 0 },
  bugsBySeverity: { Low: 0, Medium: 0, High: 0, Critical: 0 },
};

const POPULATED_ADMIN_DASHBOARD = {
  scope: 'admin',
  summary: {
    totalProjects: 2,
    activeProjects: 1,
    totalTasks: 4,
    completedTasks: 1,
    pendingTasks: 3,
    overdueTasks: 1,
    overallTaskCompletionPercent: 25,
    totalBugs: 2,
    openBugs: 1,
    users: {
      total: 6,
      active: 5,
      inactive: 1,
      byRole: { admin: 1, project_manager: 2, developer: 3 },
    },
  },
  distributions: {
    projectsByStatus: { Planning: 1, Active: 1, 'On Hold': 0, Completed: 0, Archived: 0 },
    tasksByStatus: { Todo: 1, 'In Progress': 1, 'In Review': 1, Completed: 1 },
    bugsByStatus: { Open: 1, 'In Progress': 0, 'In Review': 0, Resolved: 0, Closed: 1 },
    bugsBySeverity: { Low: 1, Medium: 0, High: 0, Critical: 1 },
  },
  projectProgress: [
    {
      id: 'p1',
      name: 'Alpha Platform',
      status: 'Active',
      deadline: '2026-12-31T00:00:00.000Z',
      totalTasks: 4,
      completedTasks: 1,
      openBugs: 1,
      progressPercent: 25,
    },
  ],
  overdueTasks: [
    {
      id: 't1',
      title: 'Fix Rate Limiter',
      status: 'In Progress',
      priority: 'Critical',
      deadline: '2025-02-01T00:00:00.000Z',
      project: { id: 'p1', name: 'Alpha Platform' },
      assignee: { id: 'd1', name: 'Dev One' },
    },
  ],
  recentActivity: {
    project: [
      {
        id: 'a1',
        project: { id: 'p1', name: 'Alpha Platform' },
        entityType: 'project',
        entityId: 'p1',
        actor: { id: 'pm1', name: 'PM One' },
        action: 'CREATED',
        summary: 'Created project Alpha Platform',
        createdAt: '2026-12-20T05:00:00.000Z',
      },
    ],
    workItems: [
      {
        id: 'a2',
        project: null,
        entityType: 'bug',
        entityId: 'b1',
        actor: { id: 'd1', name: 'Dev One' },
        action: 'DELETED',
        summary: 'Deleted legacy bug',
        createdAt: '2026-12-20T06:00:00.000Z',
      },
    ],
  },
};

function renderOverview(role) {
  authService.getCurrentUserRequest.mockResolvedValue({
    id: 'u1',
    name: 'Test User',
    email: `${role}@issueflow.test`,
    role,
  });

  return render(
    <MemoryRouter initialEntries={['/overview']}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('OverviewPage (role-based dashboards & analytics)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading state then renders Admin org-wide metrics, user summary, links, and orphaned activity fallback', async () => {
    let resolveReq;
    dashboardService.getDashboardRequest.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReq = resolve;
        }),
    );

    renderOverview('admin');
    expect(await screen.findByText('Loading dashboard metrics...')).toBeInTheDocument();

    resolveReq(POPULATED_ADMIN_DASHBOARD);

    expect(await screen.findByRole('heading', { name: 'Admin Overview' })).toBeInTheDocument();
    expect(dashboardService.getDashboardRequest).toHaveBeenCalledWith(
      'admin',
      { activityLimit: 8, projectLimit: 6, overdueLimit: 5 },
      expect.any(Object),
    );
    expect(screen.getByText('Organization Users')).toBeInTheDocument();
    expect(screen.getByText('5 active · 1 inactive')).toBeInTheDocument();
    expect(screen.getByText('1 completed (25%)')).toBeInTheDocument();
    expect(screen.getByText('25% (1/4 tasks)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Platform' })).toHaveAttribute(
      'href',
      '/projects/p1',
    );
    expect(screen.getByRole('link', { name: 'Fix Rate Limiter' })).toHaveAttribute(
      'href',
      '/tasks/t1',
    );
    expect(screen.getByText('Created project Alpha Platform')).toBeInTheDocument();
    expect(screen.getByText('Deleted legacy bug')).toBeInTheDocument();
    expect(screen.getByText('Deleted project')).toBeInTheDocument();
  });

  it('renders Developer scope without Organization Users card', async () => {
    dashboardService.getDashboardRequest.mockResolvedValue({
      ...POPULATED_ADMIN_DASHBOARD,
      scope: 'developer',
      summary: {
        totalProjects: 1,
        activeProjects: 1,
        totalTasks: 2,
        completedTasks: 1,
        pendingTasks: 1,
        overdueTasks: 0,
        overallTaskCompletionPercent: 50,
        totalBugs: 1,
        openBugs: 1,
      },
      overdueTasks: [],
    });

    renderOverview('developer');

    expect(await screen.findByRole('heading', { name: 'Developer Overview' })).toBeInTheDocument();
    expect(await screen.findByText('Assigned Tasks')).toBeInTheDocument();
    expect(screen.queryByText('Organization Users')).not.toBeInTheDocument();
    expect(screen.getByText('Assigned Bugs')).toBeInTheDocument();
    expect(screen.getByText('No overdue tasks')).toBeInTheDocument();
  });

  it('renders empty state cleanly for Project Manager with zero records', async () => {
    dashboardService.getDashboardRequest.mockResolvedValue({
      scope: 'project_manager',
      summary: {
        totalProjects: 0,
        activeProjects: 0,
        totalTasks: 0,
        completedTasks: 0,
        pendingTasks: 0,
        overdueTasks: 0,
        overallTaskCompletionPercent: 0,
        totalBugs: 0,
        openBugs: 0,
      },
      distributions: EMPTY_DISTRIBUTIONS,
      projectProgress: [],
      overdueTasks: [],
      recentActivity: { project: [], workItems: [] },
    });

    renderOverview('project_manager');

    expect(
      await screen.findByRole('heading', { name: 'Project Manager Overview' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(screen.getByText('No overdue tasks')).toBeInTheDocument();
    expect(screen.getByText('No project activity recorded yet.')).toBeInTheDocument();
    expect(screen.getByText('No task or bug activity recorded yet.')).toBeInTheDocument();
  });

  it('displays API error alert and supports retry', async () => {
    const user = userEvent.setup();
    dashboardService.getDashboardRequest
      .mockRejectedValueOnce({
        response: { data: { error: { message: 'Analytics service unavailable.' } } },
      })
      .mockResolvedValueOnce({
        ...POPULATED_ADMIN_DASHBOARD,
        scope: 'project_manager',
        summary: {
          ...POPULATED_ADMIN_DASHBOARD.summary,
          users: undefined,
        },
      });

    renderOverview('project_manager');

    expect(await screen.findByRole('alert')).toHaveTextContent('Analytics service unavailable.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Alpha Platform' })).toBeInTheDocument();
    });
    expect(dashboardService.getDashboardRequest).toHaveBeenCalledTimes(2);
  });
});
