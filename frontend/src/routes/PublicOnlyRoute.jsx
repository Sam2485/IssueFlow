import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../components/common/LoadingScreen.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { APP_ROUTES } from '../utils/constants.js';
import { getSafeRedirectPath } from '../utils/validators.js';

export function PublicOnlyRoute() {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <LoadingScreen />;
  }

  if (isAuthenticated) {
    const target = getSafeRedirectPath(location.state, APP_ROUTES.OVERVIEW);
    return <Navigate to={target} replace />;
  }

  return <Outlet />;
}
