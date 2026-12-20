import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { Bug, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { TASK_STATUSES } from '../../src/constants/task.js';
import { BUG_STATUSES } from '../../src/constants/bug.js';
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
const NONEXISTENT_ID = '507f1f77bcf86cd799439011';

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

describe('Phase 14 – Cross-module edge cases & error handling', () => {
  let mongoServer;
  let app;
  let prodApp;

  beforeAll(async () => {
    mongoServer = await createTestReplicaSet();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([
      User.syncIndexes(),
      RefreshToken.syncIndexes(),
      Project.syncIndexes(),
      Task.syncIndexes(),
      Bug.syncIndexes(),
    ]);

    const env = parseEnv({
      NODE_ENV: 'test',
      FRONTEND_URL: TEST_ORIGIN,
      JWT_ACCESS_SECRET: 't'.repeat(32),
      JWT_REFRESH_SECRET: 's'.repeat(32),
      COOKIE_SECURE: 'false',
      COOKIE_SAME_SITE: 'lax',
    });
    app = createApp(env);

    const prodEnv = parseEnv({
      NODE_ENV: 'production',
      MONGODB_URI: mongoServer.getUri(),
      FRONTEND_URL: TEST_ORIGIN,
      JWT_ACCESS_SECRET: 'p'.repeat(32),
      JWT_REFRESH_SECRET: 'q'.repeat(32),
      COOKIE_SECURE: 'true',
      COOKIE_SAME_SITE: 'lax',
    });
    prodApp = createApp(prodEnv);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      User.deleteMany({}),
      RefreshToken.deleteMany({}),
      Project.deleteMany({}),
      Task.deleteMany({}),
      Bug.deleteMany({}),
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
      isActive: true,
    });
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set(CSRF_HEADERS)
      .send({ email, password });
    return { user, cookie: extractCookieHeader(loginRes) };
  }

  it('rejects malformed JSON request bodies with 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set(CSRF_HEADERS)
      .set('Content-Type', 'application/json')
      .send('{"email": "broken@json"');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('returns 404 when updating or deleting nonexistent Users, Projects, Tasks, and Bugs', async () => {
    const admin = await seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN);

    expect(
      (
        await request(app)
          .patch(`/api/v1/users/${NONEXISTENT_ID}`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send({ name: 'Ghost User' })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/projects/${NONEXISTENT_ID}`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send({ name: 'Ghost Project' })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .delete(`/api/v1/projects/${NONEXISTENT_ID}`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/tasks/${NONEXISTENT_ID}`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send({ title: 'Ghost Task' })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/tasks/${NONEXISTENT_ID}/status`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send({ status: TASK_STATUSES.IN_PROGRESS })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/bugs/${NONEXISTENT_ID}`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send({ title: 'Ghost Bug' })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/bugs/${NONEXISTENT_ID}/status`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send({ status: BUG_STATUSES.IN_PROGRESS })
      ).status,
    ).toBe(404);
  });

  it('rejects assigning non-members during PATCH updates on both Tasks and Bugs', async () => {
    const [pm, member, outsider] = await Promise.all([
      seedUser('PM', 'pm@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Member', 'member@issueflow.test', ROLES.DEVELOPER),
      seedUser('Outsider', 'outsider@issueflow.test', ROLES.DEVELOPER),
    ]);

    const project = await Project.create({
      name: 'Scoped Project',
      manager: pm.user._id,
      members: [member.user._id],
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-12-31'),
      createdBy: pm.user._id,
    });

    const task = await Task.create({
      project: project._id,
      title: 'Member Task',
      assignee: member.user._id,
      createdBy: pm.user._id,
    });

    const bug = await Bug.create({
      project: project._id,
      title: 'Member Bug',
      description: 'Valid description',
      reproductionSteps: 'Step 1, step 2',
      expectedResult: 'Expected',
      actualResult: 'Actual',
      reportedBy: member.user._id,
      assignee: member.user._id,
    });

    const taskRes = await request(app)
      .patch(`/api/v1/tasks/${task._id}`)
      .set(CSRF_HEADERS)
      .set('Cookie', pm.cookie)
      .send({ assignee: outsider.user._id.toString() });
    expect(taskRes.status).toBe(400);
    expect(taskRes.body.error.code).toBe('ASSIGNEE_NOT_PROJECT_MEMBER');

    const bugRes = await request(app)
      .patch(`/api/v1/bugs/${bug._id}`)
      .set(CSRF_HEADERS)
      .set('Cookie', pm.cookie)
      .send({ assignee: outsider.user._id.toString() });
    expect(bugRes.status).toBe(400);
    expect(bugRes.body.error.code).toBe('ASSIGNEE_NOT_PROJECT_MEMBER');
  });

  it('returns safe 500 INTERNAL_ERROR without leaking stack traces when a database query fails in production mode', async () => {
    const errorLogSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(User, 'findOne').mockReturnValueOnce({
      select: vi.fn().mockRejectedValueOnce(new Error('Simulated DB outage')),
    });

    const res = await request(prodApp)
      .post('/api/v1/auth/login')
      .set(CSRF_HEADERS)
      .send({ email: 'admin@issueflow.test', password: 'StrongPassword!123' });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('An unexpected error occurred');
    expect(res.body.error.details).toBeUndefined();
    expect(errorLogSpy).toHaveBeenCalledWith(expect.stringContaining('Simulated DB outage'));
  });
});
