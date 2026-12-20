import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { Bug, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../src/constants/task.js';
import { BUG_SEVERITIES, BUG_STATUSES } from '../../src/constants/bug.js';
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

function planContainsStage(node, stageName) {
  if (!node || typeof node !== 'object') {
    return false;
  }
  if (node.stage === stageName) {
    return true;
  }
  if (node.inputStage && planContainsStage(node.inputStage, stageName)) {
    return true;
  }
  if (Array.isArray(node.inputStages)) {
    return node.inputStages.some((child) => planContainsStage(child, stageName));
  }
  return false;
}

describe('Phase 13 – Search, Filtering, Sorting, Pagination & Index Verification', () => {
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
  });

  afterEach(async () => {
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

  async function seedUser(name, email, role, isActive = true) {
    const password = 'StrongPassword!123';
    const user = await User.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role,
      isActive,
    });
    let cookie = '';
    if (isActive) {
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADERS)
        .send({ email, password });
      cookie = extractCookieHeader(loginRes);
    }
    return { user, cookie };
  }

  it('rejects unknown query params, disallowed sortBy, invalid sortOrder, and out-of-range limits across all list endpoints', async () => {
    const admin = await seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN);
    const project = await Project.create({
      name: 'Alpha',
      manager: admin.user._id,
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-12-31'),
      createdBy: admin.user._id,
    });

    const listPaths = ['/api/v1/users', '/api/v1/projects', '/api/v1/tasks', '/api/v1/bugs'];

    for (const basePath of listPaths) {
      for (const badQuery of [
        'unknownParam=foo',
        'sortBy=passwordHash',
        'sortOrder=sideways',
        'limit=101',
        'page=0',
      ]) {
        const res = await request(app).get(`${basePath}?${badQuery}`).set('Cookie', admin.cookie);
        expect(res.status, `${basePath}?${badQuery}`).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    }

    const badActivity = await request(app)
      .get(`/api/v1/projects/${project._id}/activity?foo=bar`)
      .set('Cookie', admin.cookie);
    expect(badActivity.status).toBe(400);
  });

  it('handles special regex characters safely, combines filters, sorts accurately, and preserves role isolation', async () => {
    const [admin, pm1, pm2, dev1, dev2] = await Promise.all([
      seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN),
      seedUser('PM One', 'pm1@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('PM Two', 'pm2@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Dev One', 'dev1@issueflow.test', ROLES.DEVELOPER),
      seedUser('Dev Two', 'dev2@issueflow.test', ROLES.DEVELOPER),
    ]);

    const proj1 = await Project.create({
      name: 'Core (v2.0) [beta]',
      description: 'Main API $engine',
      manager: pm1.user._id,
      members: [dev1.user._id],
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-06-01'),
      status: PROJECT_STATUSES.ACTIVE,
      createdBy: pm1.user._id,
    });

    const proj2 = await Project.create({
      name: 'Secret (v2.0) [beta]',
      description: 'Hidden from dev1',
      manager: pm2.user._id,
      members: [dev2.user._id],
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-05-01'),
      status: PROJECT_STATUSES.ACTIVE,
      createdBy: pm2.user._id,
    });

    // Special regex string must match literally and never leak proj2 to dev1 or pm1
    const searchTerm = encodeURIComponent('(v2.0) [beta]');
    const devSearch = await request(app)
      .get(`/api/v1/projects?search=${searchTerm}&status=Active`)
      .set('Cookie', dev1.cookie);
    expect(devSearch.status).toBe(200);
    expect(devSearch.body.data.projects).toHaveLength(1);
    expect(devSearch.body.data.projects[0].name).toBe('Core (v2.0) [beta]');

    // Admin sees both sorted by deadline asc
    const adminSorted = await request(app)
      .get(`/api/v1/projects?search=${searchTerm}&sortBy=deadline&sortOrder=asc`)
      .set('Cookie', admin.cookie);
    expect(adminSorted.status).toBe(200);
    expect(adminSorted.body.data.projects.map((p) => p.name)).toEqual([
      'Secret (v2.0) [beta]',
      'Core (v2.0) [beta]',
    ]);

    // Combined task filters (project + priority + assignee + overdue + search)
    await Task.insertMany([
      {
        project: proj1._id,
        title: 'Z-Task (regex+test)',
        status: TASK_STATUSES.TODO,
        priority: TASK_PRIORITIES.HIGH,
        assignee: dev1.user._id,
        deadline: new Date('2025-01-01'),
        createdBy: pm1.user._id,
      },
      {
        project: proj1._id,
        title: 'A-Task (regex+test)',
        status: TASK_STATUSES.IN_PROGRESS,
        priority: TASK_PRIORITIES.HIGH,
        assignee: dev1.user._id,
        deadline: new Date('2025-02-01'),
        createdBy: pm1.user._id,
      },
      {
        project: proj2._id,
        title: 'Hidden (regex+test)',
        status: TASK_STATUSES.TODO,
        priority: TASK_PRIORITIES.HIGH,
        assignee: dev2.user._id,
        deadline: new Date('2025-01-01'),
        createdBy: pm2.user._id,
      },
    ]);

    const taskCombined = await request(app)
      .get(
        `/api/v1/tasks?search=${encodeURIComponent('(regex+test)')}&priority=High&overdue=true&assignee=${dev1.user._id}&sortBy=title&sortOrder=asc`,
      )
      .set('Cookie', pm1.cookie);
    expect(taskCombined.status).toBe(200);
    expect(taskCombined.body.data.tasks.map((t) => t.title)).toEqual([
      'A-Task (regex+test)',
      'Z-Task (regex+test)',
    ]);

    // Combined bug filters & empty result handling
    await Bug.create({
      project: proj1._id,
      title: 'Edge bug ^$*',
      description: 'Crash on special chars',
      reproductionSteps: 'Type ^$*',
      expectedResult: 'Escaped',
      actualResult: 'Crashed',
      severity: BUG_SEVERITIES.CRITICAL,
      status: BUG_STATUSES.OPEN,
      reportedBy: dev1.user._id,
      assignee: dev1.user._id,
    });

    const bugMatch = await request(app)
      .get(
        `/api/v1/bugs?search=${encodeURIComponent('^$*')}&severity=Critical&status=Open&assignee=${dev1.user._id}`,
      )
      .set('Cookie', dev1.cookie);
    expect(bugMatch.status).toBe(200);
    expect(bugMatch.body.data.bugs).toHaveLength(1);

    const emptySearch = await request(app)
      .get('/api/v1/bugs?search=definitely-no-match-xyz')
      .set('Cookie', admin.cookie);
    expect(emptySearch.status).toBe(200);
    expect(emptySearch.body.data.bugs).toEqual([]);
    expect(emptySearch.body.meta).toMatchObject({ page: 1, total: 0, totalPages: 1 });
  });

  it('paginates large result sets accurately including page > totalPages boundary', async () => {
    const admin = await seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN);
    const project = await Project.create({
      name: 'Scale Project',
      manager: admin.user._id,
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-12-31'),
      createdBy: admin.user._id,
    });

    const docs = Array.from({ length: 35 }, (_, idx) => ({
      project: project._id,
      title: `Task ${String(idx + 1).padStart(2, '0')}`,
      status: TASK_STATUSES.TODO,
      priority: TASK_PRIORITIES.MEDIUM,
      position: idx,
      createdBy: admin.user._id,
    }));
    await Task.insertMany(docs);

    const page1 = await request(app)
      .get('/api/v1/tasks?limit=10&page=1&sortBy=title&sortOrder=asc')
      .set('Cookie', admin.cookie);
    expect(page1.status).toBe(200);
    expect(page1.body.data.tasks).toHaveLength(10);
    expect(page1.body.meta).toMatchObject({
      page: 1,
      limit: 10,
      total: 35,
      totalPages: 4,
      hasNextPage: true,
      hasPrevPage: false,
    });

    const page4 = await request(app)
      .get('/api/v1/tasks?limit=10&page=4&sortBy=title&sortOrder=asc')
      .set('Cookie', admin.cookie);
    expect(page4.status).toBe(200);
    expect(page4.body.data.tasks).toHaveLength(5);
    expect(page4.body.meta).toMatchObject({
      page: 4,
      total: 35,
      totalPages: 4,
      hasNextPage: false,
      hasPrevPage: true,
    });

    const beyondLast = await request(app)
      .get('/api/v1/tasks?limit=10&page=9&sortBy=title&sortOrder=asc')
      .set('Cookie', admin.cookie);
    expect(beyondLast.status).toBe(200);
    expect(beyondLast.body.data.tasks).toEqual([]);
    expect(beyondLast.body.meta).toMatchObject({ page: 9, total: 35, totalPages: 4 });
  });

  it('uses MongoDB IXSCAN indexes on core scoped list queries (explain verification)', async () => {
    const admin = await seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN);
    const project = await Project.create({
      name: 'Indexed Project',
      manager: admin.user._id,
      members: [admin.user._id],
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-12-31'),
      createdBy: admin.user._id,
    });

    await Task.insertMany(
      Array.from({ length: 15 }, (_, i) => ({
        project: project._id,
        title: `Indexed Task ${i}`,
        status: i % 2 === 0 ? TASK_STATUSES.TODO : TASK_STATUSES.IN_PROGRESS,
        position: i,
        createdBy: admin.user._id,
      })),
    );
    await Bug.insertMany(
      Array.from({ length: 10 }, (_, i) => ({
        project: project._id,
        title: `Indexed Bug ${i}`,
        description: 'Sample description',
        reproductionSteps: 'Step 1, step 2',
        expectedResult: 'Expected behavior',
        actualResult: 'Actual behavior',
        severity: BUG_SEVERITIES.MEDIUM,
        status: BUG_STATUSES.OPEN,
        reportedBy: admin.user._id,
      })),
    );

    const [userPlan, projectPlan, taskPlan, kanbanPlan, bugPlan] = await Promise.all([
      User.find({ role: ROLES.ADMIN, isActive: true })
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('executionStats'),
      Project.find({ manager: admin.user._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('executionStats'),
      Task.find({ project: project._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('executionStats'),
      Task.find({ project: project._id, status: TASK_STATUSES.TODO })
        .sort({ position: 1 })
        .limit(100)
        .explain('executionStats'),
      Bug.find({ project: project._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .explain('executionStats'),
    ]);

    expect(planContainsStage(userPlan.queryPlanner.winningPlan, 'IXSCAN')).toBe(true);
    expect(planContainsStage(projectPlan.queryPlanner.winningPlan, 'IXSCAN')).toBe(true);
    expect(planContainsStage(taskPlan.queryPlanner.winningPlan, 'IXSCAN')).toBe(true);
    expect(planContainsStage(kanbanPlan.queryPlanner.winningPlan, 'IXSCAN')).toBe(true);
    expect(planContainsStage(bugPlan.queryPlanner.winningPlan, 'IXSCAN')).toBe(true);
  });
});
