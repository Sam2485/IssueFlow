import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pagination } from '../../components/common/Pagination.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { ProjectFormModal } from '../../components/projects/ProjectFormModal.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { createProjectRequest, listProjectsRequest } from '../../services/project.service.js';
import {
  PROJECT_STATUS_BADGE_VARIANTS,
  PROJECT_STATUS_VALUES,
  ROLES,
} from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { formatDate } from '../../utils/formatters.js';

const PROJECT_SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'deadline:asc', label: 'Deadline (soonest)' },
  { value: 'deadline:desc', label: 'Deadline (latest)' },
  { value: 'name:asc', label: 'Name (A–Z)' },
];

export function ProjectsListPage() {
  const { user } = useAuth();
  const canCreate = user?.role === ROLES.ADMIN || user?.role === ROLES.PROJECT_MANAGER;
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPage = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const initialSort =
    searchParams.get('sortBy') && searchParams.get('sortOrder')
      ? `${searchParams.get('sortBy')}:${searchParams.get('sortOrder')}`
      : 'createdAt:desc';

  const [projects, setProjects] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(initialPage);
  const [viewMode, setViewMode] = useState('grid');
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? '');
  const [sortOption, setSortOption] = useState(
    PROJECT_SORT_OPTIONS.some((o) => o.value === initialSort) ? initialSort : 'createdAt:desc',
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const debouncedSearch = useDebounce(searchInput, 300);
  const [sortBy, sortOrder] = sortOption.split(':');

  useEffect(() => {
    const next = {};
    if (page > 1) {
      next.page = String(page);
    }
    if (debouncedSearch.trim()) {
      next.search = debouncedSearch.trim();
    }
    if (statusFilter) {
      next.status = statusFilter;
    }
    if (sortOption !== 'createdAt:desc') {
      next.sortBy = sortBy;
      next.sortOrder = sortOrder;
    }
    setSearchParams(next, { replace: true });
  }, [page, debouncedSearch, statusFilter, sortOption, sortBy, sortOrder, setSearchParams]);

  const fetchProjects = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = { page, limit: 9, sortBy, sortOrder };
        if (debouncedSearch.trim()) {
          params.search = debouncedSearch.trim();
        }
        if (statusFilter) {
          params.status = statusFilter;
        }
        const res = await listProjectsRequest(params, { signal });
        setProjects(res.projects);
        setMeta(res.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load projects.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [page, debouncedSearch, statusFilter, sortBy, sortOrder],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchProjects(controller.signal);
    return () => controller.abort();
  }, [fetchProjects]);

  async function handleCreateSubmit(payload) {
    try {
      await createProjectRequest(payload);
      setNotice('Project created successfully.');
      setPage(1);
      await fetchProjects();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to create project.') };
    }
  }

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Track software initiatives, ownership, team membership, and delivery progress."
        actions={
          canCreate && (
            <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>New Project</span>
            </button>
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

      {error && (
        <div className="alert alert--error mb-4" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => fetchProjects()}
          >
            Retry
          </button>
        </div>
      )}

      <div className="filter-bar">
        <div className="filter-bar__search input-icon-wrapper">
          <Search size={15} className="input-icon-wrapper__icon" aria-hidden="true" />
          <input
            type="search"
            className="input"
            aria-label="Search projects"
            placeholder="Search projects..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {PROJECT_STATUS_VALUES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Sort by"
            value={sortOption}
            onChange={(e) => {
              setSortOption(e.target.value);
              setPage(1);
            }}
          >
            {PROJECT_SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1" role="group" aria-label="View toggle">
          <button
            type="button"
            className={`btn btn--icon btn--sm ${viewMode === 'grid' ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setViewMode('grid')}
            aria-label="Card view"
            aria-pressed={viewMode === 'grid'}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            className={`btn btn--icon btn--sm ${viewMode === 'table' ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setViewMode('table')}
            aria-label="Table view"
            aria-pressed={viewMode === 'table'}
          >
            <List size={15} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="card">
          <div className="card__body loading-state" role="status">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading projects...</span>
          </div>
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <FolderKanban size={22} />
          </span>
          <h2 className="empty-state__title">No projects found</h2>
          <p className="empty-state__description">
            {canCreate
              ? 'Create your first project or adjust the active filters.'
              : 'You have not been assigned to any projects yet.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid-projects">
          {projects.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className="card card--interactive flex flex-col"
            >
              <div className="card__body flex flex-col gap-3 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="card__title truncate">{project.name}</h2>
                  <span
                    className={`badge ${PROJECT_STATUS_BADGE_VARIANTS[project.status] ?? 'badge--neutral'}`}
                  >
                    {project.status}
                  </span>
                </div>

                <p className="text-body-sm text-secondary truncate">
                  {project.description || 'No description provided.'}
                </p>

                <div className="flex flex-col gap-1 mt-auto">
                  <div className="flex justify-between text-caption">
                    <span>Progress</span>
                    <span className="text-tabular font-medium">
                      {project.stats.progressPercent}% ({project.stats.completedTasks}/
                      {project.stats.totalTasks})
                    </span>
                  </div>
                  <progress
                    className={`progress-bar progress-bar--sm ${project.stats.progressPercent === 100 ? 'progress-bar--success' : ''}`}
                    value={project.stats.progressPercent}
                    max="100"
                  >
                    {project.stats.progressPercent}%
                  </progress>
                </div>

                <div className="flex items-center justify-between text-caption mt-2">
                  <span className="inline-flex items-center gap-1">
                    <Users size={13} aria-hidden="true" />
                    {project.memberCount} member{project.memberCount === 1 ? '' : 's'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-tabular">
                    <Calendar size={13} aria-hidden="true" />
                    {formatDate(project.deadline)}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Manager</th>
                <th>Status</th>
                <th>Members</th>
                <th>Progress</th>
                <th>Deadline</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr key={project.id}>
                  <td>
                    <Link to={`/projects/${project.id}`} className="text-link font-medium">
                      {project.name}
                    </Link>
                  </td>
                  <td className="text-secondary">{project.manager?.name ?? '—'}</td>
                  <td>
                    <span
                      className={`badge ${PROJECT_STATUS_BADGE_VARIANTS[project.status] ?? 'badge--neutral'}`}
                    >
                      {project.status}
                    </span>
                  </td>
                  <td className="text-tabular">{project.memberCount}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <progress
                        className={`progress-bar progress-bar--sm ${project.stats.progressPercent === 100 ? 'progress-bar--success' : ''}`}
                        value={project.stats.progressPercent}
                        max="100"
                      >
                        {project.stats.progressPercent}%
                      </progress>
                      <span className="text-caption text-tabular">
                        {project.stats.progressPercent}%
                      </span>
                    </div>
                  </td>
                  <td className="text-caption text-tabular">{formatDate(project.deadline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      <ProjectFormModal
        isOpen={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateSubmit}
      />
    </div>
  );
}
