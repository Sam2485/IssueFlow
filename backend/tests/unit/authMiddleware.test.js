import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '../../src/constants/roles.js';
import { authorizeRoles, requireActiveUser } from '../../src/middleware/role.middleware.js';
import {
  getAccessCookieOptions,
  getClearRefreshCookieOptions,
  getRefreshCookieOptions,
  hashToken,
  parseDurationToMs,
  REFRESH_COOKIE_PATH,
} from '../../src/utils/token.js';
import { parseEnv } from '../../src/config/env.js';

const DEV_ENV = parseEnv({
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
  FRONTEND_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
});

const PROD_ENV = parseEnv({
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://cluster.example.net/issueflow',
  FRONTEND_URL: 'https://issueflow.example.com',
  JWT_ACCESS_SECRET: 'c'.repeat(32),
  JWT_REFRESH_SECRET: 'd'.repeat(32),
});

function runMiddleware(middleware, req) {
  const next = vi.fn();
  middleware(req, {}, next);
  return next.mock.calls[0]?.[0] ?? null;
}

describe('Role-based & active-user middleware', () => {
  it('allows an active user with a permitted role', () => {
    const err = runMiddleware(authorizeRoles(ROLES.ADMIN, ROLES.PROJECT_MANAGER), {
      user: { role: ROLES.PROJECT_MANAGER, isActive: true },
    });
    expect(err).toBeNull();
  });

  it('rejects an unauthenticated request with 401 AUTH_REQUIRED', () => {
    const err = runMiddleware(authorizeRoles(ROLES.ADMIN), {});
    expect(err?.statusCode).toBe(401);
    expect(err?.code).toBe('AUTH_REQUIRED');
  });

  it('rejects an inactive user with 403 ACCOUNT_INACTIVE', () => {
    const err = runMiddleware(authorizeRoles(ROLES.ADMIN), {
      user: { role: ROLES.ADMIN, isActive: false },
    });
    expect(err?.statusCode).toBe(403);
    expect(err?.code).toBe('ACCOUNT_INACTIVE');

    const activeErr = runMiddleware(requireActiveUser, {
      user: { role: ROLES.DEVELOPER, isActive: false },
    });
    expect(activeErr?.statusCode).toBe(403);
    expect(activeErr?.code).toBe('ACCOUNT_INACTIVE');
  });

  it('rejects a user lacking the required role with 403 FORBIDDEN', () => {
    const err = runMiddleware(authorizeRoles(ROLES.ADMIN), {
      user: { role: ROLES.DEVELOPER, isActive: true },
    });
    expect(err?.statusCode).toBe(403);
    expect(err?.code).toBe('FORBIDDEN');
  });
});

describe('Cookie & token utilities', () => {
  it('configures HttpOnly, SameSite=Lax, and environment-appropriate Secure flags', () => {
    const devAccess = getAccessCookieOptions(DEV_ENV);
    const devRefresh = getRefreshCookieOptions(DEV_ENV);
    expect(devAccess).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: 15 * 60 * 1000,
    });
    expect(devRefresh).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: REFRESH_COOKIE_PATH,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const prodAccess = getAccessCookieOptions(PROD_ENV);
    const prodRefresh = getRefreshCookieOptions(PROD_ENV);
    expect(prodAccess.secure).toBe(true);
    expect(prodRefresh.secure).toBe(true);
    expect(getClearRefreshCookieOptions(PROD_ENV)).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: REFRESH_COOKIE_PATH,
    });
  });

  it('produces deterministic 64-char SHA-256 hex token hashes and parses durations', () => {
    const h1 = hashToken('token-abc');
    const h2 = hashToken('token-abc');
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(parseDurationToMs('15m')).toBe(900000);
    expect(parseDurationToMs('7d')).toBe(604800000);
    expect(() => parseDurationToMs('invalid')).toThrow(/Invalid duration/);
  });
});
