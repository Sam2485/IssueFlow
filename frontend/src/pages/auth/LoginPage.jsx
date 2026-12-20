import { useState } from 'react';
import { AlertCircle, Eye, EyeOff, FolderKanban } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { APP_ROUTES } from '../../utils/constants.js';
import { getSafeRedirectPath, validateLoginForm } from '../../utils/validators.js';

export function LoginPage() {
  const { login, isSubmitting, authError, clearError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  function handleEmailChange(event) {
    setEmail(event.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: undefined }));
    }
    if (authError) {
      clearError();
    }
  }

  function handlePasswordChange(event) {
    setPassword(event.target.value);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    }
    if (authError) {
      clearError();
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const errors = validateLoginForm({ email, password });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const result = await login({ email, password });
    if (result.ok) {
      const destination = getSafeRedirectPath(location.state, APP_ROUTES.OVERVIEW);
      navigate(destination, { replace: true });
    }
  }

  const isSubmitDisabled = isSubmitting || !email.trim() || !password;

  return (
    <main className="auth-layout">
      <section className="auth-card" aria-labelledby="login-heading">
        <div className="auth-brand">
          <span className="auth-brand__mark" aria-hidden="true">
            <FolderKanban size={22} />
          </span>
          <h1 id="login-heading" className="auth-brand__title">
            IssueFlow
          </h1>
          <p className="auth-brand__subtitle">Sign in to manage projects, tasks, and bugs</p>
        </div>

        {authError && (
          <div className="alert alert--error mb-4" role="alert">
            <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
            <div className="alert__content">{authError}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="form-group">
            <label htmlFor="login-email" className="form-label form-label--required">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              className={`input ${fieldErrors.email ? 'input--error' : ''}`}
              placeholder="name@company.com"
              value={email}
              onChange={handleEmailChange}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
            />
            {fieldErrors.email && (
              <span id="login-email-error" className="form-error" role="alert">
                {fieldErrors.email}
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="login-password" className="form-label form-label--required">
              Password
            </label>
            <div className="password-field">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className={`input ${fieldErrors.password ? 'input--error' : ''}`}
                placeholder="Enter your password"
                value={password}
                onChange={handlePasswordChange}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              />
              <button
                type="button"
                className="password-field__toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={isSubmitting}
              >
                {showPassword ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password && (
              <span id="login-password-error" className="form-error" role="alert">
                {fieldErrors.password}
              </span>
            )}
          </div>

          <button
            type="submit"
            className="btn btn--primary btn--block mt-2"
            disabled={isSubmitDisabled}
          >
            {isSubmitting ? (
              <>
                <span className="spinner spinner--sm" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              'Sign in'
            )}
          </button>
        </form>

        <p className="auth-footer-note">
          Accounts are provisioned by your workspace administrator.
        </p>
      </section>
    </main>
  );
}
