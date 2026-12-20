import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Pagination } from '../../components/common/Pagination.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { TaskFormModal } from '../../components/tasks/TaskFormModal.jsx';
import { TaskTable } from '../../components/tasks/TaskTable.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { listProjectsRequest } from '../../services/project.service.js';
import { createTaskRequest, listTasksRequest } from '../../services/task.service.js';
import { ROLES, TASK_PRIORITY_VALUES, TASK_STATUS_VALUES } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';

const TASK_SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'deadline:asc', label: 'Deadline (soonest)' },
  { value: 'deadline:desc', label: 'Deadline (latest)' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'title:asc', label: 'Title (A–Z)' },
];

export function TasksListPage() {
  const { user } = useAuth();
  const canCreate = user?.role === ROLES.ADMIN || user?.role === ROLES.PROJECT_MANAGER;
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPage = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const initialSort =
    searchParams.get('sortBy') && searchParams.get('sortOrder')
      ? `${searchParams.get('sortBy')}:${searchParams.get('sortOrder')}`
      : 'createdAt:desc';

  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState(null);
  const [projects, setProjects] = useState([]);
  const [page, setPage] = useState(initialPage);
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [projectFilter, setProjectFilter] = useState(searchParams.get('project') ?? '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? '');
  const [priorityFilter, setPriorityFilter] = useState(searchParams.get('priority') ?? '');
  const [overdueFilter, setOverdueFilter] = useState(searchParams.get('overdue') ?? '');
  const [sortOption, setSortOption] = useState(
    TASK_SORT_OPTIONS.some((o) => o.value === initialSort) ? initialSort : 'createdAt:desc',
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
    if (projectFilter) {
      next.project = projectFilter;
    }
    if (statusFilter) {
      next.status = statusFilter;
    }
    if (priorityFilter) {
      next.priority = priorityFilter;
    }
    if (overdueFilter) {
      next.overdue = overdueFilter;
    }
    if (sortOption !== 'createdAt:desc') {
      next.sortBy = sortBy;
      next.sortOrder = sortOrder;
    }
    setSearchParams(next, { replace: true });
  }, [
    page,
    debouncedSearch,
    projectFilter,
    statusFilter,
    priorityFilter,
    overdueFilter,
    sortOption,
    sortBy,
    sortOrder,
    setSearchParams,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    listProjectsRequest({ limit: 100 }, { signal: controller.signal })
      .then((res) => setProjects(res.projects))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const fetchTasks = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = { page, limit: 10, sortBy, sortOrder };
        if (debouncedSearch.trim()) {
          params.search = debouncedSearch.trim();
        }
        if (projectFilter) {
          params.project = projectFilter;
        }
        if (statusFilter) {
          params.status = statusFilter;
        }
        if (priorityFilter) {
          params.priority = priorityFilter;
        }
        if (overdueFilter) {
          params.overdue = overdueFilter;
        }
        const res = await listTasksRequest(params, { signal });
        setTasks(res.tasks);
        setMeta(res.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load tasks.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [
      page,
      debouncedSearch,
      projectFilter,
      statusFilter,
      priorityFilter,
      overdueFilter,
      sortBy,
      sortOrder,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchTasks(controller.signal);
    return () => controller.abort();
  }, [fetchTasks]);

  async function handleCreateSubmit(payload) {
    try {
      await createTaskRequest(payload);
      setNotice('Task created successfully.');
      setPage(1);
      await fetchTasks();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to create task.') };
    }
  }

  return (
    <div>
      <PageHeader
        title="Tasks"
        description="Track deliverables, assignments, priorities, deadlines, and review workflow."
        actions={
          canCreate && (
            <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>New Task</span>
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
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => fetchTasks()}>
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
            aria-label="Search tasks"
            placeholder="Search tasks..."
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
            aria-label="Filter by project"
            value={projectFilter}
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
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
            {TASK_STATUS_VALUES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All priorities</option>
            {TASK_PRIORITY_VALUES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by overdue"
            value={overdueFilter}
            onChange={(e) => {
              setOverdueFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Any deadline</option>
            <option value="true">Overdue only</option>
            <option value="false">Not overdue</option>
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
            {TASK_SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="card">
          <div className="card__body loading-state" role="status">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading tasks...</span>
          </div>
        </div>
      ) : (
        <>
          <TaskTable tasks={tasks} showProjectColumn />
          <Pagination meta={meta} onPageChange={setPage} />
        </>
      )}

      <TaskFormModal
        isOpen={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateSubmit}
      />
    </div>
  );
}
