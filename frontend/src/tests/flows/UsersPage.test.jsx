import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { AppRoutes } from '../../routes/AppRoutes.jsx';
import * as authService from '../../services/auth.service.js';
import * as userService from '../../services/user.service.js';

vi.mock('../../services/auth.service.js', () => ({
  getCurrentUserRequest: vi.fn(),
  loginRequest: vi.fn(),
  logoutRequest: vi.fn(),
  refreshRequest: vi.fn(),
}));

vi.mock('../../services/user.service.js', () => ({
  listUsersRequest: vi.fn(),
  getUserByIdRequest: vi.fn(),
  createUserRequest: vi.fn(),
  updateUserRequest: vi.fn(),
}));

const SAMPLE_USERS = [
  {
    id: 'u1',
    name: 'Alice Admin',
    email: 'alice@issueflow.test',
    role: 'admin',
    jobTitle: 'Platform Admin',
    isActive: true,
    lastLoginAt: '2026-12-20T05:00:00.000Z',
  },
  {
    id: 'u2',
    name: 'Bob Developer',
    email: 'bob@issueflow.test',
    role: 'developer',
    jobTitle: 'Backend Engineer',
    isActive: true,
    lastLoginAt: null,
  },
];

function renderUsersAs(role = 'admin') {
  authService.getCurrentUserRequest.mockResolvedValue({
    id: 'u1',
    name: 'Alice Admin',
    email: 'alice@issueflow.test',
    role,
  });

  return render(
    <MemoryRouter initialEntries={['/admin/users']}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('UsersPage (Admin user management)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userService.listUsersRequest.mockResolvedValue({
      users: SAMPLE_USERS,
      meta: {
        page: 1,
        limit: 10,
        total: 12,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      },
    });
  });

  it('blocks non-admin roles from /admin/users', async () => {
    renderUsersAs('project_manager');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access Denied' })).toBeInTheDocument();
    });
    expect(userService.listUsersRequest).not.toHaveBeenCalled();
  });

  it('renders paginated users, applies role filter, and navigates pages', async () => {
    const user = userEvent.setup();
    renderUsersAs('admin');

    expect(await screen.findByText('Bob Developer')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–10 of 12')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by role'), 'developer');
    await waitFor(() => {
      expect(userService.listUsersRequest).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'developer', page: 1 }),
        expect.any(Object),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(userService.listUsersRequest).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.any(Object),
      );
    });
  });

  it('validates and creates a new user via modal', async () => {
    const user = userEvent.setup();
    userService.createUserRequest.mockResolvedValue({
      id: 'u3',
      name: 'Clara PM',
      email: 'clara@issueflow.test',
      role: 'project_manager',
      jobTitle: 'PM',
      isActive: true,
    });

    renderUsersAs('admin');
    await screen.findByText('Bob Developer');

    await user.click(screen.getByRole('button', { name: 'Add User' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Submit empty form -> validation errors shown
    await user.click(screen.getByRole('button', { name: 'Create User' }));
    expect(screen.getByText('Name must be at least 2 characters.')).toBeInTheDocument();
    expect(userService.createUserRequest).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/full name/i), 'Clara PM');
    await user.type(screen.getByLabelText(/email address/i), 'clara@issueflow.test');
    await user.type(screen.getByLabelText(/temporary password/i), 'StrongPassword!123');
    await user.selectOptions(screen.getByLabelText(/^role/i), 'project_manager');
    await user.type(screen.getByLabelText(/job title/i), 'PM');
    await user.click(screen.getByRole('button', { name: 'Create User' }));

    await waitFor(() => {
      expect(userService.createUserRequest).toHaveBeenCalledWith({
        name: 'Clara PM',
        email: 'clara@issueflow.test',
        password: 'StrongPassword!123',
        role: 'project_manager',
        jobTitle: 'PM',
      });
    });
    expect(await screen.findByText('User created successfully.')).toBeInTheDocument();
  });

  it('deactivates a user via confirmation dialog and surfaces backend errors', async () => {
    const user = userEvent.setup();
    userService.updateUserRequest.mockResolvedValueOnce({
      ...SAMPLE_USERS[1],
      isActive: false,
    });

    renderUsersAs('admin');
    await screen.findByText('Bob Developer');

    const deactivateButtons = screen.getAllByRole('button', { name: 'Deactivate' });
    await user.click(deactivateButtons[1]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const dialogButtons = screen.getAllByRole('button', { name: 'Deactivate' });
    await user.click(dialogButtons[dialogButtons.length - 1]);

    await waitFor(() => {
      expect(userService.updateUserRequest).toHaveBeenCalledWith('u2', { isActive: false });
    });
    expect(
      await screen.findByText(
        'Bob Developer has been deactivated and active sessions were revoked.',
      ),
    ).toBeInTheDocument();

    // Error surfacing (e.g., last active admin protected)
    userService.updateUserRequest.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error: {
            code: 'LAST_ADMIN_PROTECTED',
            message: 'Cannot demote or deactivate the last active administrator',
          },
        },
      },
    });

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    await user.click(editButtons[0]);
    await user.selectOptions(screen.getByLabelText(/^role/i), 'developer');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(
      await screen.findByText('Cannot demote or deactivate the last active administrator'),
    ).toBeInTheDocument();
  });
});
