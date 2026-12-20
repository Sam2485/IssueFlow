import axios from 'axios';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '../utils/constants.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const AUTH_NO_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout'];

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
  },
});

let refreshPromise = null;
let authFailureHandler = null;

/**
 * Registers a callback invoked whenever session refresh fails or the account is deactivated.
 */
export function setAuthFailureHandler(handler) {
  authFailureHandler = typeof handler === 'function' ? handler : null;
}

export function resetRefreshState() {
  refreshPromise = null;
}

function isAuthNoRefreshRequest(url = '') {
  return AUTH_NO_REFRESH_PATHS.some((path) => url.includes(path));
}

function notifyAuthFailure(error) {
  if (authFailureHandler) {
    authFailureHandler(error);
  }
}

function runSingleFlightRefresh() {
  if (!refreshPromise) {
    refreshPromise = api
      .post('/auth/refresh')
      .then((response) => response.data)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;
    const code = error?.response?.data?.error?.code;

    if (!originalRequest) {
      return Promise.reject(error);
    }

    // Account deactivated: immediately clear client auth state without retrying.
    if (status === 403 && code === 'ACCOUNT_INACTIVE') {
      notifyAuthFailure(error);
      return Promise.reject(error);
    }

    // Refresh only on 401 token errors for non-auth endpoints, at most once per request.
    const shouldAttemptRefresh =
      status === 401 &&
      !originalRequest._retry &&
      !isAuthNoRefreshRequest(originalRequest.url) &&
      (code === 'TOKEN_EXPIRED' || code === 'AUTH_REQUIRED');

    if (!shouldAttemptRefresh) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      await runSingleFlightRefresh();
      return api(originalRequest);
    } catch (refreshError) {
      notifyAuthFailure(refreshError);
      return Promise.reject(refreshError);
    }
  },
);

export default api;
