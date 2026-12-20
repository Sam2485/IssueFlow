export function sendSuccess(res, { statusCode = 200, message = 'OK', data = null, meta } = {}) {
  const payload = {
    success: true,
    message,
    data,
  };

  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

export function sendError(
  res,
  { statusCode = 500, code = 'INTERNAL_ERROR', message = 'An unexpected error occurred', details },
) {
  const error = { code, message };

  if (details !== undefined) {
    error.details = details;
  }

  return res.status(statusCode).json({
    success: false,
    error,
  });
}
