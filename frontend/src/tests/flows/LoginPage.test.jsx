import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { AppRoutes } from '../../routes/AppRoutes.jsx';
import * as authService from '../../services/auth.service.js';

vi.mock('../../services/auth.service.js', () => ({
  getCurrentUserRequest: vi.fn(),
  loginRequest: vi.fn(),
  logoutRequest: vi.fn(),
  refreshRequest: vi.fn(),
}));

describe('LoginPage flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authService.getCurrentUserRequest.mockRejectedValue({
      response: { status: 401, data: { error: { code: 'AUTH_REQUIRED', message: 'No' } } },
    });
  });

  it('validates email format and disables submit until fields are filled', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const submitBtn = await screen.findByRole('button', { name: 'Sign in' });
    expect(submitBtn).toBeDisabled();

    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.type(screen.getByLabelText(/^password/i), 'secret123');
    expect(submitBtn).toBeEnabled();

    await user.click(submitBtn);
    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(authService.loginRequest).not.toHaveBeenCalled();
  });

  it('toggles password visibility accessibly', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    const passwordInput = await screen.findByLabelText(/^password/i);
    const toggleBtn = screen.getByRole('button', { name: 'Show password' });

    expect(passwordInput).toHaveAttribute('type', 'password');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows loading state and navigates to preserved destination on success', async () => {
    const user = userEvent.setup();
    let resolveLogin;
    authService.loginRequest.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        }),
    );

    render(
      <MemoryRouter initialEntries={['/tasks']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(await screen.findByLabelText(/email address/i), 'dev@issueflow.test');
    await user.type(screen.getByLabelText(/^password/i), 'StrongPassword!123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();

    resolveLogin({
      id: '10',
      name: 'Dev User',
      email: 'dev@issueflow.test',
      role: 'developer',
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    });
  });

  it('displays backend error message on failed login', async () => {
    const user = userEvent.setup();
    authService.loginRequest.mockRejectedValue({
      response: {
        status: 401,
        data: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
      },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(await screen.findByLabelText(/email address/i), 'dev@issueflow.test');
    await user.type(screen.getByLabelText(/^password/i), 'WrongPassword!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
    });
  });
});
