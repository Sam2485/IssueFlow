import { AppError } from '../utils/AppError.js';

/**
 * Verifies the authenticated user is active.
 */
export function requireActiveUser(req, _res, next) {
  if (!req.user) {
    return next(
      new AppError('Authentication required', {
        statusCode: 401,
        code: 'AUTH_REQUIRED',
      }),
    );
  }

  if (!req.user.isActive) {
    return next(
      new AppError('Account is deactivated', {
        statusCode: 403,
        code: 'ACCOUNT_INACTIVE',
      }),
    );
  }

  return next();
}

/**
 * Reusable RBAC middleware checking that the authenticated active user
 * holds one of the permitted roles.
 */
export function authorizeRoles(...allowedRoles) {
  const allowedSet = new Set(allowedRoles);

  return (req, _res, next) => {
    if (!req.user) {
      return next(
        new AppError('Authentication required', {
          statusCode: 401,
          code: 'AUTH_REQUIRED',
        }),
      );
    }

    if (!req.user.isActive) {
      return next(
        new AppError('Account is deactivated', {
          statusCode: 403,
          code: 'ACCOUNT_INACTIVE',
        }),
      );
    }

    if (!allowedSet.has(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', {
          statusCode: 403,
          code: 'FORBIDDEN',
        }),
      );
    }

    return next();
  };
}
