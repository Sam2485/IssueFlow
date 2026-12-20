import { Bug } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BUG_SEVERITY_CLASSES, BUG_STATUS_BADGE_VARIANTS } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatters.js';
import { getUserInitials } from '../../utils/validators.js';

export function BugTable({
  bugs,
  showProjectColumn = true,
  emptyTitle = 'No bugs found',
  emptyDescription = 'Try adjusting your filters or report a new bug.',
}) {
  if (!bugs || bugs.length === 0) {
    return (
      <div className="empty-state">
        <span className="empty-state__icon" aria-hidden="true">
          <Bug size={22} />
        </span>
        <h2 className="empty-state__title">{emptyTitle}</h2>
        <p className="empty-state__description">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="table-wrapper">
      <table className="table">
        <thead>
          <tr>
            <th>Bug</th>
            {showProjectColumn && <th>Project</th>}
            <th>Status</th>
            <th>Severity</th>
            <th>Assignee</th>
            <th>Reporter</th>
            <th>Updated</th>
          </tr>
        </thead>
        <tbody>
          {bugs.map((bug) => (
            <tr key={bug.id}>
              <td>
                <Link to={`/bugs/${bug.id}`} className="text-link font-medium">
                  {bug.title}
                </Link>
              </td>
              {showProjectColumn && (
                <td className="text-secondary">
                  {bug.project?.id ? (
                    <Link to={`/projects/${bug.project.id}`} className="text-link">
                      {bug.project.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
              )}
              <td>
                <span
                  className={`badge ${BUG_STATUS_BADGE_VARIANTS[bug.status] ?? 'badge--neutral'}`}
                >
                  <span className="badge__dot" />
                  {bug.status}
                </span>
              </td>
              <td>
                <span className={`priority-indicator ${BUG_SEVERITY_CLASSES[bug.severity] ?? ''}`}>
                  {bug.severity}
                </span>
              </td>
              <td>
                {bug.assignee ? (
                  <div className="flex items-center gap-2">
                    <span className="avatar avatar--sm" aria-hidden="true">
                      {getUserInitials(bug.assignee.name)}
                    </span>
                    <span className="text-body-sm truncate">{bug.assignee.name}</span>
                  </div>
                ) : (
                  <span className="text-caption">Unassigned</span>
                )}
              </td>
              <td className="text-secondary text-body-sm">{bug.reportedBy?.name ?? '—'}</td>
              <td className="text-caption text-tabular">{formatDate(bug.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
