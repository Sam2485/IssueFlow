import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import * as authService from '../../services/auth.service.js';

vi.mock('../../services/auth.service.js', () => ({
  getCurrentUserRequest: vi.fn(),
  loginRequest: vi.fn(),
  logoutRequest: vi.fn(),
  refreshRequest: vi.fn(),
}));

function AuthConsumer() {
  const { user, isAuthenticated, isInitializing, authError, login, logout } = useAuth();

  if (isInitializing) {
    return <div>initializing</div>;
  }

  return (
    <div>
      <div data-testid="status">{isAuthenticated ? 'authenticated' : 'anonymous'}</div>
      <div data-testid="user">{user ? user.email : 'none'}</div>
      <div data-testid="error">{authError ?? 'none'}</div>
      <button
        type="button"
        onClick={() => login({ email: 'dev@issueflow.test', password: 'secret' })}
      >
        do-login
      </button>
      <button type="button" onClick={() => logout()}>
        do-logout
      </button>
    </div>
  );
}

describe('AuthContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('restores an active session on initialization without using browser storage', async () => {
    authService.getCurrentUserRequest.mockResolvedValue({
      id: '1',
      name: 'Alice Admin',
      email: 'alice@issueflow.test',
      role: 'admin',
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    expect(screen.getByText('initializing')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('user')).toHaveTextContent('alice@issueflow.test');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('handles failed session restoration silently as anonymous', async () => {
    authService.getCurrentUserRequest.mockRejectedValue({
      response: { status: 401, data: { error: { code: 'REFRESH_TOKEN_MISSING', message: 'No' } } },
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('anonymous');
    });
    expect(screen.getByTestId('error')).toHaveTextContent('none');
  });

  it('handles successful login, failed login, and logout cleanly', async () => {
    const user = userEvent.setup();
    authService.getCurrentUserRequest.mockRejectedValue({
      response: { status: 401, data: { error: { code: 'AUTH_REQUIRED', message: 'No' } } },
    });
    authService.loginRequest
      .mockRejectedValueOnce({
        response: {
          status: 401,
          data: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
        },
      })
      .mockResolvedValueOnce({
        id: '2',
        name: 'Dev User',
        email: 'dev@issueflow.test',
        role: 'developer',
      });
    authService.logoutRequest.mockResolvedValue({ success: true });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));

    // Failed login
    await user.click(screen.getByText('do-login'));
    await waitFor(() =>
      expect(screen.getByTestId('error')).toHaveTextContent('Invalid email or password'),
    );
    expect(screen.getByTestId('status')).toHaveTextContent('anonymous');

    // Successful login
    await user.click(screen.getByText('do-login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('user')).toHaveTextContent('dev@issueflow.test');

    // Logout
    await user.click(screen.getByText('do-logout'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(authService.logoutRequest).toHaveBeenCalledTimes(1);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
