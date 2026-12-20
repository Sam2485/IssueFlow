import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { APP_ROUTES } from '../../utils/constants.js';

export function ForbiddenPage() {
  return (
    <main className="error-page">
      <ShieldAlert size={40} className="text-danger" aria-hidden="true" />
      <span className="error-page__code">403</span>
      <h1>Access Denied</h1>
      <p className="text-secondary">Your account does not have permission to view this page.</p>
      <Link to={APP_ROUTES.OVERVIEW} className="btn btn--primary">
        Back to Overview
      </Link>
    </main>
  );
}
