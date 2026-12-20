import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { ActivityLog, Bug, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../src/constants/task.js';
import { BUG_SEVERITIES, BUG_STATUSES } from '../../src/constants/bug.js';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../../src/constants/activity.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

function makeSha256(seed) {
  return crypto.createHash('sha256').update(seed).digest('hex');
}

function hasIndexKey(indexes, expectedKey) {
  const expectedEntries = Object.entries(expectedKey);
  return indexes.some((idx) => {
    const entries = Object.entries(idx.key);
    return (
      entries.length === expectedEntries.length &&
      expectedEntries.every(([k, v]) => idx.key[k] === v)
    );
  });
}

describe('Mongoose Models & Database Relationships', () => {
  let mongoServer;
  let adminUser;
  let managerUser;
  let devUser;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });

    // Ensure all declared schema indexes are built on MongoDB
    await Promise.all([
      User.syncIndexes(),
      RefreshToken.syncIndexes(),
      Project.syncIndexes(),
      Task.syncIndexes(),
      Bug.syncIndexes(),
      ActivityLog.syncIndexes(),
    ]);
  });

  afterEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshToken.deleteMany({}),
      Project.collection.deleteMany({}),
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

  async function seedUsers() {
    adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@issueflow.test',
      passwordHash: '$2a$10$dummyhashvalueforadmin0000000000000000000000000000000',
      role: ROLES.ADMIN,
    });
    managerUser = await User.create({
      name: 'PM User',
      email: 'pm@issueflow.test',
      passwordHash: '$2a$10$dummyhashvalueforpm0000000000000000000000000000000000',
      role: ROLES.PROJECT_MANAGER,
    });
    devUser = await User.create({
      name: 'Dev User',
      email: 'dev@issueflow.test',
      passwordHash: '$2a$10$dummyhashvaluefordev000000000000000000000000000000000',
    });
  }

  describe('User model', () => {
    it('creates a user with defaults, lowercase email normalization, and timestamps', async () => {
      const user = await User.create({
        name: '  Alice Engineer  ',
        email: '  Alice.ENG@IssueFlow.TEST  ',
        passwordHash: '$2a$10$dummyhashvalueforalice000000000000000000000000000000',
      });

      expect(user.name).toBe('Alice Engineer');
      expect(user.email).toBe('alice.eng@issueflow.test');
      expect(user.role).toBe(ROLES.DEVELOPER);
      expect(user.isActive).toBe(true);
      expect(user.jobTitle).toBe('');
      expect(user.lastLoginAt).toBeNull();
      expect(user.createdAt).toBeInstanceOf(Date);
      expect(user.updatedAt).toBeInstanceOf(Date);
    });

    it('hides passwordHash on queries and strips it from serialized JSON', async () => {
      const created = await User.create({
        name: 'Bob',
        email: 'bob@issueflow.test',
        passwordHash: '$2a$10$secretHashValueMustNeverLeak000000000000000000000000',
      });

      const fetched = await User.findById(created._id);
      expect(fetched.passwordHash).toBeUndefined();

      const withExplicitSelect = await User.findById(created._id).select('+passwordHash');
      expect(withExplicitSelect.passwordHash).toBeDefined();
      expect(withExplicitSelect.toJSON().passwordHash).toBeUndefined();
      expect(withExplicitSelect.toJSON().__v).toBeUndefined();
    });

    it('enforces required fields, valid email, field lengths, and role enum', async () => {
      await expect(User.create({})).rejects.toMatchObject({ name: 'ValidationError' });

      await expect(
        User.create({
          name: 'A',
          email: 'not-an-email',
          passwordHash: 'hash',
          role: 'superadmin',
        }),
      ).rejects.toMatchObject({ name: 'ValidationError' });
    });

    it('enforces unique normalized email index', async () => {
      await User.create({
        name: 'First',
        email: 'unique@issueflow.test',
        passwordHash: 'hash1',
      });

      await expect(
        User.create({
          name: 'Second',
          email: 'UNIQUE@issueflow.test',
          passwordHash: 'hash2',
        }),
      ).rejects.toMatchObject({ code: 11000 });
    });
  });

  describe('RefreshToken model', () => {
    it('stores a valid SHA-256 hash, defaults, and strips hash on JSON serialization', async () => {
      await seedUsers();
      const tokenHash = makeSha256('sample-token-1');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const doc = await RefreshToken.create({
        user: devUser._id,
        tokenHash,
        expiresAt,
      });

      expect(doc.revokedAt).toBeNull();
      expect(doc.replacedByTokenHash).toBeNull();
      expect(doc.toJSON().tokenHash).toBeUndefined();
      expect(doc.toJSON().replacedByTokenHash).toBeUndefined();
    });

    it('rejects raw non-SHA-256 tokens and enforces unique tokenHash', async () => {
      await seedUsers();
      const expiresAt = new Date(Date.now() + 3600 * 1000);

      await expect(
        RefreshToken.create({
          user: devUser._id,
          tokenHash: 'raw-unhashed-jwt-string',
          expiresAt,
        }),
      ).rejects.toMatchObject({ name: 'ValidationError' });

      const hash = makeSha256('duplicate-token');
      await RefreshToken.create({ user: devUser._id, tokenHash: hash, expiresAt });

      await expect(
        RefreshToken.create({ user: devUser._id, tokenHash: hash, expiresAt }),
      ).rejects.toMatchObject({ code: 11000 });
    });
  });

  describe('Project model', () => {
    it('creates a project with deduplicated members and valid dates', async () => {
      await seedUsers();
      const start = new Date('2026-12-01');
      const deadline = new Date('2026-12-31');

      const project = await Project.create({
        name: 'IssueFlow Core',
        manager: managerUser._id,
        members: [devUser._id, devUser._id, managerUser._id],
        startDate: start,
        deadline,
        createdBy: adminUser._id,
      });

      expect(project.status).toBe(PROJECT_STATUSES.ACTIVE);
      expect(project.members).toHaveLength(2);

      const populated = await Project.findById(project._id).populate('manager', 'name role');
      expect(populated.manager.name).toBe('PM User');
    });

    it('accepts deadline equal to startDate and rejects deadline before startDate', async () => {
      await seedUsers();
      const sameDay = new Date('2026-12-15');

      const valid = await Project.create({
        name: 'One-day Sprint',
        manager: managerUser._id,
        startDate: sameDay,
        deadline: sameDay,
        createdBy: managerUser._id,
      });
      expect(valid._id).toBeDefined();

      await expect(
        Project.create({
          name: 'Invalid Dates Project',
          manager: managerUser._id,
          startDate: new Date('2026-12-20'),
          deadline: new Date('2026-12-10'),
          createdBy: managerUser._id,
        }),
      ).rejects.toMatchObject({ name: 'ValidationError' });
    });

    it('rejects invalid project status enums and missing required references', async () => {
      await seedUsers();
      await expect(
        Project.create({
          name: 'Bad Status',
          manager: managerUser._id,
          startDate: new Date('2026-12-01'),
          deadline: new Date('2026-12-10'),
          status: 'Cancelled',
          createdBy: managerUser._id,
        }),
      ).rejects.toMatchObject({ name: 'ValidationError' });
    });
  });

  describe('Task model', () => {
    it('creates a task with defaults, references, and validates status/priority/position', async () => {
      await seedUsers();
      const project = await Project.create({
        name: 'Tasks Project',
        manager: managerUser._id,
        startDate: new Date('2026-12-01'),
        deadline: new Date('2026-12-30'),
        createdBy: managerUser._id,
      });

      const task = await Task.create({
        project: project._id,
        title: 'Implement auth middleware',
        assignee: devUser._id,
        createdBy: managerUser._id,
      });

      expect(task.status).toBe(TASK_STATUSES.TODO);
      expect(task.priority).toBe(TASK_PRIORITIES.MEDIUM);
      expect(task.completedAt).toBeNull();
      expect(task.position).toBe(0);

      await expect(
        Task.create({
          project: project._id,
          title: 'Invalid Task',
          status: 'Done',
          priority: 'Urgent',
          position: -1,
          createdBy: managerUser._id,
        }),
      ).rejects.toMatchObject({ name: 'ValidationError' });
    });
  });

  describe('Bug model', () => {
    it('creates a bug with required reproduction fields and validates enums', async () => {
      await seedUsers();
      const project = await Project.create({
        name: 'Bugs Project',
        manager: managerUser._id,
        startDate: new Date('2026-12-01'),
        deadline: new Date('2026-12-30'),
        createdBy: managerUser._id,
      });

      const bug = await Bug.create({
        project: project._id,
        title: 'Login returns 500 on empty body',
        description: 'Submitting an empty JSON payload crashes handler.',
        reproductionSteps: '1. POST /api/auth/login with {}',
        expectedResult: 'HTTP 400 validation error',
        actualResult: 'HTTP 500 internal error',
        reportedBy: devUser._id,
      });

      expect(bug.severity).toBe(BUG_SEVERITIES.MEDIUM);
      expect(bug.status).toBe(BUG_STATUSES.OPEN);
      expect(bug.assignee).toBeNull();
      expect(bug.resolvedBy).toBeNull();
      expect(bug.resolvedAt).toBeNull();

      await expect(
        Bug.create({
          project: project._id,
          title: 'Missing repro details',
          description: 'Incomplete report',
          reportedBy: devUser._id,
        }),
      ).rejects.toMatchObject({ name: 'ValidationError' });
    });
  });

  describe('ActivityLog model & immutability', () => {
    it('allows creating new log entries via create() and insertMany() without updatedAt', async () => {
      await seedUsers();
      const projectId = new mongoose.Types.ObjectId();
      const taskId = new mongoose.Types.ObjectId();

      const entry = await ActivityLog.create({
        project: projectId,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: taskId,
        actor: managerUser._id,
        action: ACTIVITY_ACTIONS.STATUS_CHANGED,
        summary: 'Moved task from In Review to Completed',
        changes: [{ field: 'status', from: 'In Review', to: 'Completed' }],
      });

      expect(entry.createdAt).toBeInstanceOf(Date);
      expect(entry.updatedAt).toBeUndefined();

      const batch = await ActivityLog.insertMany([
        {
          project: projectId,
          entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
          entityId: projectId,
          actor: adminUser._id,
          action: ACTIVITY_ACTIONS.CREATED,
          summary: 'Created project',
        },
        {
          project: projectId,
          entityType: ACTIVITY_ENTITY_TYPES.TASK,
          entityId: taskId,
          actor: managerUser._id,
          action: ACTIVITY_ACTIONS.ASSIGNED,
          summary: 'Assigned task to developer',
        },
      ]);

      expect(batch).toHaveLength(2);
      expect(await ActivityLog.countDocuments({ project: projectId })).toBe(3);
    });

    it('blocks all supported Mongoose update and delete operations on existing records', async () => {
      await seedUsers();
      const projectId = new mongoose.Types.ObjectId();
      const taskId = new mongoose.Types.ObjectId();

      const entry = await ActivityLog.create({
        project: projectId,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: taskId,
        actor: managerUser._id,
        action: ACTIVITY_ACTIONS.STATUS_CHANGED,
        summary: 'Original immutable summary',
        changes: [{ field: 'status', from: 'In Review', to: 'Completed' }],
      });

      // Document-level save & mutation operations
      entry.summary = 'Tampered summary';
      await expect(entry.save()).rejects.toThrow(/immutable/i);
      await expect(entry.updateOne({ $set: { summary: 'Tampered' } })).rejects.toThrow(
        /immutable/i,
      );
      await expect(entry.deleteOne()).rejects.toThrow(/immutable/i);

      // Query & model-level update / replace operations
      await expect(
        ActivityLog.updateOne({ _id: entry._id }, { $set: { summary: 'Tampered' } }),
      ).rejects.toThrow(/immutable/i);
      await expect(
        ActivityLog.updateMany({ project: projectId }, { $set: { summary: 'Tampered' } }),
      ).rejects.toThrow(/immutable/i);
      await expect(
        ActivityLog.findOneAndUpdate({ _id: entry._id }, { summary: 'Tampered' }),
      ).rejects.toThrow(/immutable/i);
      await expect(
        ActivityLog.findOneAndReplace(
          { _id: entry._id },
          {
            project: projectId,
            entityType: ACTIVITY_ENTITY_TYPES.TASK,
            entityId: taskId,
            actor: managerUser._id,
            action: ACTIVITY_ACTIONS.UPDATED,
            summary: 'Replaced',
          },
        ),
      ).rejects.toThrow(/immutable/i);
      await expect(
        ActivityLog.replaceOne(
          { _id: entry._id },
          {
            project: projectId,
            entityType: ACTIVITY_ENTITY_TYPES.TASK,
            entityId: taskId,
            actor: managerUser._id,
            action: ACTIVITY_ACTIONS.UPDATED,
            summary: 'Replaced',
          },
        ),
      ).rejects.toThrow(/immutable/i);

      // Query & model-level delete / bulkWrite operations
      await expect(ActivityLog.deleteOne({ _id: entry._id })).rejects.toThrow(/immutable/i);
      await expect(ActivityLog.deleteMany({ project: projectId })).rejects.toThrow(/immutable/i);
      await expect(ActivityLog.findOneAndDelete({ _id: entry._id })).rejects.toThrow(/immutable/i);
      await expect(
        ActivityLog.bulkWrite([
          { deleteOne: { filter: { _id: entry._id } } },
          { updateOne: { filter: { _id: entry._id }, update: { $set: { summary: 'Tampered' } } } },
        ]),
      ).rejects.toThrow(/immutable/i);

      // Confirm the original record remains completely intact
      const persisted = await ActivityLog.findById(entry._id);
      expect(persisted).not.toBeNull();
      expect(persisted.summary).toBe('Original immutable summary');
    });

    it('preserves historical ActivityLog records when the associated project is deleted', async () => {
      await seedUsers();
      const project = await Project.create({
        name: 'Project To Delete',
        manager: managerUser._id,
        startDate: new Date('2026-12-01'),
        deadline: new Date('2026-12-30'),
        createdBy: adminUser._id,
      });

      await ActivityLog.create({
        project: project._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: project._id,
        actor: adminUser._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Created Project To Delete',
      });

      await Project.deleteOne({ _id: project._id });

      expect(await Project.findById(project._id)).toBeNull();
      const remainingLogs = await ActivityLog.find({ project: project._id });
      expect(remainingLogs).toHaveLength(1);
      expect(remainingLogs[0].summary).toBe('Created Project To Delete');
    });
  });

  describe('Database indexes verification', () => {
    it('creates all required unique, TTL, and compound indexes', async () => {
      const userIndexes = await User.collection.indexes();
      const emailIdx = userIndexes.find((idx) => idx.key.email === 1);
      expect(emailIdx?.unique).toBe(true);
      expect(hasIndexKey(userIndexes, { role: 1, isActive: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(userIndexes, { createdAt: -1 })).toBe(true);

      const rtIndexes = await RefreshToken.collection.indexes();
      const tokenHashIdx = rtIndexes.find((idx) => idx.key.tokenHash === 1);
      const ttlIdx = rtIndexes.find((idx) => idx.key.expiresAt === 1);
      expect(tokenHashIdx?.unique).toBe(true);
      expect(ttlIdx?.expireAfterSeconds).toBe(0);
      expect(hasIndexKey(rtIndexes, { user: 1, revokedAt: 1 })).toBe(true);

      const projectIndexes = await Project.collection.indexes();
      expect(hasIndexKey(projectIndexes, { manager: 1, status: 1 })).toBe(true);
      expect(hasIndexKey(projectIndexes, { members: 1, status: 1 })).toBe(true);
      expect(hasIndexKey(projectIndexes, { manager: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(projectIndexes, { members: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(projectIndexes, { status: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(projectIndexes, { createdAt: -1 })).toBe(true);

      const taskIndexes = await Task.collection.indexes();
      expect(hasIndexKey(taskIndexes, { project: 1, status: 1, position: 1 })).toBe(true);
      expect(hasIndexKey(taskIndexes, { assignee: 1, status: 1, deadline: 1 })).toBe(true);
      expect(hasIndexKey(taskIndexes, { project: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(taskIndexes, { deadline: 1, status: 1 })).toBe(true);

      const bugIndexes = await Bug.collection.indexes();
      expect(hasIndexKey(bugIndexes, { project: 1, status: 1, severity: 1 })).toBe(true);
      expect(hasIndexKey(bugIndexes, { project: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(bugIndexes, { assignee: 1, status: 1 })).toBe(true);

      const activityIndexes = await ActivityLog.collection.indexes();
      expect(hasIndexKey(activityIndexes, { project: 1, createdAt: -1 })).toBe(true);
      expect(hasIndexKey(activityIndexes, { entityType: 1, entityId: 1, createdAt: -1 })).toBe(
        true,
      );
    });
  });
});
