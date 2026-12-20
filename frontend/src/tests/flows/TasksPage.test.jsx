import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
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
  getTaskByIdRequest: vi.fn(),
  createTaskRequest: vi.fn(),
  updateTaskRequest: vi.fn(),
  updateTaskStatusRequest: vi.fn(),
  deleteTaskRequest: vi.fn(),
}));

const SAMPLE_PROJECT = {
  id: 'p1',
  name: 'IssueFlow Core',
  status: 'Active',
  manager: { id: 'pm1', name: 'PM One' },
  members: [{ id: 'd1', name: 'Dev One' }],
};

const SAMPLE_TASK = {
  id: 't1',
  project: { id: 'p1', name: 'IssueFlow Core', status: 'Active', manager: 'pm1' },
  title: 'Implement Task API',
  description: 'Build endpoints and state machine',
  status: 'In Review',
  priority: 'High',
  assignee: { id: 'd1', name: 'Dev One', email: 'dev1@issueflow.test', role: 'developer' },
  createdBy: { id: 'pm1', name: 'PM One' },
  deadline: '2026-12-30T00:00:00.000Z',
  completedAt: null,
  position: 0,
  isOverdue: false,
  activities: [
    {
      id: 'a1',
      summary: 'Moved task "Implement Task API" from In Progress to In Review',
      action: 'STATUS_CHANGED',
      actor: { name: 'Dev One' },
      createdAt: '2026-12-20T05:00:00.000Z',
    },
  ],
};

function renderAt(path, role, userId) {
  authService.getCurrentUserRequest.mockResolvedValue({
    id: userId,
    name: role === 'project_manager' ? 'PM One' : 'Dev One',
    email: `${role}@issueflow.test`,
    role,
  });

  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Tasks pages (list & detail workflow)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectService.listProjectsRequest.mockResolvedValue({
      projects: [SAMPLE_PROJECT],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    projectService.getProjectByIdRequest.mockResolvedValue(SAMPLE_PROJECT);
    taskService.listTasksRequest.mockResolvedValue({
      tasks: [SAMPLE_TASK],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    });
    taskService.getTaskByIdRequest.mockResolvedValue(SAMPLE_TASK);
  });

  it('lists tasks, filters by status, and hides New Task from Developers', async () => {
    const user = userEvent.setup();
    renderAt('/tasks', 'developer', 'd1');

    expect(await screen.findByText('Implement Task API')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New Task' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by status'), 'In Review');
    await waitFor(() => {
      expect(taskService.listTasksRequest).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'In Review' }),
        expect.any(Object),
      );
    });
  });

  it('validates and creates a task for Project Managers', async () => {
    const user = userEvent.setup();
    taskService.createTaskRequest.mockResolvedValue(SAMPLE_TASK);

    renderAt('/tasks', 'project_manager', 'pm1');
    await screen.findByText('Implement Task API');

    await user.click(screen.getByRole('button', { name: 'New Task' }));
    await user.click(screen.getByRole('button', { name: 'Create Task' }));
    expect(screen.getByText('Please select a project.')).toBeInTheDocument();
    expect(screen.getByText('Task title must be at least 2 characters.')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/^project/i), 'p1');
    await user.type(screen.getByLabelText(/^title/i), 'Write unit tests');
    await user.selectOptions(screen.getByLabelText(/^priority$/i), 'High');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Dev One' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/assignee/i), 'd1');
    await user.click(screen.getByRole('button', { name: 'Create Task' }));

    await waitFor(() => {
      expect(taskService.createTaskRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          project: 'p1',
          title: 'Write unit tests',
          priority: 'High',
          assignee: 'd1',
        }),
      );
    });
  });

  it('enforces Developer vs PM workflow buttons on TaskDetailPage', async () => {
    const user = userEvent.setup();

    // Assigned Developer viewing an In Review task sees NO approve/send-back buttons
    const { unmount } = renderAt('/tasks/t1', 'developer', 'd1');
    expect(await screen.findByRole('heading', { name: 'Implement Task API' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to Completed' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to In Progress' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Moved task "Implement Task API" from In Progress to In Review'),
    ).toBeInTheDocument();

    unmount();

    // PM viewing the same In Review task CAN approve Completed or return to In Progress
    taskService.updateTaskStatusRequest.mockResolvedValue({
      ...SAMPLE_TASK,
      status: 'Completed',
      completedAt: '2026-12-20T06:00:00.000Z',
    });

    renderAt('/tasks/t1', 'project_manager', 'pm1');
    expect(await screen.findByRole('button', { name: 'Move to Completed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to In Progress' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Move to Completed' }));
    await waitFor(() => {
      expect(taskService.updateTaskStatusRequest).toHaveBeenCalledWith('t1', {
        status: 'Completed',
      });
    });
    expect(await screen.findByText('Task moved to "Completed".')).toBeInTheDocument();
  });

  it('shows only Move to In Progress for an assigned Developer when task is Todo', async () => {
    taskService.getTaskByIdRequest.mockResolvedValue({
      ...SAMPLE_TASK,
      status: 'Todo',
    });

    renderAt('/tasks/t1', 'developer', 'd1');
    expect(await screen.findByRole('button', { name: 'Move to In Progress' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to In Review' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to Completed' })).not.toBeInTheDocument();
  });
});
