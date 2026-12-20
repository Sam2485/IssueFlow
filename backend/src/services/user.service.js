import { ROLES } from '../constants/roles.js';
import { User } from '../models/index.js';
import { withAdminGuardTransaction } from '../utils/adminTransaction.js';
import { AppError } from '../utils/AppError.js';
import { buildPaginationMeta, buildSortOption, escapeRegex } from '../utils/queryBuilder.js';
import { hashPassword } from '../utils/token.js';
import { USER_SORT_FIELDS } from '../validators/user.validator.js';
import { formatUserDTO, revokeAllUserSessions } from './auth.service.js';

/**
 * Minimal user projection for Project Managers selecting project members.
 */
export function formatSelectableUserDTO(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    jobTitle: user.jobTitle,
  };
}

export async function listUsers(query, requestingUser) {
  const isAdmin = requestingUser.role === ROLES.ADMIN;
  const { page = 1, limit = 10, search, role, isActive, sortBy, sortOrder } = query;

  const filter = {};

  if (search) {
    const safePattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: safePattern }, { email: safePattern }];
  }

  if (role) {
    filter.role = role;
  }

  if (isAdmin) {
    if (isActive === 'true') {
      filter.isActive = true;
    } else if (isActive === 'false') {
      filter.isActive = false;
    }
  } else {
    // Non-admin callers (Project Managers) may only browse active users for member selection.
    filter.isActive = true;
  }

  const sort = buildSortOption(sortBy, sortOrder, USER_SORT_FIELDS, 'createdAt');
  const skip = (page - 1) * limit;

  const projection = isAdmin ? undefined : 'name email role jobTitle';

  const [users, total] = await Promise.all([
    User.find(filter, projection).sort(sort).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  const items = isAdmin ? users.map(formatUserDTO) : users.map(formatSelectableUserDTO);
  const meta = buildPaginationMeta({ page, limit, total });

  return { users: items, meta };
}

export async function getUserById(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw new AppError('User not found', {
      statusCode: 404,
      code: 'USER_NOT_FOUND',
    });
  }

  return formatUserDTO(user);
}

export async function createUser({ name, email, password, role, jobTitle }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail }).lean();

  if (existing) {
    throw new AppError('A user with this email already exists', {
      statusCode: 409,
      code: 'EMAIL_EXISTS',
    });
  }

  const passwordHash = await hashPassword(password);

  const user = await User.create({
    name,
    email: normalizedEmail,
    passwordHash,
    role,
    jobTitle,
    isActive: true,
  });

  return formatUserDTO(user);
}

function applyAllowedUpdates(user, updates) {
  if (updates.name !== undefined) {
    user.name = updates.name;
  }
  if (updates.jobTitle !== undefined) {
    user.jobTitle = updates.jobTitle;
  }
  if (updates.role !== undefined) {
    user.role = updates.role;
  }
  if (updates.isActive !== undefined) {
    user.isActive = updates.isActive;
  }
}

export async function updateUser(userId, updates, transactionOptions) {
  const mightAffectActiveAdmin =
    (updates.role !== undefined && updates.role !== ROLES.ADMIN) || updates.isActive === false;

  if (!mightAffectActiveAdmin) {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError('User not found', {
        statusCode: 404,
        code: 'USER_NOT_FOUND',
      });
    }

    const previousRole = user.role;
    applyAllowedUpdates(user, updates);
    await user.save();

    if (updates.role !== undefined && updates.role !== previousRole) {
      await revokeAllUserSessions(user._id);
    }

    return formatUserDTO(user);
  }

  // Operations that could deactivate or demote an active Admin execute inside a
  // multi-document ACID transaction serialized on the shared `last-admin-guard` sentinel.
  const updatedUser = await withAdminGuardTransaction(async (session) => {
    const user = await User.findById(userId).session(session);
    if (!user) {
      throw new AppError('User not found', {
        statusCode: 404,
        code: 'USER_NOT_FOUND',
      });
    }

    const previousRole = user.role;
    const wasActive = user.isActive;

    const isDemotingAdmin =
      updates.role !== undefined && previousRole === ROLES.ADMIN && updates.role !== ROLES.ADMIN;
    const isDeactivatingAdmin =
      updates.isActive === false && previousRole === ROLES.ADMIN && wasActive;

    if (isDemotingAdmin || isDeactivatingAdmin) {
      const activeAdminCount = await User.countDocuments({
        role: ROLES.ADMIN,
        isActive: true,
      }).session(session);

      if (activeAdminCount <= 1) {
        throw new AppError('Cannot demote or deactivate the last active administrator', {
          statusCode: 409,
          code: 'LAST_ADMIN_PROTECTED',
        });
      }
    }

    applyAllowedUpdates(user, updates);
    await user.save({ session });

    const roleChanged = updates.role !== undefined && updates.role !== previousRole;
    const deactivated = wasActive && user.isActive === false;

    if (roleChanged || deactivated) {
      await revokeAllUserSessions(user._id, session);
    }

    return user;
  }, transactionOptions);

  return formatUserDTO(updatedUser);
}
