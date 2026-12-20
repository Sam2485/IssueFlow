import { Link } from 'react-router-dom';
import { APP_ROUTES } from '../../utils/constants.js';

export function NotFoundPage() {
  return (
    <main className="error-page">
      <span className="error-page__code">404</span>
      <h1>Page Not Found</h1>
      <p className="text-secondary">The page you are looking for does not exist or has moved.</p>
      <Link to={APP_ROUTES.OVERVIEW} className="btn btn--primary">
        Back to Overview
      </Link>
    </main>
  );
}
