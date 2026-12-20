import { useEffect, useState } from 'react';
import { AlertCircle, Trash2, UserPlus, Users } from 'lucide-react';
import {
  addProjectMembersRequest,
  removeProjectMemberRequest,
} from '../../services/project.service.js';
import { listUsersRequest } from '../../services/user.service.js';
import { ROLE_BADGE_VARIANTS, ROLE_LABELS } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { getUserInitials } from '../../utils/validators.js';
import { ConfirmDialog } from '../common/ConfirmDialog.jsx';

export function ProjectMembersPanel({ project, canManage, isArchived, onProjectUpdated }) {
  const [availableUsers, setAvailableUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!canManage || isArchived) {
      return undefined;
    }

    const controller = new AbortController();
    listUsersRequest({ isActive: 'true', limit: 100 }, { signal: controller.signal })
      .then((res) => setAvailableUsers(res.users))
      .catch(() => {
        // Ignore cancellation
      });

    return () => controller.abort();
  }, [canManage, isArchived]);

  const memberIds = new Set((project.members ?? []).map((m) => m.id));
  const addableUsers = availableUsers.filter((u) => !memberIds.has(u.id));

  async function handleAddMember(event) {
    event.preventDefault();
    if (!selectedUserId) {
      return;
    }

    setIsAdding(true);
    setError(null);
    setNotice(null);

    try {
      const updated = await addProjectMembersRequest(project.id, [selectedUserId]);
      setSelectedUserId('');
      setNotice('Member added to project.');
      onProjectUpdated(updated);
    } catch (err) {
      setError(extractApiError(err, 'Unable to add member.').message);
    } finally {
      setIsAdding(false);
    }
  }

  async function handleConfirmRemove() {
    if (!removeTarget) {
      return;
    }

    setIsRemoving(true);
    setError(null);
    setNotice(null);

    try {
      const updated = await removeProjectMemberRequest(project.id, removeTarget.id);
      setNotice(`${removeTarget.name} removed from project.`);
      setRemoveTarget(null);
      onProjectUpdated(updated);
    } catch (err) {
      setError(extractApiError(err, 'Unable to remove member.').message);
      setRemoveTarget(null);
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
      )}

      {notice && (
        <div className="alert alert--success" role="status">
          <div className="alert__content">{notice}</div>
        </div>
      )}

      {canManage && !isArchived && (
        <form onSubmit={handleAddMember} className="card">
          <div className="card__body filter-bar">
            <div className="filter-bar__search">
              <label htmlFor="add-member-select" className="sr-only">
                Select user to add
              </label>
              <select
                id="add-member-select"
                className="select"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                disabled={isAdding || addableUsers.length === 0}
              >
                <option value="">
                  {addableUsers.length === 0
                    ? 'All active users are already members'
                    : 'Select a user to add...'}
                </option>
                {addableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({ROLE_LABELS[u.role] ?? u.role})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={!selectedUserId || isAdding}
            >
              <UserPlus size={15} aria-hidden="true" />
              <span>{isAdding ? 'Adding...' : 'Add Member'}</span>
            </button>
          </div>
        </form>
      )}

      {!project.members || project.members.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <Users size={22} />
          </span>
          <h3 className="empty-state__title">No team members yet</h3>
          <p className="empty-state__description">
            Add active team members to collaborate and receive assigned tasks or bugs.
          </p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Job Title</th>
                <th>Role</th>
                {canManage && !isArchived && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {project.members.map((member) => (
                <tr key={member.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <span className="avatar avatar--sm" aria-hidden="true">
                        {getUserInitials(member.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="font-medium truncate">{member.name}</div>
                        <div className="text-caption truncate">{member.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="text-secondary">{member.jobTitle || '—'}</td>
                  <td>
                    <span
                      className={`badge ${ROLE_BADGE_VARIANTS[member.role] ?? 'badge--neutral'}`}
                    >
                      {ROLE_LABELS[member.role] ?? member.role}
                    </span>
                  </td>
                  {canManage && !isArchived && (
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn--danger-soft btn--sm"
                        onClick={() => setRemoveTarget(member)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(removeTarget)}
        title="Remove Project Member"
        message={`Remove ${removeTarget?.name} from "${project.name}"? Removal is blocked if they have open assigned tasks or bugs.`}
        confirmLabel="Remove"
        variant="danger"
        isBusy={isRemoving}
        onConfirm={handleConfirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
