import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createTestReplicaSet } from '../helpers/testDb.js';
import { ensureAdminSentinel } from '../../src/utils/adminTransaction.js';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { RefreshToken, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { CSRF_HEADER_VALUE } from '../../src/middleware/csrf.middleware.js';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  comparePassword,
  hashPassword,
} from '../../src/utils/token.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

const TEST_ORIGIN = 'http://localhost:5173';
const CSRF_HEADERS = { 'X-Requested-With': CSRF_HEADER_VALUE, Origin: TEST_ORIGIN };

function extractCookieMap(res) {
  const header = res.headers['set-cookie'] || [];
  const list = Array.isArray(header) ? header : [header];
  const map = {};
  for (const raw of list) {
    const [nameValue] = raw.split(';');
    const eqIndex = nameValue.indexOf('=');
    map[nameValue.slice(0, eqIndex).trim()] = nameValue.slice(eqIndex + 1).trim();
  }
  return map;
}

describe('User Management & Role Permissions API (/api/v1/users)', () => {
  let mongoServer;
  let env;
  let app;

  beforeAll(async () => {
    mongoServer = await createTestReplicaSet();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([User.syncIndexes(), RefreshToken.syncIndexes(), ensureAdminSentinel()]);

    env = parseEnv({
      NODE_ENV: 'test',
      FRONTEND_URL: TEST_ORIGIN,
      JWT_ACCESS_SECRET: 'u'.repeat(32),
      JWT_REFRESH_SECRET: 'v'.repeat(32),
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
      COOKIE_SECURE: 'false',
      COOKIE_SAME_SITE: 'lax',
    });
    app = createApp(env);
  });

  afterEach(async () => {
    await Promise.all([User.deleteMany({}), RefreshToken.deleteMany({})]);
  });

  afterAll(async () => {
    await disconnectDB(silentLogger);
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  async function seedAndLogin({
    name,
    email,
    password = 'StrongPassword!123',
    role = ROLES.DEVELOPER,
    jobTitle = '',
    isActive = true,
  }) {
    const passwordHash = await hashPassword(password);
    const user = await User.create({ name, email, passwordHash, role, jobTitle, isActive });

    let cookieHeader = '';
    let cookies = {};
    if (isActive) {
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADERS)
        .send({ email, password });
      cookies = extractCookieMap(loginRes);
      cookieHeader = `${ACCESS_TOKEN_COOKIE}=${cookies[ACCESS_TOKEN_COOKIE]}; ${REFRESH_TOKEN_COOKIE}=${cookies[REFRESH_TOKEN_COOKIE]}`;
    }

    return { user, cookieHeader, cookies };
  }

  describe('Access control & RBAC', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/users');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_REQUIRED');
    });

    it('blocks Developers from all /api/v1/users endpoints', async () => {
      const { cookieHeader, user } = await seedAndLogin({
        name: 'Dev One',
        email: 'dev1@issueflow.test',
        role: ROLES.DEVELOPER,
      });

      expect((await request(app).get('/api/v1/users').set('Cookie', cookieHeader)).status).toBe(
        403,
      );
      expect(
        (await request(app).get(`/api/v1/users/${user._id}`).set('Cookie', cookieHeader)).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/v1/users')
            .set(CSRF_HEADERS)
            .set('Cookie', cookieHeader)
            .send({
              name: 'Nope',
              email: 'nope@issueflow.test',
              password: 'StrongPassword!123',
            })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/users/${user._id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', cookieHeader)
            .send({ jobTitle: 'Hacked' })
        ).status,
      ).toBe(403);
    });

    it('allows Project Managers only minimal active-user list and blocks admin mutations', async () => {
      const { cookieHeader: pmCookie } = await seedAndLogin({
        name: 'PM One',
        email: 'pm1@issueflow.test',
        role: ROLES.PROJECT_MANAGER,
      });
      await seedAndLogin({
        name: 'Active Dev',
        email: 'activedev@issueflow.test',
        role: ROLES.DEVELOPER,
        jobTitle: 'Frontend Eng',
      });
      const inactiveDev = await seedAndLogin({
        name: 'Inactive Dev',
        email: 'inactivedev@issueflow.test',
        role: ROLES.DEVELOPER,
        isActive: false,
      });

      // Even if PM tries to filter isActive=false, only active users are returned
      const listRes = await request(app)
        .get('/api/v1/users?isActive=false')
        .set('Cookie', pmCookie);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.users.every((u) => u.email !== 'inactivedev@issueflow.test')).toBe(
        true,
      );
      const sample = listRes.body.data.users.find((u) => u.email === 'activedev@issueflow.test');
      expect(sample).toMatchObject({
        name: 'Active Dev',
        email: 'activedev@issueflow.test',
        role: ROLES.DEVELOPER,
        jobTitle: 'Frontend Eng',
      });
      // Minimal projection must omit metadata fields
      expect(sample.lastLoginAt).toBeUndefined();
      expect(sample.createdAt).toBeUndefined();
      expect(sample.passwordHash).toBeUndefined();

      // PM blocked from detail, create, and update
      expect(
        (await request(app).get(`/api/v1/users/${inactiveDev.user._id}`).set('Cookie', pmCookie))
          .status,
      ).toBe(403);
      expect(
        (
          await request(app).post('/api/v1/users').set(CSRF_HEADERS).set('Cookie', pmCookie).send({
            name: 'New Dev',
            email: 'newdev@issueflow.test',
            password: 'StrongPassword!123',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/users/${inactiveDev.user._id}`)
            .set(CSRF_HEADERS)
            .set('Cookie', pmCookie)
            .send({ isActive: true })
        ).status,
      ).toBe(403);
    });

    it('enforces CSRF header on state-changing admin routes', async () => {
      const { cookieHeader: adminCookie } = await seedAndLogin({
        name: 'Admin',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });

      const res = await request(app)
        .post('/api/v1/users')
        .set('Origin', TEST_ORIGIN)
        .set('Cookie', adminCookie)
        .send({
          name: 'No CSRF',
          email: 'nocsrf@issueflow.test',
          password: 'StrongPassword!123',
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('CSRF_HEADER_INVALID');
    });
  });

  describe('Admin user creation, retrieval, listing & pagination', () => {
    it('creates a user with hashed password, strips unknown fields, and prevents duplicate email', async () => {
      const { cookieHeader: adminCookie } = await seedAndLogin({
        name: 'Admin',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });

      const createRes = await request(app)
        .post('/api/v1/users')
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({
          name: 'Alice Engineer',
          email: 'ALICE@IssueFlow.test',
          password: 'StrongPassword!123',
          role: ROLES.PROJECT_MANAGER,
          jobTitle: 'Tech Lead',
          isActive: false, // Unknown to create schema -> stripped, defaults to true
          passwordHash: 'injected', // Stripped
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.user.email).toBe('alice@issueflow.test');
      expect(createRes.body.data.user.role).toBe(ROLES.PROJECT_MANAGER);
      expect(createRes.body.data.user.isActive).toBe(true);
      expect(createRes.body.data.user.passwordHash).toBeUndefined();

      const persisted = await User.findById(createRes.body.data.user.id).select('+passwordHash');
      expect(persisted.passwordHash).not.toBe('StrongPassword!123');
      expect(persisted.passwordHash).not.toBe('injected');
      expect(await comparePassword('StrongPassword!123', persisted.passwordHash)).toBe(true);

      const dupRes = await request(app)
        .post('/api/v1/users')
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({
          name: 'Alice Dup',
          email: 'alice@issueflow.test',
          password: 'AnotherPassword!123',
        });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('EMAIL_EXISTS');
    });

    it('supports search (regex-escaped), role/status filtering, sorting, and pagination', async () => {
      const { cookieHeader: adminCookie } = await seedAndLogin({
        name: 'Admin User',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });
      await seedAndLogin({
        name: 'Bravo Dev',
        email: 'bravo+qa@issueflow.test',
        role: ROLES.DEVELOPER,
      });
      await seedAndLogin({
        name: 'Charlie Dev',
        email: 'charlie@issueflow.test',
        role: ROLES.DEVELOPER,
        isActive: false,
      });
      await seedAndLogin({
        name: 'Delta PM',
        email: 'delta@issueflow.test',
        role: ROLES.PROJECT_MANAGER,
      });

      const pageRes = await request(app)
        .get('/api/v1/users?page=1&limit=2&sortBy=name&sortOrder=asc')
        .set('Cookie', adminCookie);

      expect(pageRes.status).toBe(200);
      expect(pageRes.body.data.users).toHaveLength(2);
      expect(pageRes.body.data.users.map((u) => u.name)).toEqual(['Admin User', 'Bravo Dev']);
      expect(pageRes.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 4,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      });

      // Regex special char (+) search must match literally without crashing
      const searchRes = await request(app)
        .get('/api/v1/users?search=' + encodeURIComponent('bravo+qa'))
        .set('Cookie', adminCookie);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.users).toHaveLength(1);
      expect(searchRes.body.data.users[0].email).toBe('bravo+qa@issueflow.test');

      const filteredRes = await request(app)
        .get('/api/v1/users?role=developer&isActive=false')
        .set('Cookie', adminCookie);
      expect(filteredRes.status).toBe(200);
      expect(filteredRes.body.data.users).toHaveLength(1);
      expect(filteredRes.body.data.users[0].email).toBe('charlie@issueflow.test');
    });

    it('retrieves single user details and returns 400/404 for invalid or missing IDs', async () => {
      const { cookieHeader: adminCookie, user: admin } = await seedAndLogin({
        name: 'Admin User',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });

      const found = await request(app).get(`/api/v1/users/${admin._id}`).set('Cookie', adminCookie);
      expect(found.status).toBe(200);
      expect(found.body.data.user.email).toBe('admin@issueflow.test');
      expect(found.body.data.user.passwordHash).toBeUndefined();

      const badId = await request(app).get('/api/v1/users/not-an-id').set('Cookie', adminCookie);
      expect(badId.status).toBe(400);
      expect(badId.body.error.code).toBe('VALIDATION_ERROR');

      const missingId = new mongoose.Types.ObjectId();
      const missing = await request(app)
        .get(`/api/v1/users/${missingId}`)
        .set('Cookie', adminCookie);
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('USER_NOT_FOUND');
    });
  });

  describe('Updates, last-admin protection & session revocation', () => {
    it('prevents demoting or deactivating the last active Admin', async () => {
      const { cookieHeader: adminCookie, user: admin } = await seedAndLogin({
        name: 'Sole Admin',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });

      const demoteRes = await request(app)
        .patch(`/api/v1/users/${admin._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({ role: ROLES.DEVELOPER });
      expect(demoteRes.status).toBe(409);
      expect(demoteRes.body.error.code).toBe('LAST_ADMIN_PROTECTED');

      const deactivateRes = await request(app)
        .patch(`/api/v1/users/${admin._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({ isActive: false });
      expect(deactivateRes.status).toBe(409);
      expect(deactivateRes.body.error.code).toBe('LAST_ADMIN_PROTECTED');
    });

    it('prevents concurrent mutual deactivation from removing all active Admins', async () => {
      const adminA = await seedAndLogin({
        name: 'Admin A',
        email: 'admin-a@issueflow.test',
        role: ROLES.ADMIN,
      });
      const adminB = await seedAndLogin({
        name: 'Admin B',
        email: 'admin-b@issueflow.test',
        role: ROLES.ADMIN,
      });

      const [resA, resB] = await Promise.all([
        request(app)
          .patch(`/api/v1/users/${adminB.user._id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', adminA.cookieHeader)
          .send({ isActive: false }),
        request(app)
          .patch(`/api/v1/users/${adminA.user._id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', adminB.cookieHeader)
          .send({ isActive: false }),
      ]);

      const responses = [resA, resB];
      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
      const conflicts = responses.filter((r) => r.status === 409);
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].body.error.code).toBe('LAST_ADMIN_PROTECTED');

      const remainingAdmins = await User.countDocuments({ role: ROLES.ADMIN, isActive: true });
      expect(remainingAdmins).toBe(1);

      // The surviving admin can still access authenticated endpoints
      const survivingCookie = resA.status === 200 ? adminA.cookieHeader : adminB.cookieHeader;
      const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', survivingCookie);
      expect(meRes.status).toBe(200);
    });

    it('prevents concurrent mutual role demotion from removing all active Admins', async () => {
      const adminA = await seedAndLogin({
        name: 'Admin A',
        email: 'admin-a@issueflow.test',
        role: ROLES.ADMIN,
      });
      const adminB = await seedAndLogin({
        name: 'Admin B',
        email: 'admin-b@issueflow.test',
        role: ROLES.ADMIN,
      });

      const [resA, resB] = await Promise.all([
        request(app)
          .patch(`/api/v1/users/${adminB.user._id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', adminA.cookieHeader)
          .send({ role: ROLES.DEVELOPER }),
        request(app)
          .patch(`/api/v1/users/${adminA.user._id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', adminB.cookieHeader)
          .send({ role: ROLES.PROJECT_MANAGER }),
      ]);

      const responses = [resA, resB];
      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
      const conflicts = responses.filter((r) => r.status === 409);
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].body.error.code).toBe('LAST_ADMIN_PROTECTED');

      const remainingAdmins = await User.countDocuments({ role: ROLES.ADMIN, isActive: true });
      expect(remainingAdmins).toBe(1);
    });

    it('prevents mixed concurrent deactivation and demotion from removing all active Admins', async () => {
      const adminA = await seedAndLogin({
        name: 'Admin A',
        email: 'admin-a@issueflow.test',
        role: ROLES.ADMIN,
      });
      const adminB = await seedAndLogin({
        name: 'Admin B',
        email: 'admin-b@issueflow.test',
        role: ROLES.ADMIN,
      });

      const [resA, resB] = await Promise.all([
        request(app)
          .patch(`/api/v1/users/${adminB.user._id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', adminA.cookieHeader)
          .send({ isActive: false }),
        request(app)
          .patch(`/api/v1/users/${adminA.user._id}`)
          .set(CSRF_HEADERS)
          .set('Cookie', adminB.cookieHeader)
          .send({ role: ROLES.DEVELOPER }),
      ]);

      const responses = [resA, resB];
      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
      const conflicts = responses.filter((r) => r.status === 409);
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].body.error.code).toBe('LAST_ADMIN_PROTECTED');

      const remainingAdmins = await User.countDocuments({ role: ROLES.ADMIN, isActive: true });
      expect(remainingAdmins).toBe(1);
    });

    it('revokes active refresh sessions on deactivation and blocks subsequent /me & login', async () => {
      const { cookieHeader: adminCookie } = await seedAndLogin({
        name: 'Admin',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });
      const dev = await seedAndLogin({
        name: 'Target Dev',
        email: 'target@issueflow.test',
        role: ROLES.DEVELOPER,
      });

      expect(await RefreshToken.countDocuments({ user: dev.user._id, revokedAt: null })).toBe(1);

      const patchRes = await request(app)
        .patch(`/api/v1/users/${dev.user._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({ isActive: false });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.user.isActive).toBe(false);

      expect(await RefreshToken.countDocuments({ user: dev.user._id, revokedAt: null })).toBe(0);

      // Existing access token is immediately rejected by live isActive DB check
      const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', dev.cookieHeader);
      expect(meRes.status).toBe(403);
      expect(meRes.body.error.code).toBe('ACCOUNT_INACTIVE');

      // Subsequent login blocked
      const relogin = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADERS)
        .send({ email: 'target@issueflow.test', password: 'StrongPassword!123' });
      expect(relogin.status).toBe(403);
      expect(relogin.body.error.code).toBe('ACCOUNT_INACTIVE');

      // Reactivation restores login capability
      const reactivate = await request(app)
        .patch(`/api/v1/users/${dev.user._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({ isActive: true });
      expect(reactivate.status).toBe(200);
      expect(reactivate.body.data.user.isActive).toBe(true);
    });

    it('revokes active refresh sessions when a user role changes', async () => {
      const { cookieHeader: adminCookie } = await seedAndLogin({
        name: 'Admin',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });
      const dev = await seedAndLogin({
        name: 'Promoted Dev',
        email: 'promoted@issueflow.test',
        role: ROLES.DEVELOPER,
      });

      const patchRes = await request(app)
        .patch(`/api/v1/users/${dev.user._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({ role: ROLES.PROJECT_MANAGER });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.user.role).toBe(ROLES.PROJECT_MANAGER);
      expect(await RefreshToken.countDocuments({ user: dev.user._id, revokedAt: null })).toBe(0);
    });

    it('validates create and update payloads strictly with Zod', async () => {
      const { cookieHeader: adminCookie, user: admin } = await seedAndLogin({
        name: 'Admin',
        email: 'admin@issueflow.test',
        role: ROLES.ADMIN,
      });

      const invalidCreate = await request(app)
        .post('/api/v1/users')
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({ name: 'A', email: 'bad', password: '123', role: 'owner' });
      expect(invalidCreate.status).toBe(400);
      expect(invalidCreate.body.error.code).toBe('VALIDATION_ERROR');

      const emptyUpdate = await request(app)
        .patch(`/api/v1/users/${admin._id}`)
        .set(CSRF_HEADERS)
        .set('Cookie', adminCookie)
        .send({});
      expect(emptyUpdate.status).toBe(400);
      expect(emptyUpdate.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
