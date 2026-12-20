import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { APP_ROUTES } from '../utils/constants.js';

export function RoleRoute({ allowedRoles }) {
  const { user } = useAuth();

  if (!user || !allowedRoles.includes(user.role)) {
    return <Navigate to={APP_ROUTES.FORBIDDEN} replace />;
  }

  return <Outlet />;
}
