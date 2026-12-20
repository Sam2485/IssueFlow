import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Archive, ArchiveRestore, ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { ProjectActivityPanel } from '../../components/projects/ProjectActivityPanel.jsx';
import { ProjectBugsPanel } from '../../components/projects/ProjectBugsPanel.jsx';
import { ProjectFormModal } from '../../components/projects/ProjectFormModal.jsx';
import { ProjectKanbanPanel } from '../../components/projects/ProjectKanbanPanel.jsx';
import { ProjectMembersPanel } from '../../components/projects/ProjectMembersPanel.jsx';
import { ProjectTasksPanel } from '../../components/projects/ProjectTasksPanel.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  deleteProjectRequest,
  getProjectByIdRequest,
  setProjectArchivedRequest,
  updateProjectRequest,
} from '../../services/project.service.js';
import {
  APP_ROUTES,
  PROJECT_STATUS_BADGE_VARIANTS,
  PROJECT_STATUSES,
  ROLES,
} from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { formatDate } from '../../utils/formatters.js';

export function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [project, setProject] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [editOpen, setEditOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const loadProject = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await getProjectByIdRequest(id, { signal });
        setProject(data);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load project.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProject(controller.signal);
    return () => controller.abort();
  }, [loadProject]);

  if (isLoading) {
    return (
      <div className="card">
        <div className="card__body loading-state" role="status">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <span>Loading project...</span>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex flex-col gap-4">
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error ?? 'Project not found.'}</div>
        </div>
        <div>
          <Link to={APP_ROUTES.PROJECTS} className="btn btn--secondary">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Projects</span>
          </Link>
        </div>
      </div>
    );
  }

  const isAdmin = user?.role === ROLES.ADMIN;
  const isManager = user?.role === ROLES.PROJECT_MANAGER && project.manager?.id === user?.id;
  const canManage = isAdmin || isManager;
  const isArchived = project.status === PROJECT_STATUSES.ARCHIVED;

  async function handleEditSubmit(payload) {
    try {
      const updated = await updateProjectRequest(project.id, payload);
      setProject(updated);
      setNotice('Project updated successfully.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to update project.') };
    }
  }

  async function handleConfirmArchive() {
    setIsMutating(true);
    setError(null);
    try {
      const updated = await setProjectArchivedRequest(project.id, !isArchived);
      setProject(updated);
      setNotice(isArchived ? 'Project unarchived.' : 'Project archived (now read-only).');
      setArchiveConfirmOpen(false);
    } catch (err) {
      setError(extractApiError(err, 'Unable to update archive status.').message);
      setArchiveConfirmOpen(false);
    } finally {
      setIsMutating(false);
    }
  }

  async function handleConfirmDelete() {
    setIsMutating(true);
    setError(null);
    try {
      await deleteProjectRequest(project.id);
      navigate(APP_ROUTES.PROJECTS, { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Unable to delete project.').message);
      setDeleteConfirmOpen(false);
      setIsMutating(false);
    }
  }

  return (
    <div>
      <div className="mb-3">
        <Link
          to={APP_ROUTES.PROJECTS}
          className="text-link text-body-sm inline-flex items-center gap-1"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Projects</span>
        </Link>
      </div>

      <PageHeader
        title={project.name}
        description={project.description || 'No project description provided.'}
        actions={
          canManage && (
            <>
              {!isArchived && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => setEditOpen(true)}
                >
                  <Pencil size={15} aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setArchiveConfirmOpen(true)}
              >
                {isArchived ? (
                  <>
                    <ArchiveRestore size={15} aria-hidden="true" />
                    <span>Unarchive</span>
                  </>
                ) : (
                  <>
                    <Archive size={15} aria-hidden="true" />
                    <span>Archive</span>
                  </>
                )}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn--danger-soft"
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </>
          )
        }
      />

      {notice && (
        <div className="alert alert--success mb-4" role="status">
          <div className="alert__content">{notice}</div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {isArchived && (
        <div className="alert alert--warning mb-4" role="status">
          <div className="alert__content">
            This project is archived and read-only. Unarchive it to edit details or manage members.
          </div>
        </div>
      )}

      <div className="tabs mb-6" role="tablist" aria-label="Project sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`tab ${activeTab === 'overview' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tasks'}
          className={`tab ${activeTab === 'tasks' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('tasks')}
        >
          Tasks ({project.stats.totalTasks})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'kanban'}
          className={`tab ${activeTab === 'kanban' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('kanban')}
        >
          Kanban
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bugs'}
          className={`tab ${activeTab === 'bugs' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('bugs')}
        >
          Bugs ({project.stats.openBugs})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'members'}
          className={`tab ${activeTab === 'members' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('members')}
        >
          Members ({project.memberCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'activity'}
          className={`tab ${activeTab === 'activity' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('activity')}
        >
          Activity
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="flex flex-col gap-6">
          <section className="grid-stats" aria-label="Project progress summary">
            <div className="stat-card">
              <span className="stat-card__label">Status</span>
              <div>
                <span
                  className={`badge ${PROJECT_STATUS_BADGE_VARIANTS[project.status] ?? 'badge--neutral'}`}
                >
                  {project.status}
                </span>
              </div>
            </div>
            <div className="stat-card">
              <span className="stat-card__label">Progress</span>
              <div className="stat-card__value">{project.stats.progressPercent}%</div>
              <progress
                className={`progress-bar progress-bar--sm ${project.stats.progressPercent === 100 ? 'progress-bar--success' : ''}`}
                value={project.stats.progressPercent}
                max="100"
              >
                {project.stats.progressPercent}%
              </progress>
            </div>
            <div className="stat-card">
              <span className="stat-card__label">Tasks</span>
              <div className="stat-card__value">{project.stats.totalTasks}</div>
              <span className="stat-card__meta">{project.stats.completedTasks} completed</span>
            </div>
            <div className="stat-card">
              <span className="stat-card__label">Open Bugs</span>
              <div className="stat-card__value">{project.stats.openBugs}</div>
              <span className="stat-card__meta">Live count from database</span>
            </div>
          </section>

          <section className="card">
            <div className="card__header">
              <h2 className="card__title">Project Details</h2>
            </div>
            <div className="card__body grid-form">
              <div>
                <div className="text-caption">Project Manager</div>
                <div className="font-medium mt-1">{project.manager?.name ?? '—'}</div>
                <div className="text-caption">{project.manager?.email ?? ''}</div>
              </div>
              <div>
                <div className="text-caption">Created By</div>
                <div className="font-medium mt-1">{project.createdBy?.name ?? '—'}</div>
              </div>
              <div>
                <div className="text-caption">Start Date</div>
                <div className="font-medium mt-1 text-tabular">{formatDate(project.startDate)}</div>
              </div>
              <div>
                <div className="text-caption">Deadline</div>
                <div className="font-medium mt-1 text-tabular">{formatDate(project.deadline)}</div>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'tasks' && (
        <ProjectTasksPanel
          project={project}
          canManage={canManage}
          isArchived={isArchived}
          onTasksChanged={() => loadProject()}
        />
      )}

      {activeTab === 'kanban' && (
        <ProjectKanbanPanel project={project} user={user} onTasksChanged={() => loadProject()} />
      )}

      {activeTab === 'bugs' && (
        <ProjectBugsPanel
          project={project}
          canManage={canManage}
          isArchived={isArchived}
          onBugsChanged={() => loadProject()}
        />
      )}

      {activeTab === 'members' && (
        <ProjectMembersPanel
          project={project}
          canManage={canManage}
          isArchived={isArchived}
          onProjectUpdated={setProject}
        />
      )}

      {activeTab === 'activity' && <ProjectActivityPanel projectId={project.id} />}

      <ProjectFormModal
        isOpen={editOpen}
        mode="edit"
        project={project}
        onClose={() => setEditOpen(false)}
        onSubmit={handleEditSubmit}
      />

      <ConfirmDialog
        isOpen={archiveConfirmOpen}
        title={isArchived ? 'Unarchive Project' : 'Archive Project'}
        message={
          isArchived
            ? `Unarchive "${project.name}" and restore it to Active status?`
            : `Archive "${project.name}"? Archived projects become read-only until unarchived.`
        }
        confirmLabel={isArchived ? 'Unarchive' : 'Archive'}
        variant={isArchived ? 'primary' : 'danger'}
        isBusy={isMutating}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveConfirmOpen(false)}
      />

      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title="Delete Project Permanently"
        message={`Permanently delete "${project.name}" along with its tasks and bugs? Historical activity logs will be preserved.`}
        confirmLabel="Delete Project"
        variant="danger"
        isBusy={isMutating}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
