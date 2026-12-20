import { ActivityLog } from '../models/index.js';
import { buildPaginationMeta } from '../utils/queryBuilder.js';

/**
 * Appends an immutable ActivityLog record.
 * Never modifies or deletes historical audit entries.
 */
export async function recordActivity(
  { project, entityType, entityId, actor, action, summary, changes = [] },
  session = null,
) {
  const payload = {
    project,
    entityType,
    entityId,
    actor,
    action,
    summary,
    changes,
  };

  if (session) {
    const [created] = await ActivityLog.create([payload], { session });
    return created;
  }

  return ActivityLog.create(payload);
}

export function formatActivityDTO(entry) {
  const actor = entry.actor;
  const formattedActor =
    actor && typeof actor === 'object' && actor._id
      ? {
          id: actor._id.toString(),
          name: actor.name,
          email: actor.email,
          role: actor.role,
        }
      : (actor?.toString?.() ?? null);

  return {
    id: entry._id.toString(),
    project: entry.project.toString(),
    entityType: entry.entityType,
    entityId: entry.entityId.toString(),
    actor: formattedActor,
    action: entry.action,
    summary: entry.summary,
    changes: entry.changes ?? [],
    createdAt: entry.createdAt,
  };
}

export async function listProjectActivity(projectId, { page = 1, limit = 15 } = {}) {
  const filter = { project: projectId };
  const skip = (page - 1) * limit;

  const [entries, total] = await Promise.all([
    ActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actor', 'name email role')
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);

  return {
    activities: entries.map(formatActivityDTO),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}
