import { Link } from 'react-router-dom';
import { formatDateTime } from '../../utils/formatters.js';

function getEntityHref(entry) {
  if (entry.action === 'DELETED') {
    return null;
  }
  if (entry.entityType === 'project') {
    return entry.project?.id ? `/projects/${entry.project.id}` : null;
  }
  if (entry.entityType === 'task') {
    return `/tasks/${entry.entityId}`;
  }
  if (entry.entityType === 'bug') {
    return `/bugs/${entry.entityId}`;
  }
  return null;
}

export function RecentActivityCard({ title, subtitle, entries, emptyMessage }) {
  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2 className="card__title">{title}</h2>
          {subtitle && <p className="card__subtitle">{subtitle}</p>}
        </div>
      </div>
      <div className="card__body">
        {!entries || entries.length === 0 ? (
          <p className="text-muted text-body-sm">{emptyMessage}</p>
        ) : (
          <div className="table-wrapper">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Project</th>
                  <th>Action</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const href = getEntityHref(entry);
                  return (
                    <tr key={entry.id}>
                      <td>
                        <div className="font-medium">
                          {href ? (
                            <Link to={href} className="text-link">
                              {entry.summary}
                            </Link>
                          ) : (
                            entry.summary
                          )}
                        </div>
                        <div className="text-caption text-muted">
                          {entry.actor?.name ?? 'System'}
                        </div>
                      </td>
                      <td className="text-secondary text-body-sm">
                        {entry.project?.name ?? 'Deleted project'}
                      </td>
                      <td>
                        <span className="badge badge--neutral">{entry.action}</span>
                      </td>
                      <td className="text-caption text-tabular">
                        {formatDateTime(entry.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
