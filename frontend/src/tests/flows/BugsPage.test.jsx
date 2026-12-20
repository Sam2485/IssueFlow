import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { AppRoutes } from '../../routes/AppRoutes.jsx';
import * as authService from '../../services/auth.service.js';
import * as bugService from '../../services/bug.service.js';
import * as projectService from '../../services/project.service.js';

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

vi.mock('../../services/bug.service.js', () => ({
  listBugsRequest: vi.fn(),
  getBugByIdRequest: vi.fn(),
  createBugRequest: vi.fn(),
  updateBugRequest: vi.fn(),
  updateBugStatusRequest: vi.fn(),
  deleteBugRequest: vi.fn(),
}));

const SAMPLE_PROJECT = {
  id: 'p1',
  name: 'IssueFlow Core',
  status: 'Active',
  manager: { id: 'pm1', name: 'PM One' },
  members: [{ id: 'd1', name: 'Dev One' }],
};

const SAMPLE_BUG = {
  id: 'b1',
  project: { id: 'p1', name: 'IssueFlow Core', status: 'Active', manager: 'pm1' },
  title: 'Session refresh redirect loop',
  description: 'User bounces between login and overview when refresh expires.',
  reproductionSteps: '1. Sign in. 2. Revoke token. 3. Reload.',
  expectedResult: 'Redirects to login once.',
  actualResult: 'Loops indefinitely.',
  severity: 'High',
  status: 'In Review',
  reportedBy: { id: 'd1', name: 'Dev One' },
  assignee: { id: 'd1', name: 'Dev One', email: 'dev1@issueflow.test', role: 'developer' },
  resolvedBy: null,
  resolvedAt: null,
  createdAt: '2026-12-20T04:00:00.000Z',
  updatedAt: '2026-12-20T05:00:00.000Z',
  activities: [
    {
      id: 'a1',
      summary: 'Moved bug "Session refresh redirect loop" from In Progress to In Review',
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

describe('Bugs pages (list, form validation & detail workflow)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectService.listProjectsRequest.mockResolvedValue({
      projects: [SAMPLE_PROJECT],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    projectService.getProjectByIdRequest.mockResolvedValue(SAMPLE_PROJECT);
    bugService.listBugsRequest.mockResolvedValue({
      bugs: [SAMPLE_BUG],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    });
    bugService.getBugByIdRequest.mockResolvedValue(SAMPLE_BUG);
  });

  it('lists bugs, filters by status and severity, and lets Developers report without Assignee field', async () => {
    const user = userEvent.setup();
    bugService.createBugRequest.mockResolvedValue(SAMPLE_BUG);

    renderAt('/bugs', 'developer', 'd1');

    expect(await screen.findByText('Session refresh redirect loop')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report Bug' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by status'), 'In Review');
    await waitFor(() => {
      expect(bugService.listBugsRequest).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'In Review' }),
        expect.any(Object),
      );
    });

    await user.selectOptions(screen.getByLabelText('Filter by severity'), 'High');
    await waitFor(() => {
      expect(bugService.listBugsRequest).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'High' }),
        expect.any(Object),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Report Bug' }));
    expect(screen.queryByLabelText(/assignee/i)).not.toBeInTheDocument();

    // Submit empty form to verify validation errors
    const submitButtons = screen.getAllByRole('button', { name: 'Report Bug' });
    await user.click(submitButtons[submitButtons.length - 1]);
    expect(screen.getByText('Please select a project.')).toBeInTheDocument();
    expect(screen.getByText('Bug title must be at least 2 characters.')).toBeInTheDocument();
    expect(screen.getByText('Description must be at least 2 characters.')).toBeInTheDocument();
    expect(
      screen.getByText('Reproduction steps must be at least 2 characters.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Expected result is required.')).toBeInTheDocument();
    expect(screen.getByText('Actual result is required.')).toBeInTheDocument();
  });

  it('allows Project Managers to report and assign a bug', async () => {
    const user = userEvent.setup();
    bugService.createBugRequest.mockResolvedValue(SAMPLE_BUG);

    renderAt('/bugs', 'project_manager', 'pm1');
    await screen.findByText('Session refresh redirect loop');

    await user.click(screen.getByRole('button', { name: 'Report Bug' }));
    await user.selectOptions(screen.getByLabelText(/^project/i), 'p1');
    await user.type(screen.getByLabelText(/^title/i), 'Broken export CSV');
    await user.type(screen.getByLabelText(/^description/i), 'Export throws 500 error.');
    await user.type(screen.getByLabelText(/^reproduction steps/i), 'Click Export CSV.');
    await user.type(screen.getByLabelText(/^expected result/i), 'CSV downloads cleanly.');
    await user.type(screen.getByLabelText(/^actual result/i), 'Server returns 500.');
    await user.selectOptions(screen.getByLabelText(/^severity$/i), 'Critical');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Dev One' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/assignee/i), 'd1');

    const submitButtons = screen.getAllByRole('button', { name: 'Report Bug' });
    await user.click(submitButtons[submitButtons.length - 1]);

    await waitFor(() => {
      expect(bugService.createBugRequest).toHaveBeenCalledWith({
        project: 'p1',
        title: 'Broken export CSV',
        description: 'Export throws 500 error.',
        reproductionSteps: 'Click Export CSV.',
        expectedResult: 'CSV downloads cleanly.',
        actualResult: 'Server returns 500.',
        severity: 'Critical',
        assignee: 'd1',
      });
    });
  });

  it('shows empty and error states cleanly on the bug listing page', async () => {
    bugService.listBugsRequest.mockResolvedValueOnce({
      bugs: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false },
    });

    const { unmount } = renderAt('/bugs', 'developer', 'd1');
    expect(await screen.findByText('No bugs found')).toBeInTheDocument();
    unmount();

    bugService.listBugsRequest.mockRejectedValueOnce({
      response: { data: { error: { message: 'Failed to load bugs.' } } },
    });
    renderAt('/bugs', 'developer', 'd1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load bugs.');
  });

  it('enforces Developer vs PM workflow buttons and API error handling on BugDetailPage', async () => {
    const user = userEvent.setup();

    // Assigned Developer on In Review bug can Resolve, cannot send back to In Progress or Delete
    const { unmount } = renderAt('/bugs/b1', 'developer', 'd1');
    expect(
      await screen.findByRole('heading', { name: 'Session refresh redirect loop' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to Resolved' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to In Progress' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to Closed' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Moved bug "Session refresh redirect loop" from In Progress to In Review'),
    ).toBeInTheDocument();

    unmount();

    // Unassigned Developer sees no workflow buttons
    renderAt('/bugs/b1', 'developer', 'd2');
    await screen.findByRole('heading', { name: 'Session refresh redirect loop' });
    expect(screen.queryByRole('button', { name: /Move to/i })).not.toBeInTheDocument();
    unmount();

    // Assigned Developer on Resolved bug cannot Close or Reopen
    bugService.getBugByIdRequest.mockResolvedValue({
      ...SAMPLE_BUG,
      status: 'Resolved',
      resolvedBy: { id: 'd1', name: 'Dev One' },
      resolvedAt: '2026-12-20T06:00:00.000Z',
    });
    renderAt('/bugs/b1', 'developer', 'd1');
    await screen.findByRole('heading', { name: 'Session refresh redirect loop' });
    expect(screen.queryByRole('button', { name: 'Move to Closed' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to Open' })).not.toBeInTheDocument();
    unmount();

    // PM on Resolved bug CAN Close or Reopen
    bugService.updateBugStatusRequest.mockResolvedValueOnce({
      ...SAMPLE_BUG,
      status: 'Closed',
      resolvedBy: { id: 'd1', name: 'Dev One' },
      resolvedAt: '2026-12-20T06:00:00.000Z',
    });
    renderAt('/bugs/b1', 'project_manager', 'pm1');
    expect(await screen.findByRole('button', { name: 'Move to Closed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to Open' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Move to Closed' }));
    await waitFor(() => {
      expect(bugService.updateBugStatusRequest).toHaveBeenCalledWith('b1', { status: 'Closed' });
    });
    expect(await screen.findByText('Bug moved to "Closed".')).toBeInTheDocument();

    // API failure on workflow transition shows alert banner
    bugService.updateBugStatusRequest.mockRejectedValueOnce({
      response: { data: { error: { message: 'Transition rejected by server.' } } },
    });
    await user.click(screen.getByRole('button', { name: 'Move to Open' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Transition rejected by server.');
  });

  it('shows Edit button to Reporter Developer only while bug is Open and hides mutations when archived', async () => {
    bugService.getBugByIdRequest.mockResolvedValueOnce({
      ...SAMPLE_BUG,
      status: 'Open',
      assignee: null,
    });
    const { unmount } = renderAt('/bugs/b1', 'developer', 'd1');
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    unmount();

    bugService.getBugByIdRequest.mockResolvedValueOnce({
      ...SAMPLE_BUG,
      status: 'In Progress',
    });
    const { unmount: unmountInProgress } = renderAt('/bugs/b1', 'developer', 'd1');
    await screen.findByRole('heading', { name: 'Session refresh redirect loop' });
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    unmountInProgress();

    bugService.getBugByIdRequest.mockResolvedValueOnce({
      ...SAMPLE_BUG,
      project: { ...SAMPLE_BUG.project, status: 'Archived' },
    });
    renderAt('/bugs/b1', 'project_manager', 'pm1');
    expect(
      await screen.findByText('The parent project is archived. This bug is read-only.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move to/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});
