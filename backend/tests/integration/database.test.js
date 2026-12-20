import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB, getDatabaseStatus } from '../../src/config/db.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe('MongoDB connection module', () => {
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
  });

  afterEach(async () => {
    await disconnectDB(silentLogger);
  });

  afterAll(async () => {
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('connects successfully and reports connected status', async () => {
    expect(getDatabaseStatus().isConnected).toBe(false);

    const conn = await connectDB(mongoServer.getUri(), { logger: silentLogger });
    expect(conn.readyState).toBe(1);
    expect(getDatabaseStatus()).toEqual({
      state: 'connected',
      readyState: 1,
      isConnected: true,
    });
  });

  it('reuses the existing active connection instead of creating duplicates', async () => {
    const uri = mongoServer.getUri();
    const first = await connectDB(uri, { logger: silentLogger });
    const second = await connectDB(uri, { logger: silentLogger });

    expect(second).toBe(first);
    expect(getDatabaseStatus().isConnected).toBe(true);
  });

  it('fails cleanly when connecting to an unreachable MongoDB URI', async () => {
    await expect(
      connectDB('mongodb://127.0.0.1:27018/unreachable-test-db', {
        serverSelectionTimeoutMS: 1000,
        logger: silentLogger,
      }),
    ).rejects.toThrow();

    expect(getDatabaseStatus().isConnected).toBe(false);
  });

  it('disconnects gracefully and transitions status to disconnected', async () => {
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    expect(getDatabaseStatus().isConnected).toBe(true);

    await disconnectDB(silentLogger);
    expect(getDatabaseStatus()).toEqual({
      state: 'disconnected',
      readyState: 0,
      isConnected: false,
    });
  });
});
