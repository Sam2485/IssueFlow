import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { TaskFormModal } from '../../components/tasks/TaskFormModal.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  deleteTaskRequest,
  getTaskByIdRequest,
  updateTaskRequest,
  updateTaskStatusRequest,
} from '../../services/task.service.js';
import {
  APP_ROUTES,
  getAllowedNextTaskStatuses,
  PROJECT_STATUSES,
  ROLES,
  TASK_PRIORITY_CLASSES,
  TASK_STATUS_BADGE_VARIANTS,
} from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { formatDate, formatDateTime } from '../../utils/formatters.js';

export function TaskDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [task, setTask] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const loadTask = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await getTaskByIdRequest(id, { signal });
        setTask(data);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load task.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTask(controller.signal);
    return () => controller.abort();
  }, [loadTask]);

  if (isLoading) {
    return (
      <div className="card">
        <div className="card__body loading-state" role="status">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <span>Loading task...</span>
        </div>
      </div>
    );
  }

  if (error && !task) {
    return (
      <div className="flex flex-col gap-4">
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
        <div>
          <Link to={APP_ROUTES.TASKS} className="btn btn--secondary">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Tasks</span>
          </Link>
        </div>
      </div>
    );
  }

  const isAdmin = user?.role === ROLES.ADMIN;
  const isManager = user?.role === ROLES.PROJECT_MANAGER && task.project?.manager === user?.id;
  const isAssignedDeveloper = user?.role === ROLES.DEVELOPER && task.assignee?.id === user?.id;
  const canManage = isAdmin || isManager;
  const isArchived = task.project?.status === PROJECT_STATUSES.ARCHIVED;

  const allowedTransitions =
    !isArchived && (canManage || isAssignedDeveloper)
      ? getAllowedNextTaskStatuses(task.status, user?.role)
      : [];

  async function handleStatusTransition(nextStatus) {
    setIsMutating(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateTaskStatusRequest(task.id, { status: nextStatus });
      setTask(updated);
      setNotice(`Task moved to "${nextStatus}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to update task status.').message);
    } finally {
      setIsMutating(false);
    }
  }

  async function handleEditSubmit(payload) {
    try {
      const updated = await updateTaskRequest(task.id, payload);
      setTask(updated);
      setNotice('Task updated successfully.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to update task.') };
    }
  }

  async function handleConfirmDelete() {
    setIsMutating(true);
    try {
      await deleteTaskRequest(task.id);
      navigate(APP_ROUTES.TASKS, { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete task.').message);
      setDeleteOpen(false);
      setIsMutating(false);
    }
  }

  return (
    <div>
      <div className="mb-3">
        <Link
          to={APP_ROUTES.TASKS}
          className="text-link text-body-sm inline-flex items-center gap-1"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Tasks</span>
        </Link>
      </div>

      <PageHeader
        title={task.title}
        description={task.project?.name ? `Project: ${task.project.name}` : undefined}
        actions={
          canManage &&
          !isArchived && (
            <>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setEditOpen(true)}
              >
                <Pencil size={15} aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                className="btn btn--danger-soft"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Delete</span>
              </button>
            </>
          )
        }
      />

      {error && (
        <div className="alert alert--error mb-4" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
      )}

      {notice && (
        <div className="alert alert--success mb-4" role="status">
          <div className="alert__content">{notice}</div>
        </div>
      )}

      {isArchived && (
        <div className="alert alert--warning mb-4" role="status">
          <div className="alert__content">
            The parent project is archived. This task is read-only.
          </div>
        </div>
      )}

      <div className="grid-dashboard mb-6">
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Details</h2>
          </div>
          <div className="card__body flex flex-col gap-4">
            <p className="text-secondary text-preline">
              {task.description || 'No description provided for this task.'}
            </p>

            {allowedTransitions.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-label">Workflow Actions</span>
                <div className="flex flex-wrap gap-2">
                  {allowedTransitions.map((nextStatus) => (
                    <button
                      key={nextStatus}
                      type="button"
                      className={
                        nextStatus === 'Completed'
                          ? 'btn btn--primary btn--sm'
                          : 'btn btn--secondary btn--sm'
                      }
                      disabled={isMutating}
                      onClick={() => handleStatusTransition(nextStatus)}
                    >
                      Move to {nextStatus}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Metadata</h2>
          </div>
          <div className="card__body grid-form">
            <div>
              <div className="text-caption">Status</div>
              <div className="mt-1">
                <span
                  className={`badge ${TASK_STATUS_BADGE_VARIANTS[task.status] ?? 'badge--neutral'}`}
                >
                  <span className="badge__dot" />
                  {task.status}
                </span>
              </div>
            </div>
            <div>
              <div className="text-caption">Priority</div>
              <div className="mt-1">
                <span
                  className={`priority-indicator ${TASK_PRIORITY_CLASSES[task.priority] ?? ''}`}
                >
                  {task.priority}
                </span>
              </div>
            </div>
            <div>
              <div className="text-caption">Assignee</div>
              <div className="font-medium mt-1">{task.assignee?.name ?? 'Unassigned'}</div>
            </div>
            <div>
              <div className="text-caption">Created By</div>
              <div className="font-medium mt-1">{task.createdBy?.name ?? '—'}</div>
            </div>
            <div>
              <div className="text-caption">Deadline</div>
              <div
                className={`font-medium mt-1 text-tabular ${task.isOverdue ? 'text-danger' : ''}`}
              >
                {formatDate(task.deadline)}
                {task.isOverdue && ' (Overdue)'}
              </div>
            </div>
            <div>
              <div className="text-caption">Completed At</div>
              <div className="font-medium mt-1 text-tabular">
                {task.completedAt ? formatDateTime(task.completedAt) : '—'}
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card__header">
          <h2 className="card__title">Activity History</h2>
        </div>
        <div className="card__body">
          {!task.activities || task.activities.length === 0 ? (
            <p className="text-muted">No activity recorded for this task yet.</p>
          ) : (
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
                  {task.activities.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-medium">{entry.summary}</td>
                      <td className="text-secondary">
                        {typeof entry.actor === 'object' && entry.actor
                          ? entry.actor.name
                          : 'System'}
                      </td>
                      <td>
                        <span className="badge badge--neutral">{entry.action}</span>
                      </td>
                      <td className="text-caption text-tabular">
                        {formatDateTime(entry.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <TaskFormModal
        isOpen={editOpen}
        mode="edit"
        task={task}
        onClose={() => setEditOpen(false)}
        onSubmit={handleEditSubmit}
      />

      <ConfirmDialog
        isOpen={deleteOpen}
        title="Delete Task"
        message={`Permanently delete "${task.title}"? Historical activity logs will be preserved.`}
        confirmLabel="Delete Task"
        variant="danger"
        isBusy={isMutating}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
