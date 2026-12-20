import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../components/common/LoadingScreen.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { APP_ROUTES } from '../utils/constants.js';

export function ProtectedRoute() {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    const intended = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={APP_ROUTES.LOGIN} state={{ from: intended }} replace />;
  }

  return <Outlet />;
}
