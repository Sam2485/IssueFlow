import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';

/**
 * Creates an idempotent graceful shutdown handler that stops accepting
 * new HTTP connections and closes the MongoDB connection cleanly.
 */
export function createShutdownHandler({
  server,
  disconnect = disconnectDB,
  exit = (code) => process.exit(code),
  logger = console,
  timeoutMs = 10000,
}) {
  let isShuttingDown = false;

  return async (signal) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info(`Received ${signal}. Starting graceful shutdown...`);

    const forceTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out. Forcing exit.');
      exit(1);
    }, timeoutMs);
    forceTimer.unref?.();

    try {
      if (server && typeof server.close === 'function') {
        await new Promise((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
      }

      await disconnect(logger);
      clearTimeout(forceTimer);
      logger.info('Graceful shutdown complete.');
      exit(0);
    } catch (err) {
      clearTimeout(forceTimer);
      logger.error(`Error during graceful shutdown: ${err.message}`);
      exit(1);
    }
  };
}

/**
 * Boots the API only after initial MongoDB connection succeeds.
 */
export async function startServer() {
  const env = loadEnv();

  await connectDB(env.mongodbUri, {
    serverSelectionTimeoutMS: env.mongoServerSelectionTimeoutMs,
    autoIndex: !env.isProduction,
  });

  const app = createApp(env);
  const server = app.listen(env.port, () => {
    console.log(`IssueFlow backend (${env.nodeEnv}) running on http://localhost:${env.port}`);
  });

  const shutdown = createShutdownHandler({ server });
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  return { app, server, shutdown };
}

// Run only when executed directly (handles spaces and Windows paths reliably)
const isDirectExecution =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error(`[Startup Error] ${err.message}`);
    process.exit(1);
  });
}
