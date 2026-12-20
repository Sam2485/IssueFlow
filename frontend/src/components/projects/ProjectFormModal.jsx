import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.js';
import { listUsersRequest } from '../../services/user.service.js';
import { PROJECT_EDITABLE_STATUS_VALUES, PROJECT_STATUSES, ROLES } from '../../utils/constants.js';
import { validateProjectForm } from '../../utils/validators.js';
import { Modal } from '../common/Modal.jsx';

function toDateInputValue(value) {
  if (!value) {
    return '';
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  return d.toISOString().slice(0, 10);
}

export function ProjectFormModal({ isOpen, mode = 'create', project = null, onClose, onSubmit }) {
  const { user } = useAuth();
  const isEdit = mode === 'edit';
  const isAdmin = user?.role === ROLES.ADMIN;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [status, setStatus] = useState(PROJECT_STATUSES.ACTIVE);
  const [manager, setManager] = useState('');
  const [managerOptions, setManagerOptions] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setName(isEdit && project ? project.name : '');
    setDescription(isEdit && project ? (project.description ?? '') : '');
    setStartDate(isEdit && project ? toDateInputValue(project.startDate) : '');
    setDeadline(isEdit && project ? toDateInputValue(project.deadline) : '');
    setStatus(isEdit && project ? project.status : PROJECT_STATUSES.ACTIVE);
    setManager(isEdit && project?.manager?.id ? project.manager.id : (user?.id ?? ''));
    setFieldErrors({});
    setSubmitError(null);
  }, [isOpen, isEdit, project, user]);

  useEffect(() => {
    if (!isOpen || !isAdmin) {
      return undefined;
    }
    const controller = new AbortController();
    Promise.all([
      listUsersRequest(
        { role: ROLES.PROJECT_MANAGER, isActive: 'true', limit: 100 },
        { signal: controller.signal },
      ),
      listUsersRequest(
        { role: ROLES.ADMIN, isActive: 'true', limit: 100 },
        { signal: controller.signal },
      ),
    ])
      .then(([pms, admins]) => {
        const merged = [...pms.users, ...admins.users];
        setManagerOptions(merged);
      })
      .catch(() => {
        // Ignore abort / keep fallback
      });

    return () => controller.abort();
  }, [isOpen, isAdmin]);

  async function handleSubmit(event) {
    event.preventDefault();

    const errors = validateProjectForm({ name, startDate, deadline });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    const payload = {
      name: name.trim(),
      description: description.trim(),
      startDate,
      deadline,
      status,
    };

    if (isAdmin && manager) {
      payload.manager = manager;
    }

    const result = await onSubmit(payload);
    setIsSubmitting(false);

    if (result?.ok) {
      onClose();
    } else if (result?.error?.message) {
      setSubmitError(result.error.message);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      title={isEdit ? 'Edit Project' : 'New Project'}
      onClose={onClose}
      closeDisabled={isSubmitting}
      footer={
        <>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="project-form"
            className="btn btn--primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Project'}
          </button>
        </>
      }
    >
      {submitError && (
        <div className="alert alert--error mb-4" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{submitError}</div>
        </div>
      )}

      <form id="project-form" onSubmit={handleSubmit} noValidate className="grid-form">
        <div className="form-group grid-form__full">
          <label htmlFor="project-name" className="form-label form-label--required">
            Project name
          </label>
          <input
            id="project-name"
            type="text"
            className={`input ${fieldErrors.name ? 'input--error' : ''}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.name)}
            placeholder="e.g., IssueFlow Platform"
          />
          {fieldErrors.name && (
            <span className="form-error" role="alert">
              {fieldErrors.name}
            </span>
          )}
        </div>

        <div className="form-group grid-form__full">
          <label htmlFor="project-description" className="form-label">
            Description
          </label>
          <textarea
            id="project-description"
            className="textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
            placeholder="Summarize project scope and goals..."
          />
        </div>

        <div className="form-group">
          <label htmlFor="project-start-date" className="form-label form-label--required">
            Start date
          </label>
          <input
            id="project-start-date"
            type="date"
            className={`input ${fieldErrors.startDate ? 'input--error' : ''}`}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.startDate)}
          />
          {fieldErrors.startDate && (
            <span className="form-error" role="alert">
              {fieldErrors.startDate}
            </span>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="project-deadline" className="form-label form-label--required">
            Deadline
          </label>
          <input
            id="project-deadline"
            type="date"
            className={`input ${fieldErrors.deadline ? 'input--error' : ''}`}
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.deadline)}
          />
          {fieldErrors.deadline && (
            <span className="form-error" role="alert">
              {fieldErrors.deadline}
            </span>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="project-status" className="form-label">
            Status
          </label>
          <select
            id="project-status"
            className="select"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            disabled={isSubmitting}
          >
            {PROJECT_EDITABLE_STATUS_VALUES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {isAdmin && (
          <div className="form-group">
            <label htmlFor="project-manager" className="form-label">
              Project Manager
            </label>
            <select
              id="project-manager"
              className="select"
              value={manager}
              onChange={(e) => setManager(e.target.value)}
              disabled={isSubmitting}
            >
              {managerOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </form>
    </Modal>
  );
}
