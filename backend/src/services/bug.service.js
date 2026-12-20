import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../constants/activity.js';
import { BUG_STATUSES, BUG_TRANSITIONS } from '../constants/bug.js';
import { ROLES } from '../constants/roles.js';
import { ActivityLog, Bug, Project, User } from '../models/index.js';
import { runInTransaction } from '../utils/adminTransaction.js';
import { AppError } from '../utils/AppError.js';
import { buildPaginationMeta, buildSortOption, escapeRegex } from '../utils/queryBuilder.js';
import { BUG_SORT_FIELDS } from '../validators/bug.validator.js';
import { formatActivityDTO, recordActivity } from './activity.service.js';
import {
  ensureCanManageProject,
  ensureProjectAccess,
  ensureProjectNotArchived,
} from './project.service.js';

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
    };
  }
  return user.toString();
}

function formatProjectRef(project) {
  if (!project) {
    return null;
  }
  if (typeof project === 'object' && project._id) {
    return {
      id: project._id.toString(),
      name: project.name,
      status: project.status,
      manager: project.manager?.toString?.() ?? project.manager ?? null,
    };
  }
  return project.toString();
}

function formatBugDTO(bug, activities) {
  const dto = {
    id: bug._id.toString(),
    project: formatProjectRef(bug.project),
    title: bug.title,
    description: bug.description,
    reproductionSteps: bug.reproductionSteps,
    expectedResult: bug.expectedResult,
    actualResult: bug.actualResult,
    severity: bug.severity,
    status: bug.status,
    reportedBy: formatUserRef(bug.reportedBy),
    assignee: formatUserRef(bug.assignee),
    resolvedBy: formatUserRef(bug.resolvedBy),
    resolvedAt: bug.resolvedAt ?? null,
    createdAt: bug.createdAt,
    updatedAt: bug.updatedAt,
  };

  if (activities !== undefined) {
    dto.activities = activities;
  }

  return dto;
}

/**
 * Validates a bug status transition against the approved role-gated workflow.
 */
export function assertBugTransition(fromStatus, toStatus, userRole) {
  if (fromStatus === toStatus) {
    return;
  }

  const allowedRoles = BUG_TRANSITIONS[fromStatus]?.[toStatus];
  if (!allowedRoles) {
    throw new AppError(`Invalid bug status transition from "${fromStatus}" to "${toStatus}"`, {
      statusCode: 400,
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  if (!allowedRoles.includes(userRole)) {
    throw new AppError(
      `Your role is not permitted to move a bug from "${fromStatus}" to "${toStatus}"`,
      {
        statusCode: 403,
        code: 'TRANSITION_NOT_ALLOWED',
      },
    );
  }
}

async function validateBugAssignee(project, assigneeId) {
  if (!assigneeId) {
    return null;
  }

  const user = await User.findById(assigneeId).select('_id name isActive').lean();
  if (!user || !user.isActive) {
    throw new AppError('Assigned user does not exist or is inactive', {
      statusCode: 400,
      code: 'INVALID_ASSIGNEE',
    });
  }

  const targetId = assigneeId.toString();
  const isManager = project.manager.toString() === targetId;
  const isMember = project.members.some((m) => m.toString() === targetId);

  if (!isManager && !isMember) {
    throw new AppError('Bug assignee must be a member or manager of the project', {
      statusCode: 400,
      code: 'ASSIGNEE_NOT_PROJECT_MEMBER',
    });
  }

  return user;
}

async function loadBugWithProject(bugId) {
  const bug = await Bug.findById(bugId);
  if (!bug) {
    throw new AppError('Bug not found', {
      statusCode: 404,
      code: 'BUG_NOT_FOUND',
    });
  }

  const project = await Project.findById(bug.project);
  if (!project) {
    throw new AppError('Parent project not found', {
      statusCode: 404,
      code: 'PROJECT_NOT_FOUND',
    });
  }

  return { bug, project };
}

async function populateBugById(bugId, includeActivities = false) {
  const bug = await Bug.findById(bugId)
    .populate('project', 'name status manager')
    .populate('reportedBy', 'name email role')
    .populate('assignee', 'name email role')
    .populate('resolvedBy', 'name email role')
    .lean();

  if (!includeActivities) {
    return formatBugDTO(bug);
  }

  const entries = await ActivityLog.find({
    entityType: ACTIVITY_ENTITY_TYPES.BUG,
    entityId: bug._id,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('actor', 'name email role')
    .lean();

  return formatBugDTO(bug, entries.map(formatActivityDTO));
}

export async function listBugs(query, user) {
  const {
    page = 1,
    limit = 10,
    search,
    project,
    status,
    severity,
    assignee,
    reportedBy,
    sortBy,
    sortOrder,
  } = query;
  const filter = {};

  if (project) {
    const projectDoc = await Project.findById(project).lean();
    if (!projectDoc) {
      throw new AppError('Project not found', {
        statusCode: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    ensureProjectAccess(projectDoc, user);
    filter.project = projectDoc._id;
  } else if (user.role === ROLES.PROJECT_MANAGER) {
    const managedProjects = await Project.find({ manager: user._id }).select('_id').lean();
    filter.project = { $in: managedProjects.map((p) => p._id) };
  } else if (user.role === ROLES.DEVELOPER) {
    const joinedProjects = await Project.find({ members: user._id }).select('_id').lean();
    filter.project = { $in: joinedProjects.map((p) => p._id) };
  }

  if (search) {
    const safePattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: safePattern }, { description: safePattern }];
  }
  if (status) {
    filter.status = status;
  }
  if (severity) {
    filter.severity = severity;
  }
  if (assignee) {
    filter.assignee = assignee;
  }
  if (reportedBy) {
    filter.reportedBy = reportedBy;
  }

  const sort = buildSortOption(sortBy, sortOrder, BUG_SORT_FIELDS, 'createdAt');
  const skip = (page - 1) * limit;

  const [bugs, total] = await Promise.all([
    Bug.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('project', 'name status manager')
      .populate('reportedBy', 'name email role')
      .populate('assignee', 'name email role')
      .populate('resolvedBy', 'name email role')
      .lean(),
    Bug.countDocuments(filter),
  ]);

  return {
    bugs: bugs.map((b) => formatBugDTO(b)),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

export async function getBugById(bugId, user) {
  const { bug, project } = await loadBugWithProject(bugId);
  ensureProjectAccess(project, user);
  return populateBugById(bug._id, true);
}

export async function createBug(data, actor) {
  const project = await Project.findById(data.project);
  if (!project) {
    throw new AppError('Project not found', {
      statusCode: 404,
      code: 'PROJECT_NOT_FOUND',
    });
  }

  ensureProjectAccess(project, actor);
  ensureProjectNotArchived(project);

  let validAssignee = null;
  if (data.assignee) {
    if (actor.role === ROLES.DEVELOPER) {
      throw new AppError('Only Project Managers or Admins can assign bugs', {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
    validAssignee = await validateBugAssignee(project, data.assignee);
  }

  const bug = await Bug.create({
    project: project._id,
    title: data.title,
    description: data.description,
    reproductionSteps: data.reproductionSteps,
    expectedResult: data.expectedResult,
    actualResult: data.actualResult,
    severity: data.severity,
    status: BUG_STATUSES.OPEN,
    reportedBy: actor._id,
    assignee: validAssignee ? validAssignee._id : null,
    resolvedBy: null,
    resolvedAt: null,
  });

  await recordActivity({
    project: project._id,
    entityType: ACTIVITY_ENTITY_TYPES.BUG,
    entityId: bug._id,
    actor: actor._id,
    action: ACTIVITY_ACTIONS.CREATED,
    summary: `Reported bug "${bug.title}"`,
    changes: validAssignee
      ? [{ field: 'assignee', from: null, to: validAssignee._id.toString() }]
      : [],
  });

  return populateBugById(bug._id, true);
}

export async function updateBug(bugId, updates, actor) {
  if ('status' in updates) {
    throw new AppError('Use PATCH /api/v1/bugs/:id/status to change bug status', {
      statusCode: 400,
      code: 'STATUS_UPDATE_NOT_ALLOWED',
    });
  }
  if ('resolvedBy' in updates || 'resolvedAt' in updates) {
    throw new AppError('Resolution metadata is managed automatically by the server', {
      statusCode: 400,
      code: 'RESOLUTION_FIELD_NOT_ALLOWED',
    });
  }
  if ('reportedBy' in updates || 'project' in updates) {
    throw new AppError('Bug reporter and project cannot be modified', {
      statusCode: 400,
      code: 'IMMUTABLE_FIELD',
    });
  }

  const { bug, project } = await loadBugWithProject(bugId);
  ensureProjectAccess(project, actor);
  ensureProjectNotArchived(project);

  if (actor.role === ROLES.DEVELOPER) {
    const isReporter = bug.reportedBy.toString() === actor._id.toString();
    if (!isReporter) {
      throw new AppError('Developers may only edit bugs they reported', {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
    if (bug.status !== BUG_STATUSES.OPEN) {
      throw new AppError('Developers may only edit reported bugs while status is Open', {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
    if (updates.assignee !== undefined) {
      throw new AppError('Only Project Managers or Admins can assign or reassign bugs', {
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }
  } else {
    ensureCanManageProject(project, actor);
  }

  const changes = [];
  let action = ACTIVITY_ACTIONS.UPDATED;
  let summary = `Updated bug "${bug.title}"`;

  if (updates.assignee !== undefined) {
    const prevAssignee = bug.assignee ? bug.assignee.toString() : null;
    const nextAssignee = updates.assignee ? updates.assignee.toString() : null;

    if (prevAssignee !== nextAssignee) {
      const validAssignee = await validateBugAssignee(project, nextAssignee);
      bug.assignee = validAssignee ? validAssignee._id : null;
      changes.push({ field: 'assignee', from: prevAssignee, to: nextAssignee });
      action = ACTIVITY_ACTIONS.ASSIGNED;
      summary = validAssignee
        ? `Assigned bug "${bug.title}" to ${validAssignee.name}`
        : `Unassigned bug "${bug.title}"`;
    }
  }

  const editableFields = [
    'title',
    'description',
    'reproductionSteps',
    'expectedResult',
    'actualResult',
    'severity',
  ];

  for (const field of editableFields) {
    if (updates[field] !== undefined && updates[field] !== bug[field]) {
      changes.push({ field, from: bug[field], to: updates[field] });
      bug[field] = updates[field];
    }
  }

  await bug.save();

  if (changes.length > 0) {
    await recordActivity({
      project: project._id,
      entityType: ACTIVITY_ENTITY_TYPES.BUG,
      entityId: bug._id,
      actor: actor._id,
      action,
      summary,
      changes,
    });
  }

  return populateBugById(bug._id, true);
}

export async function updateBugStatus(bugId, { status }, actor) {
  let updatedBugId;

  await runInTransaction(async (session) => {
    const bug = await Bug.findById(bugId).session(session);
    if (!bug) {
      throw new AppError('Bug not found', {
        statusCode: 404,
        code: 'BUG_NOT_FOUND',
      });
    }

    const project = await Project.findById(bug.project).session(session);
    if (!project) {
      throw new AppError('Parent project not found', {
        statusCode: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }

    ensureProjectAccess(project, actor);
    ensureProjectNotArchived(project);

    if (actor.role === ROLES.DEVELOPER) {
      const assigneeId = bug.assignee ? bug.assignee.toString() : null;
      if (assigneeId !== actor._id.toString()) {
        throw new AppError('Developers may only update the status of bugs assigned to them', {
          statusCode: 403,
          code: 'FORBIDDEN',
        });
      }
    } else {
      ensureCanManageProject(project, actor);
    }

    const previousStatus = bug.status;
    assertBugTransition(previousStatus, status, actor.role);

    if (status !== previousStatus) {
      bug.status = status;
      if (status === BUG_STATUSES.RESOLVED) {
        bug.resolvedBy = actor._id;
        bug.resolvedAt = new Date();
      } else if (status === BUG_STATUSES.OPEN) {
        bug.resolvedBy = null;
        bug.resolvedAt = null;
      }

      await bug.save({ session });

      await recordActivity(
        {
          project: project._id,
          entityType: ACTIVITY_ENTITY_TYPES.BUG,
          entityId: bug._id,
          actor: actor._id,
          action: ACTIVITY_ACTIONS.STATUS_CHANGED,
          summary: `Moved bug "${bug.title}" from ${previousStatus} to ${status}`,
          changes: [{ field: 'status', from: previousStatus, to: status }],
        },
        session,
      );
    }

    updatedBugId = bug._id;
  });

  return populateBugById(updatedBugId, true);
}

export async function deleteBug(bugId, actor) {
  await runInTransaction(async (session) => {
    const bug = await Bug.findById(bugId).session(session);
    if (!bug) {
      throw new AppError('Bug not found', {
        statusCode: 404,
        code: 'BUG_NOT_FOUND',
      });
    }

    const project = await Project.findById(bug.project).session(session);
    if (!project) {
      throw new AppError('Parent project not found', {
        statusCode: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }

    ensureCanManageProject(project, actor);
    ensureProjectNotArchived(project);

    await recordActivity(
      {
        project: project._id,
        entityType: ACTIVITY_ENTITY_TYPES.BUG,
        entityId: bug._id,
        actor: actor._id,
        action: ACTIVITY_ACTIONS.DELETED,
        summary: `Deleted bug "${bug.title}"`,
      },
      session,
    );

    await Bug.deleteOne({ _id: bug._id }, { session });
  });
}
