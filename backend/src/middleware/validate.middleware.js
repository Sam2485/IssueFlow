import { AppError } from '../utils/AppError.js';

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path.join('.') || 'request',
    message: issue.message,
  }));
}

/**
 * Validates request body, params, and/or query against Zod 4 schemas.
 * Replaces req.body with parsed output to strip unknown keys (prevents mass assignment).
 */
export function validate({ body, params, query } = {}) {
  return (req, _res, next) => {
    const errors = [];

    if (body) {
      const result = body.safeParse(req.body ?? {});
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues));
      } else {
        req.body = result.data;
      }
    }

    if (params) {
      const result = params.safeParse(req.params ?? {});
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues));
      } else {
        req.params = result.data;
      }
    }

    if (query) {
      const result = query.safeParse(req.query ?? {});
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues));
      } else {
        req.validatedQuery = result.data;
      }
    }

    if (errors.length > 0) {
      return next(
        new AppError('Validation failed', {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          details: errors,
        }),
      );
    }

    return next();
  };
}
