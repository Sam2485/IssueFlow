import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { ActivityLog, Bug, Project, RefreshToken, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { PROJECT_STATUSES } from '../../src/constants/project.js';
import { BUG_SEVERITIES, BUG_STATUSES } from '../../src/constants/bug.js';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../../src/constants/activity.js';
import { updateBug } from '../../src/services/bug.service.js';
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

const VALID_BUG_FIELDS = {
  title: 'Login redirect loops on expired session',
  description: 'Users get stuck bouncing between /login and /overview after refresh fails.',
  reproductionSteps: '1. Sign in. 2. Revoke refresh token in DB. 3. Reload /overview.',
  expectedResult: 'User lands cleanly on /login once with an auth notice.',
  actualResult: 'Browser redirects continuously between /overview and /login.',
  severity: BUG_SEVERITIES.HIGH,
};

describe('Bug Tracking API (/api/v1/bugs)', () => {
  let mongoServer;
  let app;

  beforeAll(async () => {
    mongoServer = await createTestReplicaSet();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([
      User.syncIndexes(),
      RefreshToken.syncIndexes(),
      Project.syncIndexes(),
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

  async function seedScenario() {
    const [admin, pm1, pm2, dev1, dev2, inactiveDev] = await Promise.all([
      seedUser('Admin', 'admin@issueflow.test', ROLES.ADMIN),
      seedUser('PM One', 'pm1@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('PM Two', 'pm2@issueflow.test', ROLES.PROJECT_MANAGER),
      seedUser('Dev One', 'dev1@issueflow.test', ROLES.DEVELOPER),
      seedUser('Dev Two', 'dev2@issueflow.test', ROLES.DEVELOPER),
      seedUser('Inactive Dev', 'inactive@issueflow.test', ROLES.DEVELOPER, false),
    ]);

    const project = await Project.create({
      name: 'IssueFlow Core',
      manager: pm1.user._id,
      members: [dev1.user._id, inactiveDev.user._id],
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

    return { admin, pm1, pm2, dev1, dev2, inactiveDev, project, otherProject };
  }

  describe('Bug creation, membership & assignment validation', () => {
    it('allows project members to report bugs, blocks non-members & Dev assignment, and logs CREATED', async () => {
      const { pm1, dev1, dev2, inactiveDev, project } = await seedScenario();

      // Non-member developer blocked from reporting
      expect(
        (
          await request(app)
            .post('/api/v1/bugs')
            .set(CSRF_HEADERS)
            .set('Cookie', dev2.cookie)
            .send({ project: project._id.toString(), ...VALID_BUG_FIELDS })
        ).status,
      ).toBe(403);

      // Developer cannot set assignee on create
      const devAssignAttempt = await request(app)
        .post('/api/v1/bugs')
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({
          project: project._id.toString(),
          ...VALID_BUG_FIELDS,
          assignee: dev1.user._id.toString(),
        });
      expect(devAssignAttempt.status).toBe(403);

      // PM assigning non-member rejected
      const nonMemberAssign = await request(app)
        .post('/api/v1/bugs')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          project: project._id.toString(),
          ...VALID_BUG_FIELDS,
          assignee: dev2.user._id.toString(),
        });
      expect(nonMemberAssign.status).toBe(400);
      expect(nonMemberAssign.body.error.code).toBe('ASSIGNEE_NOT_PROJECT_MEMBER');

      // PM assigning inactive member rejected
      const inactiveAssign = await request(app)
        .post('/api/v1/bugs')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          project: project._id.toString(),
          ...VALID_BUG_FIELDS,
          assignee: inactiveDev.user._id.toString(),
        });
      expect(inactiveAssign.status).toBe(400);
      expect(inactiveAssign.body.error.code).toBe('INVALID_ASSIGNEE');

      // Developer reports bug without assignee
      const devCreated = await request(app)
        .post('/api/v1/bugs')
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ project: project._id.toString(), ...VALID_BUG_FIELDS });
      expect(devCreated.status).toBe(201);
      expect(devCreated.body.data.bug.status).toBe(BUG_STATUSES.OPEN);
      expect(devCreated.body.data.bug.severity).toBe(BUG_SEVERITIES.HIGH);
      expect(devCreated.body.data.bug.reportedBy.id).toBe(dev1.user._id.toString());
      expect(devCreated.body.data.bug.assignee).toBeNull();
      expect(devCreated.body.data.bug.resolvedBy).toBeNull();
      expect(devCreated.body.data.bug.resolvedAt).toBeNull();

      // PM reports bug with valid project member assignee
      const pmCreated = await request(app)
        .post('/api/v1/bugs')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          project: project._id.toString(),
          ...VALID_BUG_FIELDS,
          title: 'PM Reported Bug',
          assignee: dev1.user._id.toString(),
        });
      expect(pmCreated.status).toBe(201);
      expect(pmCreated.body.data.bug.assignee.id).toBe(dev1.user._id.toString());

      const logs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: devCreated.body.data.bug.id,
      });
      expect(logs).toHaveLength(1);
      expect(logs[0].action).toBe(ACTIVITY_ACTIONS.CREATED);
    });

    it('rejects missing required reproduction fields and invalid ObjectIds', async () => {
      const { pm1, project } = await seedScenario();

      const missingSteps = await request(app)
        .post('/api/v1/bugs')
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({
          project: project._id.toString(),
          title: 'Incomplete bug report',
          description: 'Missing repro fields',
        });
      expect(missingSteps.status).toBe(400);
      expect(missingSteps.body.error.code).toBe('VALIDATION_ERROR');

      const invalidId = await request(app)
        .get('/api/v1/bugs/not-a-valid-id')
        .set('Cookie', pm1.cookie);
      expect(invalidId.status).toBe(400);

      const missingBug = await request(app)
        .get('/api/v1/bugs/507f1f77bcf86cd799439011')
        .set('Cookie', pm1.cookie);
      expect(missingBug.status).toBe(404);
      expect(missingBug.body.error.code).toBe('BUG_NOT_FOUND');
    });

    it('blocks create, update, status change, and delete on archived projects', async () => {
      const { pm1, dev1, project } = await seedScenario();
      const bug = (
        await request(app)
          .post('/api/v1/bugs')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            project: project._id.toString(),
            ...VALID_BUG_FIELDS,
            assignee: dev1.user._id.toString(),
          })
      ).body.data.bug;

      await Project.updateOne(
        { _id: project._id },
        { $set: { status: PROJECT_STATUSES.ARCHIVED } },
      );

      expect(
        (
          await request(app)
            .post('/api/v1/bugs')
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ project: project._id.toString(), ...VALID_BUG_FIELDS })
        ).status,
      ).toBe(409);

      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ severity: BUG_SEVERITIES.CRITICAL })
        ).status,
      ).toBe(409);

      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ status: BUG_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(409);

      expect(
        (
          await request(app)
            .delete(`/api/v1/bugs/${bug.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
        ).status,
      ).toBe(409);
    });
  });

  describe('Approved role-gated bug workflow', () => {
    it('enforces exact Developer vs PM/Admin transition matrix and resolution metadata lifecycle', async () => {
      const { admin, pm1, dev1, dev2, project } = await seedScenario();
      await Project.updateOne({ _id: project._id }, { $addToSet: { members: dev2.user._id } });

      const bug = (
        await request(app)
          .post('/api/v1/bugs')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            project: project._id.toString(),
            ...VALID_BUG_FIELDS,
            assignee: dev1.user._id.toString(),
          })
      ).body.data.bug;

      // Another developer (project member, not assignee) cannot change status
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev2.cookie)
            .send({ status: BUG_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(403);

      // Assigned Dev: Open -> In Progress (ALLOWED)
      const inProgress = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.IN_PROGRESS });
      expect(inProgress.status).toBe(200);
      expect(inProgress.body.data.bug.status).toBe(BUG_STATUSES.IN_PROGRESS);

      // Assigned Dev: In Progress -> Open (FORBIDDEN)
      const devBackToOpen = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.OPEN });
      expect(devBackToOpen.status).toBe(403);
      expect(devBackToOpen.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

      // Assigned Dev: In Progress -> In Review (ALLOWED)
      const inReview = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.IN_REVIEW });
      expect(inReview.status).toBe(200);
      expect(inReview.body.data.bug.status).toBe(BUG_STATUSES.IN_REVIEW);

      // Assigned Dev: In Review -> In Progress (FORBIDDEN)
      const devSendBack = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.IN_PROGRESS });
      expect(devSendBack.status).toBe(403);
      expect(devSendBack.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

      // Assigned Dev: In Review -> Resolved (ALLOWED, sets resolvedBy & resolvedAt)
      const resolved = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.RESOLVED });
      expect(resolved.status).toBe(200);
      expect(resolved.body.data.bug.status).toBe(BUG_STATUSES.RESOLVED);
      expect(resolved.body.data.bug.resolvedBy.id).toBe(dev1.user._id.toString());
      expect(resolved.body.data.bug.resolvedAt).toBeTruthy();
      const originalResolvedAt = resolved.body.data.bug.resolvedAt;

      // Assigned Dev: Resolved -> Closed (FORBIDDEN)
      const devClose = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.CLOSED });
      expect(devClose.status).toBe(403);
      expect(devClose.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

      // Assigned Dev: Resolved -> Open (FORBIDDEN)
      const devReopenResolved = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.OPEN });
      expect(devReopenResolved.status).toBe(403);

      // PM: Resolved -> Closed (ALLOWED, preserves resolvedBy & resolvedAt)
      const closed = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: BUG_STATUSES.CLOSED });
      expect(closed.status).toBe(200);
      expect(closed.body.data.bug.status).toBe(BUG_STATUSES.CLOSED);
      expect(closed.body.data.bug.resolvedBy.id).toBe(dev1.user._id.toString());
      expect(closed.body.data.bug.resolvedAt).toBe(originalResolvedAt);

      // Assigned Dev: Closed -> Open (FORBIDDEN)
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ status: BUG_STATUSES.OPEN })
        ).status,
      ).toBe(403);

      // Admin: Closed -> Open (ALLOWED, clears resolvedBy & resolvedAt)
      const reopened = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', admin.cookie)
        .send({ status: BUG_STATUSES.OPEN });
      expect(reopened.status).toBe(200);
      expect(reopened.body.data.bug.status).toBe(BUG_STATUSES.OPEN);
      expect(reopened.body.data.bug.resolvedBy).toBeNull();
      expect(reopened.body.data.bug.resolvedAt).toBeNull();

      // Invalid jump: Open -> Closed (400 INVALID_STATUS_TRANSITION)
      const jump = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: BUG_STATUSES.CLOSED });
      expect(jump.status).toBe(400);
      expect(jump.body.error.code).toBe('INVALID_STATUS_TRANSITION');

      // PM transitions back and forth: Open -> In Progress -> In Review -> In Progress -> Open
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ status: BUG_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ status: BUG_STATUSES.IN_REVIEW })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ status: BUG_STATUSES.IN_PROGRESS })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}/status`)
            .set(CSRF_HEADERS)
            .set('Cookie', pm1.cookie)
            .send({ status: BUG_STATUSES.OPEN })
        ).status,
      ).toBe(200);

      // Verify STATUS_CHANGED ActivityLog entries
      const statusLogs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: bug.id,
        action: ACTIVITY_ACTIONS.STATUS_CHANGED,
      });
      expect(statusLogs).toHaveLength(9);

      // PM can also reopen directly from Resolved -> Open
      await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.IN_PROGRESS });
      await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.IN_REVIEW });
      await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.RESOLVED });
      const reopenResolved = await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ status: BUG_STATUSES.OPEN });
      expect(reopenResolved.status).toBe(200);
      expect(reopenResolved.body.data.bug.resolvedBy).toBeNull();
      expect(reopenResolved.body.data.bug.resolvedAt).toBeNull();
    });

    it('blocks status, resolution, reporter, and project tampering via PATCH /api/v1/bugs/:id', async () => {
      const { admin, pm1, dev1, project, otherProject } = await seedScenario();
      const bug = (
        await request(app)
          .post('/api/v1/bugs')
          .set(CSRF_HEADERS)
          .set('Cookie', dev1.cookie)
          .send({ project: project._id.toString(), ...VALID_BUG_FIELDS })
      ).body.data.bug;

      // Attempted workflow bypasses via general update endpoint
      for (const payload of [
        { status: BUG_STATUSES.IN_PROGRESS },
        { title: 'Mixed valid title', status: BUG_STATUSES.CLOSED },
        { resolvedBy: admin.user._id.toString() },
        { resolvedAt: '2026-01-01T00:00:00.000Z' },
        { reportedBy: pm1.user._id.toString() },
        { project: otherProject._id.toString() },
      ]) {
        const res = await request(app)
          .patch(`/api/v1/bugs/${bug.id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', admin.cookie)
          .send(payload);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }

      // Defense-in-depth direct service calls
      await expect(
        updateBug(bug.id, { status: BUG_STATUSES.CLOSED }, admin.user),
      ).rejects.toMatchObject({ statusCode: 400, code: 'STATUS_UPDATE_NOT_ALLOWED' });
      await expect(updateBug(bug.id, { resolvedAt: new Date() }, admin.user)).rejects.toMatchObject(
        { statusCode: 400, code: 'RESOLUTION_FIELD_NOT_ALLOWED' },
      );
      await expect(
        updateBug(bug.id, { resolvedBy: admin.user._id }, admin.user),
      ).rejects.toMatchObject({ statusCode: 400, code: 'RESOLUTION_FIELD_NOT_ALLOWED' });
      await expect(
        updateBug(bug.id, { reportedBy: admin.user._id }, admin.user),
      ).rejects.toMatchObject({ statusCode: 400, code: 'IMMUTABLE_FIELD' });
      await expect(
        updateBug(bug.id, { project: otherProject._id }, admin.user),
      ).rejects.toMatchObject({ statusCode: 400, code: 'IMMUTABLE_FIELD' });

      // Bug stayed completely untouched
      const unchanged = await Bug.findById(bug.id);
      expect(unchanged.title).toBe(VALID_BUG_FIELDS.title);
      expect(unchanged.status).toBe(BUG_STATUSES.OPEN);
      expect(unchanged.resolvedBy).toBeNull();
      expect(unchanged.resolvedAt).toBeNull();
    });
  });

  describe('Metadata edits, scoping, search, pagination & transactional delete', () => {
    it('lets Reporter Dev edit own Open bug only (no assignee change) and lets PM assign/update', async () => {
      const { pm1, dev1, dev2, project } = await seedScenario();
      await Project.updateOne({ _id: project._id }, { $addToSet: { members: dev2.user._id } });

      const bug = (
        await request(app)
          .post('/api/v1/bugs')
          .set(CSRF_HEADERS)
          .set('Cookie', dev1.cookie)
          .send({ project: project._id.toString(), ...VALID_BUG_FIELDS })
      ).body.data.bug;

      // Another Dev cannot edit someone else's reported bug
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev2.cookie)
            .send({ title: 'Unauthorized edit' })
        ).status,
      ).toBe(403);

      // Reporter Dev cannot assign via update endpoint
      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ assignee: dev1.user._id.toString() })
        ).status,
      ).toBe(403);

      // Reporter Dev can edit own Open bug metadata
      const devEdit = await request(app)
        .patch(`/api/v1/bugs/${bug.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ severity: BUG_SEVERITIES.CRITICAL });
      expect(devEdit.status).toBe(200);
      expect(devEdit.body.data.bug.severity).toBe(BUG_SEVERITIES.CRITICAL);

      // PM assigns bug to dev1 (logs ASSIGNED)
      const pmAssign = await request(app)
        .patch(`/api/v1/bugs/${bug.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie)
        .send({ assignee: dev1.user._id.toString() });
      expect(pmAssign.status).toBe(200);
      expect(pmAssign.body.data.bug.assignee.id).toBe(dev1.user._id.toString());

      // Move bug to In Progress — Reporter Dev can no longer edit metadata
      await request(app)
        .patch(`/api/v1/bugs/${bug.id}/status`)
        .set(CSRF_HEADERS)
        .set('Cookie', dev1.cookie)
        .send({ status: BUG_STATUSES.IN_PROGRESS });

      expect(
        (
          await request(app)
            .patch(`/api/v1/bugs/${bug.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
            .send({ severity: BUG_SEVERITIES.LOW })
        ).status,
      ).toBe(403);

      const assignLogs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: bug.id,
        action: ACTIVITY_ACTIONS.ASSIGNED,
      });
      expect(assignLogs).toHaveLength(1);
    });

    it('scopes listing by role, escapes regex search, filters, and paginates', async () => {
      const { admin, pm1, pm2, dev1, dev2, project, otherProject } = await seedScenario();

      await Bug.insertMany([
        {
          project: project._id,
          ...VALID_BUG_FIELDS,
          title: 'Crash on [checkout] page',
          severity: BUG_SEVERITIES.CRITICAL,
          status: BUG_STATUSES.OPEN,
          reportedBy: dev1.user._id,
          assignee: dev1.user._id,
        },
        {
          project: project._id,
          ...VALID_BUG_FIELDS,
          title: 'Minor tooltip overlap',
          severity: BUG_SEVERITIES.LOW,
          status: BUG_STATUSES.RESOLVED,
          reportedBy: pm1.user._id,
          assignee: dev1.user._id,
          resolvedBy: dev1.user._id,
          resolvedAt: new Date(),
        },
        {
          project: otherProject._id,
          ...VALID_BUG_FIELDS,
          title: 'Other project bug',
          severity: BUG_SEVERITIES.MEDIUM,
          status: BUG_STATUSES.OPEN,
          reportedBy: pm2.user._id,
          assignee: dev2.user._id,
        },
      ]);

      expect(
        (await request(app).get('/api/v1/bugs').set('Cookie', admin.cookie)).body.meta.total,
      ).toBe(3);
      expect(
        (await request(app).get('/api/v1/bugs').set('Cookie', pm1.cookie)).body.meta.total,
      ).toBe(2);
      expect(
        (await request(app).get('/api/v1/bugs').set('Cookie', dev1.cookie)).body.meta.total,
      ).toBe(2);

      // Regex-escaped search + severity + status filter
      const filtered = await request(app)
        .get(
          `/api/v1/bugs?severity=${BUG_SEVERITIES.CRITICAL}&status=${BUG_STATUSES.OPEN}&search=${encodeURIComponent('[checkout]')}`,
        )
        .set('Cookie', pm1.cookie);
      expect(filtered.status).toBe(200);
      expect(filtered.body.data.bugs).toHaveLength(1);
      expect(filtered.body.data.bugs[0].title).toBe('Crash on [checkout] page');

      // Pagination
      const paged = await request(app)
        .get('/api/v1/bugs?limit=1&page=1')
        .set('Cookie', admin.cookie);
      expect(paged.status).toBe(200);
      expect(paged.body.data.bugs).toHaveLength(1);
      expect(paged.body.meta.totalPages).toBe(3);

      // Non-member cannot list another project's bugs
      expect(
        (
          await request(app)
            .get(`/api/v1/bugs?project=${otherProject._id}`)
            .set('Cookie', dev1.cookie)
        ).status,
      ).toBe(403);
    });

    it('deletes a bug transactionally and preserves all historical ActivityLog entries', async () => {
      const { pm1, dev1, project } = await seedScenario();
      const bug = (
        await request(app)
          .post('/api/v1/bugs')
          .set(CSRF_HEADERS)
          .set('Cookie', pm1.cookie)
          .send({
            project: project._id.toString(),
            ...VALID_BUG_FIELDS,
            assignee: dev1.user._id.toString(),
          })
      ).body.data.bug;

      // Developer blocked from deleting
      expect(
        (
          await request(app)
            .delete(`/api/v1/bugs/${bug.id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', dev1.cookie)
        ).status,
      ).toBe(403);

      const delRes = await request(app)
        .delete(`/api/v1/bugs/${bug.id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', pm1.cookie);
      expect(delRes.status).toBe(200);

      expect(await Bug.findById(bug.id)).toBeNull();
      const logs = await ActivityLog.find({
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: bug.id,
      });
      expect(logs).toHaveLength(2);
      expect(logs.some((l) => l.action === ACTIVITY_ACTIONS.CREATED)).toBe(true);
      expect(logs.some((l) => l.action === ACTIVITY_ACTIONS.DELETED)).toBe(true);
    });
  });
});
