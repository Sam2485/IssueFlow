import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Pencil,
  Plus,
  Search,
  UserCheck,
  UserMinus,
  Users as UsersIcon,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { UserFormModal } from '../../components/admin/UserFormModal.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';
import { Pagination } from '../../components/common/Pagination.jsx';
import { PageHeader } from '../../components/layout/PageHeader.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';
import {
  createUserRequest,
  listUsersRequest,
  updateUserRequest,
} from '../../services/user.service.js';
import { ROLE_BADGE_VARIANTS, ROLE_LABELS, ROLES } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { formatDateTime } from '../../utils/formatters.js';
import { getUserInitials } from '../../utils/validators.js';

const USER_SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name (A–Z)' },
  { value: 'name:desc', label: 'Name (Z–A)' },
  { value: 'email:asc', label: 'Email (A–Z)' },
  { value: 'lastLoginAt:desc', label: 'Last login' },
];

export function UsersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPage = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const initialSort =
    searchParams.get('sortBy') && searchParams.get('sortOrder')
      ? `${searchParams.get('sortBy')}:${searchParams.get('sortOrder')}`
      : 'createdAt:desc';

  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(initialPage);
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [roleFilter, setRoleFilter] = useState(searchParams.get('role') ?? '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('isActive') ?? '');
  const [sortOption, setSortOption] = useState(
    USER_SORT_OPTIONS.some((o) => o.value === initialSort) ? initialSort : 'createdAt:desc',
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusNotice, setStatusNotice] = useState(null);

  const [formState, setFormState] = useState({ open: false, mode: 'create', user: null });
  const [confirmUser, setConfirmUser] = useState(null);
  const [isToggling, setIsToggling] = useState(false);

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
    if (roleFilter) {
      next.role = roleFilter;
    }
    if (statusFilter) {
      next.isActive = statusFilter;
    }
    if (sortOption !== 'createdAt:desc') {
      next.sortBy = sortBy;
      next.sortOrder = sortOrder;
    }
    setSearchParams(next, { replace: true });
  }, [
    page,
    debouncedSearch,
    roleFilter,
    statusFilter,
    sortOption,
    sortBy,
    sortOrder,
    setSearchParams,
  ]);

  const fetchUsers = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = {
          page,
          limit: 10,
          sortBy,
          sortOrder,
        };
        if (debouncedSearch.trim()) {
          params.search = debouncedSearch.trim();
        }
        if (roleFilter) {
          params.role = roleFilter;
        }
        if (statusFilter) {
          params.isActive = statusFilter;
        }

        const result = await listUsersRequest(params, { signal });
        setUsers(result.users);
        setMeta(result.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        const parsed = extractApiError(err, 'Unable to load users.');
        setError(parsed.message);
      } finally {
        setIsLoading(false);
      }
    },
    [page, debouncedSearch, roleFilter, statusFilter, sortBy, sortOrder],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchUsers(controller.signal);
    return () => controller.abort();
  }, [fetchUsers]);

  function handleRoleFilterChange(value) {
    setRoleFilter(value);
    setPage(1);
  }

  function handleStatusFilterChange(value) {
    setStatusFilter(value);
    setPage(1);
  }

  function handleSearchChange(value) {
    setSearchInput(value);
    setPage(1);
  }

  async function handleFormSubmit(payload) {
    try {
      if (formState.mode === 'create') {
        await createUserRequest(payload);
        setStatusNotice({ type: 'success', message: 'User created successfully.' });
        setPage(1);
      } else {
        await updateUserRequest(formState.user.id, payload);
        setStatusNotice({ type: 'success', message: 'User updated successfully.' });
      }
      await fetchUsers();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to save user.') };
    }
  }

  async function handleConfirmToggle() {
    if (!confirmUser) {
      return;
    }

    setIsToggling(true);
    setError(null);
    const nextActive = !confirmUser.isActive;

    try {
      await updateUserRequest(confirmUser.id, { isActive: nextActive });
      setStatusNotice({
        type: 'success',
        message: nextActive
          ? `${confirmUser.name} has been reactivated.`
          : `${confirmUser.name} has been deactivated and active sessions were revoked.`,
      });
      setConfirmUser(null);
      await fetchUsers();
    } catch (err) {
      const parsed = extractApiError(err, 'Unable to update user status.');
      setError(parsed.message);
      setConfirmUser(null);
    } finally {
      setIsToggling(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Users"
        description="Manage workspace accounts, roles, and account access."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setFormState({ open: true, mode: 'create', user: null })}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add User</span>
          </button>
        }
      />

      {statusNotice && (
        <div className={`alert alert--${statusNotice.type} mb-4`} role="status" aria-live="polite">
          <div className="alert__content">{statusNotice.message}</div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setStatusNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert--error mb-4" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => fetchUsers()}>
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
            aria-label="Search users"
            placeholder="Search by name or email..."
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
          />
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => handleRoleFilterChange(e.target.value)}
          >
            <option value="">All roles</option>
            <option value={ROLES.ADMIN}>{ROLE_LABELS[ROLES.ADMIN]}</option>
            <option value={ROLES.PROJECT_MANAGER}>{ROLE_LABELS[ROLES.PROJECT_MANAGER]}</option>
            <option value={ROLES.DEVELOPER}>{ROLE_LABELS[ROLES.DEVELOPER]}</option>
          </select>
        </div>

        <div className="filter-bar__control">
          <select
            className="select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => handleStatusFilterChange(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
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
            {USER_SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="card">
          <div className="card__body loading-state" role="status" aria-live="polite">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading users...</span>
          </div>
        </div>
      ) : users.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <UsersIcon size={22} />
          </span>
          <h2 className="empty-state__title">No users found</h2>
          <p className="empty-state__description">
            Try adjusting your search or filters, or create a new workspace user.
          </p>
        </div>
      ) : (
        <>
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Job Title</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="avatar avatar--sm" aria-hidden="true">
                          {getUserInitials(u.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium truncate">{u.name}</div>
                          <div className="text-caption truncate">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="text-secondary">{u.jobTitle || '—'}</td>
                    <td>
                      <span className={`badge ${ROLE_BADGE_VARIANTS[u.role] ?? 'badge--neutral'}`}>
                        {ROLE_LABELS[u.role] ?? u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.isActive ? 'badge--success' : 'badge--danger'}`}>
                        <span className="badge__dot" />
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-caption text-tabular">{formatDateTime(u.lastLoginAt)}</td>
                    <td>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => setFormState({ open: true, mode: 'edit', user: u })}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className={`btn btn--sm ${u.isActive ? 'btn--danger-soft' : 'btn--secondary'}`}
                          onClick={() => setConfirmUser(u)}
                        >
                          {u.isActive ? (
                            <>
                              <UserMinus size={14} aria-hidden="true" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck size={14} aria-hidden="true" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination meta={meta} onPageChange={setPage} />
        </>
      )}

      <UserFormModal
        isOpen={formState.open}
        mode={formState.mode}
        user={formState.user}
        onClose={() => setFormState((prev) => ({ ...prev, open: false }))}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmUser)}
        title={confirmUser?.isActive ? 'Deactivate User' : 'Activate User'}
        message={
          confirmUser?.isActive
            ? `Deactivating ${confirmUser.name} will revoke all active sessions and prevent sign-in until reactivated.`
            : `Reactivating ${confirmUser?.name} will restore their ability to sign in.`
        }
        confirmLabel={confirmUser?.isActive ? 'Deactivate' : 'Activate'}
        variant={confirmUser?.isActive ? 'danger' : 'primary'}
        isBusy={isToggling}
        onConfirm={handleConfirmToggle}
        onCancel={() => setConfirmUser(null)}
      />
    </div>
  );
}
