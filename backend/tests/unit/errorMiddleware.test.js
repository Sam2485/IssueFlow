import { describe, expect, it, vi } from 'vitest';
import { createErrorHandler } from '../../src/middleware/error.middleware.js';
import { AppError } from '../../src/utils/AppError.js';

function createMockRes() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

describe('Centralized error handler middleware', () => {
  const logger = { error: vi.fn() };

  it('formats AppError instances faithfully', () => {
    const handler = createErrorHandler({ isProduction: true, logger });
    const res = createMockRes();
    handler(
      new AppError('Not allowed', {
        statusCode: 403,
        code: 'FORBIDDEN',
        details: [{ field: 'role', message: 'Denied' }],
      }),
      {},
      res,
      vi.fn(),
    );
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Not allowed',
        details: [{ field: 'role', message: 'Denied' }],
      },
    });
  });

  it('normalizes malformed JSON, Mongoose CastError, ValidationError, and duplicate key 11000', () => {
    const handler = createErrorHandler({ isProduction: true, logger });

    const jsonRes = createMockRes();
    handler({ type: 'entity.parse.failed', message: 'Unexpected token' }, {}, jsonRes, vi.fn());
    expect(jsonRes.statusCode).toBe(400);
    expect(jsonRes.body.error.code).toBe('INVALID_JSON');

    const tooLargeRes = createMockRes();
    handler({ type: 'entity.too.large', status: 413 }, {}, tooLargeRes, vi.fn());
    expect(tooLargeRes.statusCode).toBe(413);
    expect(tooLargeRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const castRes = createMockRes();
    handler({ name: 'CastError', path: '_id' }, {}, castRes, vi.fn());
    expect(castRes.statusCode).toBe(400);
    expect(castRes.body.error.code).toBe('INVALID_ID');

    const valRes = createMockRes();
    handler(
      {
        name: 'ValidationError',
        errors: { title: { path: 'title', message: 'Title is required' } },
      },
      {},
      valRes,
      vi.fn(),
    );
    expect(valRes.statusCode).toBe(400);
    expect(valRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(valRes.body.error.details).toEqual([{ field: 'title', message: 'Title is required' }]);

    const dupRes = createMockRes();
    handler({ code: 11000, keyPattern: { email: 1 } }, {}, dupRes, vi.fn());
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_RESOURCE');
    expect(dupRes.body.error.message).toContain('email');
  });

  it('hides stack traces in production and exposes them only in non-production for 500 errors', () => {
    const err = new Error('Sensitive database connection failure');
    err.stack = 'Error: Sensitive database connection failure\n    at secret.js:1:1';

    const prodRes = createMockRes();
    createErrorHandler({ isProduction: true, logger })(err, {}, prodRes, vi.fn());
    expect(prodRes.statusCode).toBe(500);
    expect(prodRes.body.error.code).toBe('INTERNAL_ERROR');
    expect(prodRes.body.error.message).toBe('An unexpected error occurred');
    expect(prodRes.body.error.details).toBeUndefined();

    const devRes = createMockRes();
    createErrorHandler({ isProduction: false, logger })(err, {}, devRes, vi.fn());
    expect(devRes.statusCode).toBe(500);
    expect(devRes.body.error.details.stack).toContain('secret.js');
  });
});
