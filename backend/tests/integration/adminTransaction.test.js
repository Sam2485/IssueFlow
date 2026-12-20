import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { ROLES } from '../../src/constants/roles.js';
import { RefreshToken, User } from '../../src/models/index.js';
import { updateUser } from '../../src/services/user.service.js';
import {
  ensureAdminSentinel,
  LAST_ADMIN_SENTINEL_ID,
  SENTINEL_COLLECTION,
  withAdminGuardTransaction,
} from '../../src/utils/adminTransaction.js';
import { hashPassword, hashToken } from '../../src/utils/token.js';
import { createTestReplicaSet } from '../helpers/testDb.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe('Last-admin ACID transaction & sentinel serialization', () => {
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await createTestReplicaSet();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([User.syncIndexes(), RefreshToken.syncIndexes(), ensureAdminSentinel()]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
  });

  afterAll(async () => {
    await disconnectDB(silentLogger);
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  async function seedTwoAdminsWithSessions() {
    const passwordHash = await hashPassword('StrongPassword!123');
    const adminA = await User.create({
      name: 'Admin A',
      email: 'admin-a@issueflow.test',
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
    const adminB = await User.create({
      name: 'Admin B',
      email: 'admin-b@issueflow.test',
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await RefreshToken.create([
      { user: adminA._id, tokenHash: hashToken('token-admin-a'), expiresAt },
      { user: adminB._id, tokenHash: hashToken('token-admin-b'), expiresAt },
    ]);

    return { adminA, adminB };
  }

  it('retries on TransientTransactionError / WriteConflict and re-evaluates the active Admin count inside the transaction', async () => {
    const { adminA, adminB } = await seedTwoAdminsWithSessions();
    const retries = [];
    let countEvaluations = 0;

    const origCount = User.countDocuments.bind(User);
    vi.spyOn(User, 'countDocuments').mockImplementation((...args) => {
      countEvaluations += 1;
      return origCount(...args);
    });

    // Simulate a WriteConflict on the first attempt while a competing transaction
    // commits the deactivation of Admin B.
    const origSave = User.prototype.save;
    let injectedConflict = false;
    vi.spyOn(User.prototype, 'save').mockImplementation(async function patchedSave(...args) {
      if (!injectedConflict && this._id.equals(adminA._id)) {
        injectedConflict = true;
        // Competing update commits before retry runs
        await User.updateOne({ _id: adminB._id }, { $set: { isActive: false } });
        const conflictErr = new Error('Write conflict during plan execution and yielding');
        conflictErr.code = 112;
        conflictErr.codeName = 'WriteConflict';
        conflictErr.errorLabels = ['TransientTransactionError'];
        throw conflictErr;
      }
      return origSave.apply(this, args);
    });

    await expect(
      updateUser(adminA._id, { isActive: false }, { onRetry: (info) => retries.push(info) }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'LAST_ADMIN_PROTECTED',
    });

    // Confirms retry occurred AND countDocuments was re-evaluated inside the retried snapshot
    expect(retries).toHaveLength(1);
    expect(countEvaluations).toBeGreaterThanOrEqual(2);
    expect((await User.findById(adminA._id)).isActive).toBe(true);
    expect((await User.findById(adminB._id)).isActive).toBe(false);
    expect(await User.countDocuments({ role: ROLES.ADMIN, isActive: true })).toBe(1);
  });

  it('atomically rolls back user update, session revocation, and sentinel increment on failure before commit', async () => {
    const { adminA } = await seedTwoAdminsWithSessions();
    const sentinels = mongoose.connection.db.collection(SENTINEL_COLLECTION);
    const beforeSentinel = await sentinels.findOne({ _id: LAST_ADMIN_SENTINEL_ID });

    // Fail AFTER user.save({ session }) and revokeAllUserSessions(id, session), before commit
    const origRevokeUpdate = RefreshToken.updateMany.bind(RefreshToken);
    vi.spyOn(RefreshToken, 'updateMany').mockImplementation(async (filter, update, options) => {
      await origRevokeUpdate(filter, update, options);
      throw new Error('Simulated failure before transaction commit');
    });

    await expect(updateUser(adminA._id, { isActive: false })).rejects.toThrow(
      /Simulated failure before transaction commit/,
    );

    // Everything inside the transaction must have rolled back atomically
    expect((await User.findById(adminA._id)).isActive).toBe(true);
    expect(await RefreshToken.countDocuments({ user: adminA._id, revokedAt: null })).toBe(1);
    const afterSentinel = await sentinels.findOne({ _id: LAST_ADMIN_SENTINEL_ID });
    expect(afterSentinel.version).toBe(beforeSentinel.version);
    expect(await User.countDocuments({ role: ROLES.ADMIN, isActive: true })).toBe(2);
  });

  it('surfaces a clear REPLICA_SET_REQUIRED error if MongoDB does not support transactions', async () => {
    const startSpy = vi.spyOn(mongoose, 'startSession').mockResolvedValue({
      withTransaction: async () => {
        const err = new Error('Transaction numbers are only allowed on a replica set member');
        err.code = 20;
        err.codeName = 'IllegalOperation';
        throw err;
      },
      endSession: async () => {},
    });

    await expect(withAdminGuardTransaction(async () => {})).rejects.toMatchObject({
      statusCode: 500,
      code: 'REPLICA_SET_REQUIRED',
    });

    startSpy.mockRestore();
  });

  it('preserves at least 1 active Admin across a burst of concurrent mixed operations', async () => {
    const { adminA, adminB } = await seedTwoAdminsWithSessions();

    const results = await Promise.allSettled([
      updateUser(adminA._id, { isActive: false }),
      updateUser(adminB._id, { isActive: false }),
      updateUser(adminA._id, { role: ROLES.DEVELOPER }),
      updateUser(adminB._id, { role: ROLES.PROJECT_MANAGER }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // Depending on serialization order on the same Admin:
    // - If deactivate(X) commits first, demote(X) is rejected (1 fulfilled, 3 rejected).
    // - If demote(X) commits first, deactivate(X) now targets a non-admin and succeeds (2 fulfilled, 2 rejected).
    // In every execution order, exactly 1 active Admin must remain and all rejections are 409 LAST_ADMIN_PROTECTED.
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    expect(fulfilled.length).toBeLessThanOrEqual(2);
    expect(rejected.length).toBe(4 - fulfilled.length);
    for (const r of rejected) {
      expect(r.reason.statusCode).toBe(409);
      expect(r.reason.code).toBe('LAST_ADMIN_PROTECTED');
    }

    const activeAdmins = await User.countDocuments({ role: ROLES.ADMIN, isActive: true });
    expect(activeAdmins).toBe(1);
  });
});
