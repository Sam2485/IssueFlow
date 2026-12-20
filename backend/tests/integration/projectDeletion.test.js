import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../../src/constants/activity.js';
import { ROLES } from '../../src/constants/roles.js';
import { ActivityLog, Bug, Project, Task, User } from '../../src/models/index.js';
import { deleteProject } from '../../src/services/project.service.js';
import { hashPassword } from '../../src/utils/token.js';
import { createTestReplicaSet } from '../helpers/testDb.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe('Atomic permanent project deletion (ACID transaction)', () => {
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await createTestReplicaSet();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([
      User.syncIndexes(),
      Project.syncIndexes(),
      Task.syncIndexes(),
      Bug.syncIndexes(),
      ActivityLog.syncIndexes(),
    ]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      User.deleteMany({}),
      Project.deleteMany({}),
      Task.deleteMany({}),
      Bug.deleteMany({}),
      ActivityLog.collection.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDB(silentLogger);
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  async function seedTwoProjects() {
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@issueflow.test',
      passwordHash: await hashPassword('StrongPassword!123'),
      role: ROLES.ADMIN,
    });

    const target = await Project.create({
      name: 'Target Project',
      manager: admin._id,
      startDate: new Date('2026-12-01'),
      deadline: new Date('2026-12-31'),
      createdBy: admin._id,
    });

    const other = await Project.create({
      name: 'Other Project',
      manager: admin._id,
      startDate: new Date('2026-12-01'),
      deadline: new Date('2026-12-31'),
      createdBy: admin._id,
    });

    await Task.insertMany([
      { project: target._id, title: 'Target Task 1', createdBy: admin._id },
      { project: target._id, title: 'Target Task 2', createdBy: admin._id },
      { project: other._id, title: 'Other Task 1', createdBy: admin._id },
    ]);

    await Bug.insertMany([
      {
        project: target._id,
        title: 'Target Bug 1',
        description: 'Desc',
        reproductionSteps: 'Step 1',
        expectedResult: 'OK',
        actualResult: 'Fail',
        reportedBy: admin._id,
      },
      {
        project: other._id,
        title: 'Other Bug 1',
        description: 'Desc',
        reproductionSteps: 'Step 1',
        expectedResult: 'OK',
        actualResult: 'Fail',
        reportedBy: admin._id,
      },
    ]);

    await ActivityLog.insertMany([
      {
        project: target._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: target._id,
        actor: admin._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Created Target Project',
      },
      {
        project: other._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: other._id,
        actor: admin._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Created Other Project',
      },
    ]);

    return { admin, target, other };
  }

  async function assertTargetCompletelyIntact(targetId) {
    expect(await Project.findById(targetId)).not.toBeNull();
    expect(await Task.countDocuments({ project: targetId })).toBe(2);
    expect(await Bug.countDocuments({ project: targetId })).toBe(1);
    const logs = await ActivityLog.find({ project: targetId });
    expect(logs).toHaveLength(1);
    expect(logs[0].action).toBe(ACTIVITY_ACTIONS.CREATED);
    expect(logs.some((l) => l.action === ACTIVITY_ACTIONS.DELETED)).toBe(false);
  }

  async function assertOtherProjectUntouched(otherId) {
    expect(await Project.findById(otherId)).not.toBeNull();
    expect(await Task.countDocuments({ project: otherId })).toBe(1);
    expect(await Bug.countDocuments({ project: otherId })).toBe(1);
    const logs = await ActivityLog.find({ project: otherId });
    expect(logs).toHaveLength(1);
    expect(logs[0].summary).toBe('Created Other Project');
  }

  it('atomically deletes project, tasks, and bugs, preserves history, creates one DELETED log, and leaves other projects intact', async () => {
    const { admin, target, other } = await seedTwoProjects();

    await deleteProject(target._id, admin);

    expect(await Project.findById(target._id)).toBeNull();
    expect(await Task.countDocuments({ project: target._id })).toBe(0);
    expect(await Bug.countDocuments({ project: target._id })).toBe(0);

    const targetLogs = await ActivityLog.find({ project: target._id }).sort({ createdAt: 1 });
    expect(targetLogs).toHaveLength(2);
    expect(targetLogs.filter((l) => l.action === ACTIVITY_ACTIONS.CREATED)).toHaveLength(1);
    expect(targetLogs.filter((l) => l.action === ACTIVITY_ACTIONS.DELETED)).toHaveLength(1);

    await assertOtherProjectUntouched(other._id);
  });

  it('rolls back everything when a failure occurs after Task deletion', async () => {
    const { admin, target, other } = await seedTwoProjects();

    const origBugDelete = Bug.deleteMany.bind(Bug);
    vi.spyOn(Bug, 'deleteMany').mockImplementation(async (filter, options) => {
      if (filter?.project?.equals?.(target._id)) {
        throw new Error('Simulated failure after Task deletion');
      }
      return origBugDelete(filter, options);
    });

    await expect(deleteProject(target._id, admin)).rejects.toThrow(
      /Simulated failure after Task deletion/,
    );

    await assertTargetCompletelyIntact(target._id);
    await assertOtherProjectUntouched(other._id);
  });

  it('rolls back everything when a failure occurs after Bug deletion', async () => {
    const { admin, target, other } = await seedTwoProjects();

    const origCreate = ActivityLog.create.bind(ActivityLog);
    vi.spyOn(ActivityLog, 'create').mockImplementation(async (docs, options) => {
      const list = Array.isArray(docs) ? docs : [docs];
      if (list.some((d) => d.action === ACTIVITY_ACTIONS.DELETED)) {
        throw new Error('Simulated failure after Bug deletion');
      }
      return origCreate(docs, options);
    });

    await expect(deleteProject(target._id, admin)).rejects.toThrow(
      /Simulated failure after Bug deletion/,
    );

    await assertTargetCompletelyIntact(target._id);
    await assertOtherProjectUntouched(other._id);
  });

  it('rolls back everything (including the final DELETED ActivityLog) when a failure occurs before commit', async () => {
    const { admin, target, other } = await seedTwoProjects();

    const origProjectDelete = Project.deleteOne.bind(Project);
    vi.spyOn(Project, 'deleteOne').mockImplementation(async (filter, options) => {
      if (filter?._id?.equals?.(target._id)) {
        throw new Error('Simulated failure before transaction commit');
      }
      return origProjectDelete(filter, options);
    });

    await expect(deleteProject(target._id, admin)).rejects.toThrow(
      /Simulated failure before transaction commit/,
    );

    await assertTargetCompletelyIntact(target._id);
    await assertOtherProjectUntouched(other._id);
  });
});
