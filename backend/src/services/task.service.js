import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES } from '../constants/activity.js';
import { ROLES } from '../constants/roles.js';
import { TASK_STATUSES, TASK_TRANSITIONS } from '../constants/task.js';
import { ActivityLog, Project, Task, User } from '../models/index.js';
import { runInTransaction } from '../utils/adminTransaction.js';
import { AppError } from '../utils/AppError.js';
import { buildPaginationMeta, buildSortOption, escapeRegex } from '../utils/queryBuilder.js';
import { TASK_SORT_FIELDS } from '../validators/task.validator.js';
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

function formatTaskDTO(task, activities) {
  const isOverdue =
    Boolean(task.deadline) &&
    new Date(task.deadline).getTime() < Date.now() &&
    task.status !== TASK_STATUSES.COMPLETED;

  const dto = {
    id: task._id.toString(),
    project: formatProjectRef(task.project),
    title: task.title,
    description: task.description ?? '',
    status: task.status,
    priority: task.priority,
    assignee: formatUserRef(task.assignee),
    createdBy: formatUserRef(task.createdBy),
    deadline: task.deadline ?? null,
    completedAt: task.completedAt ?? null,
    position: task.position ?? 0,
    isOverdue,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };

  if (activities !== undefined) {
    dto.activities = activities;
  }

  return dto;
}

/**
 * Validates a task status transition against the approved role-gated workflow.
 */
export function assertTaskTransition(fromStatus, toStatus, userRole) {
  if (fromStatus === toStatus) {
    return;
  }

  const allowedRoles = TASK_TRANSITIONS[fromStatus]?.[toStatus];
  if (!allowedRoles) {
    throw new AppError(`Invalid task status transition from "${fromStatus}" to "${toStatus}"`, {
      statusCode: 400,
      code: 'INVALID_STATUS_TRANSITION',
    });
  }

  if (!allowedRoles.includes(userRole)) {
    throw new AppError(
      `Your role is not permitted to move a task from "${fromStatus}" to "${toStatus}"`,
      {
        statusCode: 403,
        code: 'TRANSITION_NOT_ALLOWED',
      },
    );
  }
}

async function validateTaskAssignee(project, assigneeId) {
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
    throw new AppError('Task assignee must be a member or manager of the project', {
      statusCode: 400,
      code: 'ASSIGNEE_NOT_PROJECT_MEMBER',
    });
  }

  return user;
}

async function loadTaskWithProject(taskId) {
  const task = await Task.findById(taskId);
  if (!task) {
    throw new AppError('Task not found', {
      statusCode: 404,
      code: 'TASK_NOT_FOUND',
    });
  }

  const project = await Project.findById(task.project);
  if (!project) {
    throw new AppError('Parent project not found', {
      statusCode: 404,
      code: 'PROJECT_NOT_FOUND',
    });
  }

  return { task, project };
}

async function populateTaskById(taskId, includeActivities = false) {
  const task = await Task.findById(taskId)
    .populate('project', 'name status manager')
    .populate('assignee', 'name email role')
    .populate('createdBy', 'name email role')
    .lean();

  if (!includeActivities) {
    return formatTaskDTO(task);
  }

  const entries = await ActivityLog.find({
    entityType: ACTIVITY_ENTITY_TYPES.TASK,
    entityId: task._id,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('actor', 'name email role')
    .lean();

  return formatTaskDTO(task, entries.map(formatActivityDTO));
}

export async function listTasks(query, user) {
  const {
    page = 1,
    limit = 10,
    search,
    project,
    status,
    priority,
    assignee,
    overdue,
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
  if (priority) {
    filter.priority = priority;
  }
  if (assignee) {
    filter.assignee = assignee;
  }
  if (overdue === 'true') {
    filter.deadline = { $lt: new Date(), $ne: null };
    filter.status =
      status && status !== TASK_STATUSES.COMPLETED ? status : { $ne: TASK_STATUSES.COMPLETED };
    if (status === TASK_STATUSES.COMPLETED) {
      filter._id = { $in: [] };
    }
  } else if (overdue === 'false') {
    filter.$and = [
      ...(filter.$and ?? []),
      {
        $or: [
          { deadline: null },
          { deadline: { $gte: new Date() } },
          { status: TASK_STATUSES.COMPLETED },
        ],
      },
    ];
  }

  const sort =
    sortBy === 'position'
      ? { position: sortOrder === 'desc' ? -1 : 1, createdAt: 1 }
      : buildSortOption(sortBy, sortOrder, TASK_SORT_FIELDS, 'createdAt');
  const skip = (page - 1) * limit;

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('project', 'name status manager')
      .populate('assignee', 'name email role')
      .populate('createdBy', 'name email role')
      .lean(),
    Task.countDocuments(filter),
  ]);

  return {
    tasks: tasks.map((t) => formatTaskDTO(t)),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

export async function getTaskById(taskId, user) {
  const { task, project } = await loadTaskWithProject(taskId);
  ensureProjectAccess(project, user);
  return populateTaskById(task._id, true);
}

export async function createTask(data, actor) {
  const project = await Project.findById(data.project);
  if (!project) {
    throw new AppError('Project not found', {
      statusCode: 404,
      code: 'PROJECT_NOT_FOUND',
    });
  }

  ensureCanManageProject(project, actor);
  ensureProjectNotArchived(project);

  const validAssignee = await validateTaskAssignee(project, data.assignee);

  const lastTodo = await Task.findOne({ project: project._id, status: TASK_STATUSES.TODO })
    .sort({ position: -1 })
    .select('position')
    .lean();
  const nextPosition = lastTodo ? lastTodo.position + 1 : 0;

  const task = await Task.create({
    project: project._id,
    title: data.title,
    description: data.description,
    status: TASK_STATUSES.TODO,
    priority: data.priority,
    assignee: validAssignee ? validAssignee._id : null,
    createdBy: actor._id,
    deadline: data.deadline ?? null,
    completedAt: null,
    position: nextPosition,
  });

  await recordActivity({
    project: project._id,
    entityType: ACTIVITY_ENTITY_TYPES.TASK,
    entityId: task._id,
    actor: actor._id,
    action: ACTIVITY_ACTIONS.CREATED,
    summary: `Created task "${task.title}"`,
    changes: validAssignee
      ? [{ field: 'assignee', from: null, to: validAssignee._id.toString() }]
      : [],
  });

  return populateTaskById(task._id, true);
}

export async function updateTask(taskId, updates, actor) {
  if ('status' in updates) {
    throw new AppError('Use PATCH /api/v1/tasks/:id/status to change task status', {
      statusCode: 400,
      code: 'STATUS_UPDATE_NOT_ALLOWED',
    });
  }

  if ('completedAt' in updates) {
    throw new AppError('completedAt is managed automatically by the server', {
      statusCode: 400,
      code: 'COMPLETED_AT_NOT_ALLOWED',
    });
  }

  const { task, project } = await loadTaskWithProject(taskId);
  ensureCanManageProject(project, actor);
  ensureProjectNotArchived(project);

  const changes = [];
  let action = ACTIVITY_ACTIONS.UPDATED;
  let summary = `Updated task "${task.title}"`;

  if (updates.assignee !== undefined) {
    const prevAssignee = task.assignee ? task.assignee.toString() : null;
    const nextAssignee = updates.assignee ? updates.assignee.toString() : null;

    if (prevAssignee !== nextAssignee) {
      const validAssignee = await validateTaskAssignee(project, nextAssignee);
      task.assignee = validAssignee ? validAssignee._id : null;
      changes.push({ field: 'assignee', from: prevAssignee, to: nextAssignee });
      if (action === ACTIVITY_ACTIONS.UPDATED) {
        action = ACTIVITY_ACTIONS.ASSIGNED;
        summary = validAssignee
          ? `Assigned task "${task.title}" to ${validAssignee.name}`
          : `Unassigned task "${task.title}"`;
      }
    }
  }

  for (const field of ['title', 'description', 'priority', 'position']) {
    if (updates[field] !== undefined && updates[field] !== task[field]) {
      changes.push({ field, from: task[field], to: updates[field] });
      task[field] = updates[field];
    }
  }

  if (updates.deadline !== undefined) {
    const prevMs = task.deadline ? task.deadline.getTime() : null;
    const nextMs = updates.deadline ? updates.deadline.getTime() : null;
    if (prevMs !== nextMs) {
      changes.push({ field: 'deadline', from: task.deadline, to: updates.deadline });
      task.deadline = updates.deadline;
    }
  }

  await task.save();

  if (changes.length > 0) {
    await recordActivity({
      project: project._id,
      entityType: ACTIVITY_ENTITY_TYPES.TASK,
      entityId: task._id,
      actor: actor._id,
      action,
      summary,
      changes,
    });
  }

  return populateTaskById(task._id, true);
}

export async function updateTaskStatus(taskId, { status, position }, actor) {
  let updatedTaskId;

  await runInTransaction(async (session) => {
    const task = await Task.findById(taskId).session(session);
    if (!task) {
      throw new AppError('Task not found', {
        statusCode: 404,
        code: 'TASK_NOT_FOUND',
      });
    }

    const project = await Project.findById(task.project).session(session);
    if (!project) {
      throw new AppError('Parent project not found', {
        statusCode: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }

    ensureProjectAccess(project, actor);
    ensureProjectNotArchived(project);

    if (actor.role === ROLES.DEVELOPER) {
      const assigneeId = task.assignee ? task.assignee.toString() : null;
      if (assigneeId !== actor._id.toString()) {
        throw new AppError('Developers may only update the status of tasks assigned to them', {
          statusCode: 403,
          code: 'FORBIDDEN',
        });
      }
    } else {
      ensureCanManageProject(project, actor);
    }

    const previousStatus = task.status;
    assertTaskTransition(previousStatus, status, actor.role);

    const statusChanged = status !== previousStatus;
    const changes = [];

    if (statusChanged) {
      changes.push({ field: 'status', from: previousStatus, to: status });
      task.status = status;
      task.completedAt = status === TASK_STATUSES.COMPLETED ? new Date() : null;
    }

    // Load target column siblings (excluding moved task) ordered deterministically
    const targetSiblings = await Task.find({
      project: project._id,
      status,
      _id: { $ne: task._id },
    })
      .sort({ position: 1, createdAt: 1 })
      .session(session);

    if (position !== undefined) {
      const previousPosition = task.position;
      const clampedIndex = Math.max(0, Math.min(Math.round(position), targetSiblings.length));
      targetSiblings.splice(clampedIndex, 0, task);

      const targetBulkOps = [];
      for (let idx = 0; idx < targetSiblings.length; idx += 1) {
        const item = targetSiblings[idx];
        if (item.position !== idx) {
          item.position = idx;
          if (!item._id.equals(task._id)) {
            targetBulkOps.push({
              updateOne: {
                filter: { _id: item._id },
                update: { $set: { position: idx } },
              },
            });
          }
        }
      }

      if (targetBulkOps.length > 0) {
        await Task.bulkWrite(targetBulkOps, { session });
      }

      if (previousPosition !== task.position) {
        changes.push({ field: 'position', from: previousPosition, to: task.position });
      }
    } else if (statusChanged) {
      // Preserve Phase 9 behavior: append to end of target column when position is omitted
      const nextPos =
        targetSiblings.length > 0 ? targetSiblings[targetSiblings.length - 1].position + 1 : 0;
      task.position = nextPos;
    }

    await task.save({ session });

    // Re-compact source column positions so ordering stays contiguous after cross-column move
    if (statusChanged && position !== undefined) {
      const sourceSiblings = await Task.find({
        project: project._id,
        status: previousStatus,
        _id: { $ne: task._id },
      })
        .sort({ position: 1, createdAt: 1 })
        .session(session);

      const sourceBulkOps = [];
      for (let idx = 0; idx < sourceSiblings.length; idx += 1) {
        if (sourceSiblings[idx].position !== idx) {
          sourceBulkOps.push({
            updateOne: {
              filter: { _id: sourceSiblings[idx]._id },
              update: { $set: { position: idx } },
            },
          });
        }
      }

      if (sourceBulkOps.length > 0) {
        await Task.bulkWrite(sourceBulkOps, { session });
      }
    }

    if (statusChanged) {
      await recordActivity(
        {
          project: project._id,
          entityType: ACTIVITY_ENTITY_TYPES.TASK,
          entityId: task._id,
          actor: actor._id,
          action: ACTIVITY_ACTIONS.STATUS_CHANGED,
          summary: `Moved task "${task.title}" from ${previousStatus} to ${status}`,
          changes,
        },
        session,
      );
    }

    updatedTaskId = task._id;
  });

  return populateTaskById(updatedTaskId, true);
}

export async function deleteTask(taskId, actor) {
  await runInTransaction(async (session) => {
    const task = await Task.findById(taskId).session(session);
    if (!task) {
      throw new AppError('Task not found', {
        statusCode: 404,
        code: 'TASK_NOT_FOUND',
      });
    }

    const project = await Project.findById(task.project).session(session);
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
        entityType: ACTIVITY_ENTITY_TYPES.TASK,
        entityId: task._id,
        actor: actor._id,
        action: ACTIVITY_ACTIONS.DELETED,
        summary: `Deleted task "${task.title}"`,
      },
      session,
    );

    await Task.deleteOne({ _id: task._id }, { session });
  });
}
