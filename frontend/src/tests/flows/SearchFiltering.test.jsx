import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { AppRoutes } from '../../routes/AppRoutes.jsx';
import * as authService from '../../services/auth.service.js';
import * as projectService from '../../services/project.service.js';
import * as taskService from '../../services/task.service.js';

vi.mock('../../services/auth.service.js', () => ({
  getCurrentUserRequest: vi.fn(),
  loginRequest: vi.fn(),
  logoutRequest: vi.fn(),
  refreshRequest: vi.fn(),
}));

vi.mock('../../services/project.service.js', () => ({
  listProjectsRequest: vi.fn(),
  getProjectByIdRequest: vi.fn(),
}));

vi.mock('../../services/task.service.js', () => ({
  listTasksRequest: vi.fn(),
  createTaskRequest: vi.fn(),
  updateTaskRequest: vi.fn(),
  updateTaskStatusRequest: vi.fn(),
}));

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-search">{location.search}</div>;
}

const SAMPLE_PROJECT = {
  id: 'p1',
  name: 'Alpha Board',
  status: 'Active',
  manager: { id: 'pm1', name: 'PM One' },
  members: [{ id: 'd1', name: 'Dev One' }],
};

function renderWithLocation(path) {
  authService.getCurrentUserRequest.mockResolvedValue({
    id: 'pm1',
    name: 'PM One',
    email: 'pm1@issueflow.test',
    role: 'project_manager',
  });

  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
        <LocationDisplay />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Phase 13 – Debounced search, sorting, URL sync & backend Kanban filtering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectService.listProjectsRequest.mockResolvedValue({
      projects: [SAMPLE_PROJECT],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    projectService.getProjectByIdRequest.mockResolvedValue(SAMPLE_PROJECT);
    taskService.listTasksRequest.mockResolvedValue({
      tasks: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    });
  });

  it('restores filters/sort/page from URL params, syncs changes, and resets page to 1 on sort/filter change', async () => {
    const user = userEvent.setup();
    renderWithLocation(
      '/tasks?status=In+Review&priority=High&sortBy=deadline&sortOrder=asc&page=2',
    );

    await waitFor(() => {
      expect(taskService.listTasksRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 2,
          status: 'In Review',
          priority: 'High',
          sortBy: 'deadline',
          sortOrder: 'asc',
        }),
        expect.any(Object),
      );
    });

    await user.selectOptions(screen.getByLabelText('Sort by'), 'title:asc');

    await waitFor(() => {
      expect(taskService.listTasksRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          status: 'In Review',
          priority: 'High',
          sortBy: 'title',
          sortOrder: 'asc',
        }),
        expect.any(Object),
      );
    });

    const search = screen.getByTestId('current-search').textContent;
    expect(search).toContain('sortBy=title');
    expect(search).toContain('sortOrder=asc');
    expect(search).not.toContain('page=2');
  });

  it('debounces search input before calling backend API on TasksListPage', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    try {
      renderWithLocation('/tasks');
      await waitFor(() => expect(taskService.listTasksRequest).toHaveBeenCalledTimes(1));

      const searchInput = screen.getByLabelText('Search tasks');
      await user.type(searchInput, 'auth');

      // Immediately after typing, debounce has not fired yet
      expect(taskService.listTasksRequest).toHaveBeenCalledTimes(1);

      await act(async () => {
        vi.advanceTimersByTime(350);
      });

      await waitFor(() => {
        expect(taskService.listTasksRequest).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: 'auth', page: 1 }),
          expect.any(Object),
        );
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends Kanban filters (search, priority, assignee) to backend API and syncs URL params', async () => {
    const user = userEvent.setup();
    renderWithLocation('/kanban?project=p1');

    await waitFor(() => {
      expect(taskService.listTasksRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          project: 'p1',
          limit: 100,
          sortBy: 'position',
          sortOrder: 'asc',
        }),
        expect.any(Object),
      );
    });

    await user.selectOptions(screen.getByLabelText('Filter by priority'), 'Critical');
    await waitFor(() => {
      expect(taskService.listTasksRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          project: 'p1',
          priority: 'Critical',
        }),
        expect.any(Object),
      );
    });

    expect(screen.getByTestId('current-search').textContent).toContain('priority=Critical');
  });
});
