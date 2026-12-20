import { AppError } from '../utils/AppError.js';

export const CSRF_HEADER_NAME = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'IssueFlow';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseOrigin(urlString) {
  try {
    return new URL(urlString).origin;
  } catch {
    return null;
  }
}

function buildAllowedOrigins(frontendUrl) {
  return new Set(
    frontendUrl
      .split(',')
      .map((item) => parseOrigin(item.trim()))
      .filter(Boolean),
  );
}

/**
 * CSRF protection for cookie-authenticated state-changing requests:
 * 1. Requires the custom header `X-Requested-With: IssueFlow`.
 * 2. Validates Origin (or Referer fallback) against the configured frontend allowlist.
 */
export function createCsrfProtection(frontendUrl) {
  const allowedOrigins = buildAllowedOrigins(frontendUrl);

  return (req, _res, next) => {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const csrfHeader = req.get(CSRF_HEADER_NAME);
    if (csrfHeader !== CSRF_HEADER_VALUE) {
      return next(
        new AppError('Missing or invalid CSRF header', {
          statusCode: 403,
          code: 'CSRF_HEADER_INVALID',
        }),
      );
    }

    const originHeader = req.get('origin');
    const refererHeader = req.get('referer');

    if (originHeader) {
      const parsedOrigin = parseOrigin(originHeader);
      if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
        return next(
          new AppError('Request origin is not allowed', {
            statusCode: 403,
            code: 'CSRF_ORIGIN_INVALID',
          }),
        );
      }
    } else if (refererHeader) {
      const parsedRefererOrigin = parseOrigin(refererHeader);
      if (!parsedRefererOrigin || !allowedOrigins.has(parsedRefererOrigin)) {
        return next(
          new AppError('Request referer is not allowed', {
            statusCode: 403,
            code: 'CSRF_ORIGIN_INVALID',
          }),
        );
      }
    }

    return next();
  };
}
