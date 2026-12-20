import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const BCRYPT_SALT_ROUNDS = 10;
const DURATION_PATTERN = /^(\d+)([smhd])$/i;
const UNIT_TO_MS = Object.freeze({
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
});

export const ACCESS_TOKEN_COOKIE = 'issueflow_access_token';
export const REFRESH_TOKEN_COOKIE = 'issueflow_refresh_token';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
}

export async function comparePassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseDurationToMs(duration) {
  const match = DURATION_PATTERN.exec(String(duration).trim());
  if (!match) {
    throw new Error(`Invalid duration format: "${duration}". Expected e.g. 15m, 7d, 1h.`);
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  return amount * UNIT_TO_MS[unit];
}

function assertSecret(secret, label) {
  if (!secret || typeof secret !== 'string' || secret.length < 32) {
    throw new Error(`${label} is missing or too short (minimum 32 characters required)`);
  }
}

export function signAccessToken(user, jwtConfig) {
  assertSecret(jwtConfig?.accessSecret, 'JWT access secret');
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      type: 'access',
    },
    jwtConfig.accessSecret,
    {
      expiresIn: jwtConfig.accessExpiresIn,
      algorithm: 'HS256',
    },
  );
}

export function verifyAccessToken(token, jwtConfig) {
  assertSecret(jwtConfig?.accessSecret, 'JWT access secret');
  const payload = jwt.verify(token, jwtConfig.accessSecret, { algorithms: ['HS256'] });
  if (payload?.type !== 'access' || !payload?.sub) {
    throw new jwt.JsonWebTokenError('Invalid access token payload');
  }
  return payload;
}

export function signRefreshToken(user, jwtConfig) {
  assertSecret(jwtConfig?.refreshSecret, 'JWT refresh secret');
  return jwt.sign(
    {
      sub: user._id.toString(),
      type: 'refresh',
      jti: crypto.randomUUID(),
    },
    jwtConfig.refreshSecret,
    {
      expiresIn: jwtConfig.refreshExpiresIn,
      algorithm: 'HS256',
    },
  );
}

export function verifyRefreshToken(token, jwtConfig) {
  assertSecret(jwtConfig?.refreshSecret, 'JWT refresh secret');
  const payload = jwt.verify(token, jwtConfig.refreshSecret, { algorithms: ['HS256'] });
  if (payload?.type !== 'refresh' || !payload?.sub) {
    throw new jwt.JsonWebTokenError('Invalid refresh token payload');
  }
  return payload;
}

export function getAccessCookieOptions(env) {
  return {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/',
    maxAge: parseDurationToMs(env.jwt.accessExpiresIn),
  };
}

export function getRefreshCookieOptions(env) {
  return {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: REFRESH_COOKIE_PATH,
    maxAge: parseDurationToMs(env.jwt.refreshExpiresIn),
  };
}

export function getClearAccessCookieOptions(env) {
  return {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/',
  };
}

export function getClearRefreshCookieOptions(env) {
  return {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: REFRESH_COOKIE_PATH,
  };
}
