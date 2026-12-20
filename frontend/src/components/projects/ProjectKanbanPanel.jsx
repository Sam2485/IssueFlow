import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { listTasksRequest } from '../../services/task.service.js';
import { PROJECT_STATUSES } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { KanbanBoard } from '../tasks/KanbanBoard.jsx';

export function ProjectKanbanPanel({ project, user, onTasksChanged }) {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadTasks = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await listTasksRequest(
          { project: project.id, limit: 100, sortBy: 'position', sortOrder: 'asc' },
          { signal },
        );
        setTasks(res.tasks);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load Kanban board.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [project.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTasks(controller.signal);
    return () => controller.abort();
  }, [loadTasks]);

  if (isLoading) {
    return (
      <div className="card">
        <div className="card__body loading-state" role="status">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <span>Loading Kanban board...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert--error" role="alert">
        <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
        <div className="alert__content">{error}</div>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => loadTasks()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <KanbanBoard
      tasks={tasks}
      onTasksChange={setTasks}
      user={user}
      projectManagerId={project.manager?.id}
      isArchived={project.status === PROJECT_STATUSES.ARCHIVED}
      onMoveSuccess={() => onTasksChanged?.()}
    />
  );
}
