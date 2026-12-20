import mongoose from 'mongoose';

const READY_STATE_LABELS = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

let listenersRegistered = false;
let pendingConnection = null;

function registerConnectionListeners(logger = console) {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('error', (err) => {
    logger.error(`[MongoDB] Connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('[MongoDB] Connection lost / disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('[MongoDB] Reconnected successfully');
  });

  listenersRegistered = true;
}

/**
 * Returns the current Mongoose connection status without exposing credentials.
 */
export function getDatabaseStatus() {
  const readyState = mongoose.connection.readyState;
  const state = READY_STATE_LABELS[readyState] ?? 'disconnected';

  return {
    state,
    readyState,
    isConnected: readyState === 1,
  };
}

/**
 * Connects to MongoDB using Mongoose 9.
 * Reuses an existing active or in-flight connection to prevent duplicates.
 */
export async function connectDB(uri, options = {}) {
  if (!uri || typeof uri !== 'string') {
    throw new Error('MongoDB connection URI is required');
  }

  const {
    serverSelectionTimeoutMS = 5000,
    autoIndex = process.env.NODE_ENV !== 'production',
    logger = console,
  } = options;

  registerConnectionListeners(logger);

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (pendingConnection) {
    return pendingConnection;
  }

  pendingConnection = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS,
      autoIndex,
    })
    .then(() => {
      logger.info('[MongoDB] Connected successfully');
      return mongoose.connection;
    })
    .catch((err) => {
      logger.error(`[MongoDB] Initial connection failed: ${err.message}`);
      throw err;
    })
    .finally(() => {
      pendingConnection = null;
    });

  return pendingConnection;
}

/**
 * Gracefully disconnects Mongoose if connected or connecting.
 */
export async function disconnectDB(logger = console) {
  if (pendingConnection) {
    try {
      await pendingConnection;
    } catch {
      // Initial connection already failed; proceed with cleanup check.
    }
  }

  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  logger.info('[MongoDB] Disconnected cleanly');
}
