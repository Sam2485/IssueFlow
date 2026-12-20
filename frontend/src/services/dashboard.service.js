import api from './api.js';
import { ROLES } from '../utils/constants.js';

const DASHBOARD_PATHS = Object.freeze({
  [ROLES.ADMIN]: '/dashboard/admin',
  [ROLES.PROJECT_MANAGER]: '/dashboard/manager',
  [ROLES.DEVELOPER]: '/dashboard/developer',
});

export async function getDashboardRequest(role, params = {}, options = {}) {
  const path = DASHBOARD_PATHS[role];
  if (!path) {
    throw new Error(`Unsupported dashboard role: ${role}`);
  }
  const { data } = await api.get(path, { params, ...options });
  return data.data.dashboard;
}
