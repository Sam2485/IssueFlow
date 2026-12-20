import { beforeEach, describe, expect, it, vi } from 'vitest';
import api, { resetRefreshState, setAuthFailureHandler } from '../../services/api.js';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '../../utils/constants.js';

function makeAxiosError(config, status, code, message = 'Error') {
  const err = new Error(message);
  err.isAxiosError = true;
  err.config = config;
  err.response = {
    status,
    data: {
      success: false,
      error: { code, message },
    },
  };
  return err;
}

describe('Axios API client & single-flight refresh interceptor', () => {
  beforeEach(() => {
    resetRefreshState();
    setAuthFailureHandler(null);
  });

  it('configures withCredentials and the CSRF header by default', () => {
    expect(api.defaults.withCredentials).toBe(true);
    expect(api.defaults.headers[CSRF_HEADER_NAME]).toBe(CSRF_HEADER_VALUE);
  });

  it('refreshes once for concurrent 401 TOKEN_EXPIRED requests and retries all of them', async () => {
    let refreshCalls = 0;
    let firstRetried = false;
    let secondRetried = false;

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return { data: { success: true, data: { user: { id: 'u1' } } }, status: 200, config };
      }

      if (config.url === '/resource-a') {
        if (!firstRetried) {
          firstRetried = true;
          throw makeAxiosError(config, 401, 'TOKEN_EXPIRED', 'Expired');
        }
        return { data: { ok: 'a' }, status: 200, config };
      }

      if (config.url === '/resource-b') {
        if (!secondRetried) {
          secondRetried = true;
          throw makeAxiosError(config, 401, 'TOKEN_EXPIRED', 'Expired');
        }
        return { data: { ok: 'b' }, status: 200, config };
      }

      return { data: {}, status: 200, config };
    };

    try {
      const [resA, resB] = await Promise.all([api.get('/resource-a'), api.get('/resource-b')]);
      expect(refreshCalls).toBe(1);
      expect(resA.data).toEqual({ ok: 'a' });
      expect(resB.data).toEqual({ ok: 'b' });
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('invokes auth failure handler and stops retrying when refresh fails', async () => {
    const onFailure = vi.fn();
    setAuthFailureHandler(onFailure);

    let protectedCalls = 0;
    let refreshCalls = 0;

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        throw makeAxiosError(config, 401, 'REFRESH_TOKEN_REUSED', 'Revoked');
      }
      protectedCalls += 1;
      throw makeAxiosError(config, 401, 'TOKEN_EXPIRED', 'Expired');
    };

    try {
      await expect(api.get('/protected')).rejects.toThrow();
      expect(refreshCalls).toBe(1);
      expect(protectedCalls).toBe(1);
      expect(onFailure).toHaveBeenCalledTimes(1);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('does not loop if a retried request still returns 401', async () => {
    const onFailure = vi.fn();
    setAuthFailureHandler(onFailure);

    let refreshCalls = 0;
    let protectedCalls = 0;

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        return { data: { success: true }, status: 200, config };
      }
      protectedCalls += 1;
      throw makeAxiosError(config, 401, 'TOKEN_EXPIRED', 'Still expired');
    };

    try {
      await expect(api.get('/protected')).rejects.toThrow();
      expect(refreshCalls).toBe(1);
      expect(protectedCalls).toBe(2);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('never attempts refresh on /auth/login or /auth/logout', async () => {
    let refreshCalls = 0;
    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
      }
      throw makeAxiosError(config, 401, 'INVALID_CREDENTIALS', 'Bad credentials');
    };

    try {
      await expect(api.post('/auth/login', { email: 'a@b.com', password: 'x' })).rejects.toThrow();
      await expect(api.post('/auth/logout')).rejects.toThrow();
      expect(refreshCalls).toBe(0);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('notifies auth failure handler immediately on 403 ACCOUNT_INACTIVE', async () => {
    const onFailure = vi.fn();
    setAuthFailureHandler(onFailure);

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      throw makeAxiosError(config, 403, 'ACCOUNT_INACTIVE', 'Account is deactivated');
    };

    try {
      await expect(api.get('/auth/me')).rejects.toThrow();
      expect(onFailure).toHaveBeenCalledTimes(1);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});
