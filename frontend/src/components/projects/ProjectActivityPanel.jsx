import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle } from 'lucide-react';
import { getProjectActivityRequest } from '../../services/project.service.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { formatDateTime } from '../../utils/formatters.js';
import { Pagination } from '../common/Pagination.jsx';

export function ProjectActivityPanel({ projectId }) {
  const [activities, setActivities] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadActivity = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await getProjectActivityRequest(projectId, { page, limit: 15 }, { signal });
        setActivities(res.activities);
        setMeta(res.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load project activity.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [projectId, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadActivity(controller.signal);
    return () => controller.abort();
  }, [loadActivity]);

  if (isLoading) {
    return (
      <div className="card">
        <div className="card__body loading-state" role="status">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <span>Loading activity...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert--error" role="alert">
        <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
        <div className="alert__content">{error}</div>
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div className="empty-state">
        <span className="empty-state__icon" aria-hidden="true">
          <Activity size={22} />
        </span>
        <h3 className="empty-state__title">No activity recorded yet</h3>
        <p className="empty-state__description">
          Immutable audit history will appear here as project changes occur.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="table-wrapper">
        <table className="table table--compact">
          <thead>
            <tr>
              <th>Event</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {activities.map((item) => (
              <tr key={item.id}>
                <td className="font-medium">{item.summary}</td>
                <td className="text-secondary">
                  {typeof item.actor === 'object' && item.actor ? item.actor.name : 'System'}
                </td>
                <td>
                  <span className="badge badge--neutral">{item.action}</span>
                </td>
                <td className="text-caption text-tabular">{formatDateTime(item.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination meta={meta} onPageChange={setPage} />
    </div>
  );
}
