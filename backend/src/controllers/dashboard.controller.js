import * as dashboardService from '../services/dashboard.service.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createDashboardController() {
  return {
    async getAdminDashboard(req, res) {
      const dashboard = await dashboardService.getAdminDashboard(req.validatedQuery);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Admin dashboard retrieved successfully',
        data: { dashboard },
      });
    },

    async getManagerDashboard(req, res) {
      const dashboard = await dashboardService.getManagerDashboard(req.user, req.validatedQuery);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Project manager dashboard retrieved successfully',
        data: { dashboard },
      });
    },

    async getDeveloperDashboard(req, res) {
      const dashboard = await dashboardService.getDeveloperDashboard(req.user, req.validatedQuery);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Developer dashboard retrieved successfully',
        data: { dashboard },
      });
    },
  };
}
