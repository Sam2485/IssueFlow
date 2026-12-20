import { useCallback, useEffect, useMemo, useState } from 'react';
import { setAuthFailureHandler } from '../services/api.js';
import { getCurrentUserRequest, loginRequest, logoutRequest } from '../services/auth.service.js';
import { extractApiError } from '../utils/errorHandler.js';
import { AuthContext } from './authContextInstance.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState(null);

  const clearAuthState = useCallback((errorMessage = null) => {
    setUser(null);
    setAuthError(errorMessage);
  }, []);

  const clearError = useCallback(() => {
    setAuthError(null);
  }, []);

  const restoreSession = useCallback(async () => {
    try {
      const currentUser = await getCurrentUserRequest();
      setUser(currentUser);
      setAuthError(null);
      return currentUser;
    } catch (error) {
      const parsed = extractApiError(error);
      setUser(null);
      if (parsed.code === 'ACCOUNT_INACTIVE') {
        setAuthError(parsed.message);
      } else {
        setAuthError(null);
      }
      return null;
    } finally {
      setIsInitializing(false);
    }
  }, []);

  useEffect(() => {
    setAuthFailureHandler((error) => {
      const parsed = extractApiError(error);
      if (parsed.code === 'ACCOUNT_INACTIVE') {
        clearAuthState(parsed.message);
      } else {
        clearAuthState(null);
      }
    });

    return () => {
      setAuthFailureHandler(null);
    };
  }, [clearAuthState]);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const currentUser = await getCurrentUserRequest();
        if (active) {
          setUser(currentUser);
          setAuthError(null);
        }
      } catch (error) {
        if (active) {
          const parsed = extractApiError(error);
          setUser(null);
          if (parsed.code === 'ACCOUNT_INACTIVE') {
            setAuthError(parsed.message);
          } else {
            setAuthError(null);
          }
        }
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    }

    init();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    setIsSubmitting(true);
    setAuthError(null);
    try {
      const authenticatedUser = await loginRequest({
        email: email.trim(),
        password,
      });
      setUser(authenticatedUser);
      return { ok: true, user: authenticatedUser };
    } catch (error) {
      const parsed = extractApiError(error, 'Unable to sign in. Please check your credentials.');
      setUser(null);
      setAuthError(parsed.message);
      return { ok: false, error: parsed };
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsSubmitting(true);
    try {
      await logoutRequest();
    } catch {
      // Always clear local session state even if network/token revoke already expired.
    } finally {
      setUser(null);
      setAuthError(null);
      setIsSubmitting(false);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      isSubmitting,
      authError,
      login,
      logout,
      restoreSession,
      clearError,
    }),
    [user, isInitializing, isSubmitting, authError, login, logout, restoreSession, clearError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
