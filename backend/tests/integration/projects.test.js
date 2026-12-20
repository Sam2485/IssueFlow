import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { ActivityLog, Bug, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { TASK_STATUSES } from '../../src/constants/task.js';
import { BUG_STATUSES } from '../../src/constants/bug.js';
import { ACTIVITY_ACTIONS } from '../../src/constants/activity.js';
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

describe('Project Management API (/api/v1/projects)', () => {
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
      JWT_ACCESS_SECRET: 'p'.repeat(32),
      JWT_REFRESH_SECRET: 'r'.repeat(32),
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

  async function seedActors() {
    const [admin, pm1, pm2, dev1, dev2, inactive] = await Promise.all([
      seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN),
      seedUser('PM One', 'pm1@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('PM Two', 'pm2@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Dev One', 'dev1@issueflow.test', ROLES.DEVELOPER),
      seedUser('Dev Two', 'dev2@issueflow.test', ROLES.DEVELOPER),
      seedUser('Inactive User', 'inactive@issueflow.test', ROLES.DEVELOPER, false),
    ]);
    return { admin, pm1, pm2, dev1, dev2, inactive };
  }

  describe('Creation & validation', () => {
    it('allows PM to create a project (auto-assigned as manager), blocks Dev, and logs activity', async () => {
      const { pm1, pm2, dev1, inactive } = await seedActors();

      // Developer blocked
      const devCreate = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({
          name: 'Blocked Project',
          startDate: '2026-12-01',
          deadline: '2026-12-30',
        });
      expect(devCreate.status).toBe(403);

      // PM cannot assign another manager on creation
      const otherMgr = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          name: 'Wrong Manager',
          manager: pm2.user._id.toString(),
          startDate: '2026-12-01',
          deadline: '2026-12-30',
        });
      expect(otherMgr.status).toBe(403);

      // Invalid deadline < startDate rejected
      const badDates = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          name: 'Bad Dates',
          startDate: '2026-12-20',
          deadline: '2026-12-10',
        });
      expect(badDates.status).toBe(400);

      // Inactive member rejected
      const badMember = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          name: 'Bad Member',
          members: [inactive.user._id.toString()],
          startDate: '2026-12-01',
          deadline: '2026-12-30',
        });
      expect(badMember.status).toBe(400);
      expect(badMember.body.error.code).toBe('INVALID_MEMBERS');

      // Valid creation
      const res = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          name: 'IssueFlow Platform',
          description: 'Core SaaS build',
          members: [dev1.user._id.toString()],
          startDate: '2026-12-01',
          deadline: '2026-12-31',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.project.manager.id).toBe(pm1.user._id.toString());
      expect(res.body.data.project.memberCount).toBe(1);
      expect(res.body.data.project.stats).toEqual({
        totalTasks: 0,
        completedTasks: 0,
        openBugs: 0,
        progressPercent: 0,
      });

      const logs = await ActivityLog.find({ project: res.body.data.project.id });
      expect(logs).toHaveLength(1);
      expect(logs[0].action).toBe(ACTIVITY_ACTIONS.CREATED);
    });

    it('allows Admin to assign a valid PM and rejects assigning a Developer as manager', async () => {
      const { admin, pm1, dev1 } = await seedActors();

      const devMgr = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie)
        .send({
          name: 'Invalid Manager Role',
          manager: dev1.user._id.toString(),
          startDate: '2026-12-01',
          deadline: '2026-12-20',
        });
      expect(devMgr.status).toBe(400);
      expect(devMgr.body.error.code).toBe('INVALID_MANAGER_ROLE');

      const valid = await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie)
        .send({
          name: 'Assigned Project',
          manager: pm1.user._id.toString(),
          startDate: '2026-12-01',
          deadline: '2026-12-20',
        });
      expect(valid.status).toBe(201);
      expect(valid.body.data.project.manager.id).toBe(pm1.user._id.toString());
    });
  });

  describe('Scoping, live progress aggregation & pagination', () => {
    it('scopes project visibility by role and computes live task/bug progress', async () => {
      const { admin, pm1, pm2, dev1, dev2 } = await seedActors();

      const p1 = (
        await request(app)
          .post('/api/v1/projects')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            name: 'Alpha Project',
            members: [dev1.user._id.toString()],
            startDate: '2026-12-01',
            deadline: '2026-12-31',
          })
      ).body.data.project;

      await request(app)
        .post('/api/v1/projects')
        .set(CSRF_HEADERS)
        .set('Cookie', pm2.cookie)
        .send({
          name: 'Beta Project',
          members: [dev2.user._id.toString()],
          startDate: '2026-12-01',
          deadline: '2026-12-31',
        });

      // Seed real tasks & bugs for Alpha Project (2 of 3 tasks completed = 67%, 1 open bug)
      await Task.insertMany([
        {
          project: p1.id,
          title: 'T1',
          status: TASK_STATUSES.COMPLETED,
          createdBy: pm1.user._id,
        },
        {
          project: p1.id,
          title: 'T2',
          status: TASK_STATUSES.COMPLETED,
          createdBy: pm1.user._id,
        },
        {
          project: p1.id,
          title: 'T3',
          status: TASK_STATUSES.IN_PROGRESS,
          createdBy: pm1.user._id,
        },
      ]);
      await Bug.insertMany([
        {
          project: p1.id,
          title: 'Open bug',
          description: 'Desc',
          reproductionSteps: 'Step 1',
          expectedResult: 'OK',
          actualResult: 'Fail',
          status: BUG_STATUSES.OPEN,
          reportedBy: dev1.user._id,
        },
        {
          project: p1.id,
          title: 'Closed bug',
          description: 'Desc',
          reproductionSteps: 'Step 1',
          expectedResult: 'OK',
          actualResult: 'Fail',
          status: BUG_STATUSES.CLOSED,
          reportedBy: dev1.user._id,
        },
      ]);

      const adminList = await request(app).get('/api/v1/projects').set('Cookie', admin.cookie);
      expect(adminList.body.meta.total).toBe(2);

      const pm1List = await request(app).get('/api/v1/projects').set('Cookie', pm1.cookie);
      expect(pm1List.body.data.projects.map((p) => p.name)).toEqual(['Alpha Project']);
      expect(pm1List.body.data.projects[0].stats).toEqual({
        totalTasks: 3,
        completedTasks: 2,
        openBugs: 1,
        progressPercent: 67,
      });

      const dev1List = await request(app).get('/api/v1/projects').set('Cookie', dev1.cookie);
      expect(dev1List.body.data.projects.map((p) => p.name)).toEqual(['Alpha Project']);

      // Non-member developer & other PM denied direct access
      expect(
        (await request(app).get(`/api/v1/projects/${p1.id}`).set('Cookie', dev2.cookie)).status,
      ).toBe(403);
      expect(
        (await request(app).get(`/api/v1/projects/${p1.id}`).set('Cookie', pm2.cookie)).status,
      ).toBe(403);
    });
  });

  describe('Updates, archive/unarchive, deletion & member management', () => {
    it('validates partial date updates, restricts manager reassignment to Admin, and locks archived projects', async () => {
      const { admin, pm1, pm2, dev1 } = await seedActors();
      const created = (
        await request(app)
          .post('/api/v1/projects')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            name: 'Lifecycle Project',
            startDate: '2026-12-10',
            deadline: '2026-12-20',
          })
      ).body.data.project;

      // Partial deadline earlier than existing startDate
      const badPartial = await request(app)
        .patch(`/api/v1/projects/${created.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ deadline: '2026-12-05' });
      expect(badPartial.status).toBe(400);
      expect(badPartial.body.error.code).toBe('INVALID_DATE_RANGE');

      // PM cannot reassign manager
      const pmReassign = await request(app)
        .patch(`/api/v1/projects/${created.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ manager: pm2.user._id.toString() });
      expect(pmReassign.status).toBe(403);

      // Archive project
      const archRes = await request(app)
        .patch(`/api/v1/projects/${created.id}/archive`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ archived: true });
      expect(archRes.status).toBe(200);
      expect(archRes.body.data.project.status).toBe(PROJECT_STATUSES.ARCHIVED);

      // Edits and member additions blocked while archived
      expect(
        (
          await request(app)
            .patch(`/api/v1/projects/${created.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', admin.cookie)
            .send({ name: 'Should Fail' })
        ).status,
      ).toBe(409);
      expect(
        (
          await request(app)
            .post(`/api/v1/projects/${created.id}/members`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ userIds: [dev1.user._id.toString()] })
        ).status,
      ).toBe(409);

      // Unarchive and Admin reassigns manager
      const unarch = await request(app)
        .patch(`/api/v1/projects/${created.id}/archive`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ archived: false });
      expect(unarch.body.data.project.status).toBe(PROJECT_STATUSES.ACTIVE);

      const reassign = await request(app)
        .patch(`/api/v1/projects/${created.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie)
        .send({ manager: pm2.user._id.toString() });
      expect(reassign.status).toBe(200);
      expect(reassign.body.data.project.manager.id).toBe(pm2.user._id.toString());
    });

    it('blocks removing a member with active assigned work and allows removal once closed/completed', async () => {
      const { pm1, dev1 } = await seedActors();
      const project = (
        await request(app)
          .post('/api/v1/projects')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            name: 'Team Project',
            members: [dev1.user._id.toString()],
            startDate: '2026-12-01',
            deadline: '2026-12-30',
          })
      ).body.data.project;

      const task = await Task.create({
        project: project.id,
        title: 'Active task',
        status: TASK_STATUSES.IN_PROGRESS,
        assignee: dev1.user._id,
        createdBy: pm1.user._id,
      });

      const blocked = await request(app)
        .delete(`/api/v1/projects/${project.id}/members/${dev1.user._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie);
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('MEMBER_HAS_ACTIVE_WORK');
      expect(blocked.body.error.details).toEqual({ openTasks: 1, openBugs: 0 });

      // Mark task Completed -> removal now succeeds
      await Task.updateOne({ _id: task._id }, { $set: { status: TASK_STATUSES.COMPLETED } });

      const removed = await request(app)
        .delete(`/api/v1/projects/${project.id}/members/${dev1.user._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie);
      expect(removed.status).toBe(200);
      expect(removed.body.data.project.memberCount).toBe(0);
    });

    it('restricts permanent deletion to Admin and preserves ALL historical ActivityLog records', async () => {
      const { admin, pm1, dev1 } = await seedActors();
      const project = (
        await request(app)
          .post('/api/v1/projects')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            name: 'Deletable Project',
            members: [dev1.user._id.toString()],
            startDate: '2026-12-01',
            deadline: '2026-12-30',
          })
      ).body.data.project;

      await Task.create({
        project: project.id,
        title: 'Scoped task',
        createdBy: pm1.user._id,
      });

      // PM cannot permanently delete
      const pmDelete = await request(app)
        .delete(`/api/v1/projects/${project.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie);
      expect(pmDelete.status).toBe(403);

      const adminDelete = await request(app)
        .delete(`/api/v1/projects/${project.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie);
      expect(adminDelete.status).toBe(200);

      // Operational data deleted, ActivityLog permanently preserved + DELETED entry added
      expect(await Project.findById(project.id)).toBeNull();
      expect(await Task.countDocuments({ project: project.id })).toBe(0);

      const preservedLogs = await ActivityLog.find({ project: project.id }).sort({ createdAt: 1 });
      expect(preservedLogs.length).toBeGreaterThanOrEqual(2);
      expect(preservedLogs.some((l) => l.action === ACTIVITY_ACTIONS.CREATED)).toBe(true);
      expect(preservedLogs.some((l) => l.action === ACTIVITY_ACTIONS.DELETED)).toBe(true);
    });

    it('returns paginated project activity history scoped to authorized viewers', async () => {
      const { pm1, pm2, dev1 } = await seedActors();
      const project = (
        await request(app)
          .post('/api/v1/projects')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            name: 'Activity Project',
            startDate: '2026-12-01',
            deadline: '2026-12-30',
          })
      ).body.data.project;

      await request(app)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ userIds: [dev1.user._id.toString()] });

      const activityRes = await request(app)
        .get(`/api/v1/projects/${project.id}/activity?page=1&limit=10`)
        .set('Cookie', dev1.cookie);
      expect(activityRes.status).toBe(200);
      expect(activityRes.body.data.activities).toHaveLength(2);
      expect(activityRes.body.meta.total).toBe(2);

      // Unauthorized PM denied
      expect(
        (
          await request(app)
            .get(`/api/v1/projects/${project.id}/activity`)
            .set('Cookie', pm2.cookie)
        ).status,
      ).toBe(403);
    });
  });
});
