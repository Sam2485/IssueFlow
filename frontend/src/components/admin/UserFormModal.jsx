import { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { ROLE_LABELS, ROLES } from '../../utils/constants.js';
import { validateUserForm } from '../../utils/validators.js';
import { Modal } from '../common/Modal.jsx';

export function UserFormModal({ isOpen, mode = 'create', user = null, onClose, onSubmit }) {
  const isEdit = mode === 'edit';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState(ROLES.DEVELOPER);
  const [jobTitle, setJobTitle] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setName(isEdit && user ? user.name : '');
    setEmail(isEdit && user ? user.email : '');
    setPassword('');
    setRole(isEdit && user ? user.role : ROLES.DEVELOPER);
    setJobTitle(isEdit && user ? (user.jobTitle ?? '') : '');
    setShowPassword(false);
    setFieldErrors({});
    setSubmitError(null);
  }, [isOpen, isEdit, user]);

  async function handleSubmit(event) {
    event.preventDefault();

    const errors = validateUserForm({ mode, name, email, password });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    const payload = isEdit
      ? {
          name: name.trim(),
          role,
          jobTitle: jobTitle.trim(),
        }
      : {
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          jobTitle: jobTitle.trim(),
        };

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
      title={isEdit ? 'Edit User' : 'Create User'}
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
            form="user-form"
            className="btn btn--primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create User'}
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

      <form id="user-form" onSubmit={handleSubmit} noValidate className="grid-form">
        <div className="form-group grid-form__full">
          <label htmlFor="user-name" className="form-label form-label--required">
            Full name
          </label>
          <input
            id="user-name"
            type="text"
            className={`input ${fieldErrors.name ? 'input--error' : ''}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.name)}
            placeholder="Alex Rivera"
          />
          {fieldErrors.name && (
            <span className="form-error" role="alert">
              {fieldErrors.name}
            </span>
          )}
        </div>

        <div className="form-group grid-form__full">
          <label htmlFor="user-email" className="form-label form-label--required">
            Email address
          </label>
          <input
            id="user-email"
            type="email"
            className={`input ${fieldErrors.email ? 'input--error' : ''}`}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isEdit || isSubmitting}
            aria-invalid={Boolean(fieldErrors.email)}
            placeholder="alex@company.com"
          />
          {isEdit && <span className="form-hint">Email address cannot be changed.</span>}
          {fieldErrors.email && (
            <span className="form-error" role="alert">
              {fieldErrors.email}
            </span>
          )}
        </div>

        {!isEdit && (
          <div className="form-group grid-form__full">
            <label htmlFor="user-password" className="form-label form-label--required">
              Temporary password
            </label>
            <div className="password-field">
              <input
                id="user-password"
                type={showPassword ? 'text' : 'password'}
                className={`input ${fieldErrors.password ? 'input--error' : ''}`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.password)}
                placeholder="Minimum 8 characters"
              />
              <button
                type="button"
                className="password-field__toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={isSubmitting}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {fieldErrors.password && (
              <span className="form-error" role="alert">
                {fieldErrors.password}
              </span>
            )}
          </div>
        )}

        <div className="form-group">
          <label htmlFor="user-role" className="form-label form-label--required">
            Role
          </label>
          <select
            id="user-role"
            className="select"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            disabled={isSubmitting}
          >
            <option value={ROLES.DEVELOPER}>{ROLE_LABELS[ROLES.DEVELOPER]}</option>
            <option value={ROLES.PROJECT_MANAGER}>{ROLE_LABELS[ROLES.PROJECT_MANAGER]}</option>
            <option value={ROLES.ADMIN}>{ROLE_LABELS[ROLES.ADMIN]}</option>
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="user-job-title" className="form-label">
            Job title
          </label>
          <input
            id="user-job-title"
            type="text"
            className="input"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            disabled={isSubmitting}
            placeholder="e.g., Backend Engineer"
          />
        </div>
      </form>
    </Modal>
  );
}
