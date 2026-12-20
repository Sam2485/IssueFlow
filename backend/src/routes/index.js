import { Router } from 'express';
import { getDatabaseStatus } from '../config/db.js';
import { createAuthRouter } from './auth.routes.js';
import { createBugRouter } from './bug.routes.js';
import { createDashboardRouter } from './dashboard.routes.js';
import { createProjectRouter } from './project.routes.js';
import { createTaskRouter } from './task.routes.js';
import { createUserRouter } from './user.routes.js';

export function createApiRouter(env) {
  const router = Router();

  /**
   * Health endpoint distinguishing API availability from MongoDB connectivity.
   * Returns 200 only when MongoDB is connected; otherwise returns 503 degraded.
   */
  router.get('/health', (_req, res) => {
    const db = getDatabaseStatus();
    const isHealthy = db.isConnected;

    res.status(isHealthy ? 200 : 503).json({
      success: isHealthy,
      message: isHealthy
        ? 'IssueFlow API is healthy'
        : 'IssueFlow API is running, but database is unavailable',
      data: {
        status: isHealthy ? 'healthy' : 'degraded',
        application: 'up',
        database: db.state,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  if (env?.jwt?.accessSecret && env?.jwt?.refreshSecret) {
    router.use('/v1/auth', createAuthRouter(env));
    router.use('/v1/users', createUserRouter(env));
    router.use('/v1/projects', createProjectRouter(env));
    router.use('/v1/tasks', createTaskRouter(env));
    router.use('/v1/bugs', createBugRouter(env));
    router.use('/v1/dashboard', createDashboardRouter(env));
  }

  return router;
}

export default createApiRouter;
