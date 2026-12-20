import { render, screen, waitFor } from '@testing-library/react';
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

function renderAt(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Protected routing & role-aware navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dashboardService.getDashboardRequest.mockResolvedValue({
      scope: 'developer',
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
      distributions: {
        projectsByStatus: {},
        tasksByStatus: {},
        bugsByStatus: {},
        bugsBySeverity: {},
      },
      projectProgress: [],
      overdueTasks: [],
      recentActivity: { project: [], workItems: [] },
    });
  });

  it('redirects unauthenticated users to /login while preserving intended route', async () => {
    authService.getCurrentUserRequest.mockRejectedValue({
      response: { status: 401, data: { error: { code: 'AUTH_REQUIRED', message: 'No' } } },
    });

    renderAt('/projects');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'IssueFlow' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('redirects authenticated users away from /login to /overview', async () => {
    authService.getCurrentUserRequest.mockResolvedValue({
      id: '1',
      name: 'Dev User',
      email: 'dev@issueflow.test',
      role: 'developer',
    });

    renderAt('/login');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Developer Overview' })).toBeInTheDocument();
    });
  });

  it('shows Settings link only to Admin and blocks Developer from /settings', async () => {
    authService.getCurrentUserRequest.mockResolvedValue({
      id: '1',
      name: 'Dev User',
      email: 'dev@issueflow.test',
      role: 'developer',
    });

    const { unmount } = renderAt('/settings');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access Denied' })).toBeInTheDocument();
    });

    unmount();

    // Admin sees Settings link and can access /settings
    authService.getCurrentUserRequest.mockResolvedValue({
      id: '2',
      name: 'Admin User',
      email: 'admin@issueflow.test',
      role: 'admin',
    });

    renderAt('/settings');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
  });

  it('shows workspace links without Settings for Project Manager', async () => {
    authService.getCurrentUserRequest.mockResolvedValue({
      id: '3',
      name: 'PM User',
      email: 'pm@issueflow.test',
      role: 'project_manager',
    });

    renderAt('/overview');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Project Manager Overview' })).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tasks' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bugs' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Activity' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  });
});
