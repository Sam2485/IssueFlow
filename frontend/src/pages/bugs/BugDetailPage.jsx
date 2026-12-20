import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BugFormModal } from '../../components/bugs/BugFormModal.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  deleteBugRequest,
  getBugByIdRequest,
  updateBugRequest,
  updateBugStatusRequest,
} from '../../services/bug.service.js';
import {
  APP_ROUTES,
  BUG_SEVERITY_CLASSES,
  BUG_STATUS_BADGE_VARIANTS,
  BUG_STATUSES,
  getAllowedNextBugStatuses,
  PROJECT_STATUSES,
  ROLES,
} from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { formatDateTime } from '../../utils/formatters.js';

export function BugDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [bug, setBug] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const loadBug = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await getBugByIdRequest(id, { signal });
        setBug(data);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load bug.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadBug(controller.signal);
    return () => controller.abort();
  }, [loadBug]);

  if (isLoading) {
    return (
      <div className="card">
        <div className="card__body loading-state" role="status">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <span>Loading bug...</span>
        </div>
      </div>
    );
  }

  if (error && !bug) {
    return (
      <div className="flex flex-col gap-4">
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
        <div>
          <Link to={APP_ROUTES.BUGS} className="btn btn--secondary">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Bugs</span>
          </Link>
        </div>
      </div>
    );
  }

  const isAdmin = user?.role === ROLES.ADMIN;
  const isManager = user?.role === ROLES.PROJECT_MANAGER && bug.project?.manager === user?.id;
  const isAssignedDeveloper = user?.role === ROLES.DEVELOPER && bug.assignee?.id === user?.id;
  const isReporterDeveloper = user?.role === ROLES.DEVELOPER && bug.reportedBy?.id === user?.id;
  const canManage = isAdmin || isManager;
  const canEdit = canManage || (isReporterDeveloper && bug.status === BUG_STATUSES.OPEN);
  const isArchived = bug.project?.status === PROJECT_STATUSES.ARCHIVED;

  const allowedTransitions =
    !isArchived && (canManage || isAssignedDeveloper)
      ? getAllowedNextBugStatuses(bug.status, user?.role)
      : [];

  async function handleStatusTransition(nextStatus) {
    setIsMutating(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateBugStatusRequest(bug.id, { status: nextStatus });
      setBug(updated);
      setNotice(`Bug moved to "${nextStatus}".`);
    } catch (err) {
      setError(extractApiError(err, 'Unable to update bug status.').message);
    } finally {
      setIsMutating(false);
    }
  }

  async function handleEditSubmit(payload) {
    try {
      const updated = await updateBugRequest(bug.id, payload);
      setBug(updated);
      setNotice('Bug updated successfully.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to update bug.') };
    }
  }

  async function handleConfirmDelete() {
    setIsMutating(true);
    try {
      await deleteBugRequest(bug.id);
      navigate(APP_ROUTES.BUGS, { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete bug.').message);
      setDeleteOpen(false);
      setIsMutating(false);
    }
  }

  return (
    <div>
      <div className="mb-3">
        <Link
          to={APP_ROUTES.BUGS}
          className="text-link text-body-sm inline-flex items-center gap-1"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Bugs</span>
        </Link>
      </div>

      <PageHeader
        title={bug.title}
        description={bug.project?.name ? `Project: ${bug.project.name}` : undefined}
        actions={
          !isArchived && (canEdit || canManage) ? (
            <>
              {canEdit && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => setEditOpen(true)}
                >
                  <Pencil size={15} aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  className="btn btn--danger-soft"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </>
          ) : null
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
            The parent project is archived. This bug is read-only.
          </div>
        </div>
      )}

      <div className="grid-dashboard mb-6">
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Bug Report</h2>
          </div>
          <div className="card__body flex flex-col gap-5">
            <div>
              <div className="text-overline mb-2">Description</div>
              <p className="text-secondary text-preline">{bug.description}</p>
            </div>

            <div>
              <div className="text-overline mb-2">Reproduction Steps</div>
              <p className="text-secondary text-preline">{bug.reproductionSteps}</p>
            </div>

            <div className="grid-form">
              <div>
                <div className="text-overline mb-2">Expected Result</div>
                <p className="text-secondary text-preline">{bug.expectedResult}</p>
              </div>
              <div>
                <div className="text-overline mb-2">Actual Result</div>
                <p className="text-secondary text-preline">{bug.actualResult}</p>
              </div>
            </div>

            {allowedTransitions.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-label">Workflow Actions</span>
                <div className="flex flex-wrap gap-2">
                  {allowedTransitions.map((nextStatus) => (
                    <button
                      key={nextStatus}
                      type="button"
                      className={
                        nextStatus === BUG_STATUSES.RESOLVED || nextStatus === BUG_STATUSES.CLOSED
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
                  className={`badge ${BUG_STATUS_BADGE_VARIANTS[bug.status] ?? 'badge--neutral'}`}
                >
                  <span className="badge__dot" />
                  {bug.status}
                </span>
              </div>
            </div>
            <div>
              <div className="text-caption">Severity</div>
              <div className="mt-1">
                <span className={`priority-indicator ${BUG_SEVERITY_CLASSES[bug.severity] ?? ''}`}>
                  {bug.severity}
                </span>
              </div>
            </div>
            <div>
              <div className="text-caption">Assignee</div>
              <div className="font-medium mt-1">{bug.assignee?.name ?? 'Unassigned'}</div>
            </div>
            <div>
              <div className="text-caption">Reported By</div>
              <div className="font-medium mt-1">{bug.reportedBy?.name ?? '—'}</div>
            </div>
            <div>
              <div className="text-caption">Resolved By</div>
              <div className="font-medium mt-1">{bug.resolvedBy?.name ?? '—'}</div>
            </div>
            <div>
              <div className="text-caption">Resolved At</div>
              <div className="font-medium mt-1 text-tabular">
                {bug.resolvedAt ? formatDateTime(bug.resolvedAt) : '—'}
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
          {!bug.activities || bug.activities.length === 0 ? (
            <p className="text-muted">No activity recorded for this bug yet.</p>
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
                  {bug.activities.map((entry) => (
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

      <BugFormModal
        isOpen={editOpen}
        mode="edit"
        bug={bug}
        canAssign={canManage}
        onClose={() => setEditOpen(false)}
        onSubmit={handleEditSubmit}
      />

      <ConfirmDialog
        isOpen={deleteOpen}
        title="Delete Bug"
        message={`Permanently delete "${bug.title}"? Historical activity logs will be preserved.`}
        confirmLabel="Delete Bug"
        variant="danger"
        isBusy={isMutating}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
