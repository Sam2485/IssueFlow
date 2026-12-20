import * as authService from '../services/auth.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  getAccessCookieOptions,
  getClearAccessCookieOptions,
  getClearRefreshCookieOptions,
  getRefreshCookieOptions,
} from '../utils/token.js';

function setAuthCookies(res, env, { accessToken, refreshToken }) {
  res.cookie(ACCESS_TOKEN_COOKIE, accessToken, getAccessCookieOptions(env));
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, getRefreshCookieOptions(env));
}

function clearAuthCookies(res, env) {
  res.clearCookie(ACCESS_TOKEN_COOKIE, getClearAccessCookieOptions(env));
  res.clearCookie(REFRESH_TOKEN_COOKIE, getClearRefreshCookieOptions(env));
}

export function createAuthController(env) {
  return {
    async login(req, res) {
      const { user, accessToken, refreshToken } = await authService.login(req.body, env);
      setAuthCookies(res, env, { accessToken, refreshToken });

      return sendSuccess(res, {
        statusCode: 200,
        message: 'Login successful',
        data: { user },
      });
    },

    async refresh(req, res) {
      const rawRefreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];
      try {
        const { user, accessToken, refreshToken } = await authService.refreshSession(
          rawRefreshToken,
          env,
        );
        setAuthCookies(res, env, { accessToken, refreshToken });

        return sendSuccess(res, {
          statusCode: 200,
          message: 'Session refreshed successfully',
          data: { user },
        });
      } catch (err) {
        clearAuthCookies(res, env);
        throw err;
      }
    },

    async logout(req, res) {
      const rawRefreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];
      await authService.logout(rawRefreshToken);
      clearAuthCookies(res, env);

      return sendSuccess(res, {
        statusCode: 200,
        message: 'Logout successful',
        data: null,
      });
    },

    async me(req, res) {
      const user = authService.getCurrentUser(req.user);

      return sendSuccess(res, {
        statusCode: 200,
        message: 'Authenticated user retrieved',
        data: { user },
      });
    },
  };
}
