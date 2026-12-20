import mongoose from 'mongoose';
import { AppError } from './AppError.js';

export const SENTINEL_COLLECTION = 'system_sentinels';
export const LAST_ADMIN_SENTINEL_ID = 'last-admin-guard';

const MAX_TRANSACTION_ATTEMPTS = 5;
const RETRY_BASE_MS = 20;

const TRANSACTION_OPTIONS = Object.freeze({
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientTransactionError(err) {
  if (!err) {
    return false;
  }
  if (typeof err.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) {
    return true;
  }
  if (Array.isArray(err.errorLabels) && err.errorLabels.includes('TransientTransactionError')) {
    return true;
  }
  // MongoDB WriteConflict code 112
  return err.code === 112 || err.codeName === 'WriteConflict';
}

/**
 * Generic multi-document ACID transaction runner with transient error retries.
 * Requires a MongoDB replica set (Atlas, local rs0, or MongoMemoryReplSet).
 */
export async function runInTransaction(operation, { onRetry } = {}) {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await operation(session);
      }, TRANSACTION_OPTIONS);

      return result;
    } catch (err) {
      if (isTransientTransactionError(err) && attempt < MAX_TRANSACTION_ATTEMPTS) {
        onRetry?.({ attempt, error: err });
        await sleep(RETRY_BASE_MS * attempt + Math.floor(Math.random() * 25));
        continue;
      }

      if (err?.code === 20 || err?.codeName === 'IllegalOperation') {
        throw new AppError(
          'MongoDB replica set is required for transactional database operations',
          {
            statusCode: 500,
            code: 'REPLICA_SET_REQUIRED',
          },
        );
      }

      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw new AppError('Could not complete transaction due to contention. Please retry.', {
    statusCode: 409,
    code: 'TRANSACTION_CONTENTION',
  });
}

/**
 * Ensures the shared sentinel document exists outside a transaction so concurrent
 * transactions never hit upsert DuplicateKey / collection-creation DDL restrictions.
 */
export async function ensureAdminSentinel() {
  const db = mongoose.connection.db;
  if (!db) {
    throw new AppError('Database connection unavailable', {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
    });
  }

  const collection = db.collection(SENTINEL_COLLECTION);
  try {
    await collection.updateOne(
      { _id: LAST_ADMIN_SENTINEL_ID },
      { $setOnInsert: { version: 0, updatedAt: new Date() } },
      { upsert: true },
    );
  } catch (err) {
    // Safe if another server instance inserted the sentinel simultaneously.
    if (err?.code !== 11000) {
      throw err;
    }
  }
  return collection;
}

/**
 * Runs an operation inside a MongoDB multi-document ACID transaction serialized
 * on the shared `last-admin-guard` sentinel document.
 */
export async function withAdminGuardTransaction(operation, options = {}) {
  const sentinelCollection = await ensureAdminSentinel();

  return runInTransaction(async (session) => {
    // Touch the shared sentinel document first so competing transactions
    // deterministically collide via WiredTiger write-conflict detection.
    await sentinelCollection.updateOne(
      { _id: LAST_ADMIN_SENTINEL_ID },
      { $inc: { version: 1 }, $set: { updatedAt: new Date() } },
      { session },
    );

    return operation(session);
  }, options);
}
