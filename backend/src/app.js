import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { buildCorsOptions } from './config/cors.js';
import { sanitizeRequest } from './middleware/sanitize.middleware.js';
import { createApiRateLimiter } from './middleware/rateLimit.middleware.js';
import { notFoundHandler } from './middleware/notFound.middleware.js';
import { createErrorHandler } from './middleware/error.middleware.js';
import { createApiRouter } from './routes/index.js';

const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

export function createApp(env) {
  const app = express();

  app.disable('x-powered-by');
  if (env.isProduction) {
    // Enable trusted proxy hop in production so rate limiting reads client IP accurately.
    app.set('trust proxy', 1);
  }

  app.use((req, res, next) => {
    const incomingId = req.get('X-Request-Id');
    const requestId =
      incomingId && SAFE_REQUEST_ID_PATTERN.test(incomingId) ? incomingId : crypto.randomUUID();
    req.id = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  app.use(helmet());
  app.use(cors(buildCorsOptions(env.frontendUrl)));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeRequest);

  app.use(
    '/api',
    createApiRateLimiter({
      windowMs: env.rateLimit.windowMs,
      max: env.rateLimit.max,
      skip: env.isTest,
    }),
  );

  app.use('/api', createApiRouter(env));

  app.use(notFoundHandler);
  app.use(createErrorHandler({ isProduction: env.isProduction }));

  return app;
}
