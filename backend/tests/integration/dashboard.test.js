import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { ActivityLog, Bug, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../src/constants/task.js';
import { BUG_SEVERITIES, BUG_STATUSES } from '../../src/constants/bug.js';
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

describe('Dashboard & Analytics API (/api/v1/dashboard)', () => {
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
      ActivityLog.syncIndexes(),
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
      ActivityLog.collection.deleteMany({}),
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

  async function seedWorkspace() {
    const [admin, pm1, pm2, dev1, dev2, inactiveDev] = await Promise.all([
      seedUser('Admin User', 'admin@issueflow.test', ROLES.ADMIN),
      seedUser('PM One', 'pm1@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('PM Two', 'pm2@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Dev One', 'dev1@issueflow.test', ROLES.DEVELOPER),
      seedUser('Dev Two', 'dev2@issueflow.test', ROLES.DEVELOPER),
      seedUser('Inactive Dev', 'inactive@issueflow.test', ROLES.DEVELOPER, false),
    ]);

    const proj1 = await Project.create({
      name: 'Alpha Platform',
      manager: pm1.user._id,
      members: [dev1.user._id, dev2.user._id],
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-12-31'),
      status: PROJECT_STATUSES.ACTIVE,
      createdBy: pm1.user._id,
    });

    const proj2 = await Project.create({
      name: 'Beta Mobile',
      manager: pm2.user._id,
      members: [dev2.user._id],
      startDate: new Date('2026-01-01'),
      deadline: new Date('2026-12-31'),
      status: PROJECT_STATUSES.PLANNING,
      createdBy: pm2.user._id,
    });

    const overduePast = new Date('2025-02-01');
    const overdueEarlier = new Date('2025-01-10');
    const futureDate = new Date('2030-01-01');

    const [t1, t2, t3, t4] = await Task.insertMany([
      {
        project: proj1._id,
        title: 'Build Auth UI',
        status: TASK_STATUSES.COMPLETED,
        priority: TASK_PRIORITIES.HIGH,
        assignee: dev1.user._id,
        deadline: overdueEarlier, // completed — NOT overdue
        completedAt: new Date(),
        createdBy: pm1.user._id,
      },
      {
        project: proj1._id,
        title: 'Fix Rate Limiter',
        status: TASK_STATUSES.IN_PROGRESS,
        priority: TASK_PRIORITIES.CRITICAL,
        assignee: dev1.user._id,
        deadline: overduePast,
        createdBy: pm1.user._id,
      },
      {
        project: proj1._id,
        title: 'Audit Accessibility',
        status: TASK_STATUSES.TODO,
        priority: TASK_PRIORITIES.MEDIUM,
        assignee: dev2.user._id,
        deadline: overdueEarlier,
        createdBy: pm1.user._id,
      },
      {
        project: proj2._id,
        title: 'Mobile Push Setup',
        status: TASK_STATUSES.IN_REVIEW,
        priority: TASK_PRIORITIES.LOW,
        assignee: dev2.user._id,
        deadline: futureDate,
        createdBy: pm2.user._id,
      },
    ]);

    const [b1, b2, b3] = await Bug.insertMany([
      {
        project: proj1._id,
        title: 'Crash on Safari',
        description: 'Safari crashes',
        reproductionSteps: 'Open page',
        expectedResult: 'Renders',
        actualResult: 'Crashes',
        severity: BUG_SEVERITIES.CRITICAL,
        status: BUG_STATUSES.OPEN,
        reportedBy: dev1.user._id,
        assignee: dev1.user._id,
      },
      {
        project: proj1._id,
        title: 'Icon misaligned',
        description: 'Minor offset',
        reproductionSteps: 'View header',
        expectedResult: 'Centered',
        actualResult: 'Offset 2px',
        severity: BUG_SEVERITIES.LOW,
        status: BUG_STATUSES.CLOSED,
        reportedBy: dev2.user._id,
        assignee: dev2.user._id,
        resolvedBy: dev2.user._id,
        resolvedAt: new Date(),
      },
      {
        project: proj2._id,
        title: 'Badge overlap',
        description: 'Overlap on mobile',
        reproductionSteps: 'Resize to 360px',
        expectedResult: 'Wraps cleanly',
        actualResult: 'Overlaps title',
        severity: BUG_SEVERITIES.HIGH,
        status: BUG_STATUSES.IN_PROGRESS,
        reportedBy: pm2.user._id,
        assignee: dev2.user._id,
      },
    ]);

    await ActivityLog.insertMany([
      {
        project: proj1._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: proj1._id,
        actor: pm1.user._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Created project Alpha Platform',
      },
      {
        project: proj1._id,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: t2._id,
        actor: dev1.user._id,
        action: ACTIVITY_ACTIONS.STATUS_CHANGED,
        summary: 'Moved Fix Rate Limiter to In Progress',
      },
      {
        project: proj1._id,
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: b1._id,
        actor: dev1.user._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Reported Crash on Safari',
      },
      {
        project: proj2._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: proj2._id,
        actor: pm2.user._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Created project Beta Mobile',
      },
      {
        project: proj2._id,
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: t4._id,
        actor: dev2.user._id,
        action: ACTIVITY_ACTIONS.STATUS_CHANGED,
        summary: 'Moved Mobile Push Setup to In Review',
      },
      {
        project: proj2._id,
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: b3._id,
        actor: pm2.user._id,
        action: ACTIVITY_ACTIONS.CREATED,
        summary: 'Reported Badge overlap',
      },
    ]);

    return {
      admin,
      pm1,
      pm2,
      dev1,
      dev2,
      inactiveDev,
      proj1,
      proj2,
      tasks: { t1, t2, t3, t4 },
      bugs: { b1, b2, b3 },
    };
  }

  describe('Authentication, RBAC & query validation', () => {
    it('rejects unauthenticated requests and enforces strict role endpoints', async () => {
      const { admin, pm1, dev1 } = await seedWorkspace();

      for (const path of ['admin', 'manager', 'developer']) {
        expect((await request(app).get(`/api/v1/dashboard/${path}`)).status).toBe(401);
      }

      // Cross-role rejections
      expect(
        (await request(app).get('/api/v1/dashboard/admin').set('Cookie', pm1.cookie)).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/dashboard/admin').set('Cookie', dev1.cookie)).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/dashboard/manager').set('Cookie', admin.cookie)).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/dashboard/manager').set('Cookie', dev1.cookie)).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/dashboard/developer').set('Cookie', admin.cookie)).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/dashboard/developer').set('Cookie', pm1.cookie)).status,
      ).toBe(403);
    });

    it('validates query parameters strictly', async () => {
      const { admin } = await seedWorkspace();

      expect(
        (
          await request(app)
            .get('/api/v1/dashboard/admin?activityLimit=0')
            .set('Cookie', admin.cookie)
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .get('/api/v1/dashboard/admin?projectLimit=99')
            .set('Cookie', admin.cookie)
        ).status,
      ).toBe(400);
      expect(
        (await request(app).get('/api/v1/dashboard/admin?unknown=1').set('Cookie', admin.cookie))
          .status,
      ).toBe(400);
    });
  });

  describe('Role-scoped aggregations & accuracy', () => {
    it('returns organization-wide metrics and user summary for Admin', async () => {
      const { admin, proj1, proj2 } = await seedWorkspace();

      const res = await request(app)
        .get('/api/v1/dashboard/admin?activityLimit=5&projectLimit=5&overdueLimit=5')
        .set('Cookie', admin.cookie);
      expect(res.status).toBe(200);

      const { dashboard } = res.body.data;
      expect(dashboard.scope).toBe(ROLES.ADMIN);
      expect(dashboard.summary).toMatchObject({
        totalProjects: 2,
        activeProjects: 1,
        totalTasks: 4,
        completedTasks: 1,
        pendingTasks: 3,
        overdueTasks: 2,
        overallTaskCompletionPercent: 25,
        totalBugs: 3,
        openBugs: 2,
        users: {
          total: 6,
          active: 5,
          inactive: 1,
          byRole: { admin: 1, project_manager: 2, developer: 3 },
        },
      });

      expect(dashboard.distributions.projectsByStatus).toEqual({
        Planning: 1,
        Active: 1,
        'On Hold': 0,
        Completed: 0,
        Archived: 0,
      });
      expect(dashboard.distributions.tasksByStatus).toEqual({
        Todo: 1,
        'In Progress': 1,
        'In Review': 1,
        Completed: 1,
      });
      expect(dashboard.distributions.bugsByStatus).toEqual({
        Open: 1,
        'In Progress': 1,
        'In Review': 0,
        Resolved: 0,
        Closed: 1,
      });
      expect(dashboard.distributions.bugsBySeverity).toEqual({
        Low: 1,
        Medium: 0,
        High: 1,
        Critical: 1,
      });

      // Overdue tasks sorted soonest deadline first (completed task excluded)
      expect(dashboard.overdueTasks.map((t) => t.title)).toEqual([
        'Audit Accessibility',
        'Fix Rate Limiter',
      ]);

      // Project progress reflects live task/bug counts
      const alpha = dashboard.projectProgress.find((p) => p.id === proj1._id.toString());
      const beta = dashboard.projectProgress.find((p) => p.id === proj2._id.toString());
      expect(alpha).toMatchObject({
        totalTasks: 3,
        completedTasks: 1,
        openBugs: 1,
        progressPercent: 33,
      });
      expect(beta).toMatchObject({
        totalTasks: 1,
        completedTasks: 0,
        openBugs: 1,
        progressPercent: 0,
      });

      expect(dashboard.recentActivity.project).toHaveLength(2);
      expect(dashboard.recentActivity.workItems).toHaveLength(4);
    });

    it('restricts Project Manager dashboard strictly to managed projects and omits user totals', async () => {
      const { pm1, proj1 } = await seedWorkspace();

      const res = await request(app).get('/api/v1/dashboard/manager').set('Cookie', pm1.cookie);
      expect(res.status).toBe(200);

      const { dashboard } = res.body.data;
      expect(dashboard.scope).toBe(ROLES.PROJECT_MANAGER);
      expect(dashboard.summary.users).toBeUndefined();
      expect(dashboard.summary).toMatchObject({
        totalProjects: 1,
        activeProjects: 1,
        totalTasks: 3,
        completedTasks: 1,
        pendingTasks: 2,
        overdueTasks: 2,
        overallTaskCompletionPercent: 33,
        totalBugs: 2,
        openBugs: 1,
      });

      expect(dashboard.projectProgress).toHaveLength(1);
      expect(dashboard.projectProgress[0].id).toBe(proj1._id.toString());
      expect(
        dashboard.recentActivity.project.every((a) => a.project?.id === proj1._id.toString()),
      ).toBe(true);
      expect(
        dashboard.recentActivity.workItems.every((a) => a.project?.id === proj1._id.toString()),
      ).toBe(true);
      expect(dashboard.recentActivity.project.map((a) => a.summary)).not.toContain(
        'Created project Beta Mobile',
      );
    });

    it('restricts Developer dashboard to joined projects and personally assigned work only', async () => {
      const { dev1, proj1 } = await seedWorkspace();

      const res = await request(app).get('/api/v1/dashboard/developer').set('Cookie', dev1.cookie);
      expect(res.status).toBe(200);

      const { dashboard } = res.body.data;
      expect(dashboard.scope).toBe(ROLES.DEVELOPER);
      expect(dashboard.summary.users).toBeUndefined();
      expect(dashboard.summary).toMatchObject({
        totalProjects: 1,
        activeProjects: 1,
        totalTasks: 2, // t1 + t2 only (excludes t3 assigned to dev2)
        completedTasks: 1,
        pendingTasks: 1,
        overdueTasks: 1, // t2 only (t1 completed, t3 belongs to dev2)
        overallTaskCompletionPercent: 50,
        totalBugs: 1, // b1 only (b2 assigned to dev2)
        openBugs: 1,
      });

      expect(dashboard.overdueTasks.map((t) => t.title)).toEqual(['Fix Rate Limiter']);
      expect(dashboard.projectProgress[0]).toMatchObject({
        id: proj1._id.toString(),
        totalTasks: 2,
        completedTasks: 1,
        openBugs: 1,
        progressPercent: 50,
      });

      // Activity strictly scoped to joined project (Alpha Platform only)
      expect(dashboard.recentActivity.project.map((a) => a.summary)).toEqual([
        'Created project Alpha Platform',
      ]);
      expect(
        dashboard.recentActivity.workItems.every((a) => a.project?.id === proj1._id.toString()),
      ).toBe(true);
    });

    it('handles empty datasets cleanly and survives orphaned ActivityLog records from deleted projects', async () => {
      const admin = await seedUser('Solo Admin', 'solo@issueflow.test', ROLES.ADMIN);
      const pm = await seedUser('Solo PM', 'solopm@issueflow.test', ROLES.PROJECT_MANAGER);
      const dev = await seedUser('Solo Dev', 'solodev@issueflow.test', ROLES.DEVELOPER);

      // Historical activity record whose project no longer exists
      await ActivityLog.create({
        project: '507f1f77bcf86cd799439011',
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: '507f1f77bcf86cd799439011',
        actor: admin.user._id,
        action: ACTIVITY_ACTIONS.DELETED,
        summary: 'Deleted legacy project',
      });

      const adminRes = await request(app)
        .get('/api/v1/dashboard/admin')
        .set('Cookie', admin.cookie);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.data.dashboard.summary).toMatchObject({
        totalProjects: 0,
        totalTasks: 0,
        completedTasks: 0,
        pendingTasks: 0,
        overdueTasks: 0,
        overallTaskCompletionPercent: 0,
        totalBugs: 0,
        openBugs: 0,
      });
      expect(adminRes.body.data.dashboard.recentActivity.project[0].project).toBeNull();
      expect(adminRes.body.data.dashboard.recentActivity.project[0].summary).toBe(
        'Deleted legacy project',
      );

      for (const [path, cookie] of [
        ['manager', pm.cookie],
        ['developer', dev.cookie],
      ]) {
        const res = await request(app).get(`/api/v1/dashboard/${path}`).set('Cookie', cookie);
        expect(res.status).toBe(200);
        expect(res.body.data.dashboard.summary.totalProjects).toBe(0);
        expect(res.body.data.dashboard.projectProgress).toEqual([]);
        expect(res.body.data.dashboard.overdueTasks).toEqual([]);
        expect(res.body.data.dashboard.recentActivity.project).toEqual([]);
        expect(res.body.data.dashboard.recentActivity.workItems).toEqual([]);
      }
    });
  });
});
