import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/apiResponse.js';

function normalizeError(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    };
  }

  // Payload exceeds express.json() / urlencoded() limit
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return {
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload exceeds the allowed size limit',
    };
  }

  // Invalid JSON body from express.json()
  if (err?.type === 'entity.parse.failed') {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON in request body',
    };
  }

  // Mongoose invalid ObjectId cast
  if (err?.name === 'CastError') {
    return {
      statusCode: 400,
      code: 'INVALID_ID',
      message: `Invalid value for field "${err.path}"`,
    };
  }

  // Mongoose schema validation error
  if (err?.name === 'ValidationError' && err?.errors) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details,
    };
  }

  // MongoDB duplicate key error
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return {
      statusCode: 409,
      code: 'DUPLICATE_RESOURCE',
      message: `A record with this ${field} already exists`,
    };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  };
}

export function createErrorHandler({ isProduction = false, logger = console } = {}) {
  return (err, _req, res, _next) => {
    const normalized = normalizeError(err);

    if (normalized.statusCode >= 500) {
      logger.error(`[Error] ${err?.name || 'Error'}: ${err?.message || 'Unknown error'}`);
    }

    const payload = {
      statusCode: normalized.statusCode,
      code: normalized.code,
      message: normalized.message,
      details: normalized.details,
    };

    if (!isProduction && normalized.statusCode >= 500 && err?.stack) {
      payload.details = { stack: err.stack };
    }

    return sendError(res, payload);
  };
}
