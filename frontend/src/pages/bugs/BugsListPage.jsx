import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { BugFormModal } from '../../components/bugs/BugFormModal.jsx';
import { BugTable } from '../../components/bugs/BugTable.jsx';
import { Pagination } from '../../components/common/Pagination.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { createBugRequest, listBugsRequest } from '../../services/bug.service.js';
import { listProjectsRequest } from '../../services/project.service.js';
import { BUG_SEVERITY_VALUES, BUG_STATUS_VALUES, ROLES } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';

const BUG_SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'severity:desc', label: 'Severity' },
  { value: 'title:asc', label: 'Title (A–Z)' },
];

export function BugsListPage() {
  const { user } = useAuth();
  const canAssign = user?.role === ROLES.ADMIN || user?.role === ROLES.PROJECT_MANAGER;
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPage = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const initialSort =
    searchParams.get('sortBy') && searchParams.get('sortOrder')
      ? `${searchParams.get('sortBy')}:${searchParams.get('sortOrder')}`
      : 'createdAt:desc';

  const [bugs, setBugs] = useState([]);
  const [meta, setMeta] = useState(null);
  const [projects, setProjects] = useState([]);
  const [page, setPage] = useState(initialPage);
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [projectFilter, setProjectFilter] = useState(searchParams.get('project') ?? '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? '');
  const [severityFilter, setSeverityFilter] = useState(searchParams.get('severity') ?? '');
  const [sortOption, setSortOption] = useState(
    BUG_SORT_OPTIONS.some((o) => o.value === initialSort) ? initialSort : 'createdAt:desc',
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
    if (severityFilter) {
      next.severity = severityFilter;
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
    severityFilter,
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

  const fetchBugs = useCallback(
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
        if (severityFilter) {
          params.severity = severityFilter;
        }
        const res = await listBugsRequest(params, { signal });
        setBugs(res.bugs);
        setMeta(res.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load bugs.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [page, debouncedSearch, projectFilter, statusFilter, severityFilter, sortBy, sortOrder],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchBugs(controller.signal);
    return () => controller.abort();
  }, [fetchBugs]);

  async function handleCreateSubmit(payload) {
    try {
      await createBugRequest(payload);
      setNotice('Bug reported successfully.');
      setPage(1);
      await fetchBugs();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to report bug.') };
    }
  }

  return (
    <div>
      <PageHeader
        title="Bugs"
        description="Report, triage, assign, and track software defects through resolution."
        actions={
          <button type="button" className="btn btn--primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            <span>Report Bug</span>
          </button>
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
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => fetchBugs()}>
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
            aria-label="Search bugs"
            placeholder="Search bugs..."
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
            {BUG_STATUS_VALUES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All severities</option>
            {BUG_SEVERITY_VALUES.map((s) => (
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
            {BUG_SORT_OPTIONS.map((opt) => (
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
            <span>Loading bugs...</span>
          </div>
        </div>
      ) : (
        <>
          <BugTable bugs={bugs} showProjectColumn />
          <Pagination meta={meta} onPageChange={setPage} />
        </>
      )}

      <BugFormModal
        isOpen={createOpen}
        mode="create"
        canAssign={canAssign}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateSubmit}
      />
    </div>
  );
}
