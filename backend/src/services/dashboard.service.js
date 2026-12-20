import { ACTIVITY_ENTITY_TYPES } from '../constants/activity.js';
import { BUG_SEVERITY_VALUES, BUG_STATUSES, BUG_STATUS_VALUES } from '../constants/bug.js';
import { PROJECT_STATUSES, PROJECT_STATUS_VALUES } from '../constants/project.js';
import { ROLES, ROLE_VALUES } from '../constants/roles.js';
import { TASK_STATUSES, TASK_STATUS_VALUES } from '../constants/task.js';
import { ActivityLog, Bug, Project, Task, User } from '../models/index.js';

function initCountMap(keys) {
  const result = {};
  for (const key of keys) {
    result[key] = 0;
  }
  return result;
}

function hydrateCountMap(keys, rows) {
  const map = initCountMap(keys);
  for (const row of rows ?? []) {
    if (row._id in map) {
      map[row._id] = row.count;
    }
  }
  return map;
}

function formatActivityEntry(entry) {
  const actor =
    entry.actor && typeof entry.actor === 'object' && entry.actor._id
      ? {
          id: entry.actor._id.toString(),
          name: entry.actor.name,
          email: entry.actor.email,
          role: entry.actor.role,
        }
      : null;

  const project =
    entry.project && typeof entry.project === 'object' && entry.project._id
      ? {
          id: entry.project._id.toString(),
          name: entry.project.name,
        }
      : null;

  return {
    id: entry._id.toString(),
    project,
    entityType: entry.entityType,
    entityId: entry.entityId.toString(),
    actor,
    action: entry.action,
    summary: entry.summary,
    createdAt: entry.createdAt,
  };
}

function formatOverdueTask(task) {
  return {
    id: task._id.toString(),
    title: task.title,
    status: task.status,
    priority: task.priority,
    deadline: task.deadline,
    project:
      task.project && typeof task.project === 'object' && task.project._id
        ? { id: task.project._id.toString(), name: task.project.name }
        : null,
    assignee:
      task.assignee && typeof task.assignee === 'object' && task.assignee._id
        ? { id: task.assignee._id.toString(), name: task.assignee.name }
        : null,
  };
}

async function aggregateProjectProgress(projectMatch, projectLimit, extraWorkItemMatch = {}) {
  const taskPipeline = [
    {
      $match: {
        $expr: { $eq: ['$project', '$$projectId'] },
        ...extraWorkItemMatch,
      },
    },
    {
      $group: {
        _id: null,
        totalTasks: { $sum: 1 },
        completedTasks: {
          $sum: { $cond: [{ $eq: ['$status', TASK_STATUSES.COMPLETED] }, 1, 0] },
        },
      },
    },
  ];

  const bugPipeline = [
    {
      $match: {
        $expr: { $eq: ['$project', '$$projectId'] },
        status: { $ne: BUG_STATUSES.CLOSED },
        ...extraWorkItemMatch,
      },
    },
    {
      $group: {
        _id: null,
        openBugs: { $sum: 1 },
      },
    },
  ];

  const rows = await Project.aggregate([
    { $match: projectMatch },
    { $sort: { updatedAt: -1 } },
    { $limit: projectLimit },
    {
      $lookup: {
        from: Task.collection.name,
        let: { projectId: '$_id' },
        pipeline: taskPipeline,
        as: 'taskStats',
      },
    },
    {
      $lookup: {
        from: Bug.collection.name,
        let: { projectId: '$_id' },
        pipeline: bugPipeline,
        as: 'bugStats',
      },
    },
    {
      $project: {
        name: 1,
        status: 1,
        deadline: 1,
        totalTasks: { $ifNull: [{ $arrayElemAt: ['$taskStats.totalTasks', 0] }, 0] },
        completedTasks: { $ifNull: [{ $arrayElemAt: ['$taskStats.completedTasks', 0] }, 0] },
        openBugs: { $ifNull: [{ $arrayElemAt: ['$bugStats.openBugs', 0] }, 0] },
      },
    },
  ]);

  return rows.map((row) => ({
    id: row._id.toString(),
    name: row.name,
    status: row.status,
    deadline: row.deadline,
    totalTasks: row.totalTasks,
    completedTasks: row.completedTasks,
    openBugs: row.openBugs,
    progressPercent:
      row.totalTasks > 0 ? Math.round((row.completedTasks / row.totalTasks) * 100) : 0,
  }));
}

async function aggregateUserSummary() {
  const [facetResult] = await User.aggregate([
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              active: { $sum: { $cond: ['$isActive', 1, 0] } },
              inactive: { $sum: { $cond: ['$isActive', 0, 1] } },
            },
          },
        ],
        byRole: [{ $group: { _id: '$role', count: { $sum: 1 } } }],
      },
    },
  ]);

  const totals = facetResult?.totals?.[0] ?? { total: 0, active: 0, inactive: 0 };
  return {
    total: totals.total,
    active: totals.active,
    inactive: totals.inactive,
    byRole: hydrateCountMap(ROLE_VALUES, facetResult?.byRole),
  };
}

async function buildDashboardPayload({
  role,
  projectMatch,
  taskMatch,
  bugMatch,
  activityMatch,
  progressWorkItemMatch = {},
  includeUsers = false,
  options = {},
}) {
  const activityLimit = options.activityLimit ?? 8;
  const projectLimit = options.projectLimit ?? 6;
  const overdueLimit = options.overdueLimit ?? 5;
  const now = new Date();

  const [
    projectFacetArr,
    taskFacetArr,
    bugFacetArr,
    projectProgress,
    overdueTaskDocs,
    projectActivityDocs,
    workItemActivityDocs,
    usersSummary,
  ] = await Promise.all([
    Project.aggregate([
      { $match: projectMatch },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          total: [{ $count: 'count' }],
        },
      },
    ]),
    Task.aggregate([
      { $match: taskMatch },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                completed: {
                  $sum: { $cond: [{ $eq: ['$status', TASK_STATUSES.COMPLETED] }, 1, 0] },
                },
                overdue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$status', TASK_STATUSES.COMPLETED] },
                          { $ne: ['$deadline', null] },
                          { $lt: ['$deadline', now] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    ]),
    Bug.aggregate([
      { $match: bugMatch },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          bySeverity: [{ $group: { _id: '$severity', count: { $sum: 1 } } }],
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                open: {
                  $sum: { $cond: [{ $ne: ['$status', BUG_STATUSES.CLOSED] }, 1, 0] },
                },
              },
            },
          ],
        },
      },
    ]),
    aggregateProjectProgress(projectMatch, projectLimit, progressWorkItemMatch),
    Task.find({
      ...taskMatch,
      status: { $ne: TASK_STATUSES.COMPLETED },
      deadline: { $ne: null, $lt: now },
    })
      .sort({ deadline: 1 })
      .limit(overdueLimit)
      .populate('project', 'name')
      .populate('assignee', 'name')
      .lean(),
    ActivityLog.find({
      ...activityMatch,
      entityType: ACTIVITY_ENTITY_TYPES.PROJECT,
    })
      .sort({ createdAt: -1 })
      .limit(activityLimit)
      .populate('actor', 'name email role')
      .populate('project', 'name')
      .lean(),
    ActivityLog.find({
      ...activityMatch,
      entityType: { $in: [ACTIVITY_ENTITY_TYPES.TASK, ACTIVITY_ENTITY_TYPES.BUG] },
    })
      .sort({ createdAt: -1 })
      .limit(activityLimit)
      .populate('actor', 'name email role')
      .populate('project', 'name')
      .lean(),
    includeUsers ? aggregateUserSummary() : Promise.resolve(null),
  ]);

  const projectFacet = projectFacetArr[0] ?? {};
  const projectsByStatus = hydrateCountMap(PROJECT_STATUS_VALUES, projectFacet.byStatus);
  const totalProjects = projectFacet.total?.[0]?.count ?? 0;

  const taskFacet = taskFacetArr[0] ?? {};
  const tasksByStatus = hydrateCountMap(TASK_STATUS_VALUES, taskFacet.byStatus);
  const taskTotals = taskFacet.totals?.[0] ?? { total: 0, completed: 0, overdue: 0 };
  const pendingTasks = taskTotals.total - taskTotals.completed;
  const overallTaskCompletionPercent =
    taskTotals.total > 0 ? Math.round((taskTotals.completed / taskTotals.total) * 100) : 0;

  const bugFacet = bugFacetArr[0] ?? {};
  const bugsByStatus = hydrateCountMap(BUG_STATUS_VALUES, bugFacet.byStatus);
  const bugsBySeverity = hydrateCountMap(BUG_SEVERITY_VALUES, bugFacet.bySeverity);
  const bugTotals = bugFacet.totals?.[0] ?? { total: 0, open: 0 };

  const summary = {
    totalProjects,
    activeProjects: projectsByStatus[PROJECT_STATUSES.ACTIVE],
    totalTasks: taskTotals.total,
    completedTasks: taskTotals.completed,
    pendingTasks,
    overdueTasks: taskTotals.overdue,
    overallTaskCompletionPercent,
    totalBugs: bugTotals.total,
    openBugs: bugTotals.open,
  };

  if (includeUsers && usersSummary) {
    summary.users = usersSummary;
  }

  return {
    scope: role,
    summary,
    distributions: {
      projectsByStatus,
      tasksByStatus,
      bugsByStatus,
      bugsBySeverity,
    },
    projectProgress,
    overdueTasks: overdueTaskDocs.map(formatOverdueTask),
    recentActivity: {
      project: projectActivityDocs.map(formatActivityEntry),
      workItems: workItemActivityDocs.map(formatActivityEntry),
    },
  };
}

export async function getAdminDashboard(options) {
  return buildDashboardPayload({
    role: ROLES.ADMIN,
    projectMatch: {},
    taskMatch: {},
    bugMatch: {},
    activityMatch: {},
    includeUsers: true,
    options,
  });
}

export async function getManagerDashboard(user, options) {
  const managedProjectIds = await Project.find({ manager: user._id }).distinct('_id');

  return buildDashboardPayload({
    role: ROLES.PROJECT_MANAGER,
    projectMatch: { manager: user._id },
    taskMatch: { project: { $in: managedProjectIds } },
    bugMatch: { project: { $in: managedProjectIds } },
    activityMatch: { project: { $in: managedProjectIds } },
    includeUsers: false,
    options,
  });
}

export async function getDeveloperDashboard(user, options) {
  const joinedProjectIds = await Project.find({ members: user._id }).distinct('_id');

  return buildDashboardPayload({
    role: ROLES.DEVELOPER,
    projectMatch: { members: user._id },
    taskMatch: { project: { $in: joinedProjectIds }, assignee: user._id },
    bugMatch: { project: { $in: joinedProjectIds }, assignee: user._id },
    activityMatch: { project: { $in: joinedProjectIds } },
    progressWorkItemMatch: { assignee: user._id },
    includeUsers: false,
    options,
  });
}
