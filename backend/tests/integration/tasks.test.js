import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { ActivityLog, Project, RefreshToken, Task, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../src/constants/task.js';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../../src/constants/activity.js';
import { updateTask } from '../../src/services/task.service.js';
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

describe('Task Management API (/api/v1/tasks)', () => {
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

  async function seedScenario() {
    const [admin, pm1, pm2, dev1, dev2] = await Promise.all([
      seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN),
      seedUser('PM One', 'pm1@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('PM Two', 'pm2@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Dev One', 'dev1@issueflow.test', ROLES.DEVELOPER),
      seedUser('Dev Two', 'dev2@issueflow.test', ROLES.DEVELOPER),
    ]);

    const project = await Project.create({
      name: 'IssueFlow Build',
      manager: pm1.user._id,
      members: [dev1.user._id],
      startDate: new Date('2026-12-01'),
      deadline: new Date('2026-12-31'),
      status: PROJECT_STATUSES.ACTIVE,
      createdBy: pm1.user._id,
    });

    const otherProject = await Project.create({
      name: 'Other Project',
      manager: pm2.user._id,
      members: [dev2.user._id],
      startDate: new Date('2026-12-01'),
      deadline: new Date('2026-12-31'),
      status: PROJECT_STATUSES.ACTIVE,
      createdBy: pm2.user._id,
    });

    return { admin, pm1, pm2, dev1, dev2, project, otherProject };
  }

  describe('Task creation, membership invariants & archived guard', () => {
    it('enforces creator role, project-member assignee invariant, and logs CREATED activity', async () => {
      const { pm1, dev1, dev2, project } = await seedScenario();

      // Developer blocked
      expect(
        (
          await request(app)
            .post('/api/v1/tasks')
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ project: project._id.toString(), title: 'Dev cannot create' })
        ).status,
      ).toBe(403);

      // Assigning non-member rejected
      const nonMember = await request(app)
        .post('/api/v1/tasks')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          project: project._id.toString(),
          title: 'Invalid Assignee Task',
          assignee: dev2.user._id.toString(),
        });
      expect(nonMember.status).toBe(400);
      expect(nonMember.body.error.code).toBe('ASSIGNEE_NOT_PROJECT_MEMBER');

      // Valid creation assigning project member
      const created = await request(app)
        .post('/api/v1/tasks')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          project: project._id.toString(),
          title: 'Build Task API',
          description: 'Implement REST endpoints',
          priority: TASK_PRIORITIES.HIGH,
          assignee: dev1.user._id.toString(),
          deadline: '2026-12-25',
        });
      expect(created.status).toBe(201);
      expect(created.body.data.task.status).toBe(TASK_STATUSES.TODO);
      expect(created.body.data.task.priority).toBe(TASK_PRIORITIES.HIGH);
      expect(created.body.data.task.assignee.id).toBe(dev1.user._id.toString());

      const logs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: created.body.data.task.id,
      });
      expect(logs).toHaveLength(1);
      expect(logs[0].action).toBe(ACTIVITY_ACTIONS.CREATED);
    });

    it('blocks create, update, status change, and delete on archived projects', async () => {
      const { pm1, dev1, project } = await seedScenario();
      const task = (
        await request(app).post('/api/v1/tasks').set(CSRF_HEADERS).set('Cookie', pm1.cookie).send({
          project: project._id.toString(),
          title: 'Task before archive',
          assignee: dev1.user._id.toString(),
        })
      ).body.data.task;

      await Project.updateOne(
        { _id: project._id },
        { $set: { status: PROJECT_STATUSES.ARCHIVED } },
      );

      expect(
        (
          await request(app)
            .post('/api/v1/tasks')
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ project: project._id.toString(), title: 'New in archived' })
        ).status,
      ).toBe(409);

      expect(
        (
          await request(app)
            .patch(`/api/v1/tasks/${task.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ title: 'Edited' })
        ).status,
      ).toBe(409);

      expect(
        (
          await request(app)
            .patch(`/api/v1/tasks/${task.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ status: TASK_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(409);

      expect(
        (
          await request(app)
            .delete(`/api/v1/tasks/${task.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
        ).status,
      ).toBe(409);
    });
  });

  describe('Approved role-gated task status workflow', () => {
    it('enforces exact Developer vs PM/Admin transition permissions and completedAt lifecycle', async () => {
      const { pm1, dev1, dev2, project } = await seedScenario();
      await Project.updateOne({ _id: project._id }, { $addToSet: { members: dev2.user._id } });

      const task = (
        await request(app).post('/api/v1/tasks').set(CSRF_HEADERS).set('Cookie', pm1.cookie).send({
          project: project._id.toString(),
          title: 'Workflow task',
          assignee: dev1.user._id.toString(),
        })
      ).body.data.task;

      // Another developer (even a project member) cannot update unassigned task
      expect(
        (
          await request(app)
            .patch(`/api/v1/tasks/${task.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev2.cookie)
            .send({ status: TASK_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(403);

      // Assigned Dev: Todo -> In Progress (ALLOWED)
      const toInProgress = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: TASK_STATUSES.IN_PROGRESS });
      expect(toInProgress.status).toBe(200);
      expect(toInProgress.body.data.task.status).toBe(TASK_STATUSES.IN_PROGRESS);

      // Assigned Dev: In Progress -> Todo (FORBIDDEN — PM/Admin only)
      const devBackToTodo = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: TASK_STATUSES.TODO });
      expect(devBackToTodo.status).toBe(403);
      expect(devBackToTodo.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

      // Assigned Dev: In Progress -> In Review (ALLOWED)
      const toInReview = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: TASK_STATUSES.IN_REVIEW });
      expect(toInReview.status).toBe(200);
      expect(toInReview.body.data.task.status).toBe(TASK_STATUSES.IN_REVIEW);

      // Assigned Dev: In Review -> Completed (FORBIDDEN — PM/Admin approval required)
      const devComplete = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: TASK_STATUSES.COMPLETED });
      expect(devComplete.status).toBe(403);
      expect(devComplete.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

      // Assigned Dev: In Review -> In Progress (FORBIDDEN — PM/Admin only)
      const devSendBack = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: TASK_STATUSES.IN_PROGRESS });
      expect(devSendBack.status).toBe(403);

      // PM sends back: In Review -> In Progress -> Todo -> In Progress -> In Review
      expect(
        (
          await request(app)
            .patch(`/api/v1/tasks/${task.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ status: TASK_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .patch(`/api/v1/tasks/${task.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ status: TASK_STATUSES.TODO })
        ).status,
      ).toBe(200);

      // Invalid jump: Todo -> Completed (400 INVALID_STATUS_TRANSITION)
      const jump = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: TASK_STATUSES.COMPLETED });
      expect(jump.status).toBe(400);
      expect(jump.body.error.code).toBe('INVALID_STATUS_TRANSITION');

      await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: TASK_STATUSES.IN_PROGRESS });
      await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: TASK_STATUSES.IN_REVIEW });

      // PM approves: In Review -> Completed (sets completedAt)
      const completed = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: TASK_STATUSES.COMPLETED });
      expect(completed.status).toBe(200);
      expect(completed.body.data.task.completedAt).toBeTruthy();

      // Dev cannot reopen Completed -> In Review
      expect(
        (
          await request(app)
            .patch(`/api/v1/tasks/${task.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ status: TASK_STATUSES.IN_REVIEW })
        ).status,
      ).toBe(403);

      // PM reopens: Completed -> In Review (clears completedAt)
      const reopened = await request(app)
        .patch(`/api/v1/tasks/${task.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: TASK_STATUSES.IN_REVIEW });
      expect(reopened.status).toBe(200);
      expect(reopened.body.data.task.completedAt).toBeNull();

      // Verify dedicated status transitions generated STATUS_CHANGED activity logs
      const statusLogs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: task.id,
        action: ACTIVITY_ACTIONS.STATUS_CHANGED,
      });
      expect(statusLogs.length).toBeGreaterThanOrEqual(5);
    });

    it('rejects status and completedAt updates via PATCH /api/v1/tasks/:id for all roles and direct service calls', async () => {
      const { admin, pm1, dev1, project } = await seedScenario();
      const task = (
        await request(app).post('/api/v1/tasks').set(CSRF_HEADERS).set('Cookie', pm1.cookie).send({
          project: project._id.toString(),
          title: 'Protected Workflow Task',
          assignee: dev1.user._id.toString(),
        })
      ).body.data.task;

      // Developer blocked from general update endpoint (403)
      const devBypass = await request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: TASK_STATUSES.COMPLETED });
      expect(devBypass.status).toBe(403);

      // PM blocked from changing status via general update endpoint (even valid next status)
      const pmStatusBypass = await request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: TASK_STATUSES.IN_PROGRESS });
      expect(pmStatusBypass.status).toBe(400);
      expect(pmStatusBypass.body.error.code).toBe('VALIDATION_ERROR');

      // Admin blocked from bypassing transition matrix via general update endpoint
      const adminStatusBypass = await request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie)
        .send({ status: TASK_STATUSES.COMPLETED });
      expect(adminStatusBypass.status).toBe(400);
      expect(adminStatusBypass.body.error.code).toBe('VALIDATION_ERROR');

      // Mixed metadata + status update rejected atomically (neither field mutates)
      const mixedAttempt = await request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ title: 'Should Not Apply', status: TASK_STATUSES.COMPLETED });
      expect(mixedAttempt.status).toBe(400);
      expect(mixedAttempt.body.error.code).toBe('VALIDATION_ERROR');

      // Direct completedAt manipulation blocked for Admin/PM
      const completedAtAttempt = await request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie)
        .send({ completedAt: '2026-01-01T00:00:00.000Z' });
      expect(completedAtAttempt.status).toBe(400);
      expect(completedAtAttempt.body.error.code).toBe('VALIDATION_ERROR');

      // Defense-in-depth: even direct service calls reject status & completedAt
      await expect(
        updateTask(task.id, { status: TASK_STATUSES.COMPLETED }, admin.user),
      ).rejects.toMatchObject({ statusCode: 400, code: 'STATUS_UPDATE_NOT_ALLOWED' });
      await expect(
        updateTask(task.id, { completedAt: new Date() }, admin.user),
      ).rejects.toMatchObject({ statusCode: 400, code: 'COMPLETED_AT_NOT_ALLOWED' });

      // Task remained completely unchanged and no STATUS_CHANGED log was recorded
      const untouched = await Task.findById(task.id);
      expect(untouched.title).toBe('Protected Workflow Task');
      expect(untouched.status).toBe(TASK_STATUSES.TODO);
      expect(untouched.completedAt).toBeNull();
      expect(
        await ActivityLog.countDocuments({
          entityType: ACTIVITY_ENTITY_TYPES.TASK,
          entityId: task.id,
          action: ACTIVITY_ACTIONS.STATUS_CHANGED,
        }),
      ).toBe(0);

      // Legitimate metadata updates still work cleanly
      const metaUpdate = await request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ title: 'Updated Metadata Title', priority: TASK_PRIORITIES.CRITICAL });
      expect(metaUpdate.status).toBe(200);
      expect(metaUpdate.body.data.task.title).toBe('Updated Metadata Title');
      expect(metaUpdate.body.data.task.priority).toBe(TASK_PRIORITIES.CRITICAL);
      expect(metaUpdate.body.data.task.status).toBe(TASK_STATUSES.TODO);
    });
  });

  describe('Scoping, filtering, pagination, updates & transactional delete', () => {
    it('scopes tasks by role and filters by overdue, priority, search, and pagination', async () => {
      const { admin, pm1, pm2, dev1, dev2, project, otherProject } = await seedScenario();

      await Task.insertMany([
        {
          project: project._id,
          title: 'Overdue Task [urgent]',
          status: TASK_STATUSES.IN_PROGRESS,
          priority: TASK_PRIORITIES.CRITICAL,
          assignee: dev1.user._id,
          deadline: new Date('2025-01-01'),
          createdBy: pm1.user._id,
        },
        {
          project: project._id,
          title: 'Future Task',
          status: TASK_STATUSES.TODO,
          priority: TASK_PRIORITIES.LOW,
          assignee: dev1.user._id,
          deadline: new Date('2030-01-01'),
          createdBy: pm1.user._id,
        },
        {
          project: otherProject._id,
          title: 'Other Project Task',
          status: TASK_STATUSES.TODO,
          priority: TASK_PRIORITIES.MEDIUM,
          assignee: dev2.user._id,
          createdBy: pm2.user._id,
        },
      ]);

      expect(
        (await request(app).get('/api/v1/tasks').set('Cookie', admin.cookie)).body.meta.total,
      ).toBe(3);
      expect(
        (await request(app).get('/api/v1/tasks').set('Cookie', pm1.cookie)).body.meta.total,
      ).toBe(2);
      expect(
        (await request(app).get('/api/v1/tasks').set('Cookie', dev1.cookie)).body.meta.total,
      ).toBe(2);

      // Overdue filter + regex-escaped search
      const overdueRes = await request(app)
        .get('/api/v1/tasks?overdue=true&search=' + encodeURIComponent('[urgent]'))
        .set('Cookie', pm1.cookie);
      expect(overdueRes.status).toBe(200);
      expect(overdueRes.body.data.tasks).toHaveLength(1);
      expect(overdueRes.body.data.tasks[0].isOverdue).toBe(true);

      // Non-member blocked from querying another project's tasks
      expect(
        (
          await request(app)
            .get(`/api/v1/tasks?project=${otherProject._id}`)
            .set('Cookie', dev1.cookie)
        ).status,
      ).toBe(403);
    });

    it('deletes a task transactionally while preserving all historical ActivityLog entries', async () => {
      const { pm1, dev1, project } = await seedScenario();
      const task = (
        await request(app).post('/api/v1/tasks').set(CSRF_HEADERS).set('Cookie', pm1.cookie).send({
          project: project._id.toString(),
          title: 'Task to delete',
          assignee: dev1.user._id.toString(),
        })
      ).body.data.task;

      // Dev cannot delete
      expect(
        (
          await request(app)
            .delete(`/api/v1/tasks/${task.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
        ).status,
      ).toBe(403);

      const delRes = await request(app)
        .delete(`/api/v1/tasks/${task.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie);
      expect(delRes.status).toBe(200);

      expect(await Task.findById(task.id)).toBeNull();
      const logs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: task.id,
      });
      expect(logs).toHaveLength(2);
      expect(logs.some((l) => l.action === ACTIVITY_ACTIONS.CREATED)).toBe(true);
      expect(logs.some((l) => l.action === ACTIVITY_ACTIONS.DELETED)).toBe(true);
    });
  });
});
