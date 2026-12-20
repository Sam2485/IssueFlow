import { RefreshToken, User } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import {
  comparePassword,
  hashToken,
  parseDurationToMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/token.js';

const DUMMY_PASSWORD_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8uJ6hQ9G2i1K0N6e9o7y2X3v4b5n6m';

/**
 * Explicit DTO allowlist ensures no sensitive or internal fields leave the service.
 */
export function formatUserDTO(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    jobTitle: user.jobTitle,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function issueSessionTokens(user, env) {
  const accessToken = signAccessToken(user, env.jwt);
  const refreshToken = signRefreshToken(user, env.jwt);
  const refreshTokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + parseDurationToMs(env.jwt.refreshExpiresIn));

  await RefreshToken.create({
    user: user._id,
    tokenHash: refreshTokenHash,
    expiresAt,
  });

  return { accessToken, refreshToken, refreshTokenHash };
}

export async function revokeAllUserSessions(userId, session = null) {
  const options = session ? { session } : {};
  await RefreshToken.updateMany(
    { user: userId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    options,
  );
}

export async function login({ email, password }, env) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  // Verify credentials before checking isActive to avoid leaking account status.
  // Run a dummy bcrypt comparison on unknown email to minimize timing differences.
  if (!user) {
    await comparePassword(password, DUMMY_PASSWORD_HASH);
    throw new AppError('Invalid email or password', {
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }

  const isPasswordValid = await comparePassword(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError('Invalid email or password', {
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }

  if (!user.isActive) {
    throw new AppError('Account is deactivated. Please contact an administrator.', {
      statusCode: 403,
      code: 'ACCOUNT_INACTIVE',
    });
  }

  user.lastLoginAt = new Date();
  await user.save();

  const { accessToken, refreshToken } = await issueSessionTokens(user, env);

  return {
    user: formatUserDTO(user),
    accessToken,
    refreshToken,
  };
}

export async function refreshSession(rawRefreshToken, env) {
  if (!rawRefreshToken) {
    throw new AppError('Refresh token is required', {
      statusCode: 401,
      code: 'REFRESH_TOKEN_MISSING',
    });
  }

  let payload;
  try {
    payload = verifyRefreshToken(rawRefreshToken, env.jwt);
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      throw new AppError('Refresh token has expired', {
        statusCode: 401,
        code: 'REFRESH_TOKEN_EXPIRED',
      });
    }
    throw new AppError('Invalid refresh token', {
      statusCode: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await RefreshToken.findOne({ tokenHash });

  if (!existing) {
    throw new AppError('Invalid refresh token', {
      statusCode: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  }

  // Reuse detection: if an already-revoked or rotated token is presented,
  // revoke every active refresh session belonging to this user.
  if (existing.revokedAt !== null || existing.replacedByTokenHash !== null) {
    await revokeAllUserSessions(existing.user);
    throw new AppError('Refresh token reuse detected. All active sessions have been revoked.', {
      statusCode: 401,
      code: 'REFRESH_TOKEN_REUSED',
    });
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    existing.revokedAt = new Date();
    await existing.save();
    throw new AppError('Refresh token has expired', {
      statusCode: 401,
      code: 'REFRESH_TOKEN_EXPIRED',
    });
  }

  const user = await User.findById(payload.sub);
  if (!user || user._id.toString() !== existing.user.toString()) {
    await RefreshToken.updateOne({ _id: existing._id }, { $set: { revokedAt: new Date() } });
    throw new AppError('Invalid refresh token', {
      statusCode: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  }

  if (!user.isActive) {
    await revokeAllUserSessions(user._id);
    throw new AppError('Account is deactivated. Please contact an administrator.', {
      statusCode: 403,
      code: 'ACCOUNT_INACTIVE',
    });
  }

  // Atomically revoke the old token FIRST so concurrent replays cannot both succeed
  // or write unused replacement RefreshToken documents.
  const rotated = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, revokedAt: null },
    {
      $set: {
        revokedAt: new Date(),
      },
    },
    { returnDocument: 'after' },
  );

  if (!rotated) {
    await revokeAllUserSessions(existing.user);
    throw new AppError('Refresh token reuse detected. All active sessions have been revoked.', {
      statusCode: 401,
      code: 'REFRESH_TOKEN_REUSED',
    });
  }

  const {
    accessToken,
    refreshToken: newRefreshToken,
    refreshTokenHash: newHash,
  } = await issueSessionTokens(user, env);

  await RefreshToken.updateOne({ _id: existing._id }, { $set: { replacedByTokenHash: newHash } });

  return {
    user: formatUserDTO(user),
    accessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logout(rawRefreshToken) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export function getCurrentUser(user) {
  return formatUserDTO(user);
}
