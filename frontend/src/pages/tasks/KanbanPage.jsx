import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Columns3, Plus, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { KanbanBoard } from '../../components/tasks/KanbanBoard.jsx';
import { TaskFormModal } from '../../components/tasks/TaskFormModal.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { getProjectByIdRequest, listProjectsRequest } from '../../services/project.service.js';
import { createTaskRequest, listTasksRequest } from '../../services/task.service.js';
import { PROJECT_STATUSES, ROLES, TASK_PRIORITY_VALUES } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';

export function KanbanPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialProjectRef = useRef(searchParams.get('project') ?? '');

  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectRef.current);
  const [selectedProject, setSelectedProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [tasksTotal, setTasksTotal] = useState(0);
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [priorityFilter, setPriorityFilter] = useState(searchParams.get('priority') ?? '');
  const [assigneeFilter, setAssigneeFilter] = useState(searchParams.get('assignee') ?? '');
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [error, setError] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const debouncedSearch = useDebounce(searchInput, 250);

  useEffect(() => {
    const next = {};
    if (selectedProjectId) {
      next.project = selectedProjectId;
    }
    if (debouncedSearch.trim()) {
      next.search = debouncedSearch.trim();
    }
    if (priorityFilter) {
      next.priority = priorityFilter;
    }
    if (assigneeFilter) {
      next.assignee = assigneeFilter;
    }
    setSearchParams(next, { replace: true });
  }, [selectedProjectId, debouncedSearch, priorityFilter, assigneeFilter, setSearchParams]);

  const urlProjectParam = searchParams.get('project') ?? '';
  const prevUrlProjectRef = useRef(urlProjectParam);
  useEffect(() => {
    if (urlProjectParam !== prevUrlProjectRef.current) {
      prevUrlProjectRef.current = urlProjectParam;
      if (urlProjectParam && urlProjectParam !== selectedProjectId) {
        setSelectedProjectId(urlProjectParam);
      }
    }
  }, [urlProjectParam, selectedProjectId]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingProjects(true);
    listProjectsRequest(
      { limit: 100, sortBy: 'name', sortOrder: 'asc' },
      { signal: controller.signal },
    )
      .then((res) => {
        setProjects(res.projects);
        if (res.projects.length > 0 && !initialProjectRef.current) {
          const defaultProject =
            res.projects.find((p) => p.status !== PROJECT_STATUSES.ARCHIVED) ?? res.projects[0];
          setSelectedProjectId(defaultProject.id);
        }
      })
      .catch((err) => {
        if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
          setError(extractApiError(err, 'Unable to load projects.').message);
        }
      })
      .finally(() => setIsLoadingProjects(false));

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedProjectId) {
      setSelectedProject(null);
      return undefined;
    }
    const controller = new AbortController();
    getProjectByIdRequest(selectedProjectId, { signal: controller.signal })
      .then((projectDoc) => setSelectedProject(projectDoc))
      .catch((err) => {
        if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
          setError(extractApiError(err, 'Unable to load project details.').message);
        }
      });

    return () => controller.abort();
  }, [selectedProjectId]);

  const loadTasks = useCallback(
    async (signal) => {
      if (!selectedProjectId) {
        setTasks([]);
        return;
      }

      setIsLoadingTasks(true);
      setError(null);
      try {
        const params = {
          project: selectedProjectId,
          limit: 100,
          sortBy: 'position',
          sortOrder: 'asc',
        };
        if (debouncedSearch.trim()) {
          params.search = debouncedSearch.trim();
        }
        if (priorityFilter) {
          params.priority = priorityFilter;
        }
        if (assigneeFilter) {
          params.assignee = assigneeFilter;
        }
        const tasksRes = await listTasksRequest(params, { signal });
        setTasks(tasksRes.tasks);
        setTasksTotal(tasksRes.pagination?.total ?? tasksRes.tasks.length);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load Kanban board.').message);
      } finally {
        setIsLoadingTasks(false);
      }
    },
    [selectedProjectId, debouncedSearch, priorityFilter, assigneeFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTasks(controller.signal);
    return () => controller.abort();
  }, [loadTasks]);

  const isArchived = selectedProject?.status === PROJECT_STATUSES.ARCHIVED;
  const canManage =
    Boolean(selectedProject) &&
    (user?.role === ROLES.ADMIN ||
      (user?.role === ROLES.PROJECT_MANAGER && selectedProject.manager?.id === user?.id));

  const assigneeOptions = useMemo(() => {
    if (!selectedProject) {
      return [];
    }
    const map = new Map();
    if (selectedProject.manager?.id) {
      map.set(selectedProject.manager.id, selectedProject.manager);
    }
    for (const m of selectedProject.members ?? []) {
      if (m?.id) {
        map.set(m.id, m);
      }
    }
    return [...map.values()];
  }, [selectedProject]);

  function handleProjectChange(nextId) {
    setSelectedProjectId(nextId);
    setPriorityFilter('');
    setAssigneeFilter('');
    setSearchInput('');
  }

  async function handleCreateSubmit(payload) {
    try {
      await createTaskRequest(payload);
      await loadTasks();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to create task.') };
    }
  }

  const hasActiveFilter = Boolean(debouncedSearch.trim() || priorityFilter || assigneeFilter);

  return (
    <div>
      <PageHeader
        title="Kanban Board"
        description="Visualize task workflow, drag cards across stages, and maintain column ordering."
        actions={
          canManage &&
          !isArchived && (
            <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              <span>New Task</span>
            </button>
          )
        }
      />

      {error && (
        <div className="alert alert--error mb-4" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => loadTasks()}>
            Retry
          </button>
        </div>
      )}

      {isArchived && (
        <div className="alert alert--warning mb-4" role="status">
          <div className="alert__content">
            This project is archived and read-only. Task movement is disabled.
          </div>
        </div>
      )}

      {tasksTotal > tasks.length && (
        <div className="alert alert--warning mb-4" role="status">
          <div className="alert__content">
            Showing the first {tasks.length} of {tasksTotal} tasks. Use filters or the Tasks list to
            view all items.
          </div>
        </div>
      )}

      {hasActiveFilter && !isArchived && (
        <div className="alert alert--info mb-4" role="status">
          <div className="alert__content">
            Filters are active. Moving cards between columns updates their status; clear filters to
            reorder cards within a column.
          </div>
        </div>
      )}

      <div className="filter-bar">
        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Select project"
            value={selectedProjectId}
            onChange={(e) => handleProjectChange(e.target.value)}
            disabled={isLoadingProjects || projects.length === 0}
          >
            {projects.length === 0 ? (
              <option value="">No projects available</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.status === PROJECT_STATUSES.ARCHIVED ? ' (Archived)' : ''}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="filter-bar__search input-icon-wrapper">
          <Search size={15} className="input-icon-wrapper__icon" aria-hidden="true" />
          <input
            type="search"
            className="input"
            aria-label="Filter tasks by keyword"
            placeholder="Filter tasks..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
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
            aria-label="Filter by assignee"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
          >
            <option value="">All assignees</option>
            {assigneeOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoadingProjects || isLoadingTasks || (selectedProjectId && !selectedProject && !error) ? (
        <div className="card">
          <div className="card__body loading-state" role="status">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading Kanban board...</span>
          </div>
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <Columns3 size={22} />
          </span>
          <h2 className="empty-state__title">No projects available</h2>
          <p className="empty-state__description">
            Once you manage or join a project, its Kanban board will appear here.
          </p>
        </div>
      ) : (
        <KanbanBoard
          tasks={tasks}
          onTasksChange={setTasks}
          user={user}
          projectManagerId={selectedProject?.manager?.id}
          isArchived={isArchived}
          isFiltered={hasActiveFilter}
          onMoveSuccess={() => {
            if (hasActiveFilter) {
              loadTasks();
            }
          }}
        />
      )}

      {selectedProject && (
        <TaskFormModal
          isOpen={createOpen}
          mode="create"
          fixedProject={selectedProject}
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreateSubmit}
        />
      )}
    </div>
  );
}
