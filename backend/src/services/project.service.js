import mongoose from 'mongoose';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../constants/activity.js';
import { BUG_STATUSES } from '../constants/bug.js';
import { PROJECT_STATUSES } from '../constants/project.js';
import { ROLES } from '../constants/roles.js';
import { TASK_STATUSES } from '../constants/task.js';
import { Bug, Project, Task, User } from '../models/index.js';
import { runInTransaction } from '../utils/adminTransaction.js';
import { AppError } from '../utils/AppError.js';
import { buildPaginationMeta, buildSortOption, escapeRegex } from '../utils/queryBuilder.js';
import { PROJECT_SORT_FIELDS } from '../validators/project.validator.js';
import { listProjectActivity, recordActivity } from './activity.service.js';

function formatUserRef(user) {
  if (!user) {
    return null;
  }
  if (typeof user === 'object' && user._id) {
    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      jobTitle: user.jobTitle ?? '',
    };
  }
  return user.toString();
}

function formatProjectDTO(project, stats = { totalTasks: 0, completedTasks: 0, openBugs: 0 }) {
  const totalTasks = stats.totalTasks ?? 0;
  const completedTasks = stats.completedTasks ?? 0;
  const openBugs = stats.openBugs ?? 0;
  const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    id: project._id.toString(),
    name: project.name,
    description: project.description ?? '',
    manager: formatUserRef(project.manager),
    members: Array.isArray(project.members) ? project.members.map(formatUserRef) : [],
    memberCount: Array.isArray(project.members) ? project.members.length : 0,
    startDate: project.startDate,
    deadline: project.deadline,
    status: project.status,
    createdBy: formatUserRef(project.createdBy),
    stats: {
      totalTasks,
      completedTasks,
      openBugs,
      progressPercent,
    },
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function extractId(ref) {
  if (!ref) {
    return null;
  }
  return typeof ref === 'object' && ref._id ? ref._id.toString() : ref.toString();
}

/**
 * Shared resource-level read-access guard (reused by Tasks, Bugs, and Activity).
 */
export function ensureProjectAccess(project, user) {
  if (user.role === ROLES.ADMIN) {
    return;
  }

  const userId = user._id.toString();
  const managerId = extractId(project.manager);

  if (user.role === ROLES.PROJECT_MANAGER) {
    if (managerId === userId) {
      return;
    }
    throw new AppError('You do not have access to this project', {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }

  const isMember =
    Array.isArray(project.members) && project.members.some((m) => extractId(m) === userId);
  if (isMember || managerId === userId) {
    return;
  }

  throw new AppError('You do not have access to this project', {
    statusCode: 403,
    code: 'FORBIDDEN',
  });
}

/**
 * Shared management guard: Admin for all projects; PM only for assigned/managed projects.
 */
export function ensureCanManageProject(project, user) {
  if (user.role === ROLES.ADMIN) {
    return;
  }

  const userId = user._id.toString();
  const managerId = extractId(project.manager);

  if (user.role === ROLES.PROJECT_MANAGER && managerId === userId) {
    return;
  }

  throw new AppError('Only the assigned Project Manager or an Admin can manage this project', {
    statusCode: 403,
    code: 'FORBIDDEN',
  });
}

export function ensureProjectNotArchived(project) {
  if (project.status === PROJECT_STATUSES.ARCHIVED) {
    throw new AppError('Archived projects are read-only. Unarchive the project to make changes.', {
      statusCode: 409,
      code: 'PROJECT_ARCHIVED',
    });
  }
}

async function computeProjectStatsMap(projectIds) {
  const statsMap = new Map();
  if (projectIds.length === 0) {
    return statsMap;
  }

  const objectIds = projectIds.map((id) => new mongoose.Types.ObjectId(id));

  const [taskCounts, bugCounts] = await Promise.all([
    Task.aggregate([
      { $match: { project: { $in: objectIds } } },
      {
        $group: {
          _id: '$project',
          totalTasks: { $sum: 1 },
          completedTasks: {
            $sum: { $cond: [{ $eq: ['$status', TASK_STATUSES.COMPLETED] }, 1, 0] },
          },
        },
      },
    ]),
    Bug.aggregate([
      {
        $match: {
          project: { $in: objectIds },
          status: { $ne: BUG_STATUSES.CLOSED },
        },
      },
      {
        $group: {
          _id: '$project',
          openBugs: { $sum: 1 },
        },
      },
    ]),
  ]);

  for (const row of taskCounts) {
    const key = row._id.toString();
    statsMap.set(key, {
      totalTasks: row.totalTasks,
      completedTasks: row.completedTasks,
      openBugs: 0,
    });
  }

  for (const row of bugCounts) {
    const key = row._id.toString();
    const existing = statsMap.get(key) ?? { totalTasks: 0, completedTasks: 0, openBugs: 0 };
    existing.openBugs = row.openBugs;
    statsMap.set(key, existing);
  }

  return statsMap;
}

async function validateManagerUser(managerId) {
  const manager = await User.findById(managerId).lean();
  if (!manager || !manager.isActive) {
    throw new AppError('Assigned project manager must be an active user', {
      statusCode: 400,
      code: 'INVALID_MANAGER',
    });
  }
  if (manager.role !== ROLES.PROJECT_MANAGER && manager.role !== ROLES.ADMIN) {
    throw new AppError('Assigned project manager must have the Project Manager or Admin role', {
      statusCode: 400,
      code: 'INVALID_MANAGER_ROLE',
    });
  }
  return manager;
}

async function validateActiveUsers(userIds) {
  const uniqueIds = [...new Set(userIds.map((id) => id.toString()))];
  if (uniqueIds.length === 0) {
    return [];
  }

  const foundUsers = await User.find({ _id: { $in: uniqueIds }, isActive: true })
    .select('_id name')
    .lean();

  if (foundUsers.length !== uniqueIds.length) {
    throw new AppError('One or more selected members do not exist or are inactive', {
      statusCode: 400,
      code: 'INVALID_MEMBERS',
    });
  }

  return uniqueIds;
}

async function loadProjectOrThrow(projectId, { populate = false } = {}) {
  let query = Project.findById(projectId);
  if (populate) {
    query = query
      .populate('manager', 'name email role jobTitle')
      .populate('members', 'name email role jobTitle')
      .populate('createdBy', 'name email role jobTitle');
  }
  const project = await query;
  if (!project) {
    throw new AppError('Project not found', {
      statusCode: 404,
      code: 'PROJECT_NOT_FOUND',
    });
  }
  return project;
}

export async function listProjects(query, user) {
  const { page = 1, limit = 10, search, status, manager, sortBy, sortOrder } = query;
  const filter = {};

  if (user.role === ROLES.PROJECT_MANAGER) {
    filter.manager = user._id;
  } else if (user.role === ROLES.DEVELOPER) {
    filter.members = user._id;
  }

  if (search) {
    const safePattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: safePattern }, { description: safePattern }];
  }

  if (status) {
    filter.status = status;
  }

  if (manager && user.role === ROLES.ADMIN) {
    filter.manager = manager;
  }

  const sort = buildSortOption(sortBy, sortOrder, PROJECT_SORT_FIELDS, 'createdAt');
  const skip = (page - 1) * limit;

  const [projects, total] = await Promise.all([
    Project.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('manager', 'name email role jobTitle')
      .populate('createdBy', 'name email role jobTitle')
      .lean(),
    Project.countDocuments(filter),
  ]);

  const statsMap = await computeProjectStatsMap(projects.map((p) => p._id.toString()));
  const items = projects.map((p) => formatProjectDTO(p, statsMap.get(p._id.toString())));

  return {
    projects: items,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

export async function getProjectById(projectId, user) {
  const project = await loadProjectOrThrow(projectId, { populate: true });
  ensureProjectAccess(project, user);

  const statsMap = await computeProjectStatsMap([project._id.toString()]);
  return formatProjectDTO(project, statsMap.get(project._id.toString()));
}

export async function createProject(data, actor) {
  let managerId = actor._id;

  if (data.manager) {
    if (actor.role === ROLES.PROJECT_MANAGER && data.manager !== actor._id.toString()) {
      throw new AppError('Project Managers cannot assign a different manager on creation', {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
    const validManager = await validateManagerUser(data.manager);
    managerId = validManager._id;
  }

  const memberIds = await validateActiveUsers(data.members ?? []);

  const project = await Project.create({
    name: data.name,
    description: data.description,
    manager: managerId,
    members: memberIds,
    startDate: data.startDate,
    deadline: data.deadline,
    status: data.status,
    createdBy: actor._id,
  });

  await recordActivity({
    project: project._id,
    entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
    entityId: project._id,
    actor: actor._id,
    action: ACTIVITY_ACTIONS.CREATED,
    summary: `Created project "${project.name}"`,
  });

  return getProjectById(project._id, actor);
}

export async function updateProject(projectId, updates, actor) {
  const project = await loadProjectOrThrow(projectId);
  ensureCanManageProject(project, actor);
  ensureProjectNotArchived(project);

  const changes = [];

  if (updates.manager !== undefined) {
    if (actor.role !== ROLES.ADMIN) {
      throw new AppError('Only an Admin can reassign a project manager', {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
    const currentManagerId = extractId(project.manager);
    if (updates.manager !== currentManagerId) {
      const validManager = await validateManagerUser(updates.manager);
      changes.push({ field: 'manager', from: currentManagerId, to: validManager._id.toString() });
      project.manager = validManager._id;
    }
  }

  const nextStartDate = updates.startDate ?? project.startDate;
  const nextDeadline = updates.deadline ?? project.deadline;
  if (nextDeadline.getTime() < nextStartDate.getTime()) {
    throw new AppError('Deadline must be on or after the start date', {
      statusCode: 400,
      code: 'INVALID_DATE_RANGE',
    });
  }

  const simpleFields = ['name', 'description', 'status'];
  for (const field of simpleFields) {
    if (updates[field] !== undefined && updates[field] !== project[field]) {
      changes.push({ field, from: project[field], to: updates[field] });
      project[field] = updates[field];
    }
  }

  if (
    updates.startDate !== undefined &&
    updates.startDate.getTime() !== project.startDate.getTime()
  ) {
    changes.push({ field: 'startDate', from: project.startDate, to: updates.startDate });
    project.startDate = updates.startDate;
  }

  if (updates.deadline !== undefined && updates.deadline.getTime() !== project.deadline.getTime()) {
    changes.push({ field: 'deadline', from: project.deadline, to: updates.deadline });
    project.deadline = updates.deadline;
  }

  await project.save();

  if (changes.length > 0) {
    await recordActivity({
      project: project._id,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: project._id,
      actor: actor._id,
      action: ACTIVITY_ACTIONS.UPDATED,
      summary: `Updated project "${project.name}"`,
      changes,
    });
  }

  return getProjectById(project._id, actor);
}

export async function setProjectArchived(projectId, archived, actor) {
  const project = await loadProjectOrThrow(projectId);
  ensureCanManageProject(project, actor);

  if (archived) {
    if (project.status === PROJECT_STATUSES.ARCHIVED) {
      return getProjectById(project._id, actor);
    }
    const previousStatus = project.status;
    project.status = PROJECT_STATUSES.ARCHIVED;
    await project.save();

    await recordActivity({
      project: project._id,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: project._id,
      actor: actor._id,
      action: ACTIVITY_ACTIONS.ARCHIVED,
      summary: `Archived project "${project.name}"`,
      changes: [{ field: 'status', from: previousStatus, to: PROJECT_STATUSES.ARCHIVED }],
    });
  } else {
    if (project.status !== PROJECT_STATUSES.ARCHIVED) {
      return getProjectById(project._id, actor);
    }
    project.status = PROJECT_STATUSES.ACTIVE;
    await project.save();

    await recordActivity({
      project: project._id,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: project._id,
      actor: actor._id,
      action: ACTIVITY_ACTIONS.UNARCHIVED,
      summary: `Unarchived project "${project.name}"`,
      changes: [{ field: 'status', from: PROJECT_STATUSES.ARCHIVED, to: PROJECT_STATUSES.ACTIVE }],
    });
  }

  return getProjectById(project._id, actor);
}

/**
 * Permanently deletes a project and its operational tasks/bugs inside a single
 * MongoDB multi-document ACID transaction.
 * Historical ActivityLog entries are intentionally preserved permanently, and
 * exactly one final DELETED ActivityLog entry is committed atomically.
 */
export async function deleteProject(projectId, actor) {
  if (!actor || actor.role !== ROLES.ADMIN) {
    throw new AppError('Only administrators can permanently delete projects', {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }

  await runInTransaction(async (session) => {
    const project = await Project.findById(projectId).session(session);
    if (!project) {
      throw new AppError('Project not found', {
        statusCode: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }

    await Task.deleteMany({ project: project._id }, { session });
    await Bug.deleteMany({ project: project._id }, { session });

    await recordActivity(
      {
        project: project._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: project._id,
        actor: actor._id,
        action: ACTIVITY_ACTIONS.DELETED,
        summary: `Permanently deleted project "${project.name}"`,
      },
      session,
    );

    await Project.deleteOne({ _id: project._id }, { session });
  });
}

export async function addMembers(projectId, userIds, actor) {
  const project = await loadProjectOrThrow(projectId);
  ensureCanManageProject(project, actor);
  ensureProjectNotArchived(project);

  const validUserIds = await validateActiveUsers(userIds);
  const existingSet = new Set(project.members.map((m) => m.toString()));
  const newIds = validUserIds.filter((id) => !existingSet.has(id));

  if (newIds.length > 0) {
    project.members = [...project.members, ...newIds];
    await project.save();

    const addedUsers = await User.find({ _id: { $in: newIds } })
      .select('name')
      .lean();
    const names = addedUsers.map((u) => u.name).join(', ');

    await recordActivity({
      project: project._id,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
      entityId: project._id,
      actor: actor._id,
      action: ACTIVITY_ACTIONS.MEMBER_ADDED,
      summary: `Added member(s) to "${project.name}": ${names}`,
      changes: [{ field: 'members', from: null, to: newIds }],
    });
  }

  return getProjectById(project._id, actor);
}

export async function removeMember(projectId, userId, actor) {
  let updatedProjectId;

  await runInTransaction(async (session) => {
    const project = await Project.findById(projectId).session(session);
    if (!project) {
      throw new AppError('Project not found', {
        statusCode: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }

    ensureCanManageProject(project, actor);
    ensureProjectNotArchived(project);

    const isMember = project.members.some((m) => m.toString() === userId);
    if (!isMember) {
      throw new AppError('User is not a member of this project', {
        statusCode: 404,
        code: 'MEMBER_NOT_FOUND',
      });
    }

    const [openTasks, openBugs] = await Promise.all([
      Task.countDocuments({
        project: project._id,
        assignee: userId,
        status: { $ne: TASK_STATUSES.COMPLETED },
      }).session(session),
      Bug.countDocuments({
        project: project._id,
        assignee: userId,
        status: { $ne: BUG_STATUSES.CLOSED },
      }).session(session),
    ]);

    if (openTasks > 0 || openBugs > 0) {
      throw new AppError(
        'Cannot remove member while they have active assigned tasks or bugs. Reassign them first.',
        {
          statusCode: 409,
          code: 'MEMBER_HAS_ACTIVE_WORK',
          details: { openTasks, openBugs },
        },
      );
    }

    const removedUser = await User.findById(userId).select('name').session(session).lean();
    project.members = project.members.filter((m) => m.toString() !== userId);
    await project.save({ session });

    await recordActivity(
      {
        project: project._id,
        entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
        entityId: project._id,
        actor: actor._id,
        action: ACTIVITY_ACTIONS.MEMBER_REMOVED,
        summary: `Removed ${removedUser?.name ?? 'member'} from "${project.name}"`,
        changes: [{ field: 'members', from: userId, to: null }],
      },
      session,
    );

    updatedProjectId = project._id;
  });

  return getProjectById(updatedProjectId, actor);
}

export async function getProjectActivity(projectId, query, user) {
  const project = await loadProjectOrThrow(projectId);
  ensureProjectAccess(project, user);
  return listProjectActivity(project._id, query);
}
