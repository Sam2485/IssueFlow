import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { AppRoutes } from '../../routes/AppRoutes.jsx';
import * as authService from '../../services/auth.service.js';
import * as projectService from '../../services/project.service.js';
import * as userService from '../../services/user.service.js';

vi.mock('../../services/auth.service.js', () => ({
  getCurrentUserRequest: vi.fn(),
  loginRequest: vi.fn(),
  logoutRequest: vi.fn(),
  refreshRequest: vi.fn(),
}));

vi.mock('../../services/project.service.js', () => ({
  listProjectsRequest: vi.fn(),
  getProjectByIdRequest: vi.fn(),
  createProjectRequest: vi.fn(),
  updateProjectRequest: vi.fn(),
  setProjectArchivedRequest: vi.fn(),
  deleteProjectRequest: vi.fn(),
  addProjectMembersRequest: vi.fn(),
  removeProjectMemberRequest: vi.fn(),
  getProjectActivityRequest: vi.fn(),
}));

vi.mock('../../services/user.service.js', () => ({
  listUsersRequest: vi.fn(),
}));

const SAMPLE_PROJECT = {
  id: 'p1',
  name: 'IssueFlow Core',
  description: 'Core platform delivery',
  manager: { id: 'pm1', name: 'PM One', email: 'pm1@issueflow.test', role: 'project_manager' },
  members: [
    {
      id: 'd1',
      name: 'Dev One',
      email: 'dev1@issueflow.test',
      role: 'developer',
      jobTitle: 'Backend Eng',
    },
  ],
  memberCount: 1,
  startDate: '2026-12-01T00:00:00.000Z',
  deadline: '2026-12-31T00:00:00.000Z',
  status: 'Active',
  createdBy: { id: 'pm1', name: 'PM One' },
  stats: { totalTasks: 4, completedTasks: 3, openBugs: 1, progressPercent: 75 },
};

function renderAt(path, role = 'project_manager', userId = 'pm1') {
  authService.getCurrentUserRequest.mockResolvedValue({
    id: userId,
    name: role === 'admin' ? 'Admin User' : role === 'project_manager' ? 'PM One' : 'Dev One',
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

describe('Projects pages (list & detail)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectService.listProjectsRequest.mockResolvedValue({
      projects: [SAMPLE_PROJECT],
      meta: { page: 1, limit: 9, total: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    });
    projectService.getProjectByIdRequest.mockResolvedValue(SAMPLE_PROJECT);
    projectService.getProjectActivityRequest.mockResolvedValue({
      activities: [
        {
          id: 'a1',
          summary: 'Created project "IssueFlow Core"',
          action: 'CREATED',
          actor: { name: 'PM One' },
          createdAt: '2026-12-01T10:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 15, total: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    });
    userService.listUsersRequest.mockResolvedValue({
      users: [
        { id: 'd2', name: 'Dev Two', email: 'dev2@issueflow.test', role: 'developer' },
        { id: 'pm1', name: 'PM One', email: 'pm1@issueflow.test', role: 'project_manager' },
      ],
      meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
    });
  });

  it('lists projects, toggles card/table views, and hides New Project from Developers', async () => {
    const user = userEvent.setup();
    renderAt('/projects', 'developer', 'd1');

    expect(await screen.findByText('IssueFlow Core')).toBeInTheDocument();
    expect(screen.getByText('75% (3/4)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New Project' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Table view' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('validates dates and creates a project for Project Managers', async () => {
    const user = userEvent.setup();
    projectService.createProjectRequest.mockResolvedValue(SAMPLE_PROJECT);

    renderAt('/projects', 'project_manager', 'pm1');
    await screen.findByText('IssueFlow Core');

    await user.click(screen.getByRole('button', { name: 'New Project' }));
    await user.type(screen.getByLabelText(/project name/i), 'New Initiative');
    await user.type(screen.getByLabelText(/start date/i), '2026-12-20');
    await user.type(screen.getByLabelText(/deadline/i), '2026-12-10');
    await user.click(screen.getByRole('button', { name: 'Create Project' }));

    expect(screen.getByText('Deadline must be on or after the start date.')).toBeInTheDocument();
    expect(projectService.createProjectRequest).not.toHaveBeenCalled();

    const deadlineInput = screen.getByLabelText(/deadline/i);
    await user.clear(deadlineInput);
    await user.type(deadlineInput, '2026-12-30');
    await user.click(screen.getByRole('button', { name: 'Create Project' }));

    await waitFor(() => {
      expect(projectService.createProjectRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'New Initiative',
          startDate: '2026-12-20',
          deadline: '2026-12-30',
        }),
      );
    });
  });

  it('renders project detail tabs, handles member removal conflict, and restricts Delete to Admin', async () => {
    const user = userEvent.setup();
    renderAt('/projects/p1', 'project_manager', 'pm1');

    expect(await screen.findByRole('heading', { name: 'IssueFlow Core' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();

    // Members tab + conflict error surfacing
    await user.click(screen.getByRole('tab', { name: /members/i }));
    expect(await screen.findByText('Dev One')).toBeInTheDocument();

    projectService.removeProjectMemberRequest.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error: {
            code: 'MEMBER_HAS_ACTIVE_WORK',
            message: 'Cannot remove member while they have active assigned tasks or bugs.',
          },
        },
      },
    });

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
    await user.click(removeButtons[removeButtons.length - 1]);

    expect(
      await screen.findByText(
        'Cannot remove member while they have active assigned tasks or bugs.',
      ),
    ).toBeInTheDocument();

    // Activity tab
    await user.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(await screen.findByText('Created project "IssueFlow Core"')).toBeInTheDocument();
  });

  it('shows Delete button for Admin on project detail page', async () => {
    renderAt('/projects/p1', 'admin', 'admin1');
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });
});
