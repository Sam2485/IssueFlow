function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stripDangerousKeys(target) {
  if (Array.isArray(target)) {
    for (let i = 0; i < target.length; i += 1) {
      target[i] = stripDangerousKeys(target[i]);
    }
    return target;
  }

  if (!isPlainObject(target)) {
    return target;
  }

  for (const key of Object.keys(target)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete target[key];
      continue;
    }

    target[key] = stripDangerousKeys(target[key]);
  }

  return target;
}

/**
 * Recursively removes MongoDB operator keys (`$`-prefixed or containing `.`)
 * from request body, query, and params to mitigate NoSQL injection.
 */
export function sanitizeRequest(req, _res, next) {
  if (req.body) {
    stripDangerousKeys(req.body);
  }
  if (req.query) {
    stripDangerousKeys(req.query);
  }
  if (req.params) {
    stripDangerousKeys(req.params);
  }
  next();
}
