import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  createTaskRequest: vi.fn(),
  updateTaskRequest: vi.fn(),
  updateTaskStatusRequest: vi.fn(),
}));

const ACTIVE_PROJECT = {
  id: 'p1',
  name: 'Kanban Alpha',
  status: 'Active',
  manager: { id: 'pm1', name: 'PM One' },
  members: [
    { id: 'd1', name: 'Dev One' },
    { id: 'd2', name: 'Dev Two' },
  ],
};

const SAMPLE_TASKS = [
  {
    id: 't2',
    project: { id: 'p1', name: 'Kanban Alpha', status: 'Active', manager: 'pm1' },
    title: 'Second Todo',
    status: 'Todo',
    priority: 'Low',
    assignee: { id: 'd2', name: 'Dev Two' },
    deadline: null,
    position: 1,
    isOverdue: false,
    createdAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 't1',
    project: { id: 'p1', name: 'Kanban Alpha', status: 'Active', manager: 'pm1' },
    title: 'First Todo',
    status: 'Todo',
    priority: 'High',
    assignee: { id: 'd1', name: 'Dev One' },
    deadline: '2025-01-01T00:00:00.000Z',
    position: 0,
    isOverdue: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 't3',
    project: { id: 'p1', name: 'Kanban Alpha', status: 'Active', manager: 'pm1' },
    title: 'Review Me',
    status: 'In Review',
    priority: 'Critical',
    assignee: { id: 'd1', name: 'Dev One' },
    deadline: '2026-12-30T00:00:00.000Z',
    position: 0,
    isOverdue: false,
    createdAt: '2026-12-03T00:00:00.000Z',
  },
];

function createDataTransfer() {
  const store = {};
  return {
    effectAllowed: 'move',
    dropEffect: 'move',
    setData: (key, val) => {
      store[key] = val;
    },
    getData: (key) => store[key] || '',
  };
}

function renderKanbanAs(role, userId) {
  authService.getCurrentUserRequest.mockResolvedValue({
    id: userId,
    name: role === 'project_manager' ? 'PM One' : 'Dev One',
    email: `${role}@issueflow.test`,
    role,
  });

  return render(
    <MemoryRouter initialEntries={['/kanban']}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('KanbanPage & KanbanBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectService.listProjectsRequest.mockResolvedValue({
      projects: [ACTIVE_PROJECT],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    projectService.getProjectByIdRequest.mockResolvedValue(ACTIVE_PROJECT);
    taskService.listTasksRequest.mockResolvedValue({
      tasks: SAMPLE_TASKS,
      meta: { page: 1, limit: 100, total: 3, totalPages: 1 },
    });
  });

  it('renders 4 columns grouped and ordered by task position', async () => {
    renderKanbanAs('project_manager', 'pm1');

    const todoCol = await screen.findByRole('region', { name: 'Todo column' });
    const inProgressCol = screen.getByRole('region', { name: 'In Progress column' });
    const inReviewCol = screen.getByRole('region', { name: 'In Review column' });
    const completedCol = screen.getByRole('region', { name: 'Completed column' });

    const todoCards = within(todoCol).getAllByRole('article');
    expect(todoCards.map((c) => c.getAttribute('data-task-id'))).toEqual(['t1', 't2']);
    expect(within(inProgressCol).getByText('No tasks in In Progress')).toBeInTheDocument();
    expect(within(inReviewCol).getByText('Review Me')).toBeInTheDocument();
    expect(within(completedCol).getByText('No tasks in Completed')).toBeInTheDocument();
  });

  it('supports drag-and-drop via PATCH /tasks/:id/status (never general update endpoint)', async () => {
    taskService.updateTaskStatusRequest.mockResolvedValue({
      ...SAMPLE_TASKS[1],
      status: 'In Progress',
      position: 0,
    });

    renderKanbanAs('project_manager', 'pm1');
    const card = (await screen.findByText('First Todo')).closest('article');
    const inProgressCol = screen.getByRole('region', { name: 'In Progress column' });
    const dt = createDataTransfer();

    fireEvent.dragStart(card, { dataTransfer: dt });
    fireEvent.dragOver(inProgressCol, { dataTransfer: dt });
    fireEvent.drop(inProgressCol, { dataTransfer: dt });

    await waitFor(() => {
      expect(taskService.updateTaskStatusRequest).toHaveBeenCalledWith('t1', {
        status: 'In Progress',
        position: 0,
      });
    });
    expect(taskService.updateTaskRequest).not.toHaveBeenCalled();
    expect(within(inProgressCol).getByText('First Todo')).toBeInTheDocument();
  });

  it('rolls back optimistic move and displays error alert when API rejects', async () => {
    taskService.updateTaskStatusRequest.mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          error: {
            code: 'TRANSITION_NOT_ALLOWED',
            message: 'Your role is not permitted to perform this transition.',
          },
        },
      },
    });

    renderKanbanAs('project_manager', 'pm1');
    const todoCol = await screen.findByRole('region', { name: 'Todo column' });
    const inProgressCol = screen.getByRole('region', { name: 'In Progress column' });
    const card = within(todoCol).getByText('First Todo').closest('article');
    const dt = createDataTransfer();

    fireEvent.dragStart(card, { dataTransfer: dt });
    fireEvent.dragOver(inProgressCol, { dataTransfer: dt });
    fireEvent.drop(inProgressCol, { dataTransfer: dt });

    expect(
      await screen.findByText('Your role is not permitted to perform this transition.'),
    ).toBeInTheDocument();
    // Card must be rolled back into Todo column
    expect(within(todoCol).getByText('First Todo')).toBeInTheDocument();
  });

  it('restricts Developer dragging to assigned tasks and permitted workflow transitions', async () => {
    const user = userEvent.setup();
    renderKanbanAs('developer', 'd1');

    const myTodoCard = (await screen.findByText('First Todo')).closest('article');
    const otherTodoCard = screen.getByText('Second Todo').closest('article');
    const myReviewCard = screen.getByText('Review Me').closest('article');
    const completedCol = screen.getByRole('region', { name: 'Completed column' });

    expect(myTodoCard).toHaveAttribute('draggable', 'true');
    expect(otherTodoCard).toHaveAttribute('draggable', 'false');
    // Developer cannot move In Review -> Completed via dropdown or drag
    expect(screen.queryByLabelText('Move Review Me to status')).not.toBeInTheDocument();

    const dt = createDataTransfer();
    fireEvent.dragStart(myReviewCard, { dataTransfer: dt });
    fireEvent.dragOver(completedCol, { dataTransfer: dt });
    fireEvent.drop(completedCol, { dataTransfer: dt });

    expect(
      await screen.findByText(/not permitted to move "Review Me" from In Review to Completed/i),
    ).toBeInTheDocument();
    expect(taskService.updateTaskStatusRequest).not.toHaveBeenCalled();

    // Accessible dropdown fallback works for permitted Todo -> In Progress move
    taskService.updateTaskStatusRequest.mockResolvedValue({
      ...SAMPLE_TASKS[1],
      status: 'In Progress',
      position: 0,
    });
    await user.selectOptions(screen.getByLabelText('Move First Todo to status'), 'In Progress');
    await waitFor(() => {
      expect(taskService.updateTaskStatusRequest).toHaveBeenCalledWith('t1', {
        status: 'In Progress',
        position: 0,
      });
    });
  });

  it('locks board when selected project is Archived and renders empty/error states', async () => {
    projectService.listProjectsRequest.mockResolvedValueOnce({
      projects: [{ ...ACTIVE_PROJECT, status: 'Archived' }],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    projectService.getProjectByIdRequest.mockResolvedValueOnce({
      ...ACTIVE_PROJECT,
      status: 'Archived',
    });

    const { unmount } = renderKanbanAs('project_manager', 'pm1');
    expect(await screen.findByText(/this project is archived and read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New Task' })).not.toBeInTheDocument();
    expect(screen.getByText('First Todo').closest('article')).toHaveAttribute('draggable', 'false');
    unmount();

    // Empty projects state
    projectService.listProjectsRequest.mockResolvedValueOnce({
      projects: [],
      meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
    });
    const { unmount: unmountEmpty } = renderKanbanAs('developer', 'd1');
    expect(await screen.findByText('No projects available')).toBeInTheDocument();
    unmountEmpty();

    // Error state
    projectService.listProjectsRequest.mockRejectedValueOnce({
      response: { status: 500, data: { error: { message: 'Server unavailable' } } },
    });
    renderKanbanAs('project_manager', 'pm1');
    expect(await screen.findByText('Server unavailable')).toBeInTheDocument();
  });

  it('omits position when moving cards across columns while filters are active', async () => {
    const user = userEvent.setup();
    taskService.updateTaskStatusRequest.mockResolvedValue({
      ...SAMPLE_TASKS[1],
      status: 'In Progress',
      position: 5,
    });

    renderKanbanAs('project_manager', 'pm1');
    await screen.findByText('First Todo');

    await user.selectOptions(screen.getByLabelText('Filter by priority'), 'High');
    expect(await screen.findByText(/filters are active/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Move First Todo to status'), 'In Progress');
    await waitFor(() => {
      expect(taskService.updateTaskStatusRequest).toHaveBeenCalledWith('t1', {
        status: 'In Progress',
      });
    });
  });
});
