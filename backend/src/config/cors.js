/**
 * Builds restricted CORS options from validated frontend origin(s).
 * Supports credentials (HttpOnly cookies) and disallows wildcard origins.
 */
export function buildCorsOptions(frontendUrl) {
  const allowedOrigins = new Set(
    frontendUrl
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );

  return {
    origin(origin, callback) {
      // Allow same-origin / non-browser requests (e.g., curl, health probes, Supertest).
      if (!origin) {
        return callback(null, true);
      }

      if (allowedOrigins.has(origin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  };
}
