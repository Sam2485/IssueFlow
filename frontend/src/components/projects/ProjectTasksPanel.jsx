import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus } from 'lucide-react';
import { createTaskRequest, listTasksRequest } from '../../services/task.service.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { Pagination } from '../common/Pagination.jsx';
import { TaskFormModal } from '../tasks/TaskFormModal.jsx';
import { TaskTable } from '../tasks/TaskTable.jsx';

export function ProjectTasksPanel({ project, canManage, isArchived, onTasksChanged }) {
  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const loadTasks = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await listTasksRequest(
          { project: project.id, page, limit: 10, sortBy: 'createdAt', sortOrder: 'desc' },
          { signal },
        );
        setTasks(res.tasks);
        setMeta(res.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load project tasks.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [project.id, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTasks(controller.signal);
    return () => controller.abort();
  }, [loadTasks]);

  async function handleCreateSubmit(payload) {
    try {
      await createTaskRequest(payload);
      setNotice('Task created successfully.');
      setPage(1);
      await loadTasks();
      onTasksChanged?.();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to create task.') };
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <div className="alert alert--success" role="status">
          <div className="alert__content">{notice}</div>
        </div>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
      )}

      {canManage && !isArchived && (
        <div className="flex justify-end">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={15} aria-hidden="true" />
            <span>New Task</span>
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="card">
          <div className="card__body loading-state" role="status">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading tasks...</span>
          </div>
        </div>
      ) : (
        <>
          <TaskTable
            tasks={tasks}
            showProjectColumn={false}
            emptyTitle="No tasks in this project yet"
            emptyDescription={
              canManage && !isArchived
                ? 'Create a task to start tracking progress.'
                : 'Tasks assigned to this project will appear here.'
            }
          />
          <Pagination meta={meta} onPageChange={setPage} />
        </>
      )}

      <TaskFormModal
        isOpen={createOpen}
        mode="create"
        fixedProject={project}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateSubmit}
      />
    </div>
  );
}
