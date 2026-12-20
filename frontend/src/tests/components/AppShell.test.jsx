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

describe('AppShell layout & user menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authService.getCurrentUserRequest.mockResolvedValue({
      id: '1',
      name: 'Taylor Manager',
      email: 'taylor@issueflow.test',
      role: 'project_manager',
    });
    authService.logoutRequest.mockResolvedValue({ success: true });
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

  it('toggles mobile sidebar drawer and closes with Escape', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/overview']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const sidebar = await screen.findByRole('complementary', { name: /primary navigation/i });
    expect(sidebar).not.toHaveClass('sidebar--open');

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(sidebar).toHaveClass('sidebar--open');

    await user.keyboard('{Escape}');
    expect(sidebar).not.toHaveClass('sidebar--open');
  });

  it('opens user profile menu, closes on Escape, and signs out to /login', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/overview']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const trigger = await screen.findByRole('button', { name: 'Open user profile menu' });
    await user.click(trigger);

    expect(screen.getByRole('menu', { name: 'User menu' })).toBeInTheDocument();
    expect(screen.getByText('taylor@issueflow.test')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: 'User menu' })).not.toBeInTheDocument();

    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: /sign out/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    });
    expect(authService.logoutRequest).toHaveBeenCalledTimes(1);
  });
});
