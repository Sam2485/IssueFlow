import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { ActivityLog, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { TASK_STATUSES } from '../../src/constants/task.js';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../../src/constants/activity.js';
import { CSRF_HEADER_VALUE } from '../../src/middleware/csrf.middleware.js';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, hashPassword } from '../../src/utils/token.js';
import { createTestReplicaSet } from '../helpers/testDb.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

const TEST_ORIGIN = 'http://localhost:5173';
const CSRF_HEADERS = { 'X-Requested-With': CSRF_HEADER_VALUE, Origin: TEST_ORIGIN };

function extractCookieHeader(res) {
  const header = res.headers['set-cookie'] || [];
  const list = Array.isArray(header) ? header : [header];
  const map = {};
  for (const raw of list) {
    const [nameValue] = raw.split(';');
    const eqIndex = nameValue.indexOf('=');
    map[nameValue.slice(0, eqIndex).trim()] = nameValue.slice(eqIndex + 1).trim();
  }
  return `${ACCESS_TOKEN_COOKIE}=${map[ACCESS_TOKEN_COOKIE]}; ${REFRESH_TOKEN_COOKIE}=${map[REFRESH_TOKEN_COOKIE]}`;
}

describe('Kanban Board ordering & transactional moves (/api/v1/tasks/:id/status)', () => {
  let mongoServer;
  let app;

  beforeAll(async () => {
    mongoServer = await createTestReplicaSet();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([
      User.syncIndexes(),
      RefreshToken.syncIndexes(),
      Project.syncIndexes(),
      Task.syncIndexes(),
      ActivityLog.syncIndexes(),
    ]);

    const env = parseEnv({
      NODE_ENV: 'test',
      FRONTEND_URL: TEST_ORIGIN,
      JWT_ACCESS_SECRET: 'k'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      COOKIE_SECURE: 'false',
      COOKIE_SAME_SITE: 'lax',
    });
    app = createApp(env);
  });

  afterEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshToken.deleteMany({}),
      Project.deleteMany({}),
      Task.deleteMany({}),
      ActivityLog.collection.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDB(silentLogger);
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  async function seedUser(name, email, role) {
    const password = 'StrongPassword!123';
    const user = await User.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role,
    });
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set(CSRF_HEADERS)
      .send({ email, password });
    return { user, cookie: extractCookieHeader(loginRes) };
  }

  async function seedBoard() {
    const [pm, dev, otherDev] = await Promise.all([
      seedUser('PM One', 'pm@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Dev One', 'dev@issueflow.test', ROLES.DEVELOPER),
      seedUser('Dev Two', 'dev2@issueflow.test', ROLES.DEVELOPER),
    ]);

    const project = await Project.create({
      name: 'Kanban Project',
      manager: pm.user._id,
      members: [dev.user._id, otherDev.user._id],
      startDate: new Date('2026-12-01'),
      deadline: new Date('2026-12-31'),
      status: PROJECT_STATUSES.ACTIVE,
      createdBy: pm.user._id,
    });

    const t1 = await Task.create({
      project: project._id,
      title: 'Task 1',
      status: TASK_STATUSES.TODO,
      assignee: dev.user._id,
      createdBy: pm.user._id,
      position: 0,
    });
    const t2 = await Task.create({
      project: project._id,
      title: 'Task 2',
      status: TASK_STATUSES.TODO,
      assignee: otherDev.user._id,
      createdBy: pm.user._id,
      position: 1,
    });
    const t3 = await Task.create({
      project: project._id,
      title: 'Task 3',
      status: TASK_STATUSES.TODO,
      assignee: dev.user._id,
      createdBy: pm.user._id,
      position: 2,
    });

    return { pm, dev, otherDev, project, t1, t2, t3 };
  }

  it('persists contiguous position ordering when reordering within the same column without spurious STATUS_CHANGED logs', async () => {
    const { pm, project, t1, t2, t3 } = await seedBoard();

    // Move Task 3 to top of Todo column (position 0)
    const moveRes = await request(app)
      .patch(`/api/v1/tasks/${t3._id}/status`)
      .set(CSRF_HEADERS)
      .set('Cookie', pm.cookie)
      .send({ status: TASK_STATUSES.TODO, position: 0 });

    expect(moveRes.status).toBe(200);
    expect(moveRes.body.data.task.position).toBe(0);

    // Reload board sorted by position asc
    const listRes = await request(app)
      .get(`/api/v1/tasks?project=${project._id}&sortBy=position&sortOrder=asc&limit=50`)
      .set('Cookie', pm.cookie);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.tasks.map((t) => [t.title, t.position])).toEqual([
      [t3.title, 0],
      [t1.title, 1],
      [t2.title, 2],
    ]);

    // Same-column reorder must NOT create STATUS_CHANGED logs
    const statusLogs = await ActivityLog.countDocuments({
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      action: ACTIVITY_ACTIONS.STATUS_CHANGED,
    });
    expect(statusLogs).toBe(0);
  });

  it('re-compacts source and target columns on cross-column move and records STATUS_CHANGED activity', async () => {
    const { pm, dev, project, t1, t2, t3 } = await seedBoard();

    // Developer moves Task 1 to In Progress (pos 0)
    const m1 = await request(app)
      .patch(`/api/v1/tasks/${t1._id}/status`)
      .set(CSRF_HEADERS)
      .set('Cookie', dev.cookie)
      .send({ status: TASK_STATUSES.IN_PROGRESS, position: 0 });
    expect(m1.status).toBe(200);

    // Developer moves Task 3 to In Progress at position 0 (above Task 1!)
    const m2 = await request(app)
      .patch(`/api/v1/tasks/${t3._id}/status`)
      .set(CSRF_HEADERS)
      .set('Cookie', dev.cookie)
      .send({ status: TASK_STATUSES.IN_PROGRESS, position: 0 });
    expect(m2.status).toBe(200);

    const listRes = await request(app)
      .get(`/api/v1/tasks?project=${project._id}&sortBy=position&sortOrder=asc&limit=50`)
      .set('Cookie', pm.cookie);

    const todo = listRes.body.data.tasks.filter((t) => t.status === TASK_STATUSES.TODO);
    const inProgress = listRes.body.data.tasks.filter(
      (t) => t.status === TASK_STATUSES.IN_PROGRESS,
    );

    expect(todo.map((t) => [t.title, t.position])).toEqual([[t2.title, 0]]);
    expect(inProgress.map((t) => [t.title, t.position])).toEqual([
      [t3.title, 0],
      [t1.title, 1],
    ]);

    const statusLogs = await ActivityLog.find({
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      action: ACTIVITY_ACTIONS.STATUS_CHANGED,
    });
    expect(statusLogs).toHaveLength(2);
  });

  it('rejects unauthorized Developer moves and invalid transitions without mutating sibling positions', async () => {
    const { dev, project, t1, t2, t3 } = await seedBoard();

    // Developer cannot move Task 2 (assigned to otherDev)
    const otherRes = await request(app)
      .patch(`/api/v1/tasks/${t2._id}/status`)
      .set(CSRF_HEADERS)
      .set('Cookie', dev.cookie)
      .send({ status: TASK_STATUSES.IN_PROGRESS, position: 0 });
    expect(otherRes.status).toBe(403);

    // Developer cannot jump Todo -> Completed
    const jumpRes = await request(app)
      .patch(`/api/v1/tasks/${t1._id}/status`)
      .set(CSRF_HEADERS)
      .set('Cookie', dev.cookie)
      .send({ status: TASK_STATUSES.COMPLETED, position: 0 });
    expect(jumpRes.status).toBe(400);
    expect(jumpRes.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // Positions remain untouched
    const reloaded = await Task.find({ project: project._id }).sort({ position: 1 }).lean();
    expect(reloaded.map((t) => [t.title, t.position])).toEqual([
      [t1.title, 0],
      [t2.title, 1],
      [t3.title, 2],
    ]);
  });

  it('blocks Kanban moves on archived projects', async () => {
    const { pm, project, t1 } = await seedBoard();
    await Project.updateOne({ _id: project._id }, { $set: { status: PROJECT_STATUSES.ARCHIVED } });

    const res = await request(app)
      .patch(`/api/v1/tasks/${t1._id}/status`)
      .set(CSRF_HEADERS)
      .set('Cookie', pm.cookie)
      .send({ status: TASK_STATUSES.IN_PROGRESS, position: 0 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROJECT_ARCHIVED');
  });
});
