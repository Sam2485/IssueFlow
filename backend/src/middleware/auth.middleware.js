import { User } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { ACCESS_TOKEN_COOKIE, verifyAccessToken } from '../utils/token.js';

/**
 * Verifies the HttpOnly access-token cookie and attaches the active User document.
 */
export function createAuthenticateMiddleware(env) {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[ACCESS_TOKEN_COOKIE];
      if (!token) {
        return next(
          new AppError('Authentication required', {
            statusCode: 401,
            code: 'AUTH_REQUIRED',
          }),
        );
      }

      let payload;
      try {
        payload = verifyAccessToken(token, env.jwt);
      } catch (err) {
        if (err?.name === 'TokenExpiredError') {
          return next(
            new AppError('Access token has expired', {
              statusCode: 401,
              code: 'TOKEN_EXPIRED',
            }),
          );
        }
        return next(
          new AppError('Invalid access token', {
            statusCode: 401,
            code: 'INVALID_TOKEN',
          }),
        );
      }

      const user = await User.findById(payload.sub);
      if (!user) {
        return next(
          new AppError('Invalid access token', {
            statusCode: 401,
            code: 'INVALID_TOKEN',
          }),
        );
      }

      if (!user.isActive) {
        return next(
          new AppError('Account is deactivated', {
            statusCode: 403,
            code: 'ACCOUNT_INACTIVE',
          }),
        );
      }

      req.user = user;
      req.auth = { userId: user._id.toString(), role: user.role };
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
