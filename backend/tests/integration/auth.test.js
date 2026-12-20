import jwt from 'jsonwebtoken';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { parseEnv } from '../../src/config/env.js';
import { connectDB, disconnectDB } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { RefreshToken, User } from '../../src/models/index.js';
import { ROLES } from '../../src/constants/roles.js';
import { CSRF_HEADER_VALUE } from '../../src/middleware/csrf.middleware.js';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  hashPassword,
  hashToken,
  signAccessToken,
} from '../../src/utils/token.js';

const silentLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

const TEST_ORIGIN = 'http://localhost:5173';
const CSRF_HEADER = { 'X-Requested-With': CSRF_HEADER_VALUE, Origin: TEST_ORIGIN };

function extractCookies(res) {
  const header = res.headers['set-cookie'] || [];
  const list = Array.isArray(header) ? header : [header];
  const map = {};
  for (const raw of list) {
    const [nameValue] = raw.split(';');
    const eqIndex = nameValue.indexOf('=');
    const name = nameValue.slice(0, eqIndex).trim();
    const value = nameValue.slice(eqIndex + 1).trim();
    map[name] = { raw, value };
  }
  return map;
}

function cookieHeader(cookies, names) {
  return names
    .filter((n) => cookies[n]?.value)
    .map((n) => `${n}=${cookies[n].value}`)
    .join('; ');
}

describe('Authentication & Authorization API (/api/v1/auth)', () => {
  let mongoServer;
  let env;
  let app;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri(), { logger: silentLogger });
    await Promise.all([User.syncIndexes(), RefreshToken.syncIndexes()]);

    env = parseEnv({
      NODE_ENV: 'test',
      FRONTEND_URL: TEST_ORIGIN,
      JWT_ACCESS_SECRET: 'x'.repeat(32),
      JWT_REFRESH_SECRET: 'y'.repeat(32),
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

  async function createUser({
    name = 'Jane Dev',
    email = 'jane@issueflow.test',
    password = 'StrongPassword!123',
    role = ROLES.DEVELOPER,
    isActive = true,
  } = {}) {
    const passwordHash = await hashPassword(password);
    return User.create({ name, email, passwordHash, role, isActive });
  }

  async function loginAs(email, password) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set(CSRF_HEADER)
      .send({ email, password });
    return { res, cookies: extractCookies(res) };
  }

  describe('POST /api/v1/auth/login & GET /api/v1/auth/me', () => {
    it('logs in successfully, sets HttpOnly cookies, stores only hashed refresh token, and updates lastLoginAt', async () => {
      const user = await createUser();
      const { res, cookies } = await loginAs('jane@issueflow.test', 'StrongPassword!123');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('jane@issueflow.test');
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(res.body.data.user.lastLoginAt).toBeTruthy();

      expect(cookies[ACCESS_TOKEN_COOKIE].raw).toMatch(/HttpOnly/i);
      expect(cookies[ACCESS_TOKEN_COOKIE].raw).toMatch(/SameSite=Lax/i);
      expect(cookies[REFRESH_TOKEN_COOKIE].raw).toMatch(/HttpOnly/i);
      expect(cookies[REFRESH_TOKEN_COOKIE].raw).toMatch(/SameSite=Lax/i);
      expect(cookies[REFRESH_TOKEN_COOKIE].raw).toMatch(/Path=\/api\/v1\/auth/i);

      // Verify raw refresh token is NEVER stored in MongoDB
      const rawRefresh = cookies[REFRESH_TOKEN_COOKIE].value;
      const stored = await RefreshToken.find({ user: user._id });
      expect(stored).toHaveLength(1);
      expect(stored[0].tokenHash).toBe(hashToken(rawRefresh));
      expect(stored[0].tokenHash).not.toBe(rawRefresh);
    });

    it('rejects incorrect password and unknown email with identical 401 message', async () => {
      await createUser();

      const wrongPass = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .send({ email: 'jane@issueflow.test', password: 'WrongPassword!' });

      const unknownEmail = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .send({ email: 'nobody@issueflow.test', password: 'StrongPassword!123' });

      expect(wrongPass.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPass.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(wrongPass.body.error.message).toBe(unknownEmail.body.error.message);
    });

    it('rejects login for an inactive user with 403 ACCOUNT_INACTIVE', async () => {
      await createUser({ isActive: false });
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .send({ email: 'jane@issueflow.test', password: 'StrongPassword!123' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    });

    it('rejects missing credentials and invalid payloads with 400 VALIDATION_ERROR', async () => {
      const missing = await request(app).post('/api/v1/auth/login').set(CSRF_HEADER).send({});
      expect(missing.status).toBe(400);
      expect(missing.body.error.code).toBe('VALIDATION_ERROR');

      const badEmail = await request(app)
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .send({ email: 'not-an-email', password: 'StrongPassword!123' });
      expect(badEmail.status).toBe(400);
      expect(badEmail.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns the current authenticated user from GET /api/v1/auth/me', async () => {
      await createUser({ role: ROLES.PROJECT_MANAGER });
      const { cookies } = await loginAs('jane@issueflow.test', 'StrongPassword!123');

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', cookieHeader(cookies, [ACCESS_TOKEN_COOKIE]));

      expect(res.status).toBe(200);
      expect(res.body.data.user.role).toBe(ROLES.PROJECT_MANAGER);
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('rejects /me when access token is missing, invalid, expired, or user is deactivated', async () => {
      const user = await createUser();

      const missing = await request(app).get('/api/v1/auth/me');
      expect(missing.status).toBe(401);
      expect(missing.body.error.code).toBe('AUTH_REQUIRED');

      const invalid = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${ACCESS_TOKEN_COOKIE}=not.a.valid.jwt`);
      expect(invalid.status).toBe(401);
      expect(invalid.body.error.code).toBe('INVALID_TOKEN');

      const expiredToken = jwt.sign(
        { sub: user._id.toString(), role: user.role, type: 'access' },
        env.jwt.accessSecret,
        { expiresIn: '-10s' },
      );
      const expired = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${expiredToken}`);
      expect(expired.status).toBe(401);
      expect(expired.body.error.code).toBe('TOKEN_EXPIRED');

      const validToken = signAccessToken(user, env.jwt);
      await User.updateOne({ _id: user._id }, { $set: { isActive: false } });
      const deactivated = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${validToken}`);
      expect(deactivated.status).toBe(403);
      expect(deactivated.body.error.code).toBe('ACCOUNT_INACTIVE');
    });
  });

  describe('Refresh token rotation, revocation & reuse detection', () => {
    it('rotates refresh tokens on refresh and invalidates the previous token', async () => {
      const user = await createUser();
      const { cookies: initial } = await loginAs('jane@issueflow.test', 'StrongPassword!123');
      const oldRefresh = initial[REFRESH_TOKEN_COOKIE].value;

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', cookieHeader(initial, [REFRESH_TOKEN_COOKIE]));

      expect(refreshRes.status).toBe(200);
      const rotatedCookies = extractCookies(refreshRes);
      const newRefresh = rotatedCookies[REFRESH_TOKEN_COOKIE].value;
      expect(newRefresh).toBeTruthy();
      expect(newRefresh).not.toBe(oldRefresh);

      const oldRecord = await RefreshToken.findOne({ tokenHash: hashToken(oldRefresh) });
      expect(oldRecord.revokedAt).toBeInstanceOf(Date);
      expect(oldRecord.replacedByTokenHash).toBe(hashToken(newRefresh));

      const activeRecords = await RefreshToken.find({ user: user._id, revokedAt: null });
      expect(activeRecords).toHaveLength(1);
    });

    it('detects refresh token reuse and revokes all active sessions for the user', async () => {
      const user = await createUser();
      // Session 1 & Session 2 (two devices)
      const { cookies: s1 } = await loginAs('jane@issueflow.test', 'StrongPassword!123');
      const { cookies: s2 } = await loginAs('jane@issueflow.test', 'StrongPassword!123');
      const oldS1Refresh = s1[REFRESH_TOKEN_COOKIE].value;

      // Legitimately rotate Session 1
      const rotateRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', cookieHeader(s1, [REFRESH_TOKEN_COOKIE]));
      expect(rotateRes.status).toBe(200);
      const rotatedS1 = extractCookies(rotateRes);

      // Replay the OLD Session 1 token (reuse attack)
      const replayRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${oldS1Refresh}`);

      expect(replayRes.status).toBe(401);
      expect(replayRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // ALL sessions for this user (including rotated S1 and S2) must now be revoked
      const remainingActive = await RefreshToken.countDocuments({
        user: user._id,
        revokedAt: null,
      });
      expect(remainingActive).toBe(0);

      const s2Attempt = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', cookieHeader(s2, [REFRESH_TOKEN_COOKIE]));
      expect(s2Attempt.status).toBe(401);

      const rotatedS1Attempt = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', cookieHeader(rotatedS1, [REFRESH_TOKEN_COOKIE]));
      expect(rotatedS1Attempt.status).toBe(401);
    });

    it('rejects expired refresh tokens', async () => {
      const user = await createUser();
      const expiredJwt = jwt.sign(
        { sub: user._id.toString(), type: 'refresh', jti: 'expired-jti' },
        env.jwt.refreshSecret,
        { expiresIn: '-1m' },
      );

      await RefreshToken.create({
        user: user._id,
        tokenHash: hashToken(expiredJwt),
        expiresAt: new Date(Date.now() - 60000),
      });

      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${expiredJwt}`);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('REFRESH_TOKEN_EXPIRED');
    });

    it('revokes the refresh token on logout and rejects subsequent refresh', async () => {
      await createUser();
      const { cookies } = await loginAs('jane@issueflow.test', 'StrongPassword!123');
      const refreshVal = cookies[REFRESH_TOKEN_COOKIE].value;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set(CSRF_HEADER)
        .set('Cookie', cookieHeader(cookies, [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]));

      expect(logoutRes.status).toBe(200);
      const record = await RefreshToken.findOne({ tokenHash: hashToken(refreshVal) });
      expect(record.revokedAt).toBeInstanceOf(Date);

      const afterLogout = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${refreshVal}`);

      expect(afterLogout.status).toBe(401);
      expect(afterLogout.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    });

    it('handles concurrent refresh-token rotation safely with at most one success and zero leaked active sessions', async () => {
      const user = await createUser();
      const { cookies } = await loginAs('jane@issueflow.test', 'StrongPassword!123');
      const sharedRefresh = cookies[REFRESH_TOKEN_COOKIE].value;

      const [first, second] = await Promise.all([
        request(app)
          .post('/api/v1/auth/refresh')
          .set(CSRF_HEADER)
          .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${sharedRefresh}`),
        request(app)
          .post('/api/v1/auth/refresh')
          .set(CSRF_HEADER)
          .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${sharedRefresh}`),
      ]);

      const responses = [first, second];
      const successes = responses.filter((r) => r.status === 200);
      const failures = responses.filter((r) => r.status === 401);

      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect(failures[0].body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // Because reuse was detected on the concurrent replay, zero active sessions should remain
      const activeSessions = await RefreshToken.countDocuments({
        user: user._id,
        revokedAt: null,
      });
      expect(activeSessions).toBe(0);

      // Even the winning rotated token is revoked after reuse detection
      const winnerCookies = extractCookies(successes[0]);
      const winnerFollowUp = await request(app)
        .post('/api/v1/auth/refresh')
        .set(CSRF_HEADER)
        .set('Cookie', cookieHeader(winnerCookies, [REFRESH_TOKEN_COOKIE]));
      expect(winnerFollowUp.status).toBe(401);
      expect(winnerFollowUp.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    });
  });

  describe('CSRF & Origin/Referer protection', () => {
    it('blocks state-changing requests missing the X-Requested-With: IssueFlow header', async () => {
      await createUser();
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', TEST_ORIGIN)
        .send({ email: 'jane@issueflow.test', password: 'StrongPassword!123' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('CSRF_HEADER_INVALID');
    });

    it('blocks requests with invalid Origin or Referer headers', async () => {
      await createUser();

      const badOrigin = await request(app)
        .post('/api/v1/auth/login')
        .set({ 'X-Requested-With': CSRF_HEADER_VALUE, Origin: 'https://evil.example.com' })
        .send({ email: 'jane@issueflow.test', password: 'StrongPassword!123' });
      expect(badOrigin.status).toBe(403);
      expect(badOrigin.body.error.code).toBe('CSRF_ORIGIN_INVALID');

      const badReferer = await request(app)
        .post('/api/v1/auth/login')
        .set({
          'X-Requested-With': CSRF_HEADER_VALUE,
          Referer: 'https://evil.example.com/phish',
        })
        .send({ email: 'jane@issueflow.test', password: 'StrongPassword!123' });
      expect(badReferer.status).toBe(403);
      expect(badReferer.body.error.code).toBe('CSRF_ORIGIN_INVALID');
    });

    it('allows requests with valid Origin or Referer and valid CSRF header', async () => {
      await createUser();
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set({
          'X-Requested-With': CSRF_HEADER_VALUE,
          Referer: `${TEST_ORIGIN}/login`,
        })
        .send({ email: 'jane@issueflow.test', password: 'StrongPassword!123' });

      expect(res.status).toBe(200);
    });
  });

  describe('Production cookie attributes', () => {
    it('sets Secure=true cookies when running in production mode', async () => {
      const prodEnv = parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: mongoServer.getUri(),
        FRONTEND_URL: 'https://issueflow.example.com',
        JWT_ACCESS_SECRET: 'p'.repeat(32),
        JWT_REFRESH_SECRET: 'q'.repeat(32),
      });
      const prodApp = createApp(prodEnv);
      await createUser();

      const res = await request(prodApp)
        .post('/api/v1/auth/login')
        .set({
          'X-Requested-With': CSRF_HEADER_VALUE,
          Origin: 'https://issueflow.example.com',
        })
        .send({ email: 'jane@issueflow.test', password: 'StrongPassword!123' });

      expect(res.status).toBe(200);
      const cookies = extractCookies(res);
      expect(cookies[ACCESS_TOKEN_COOKIE].raw).toMatch(/Secure/i);
      expect(cookies[ACCESS_TOKEN_COOKIE].raw).toMatch(/HttpOnly/i);
      expect(cookies[ACCESS_TOKEN_COOKIE].raw).toMatch(/SameSite=Lax/i);
      expect(cookies[REFRESH_TOKEN_COOKIE].raw).toMatch(/Secure/i);
    });
  });
});
