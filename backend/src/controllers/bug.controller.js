import * as bugService from '../services/bug.service.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createBugController() {
  return {
    async listBugs(req, res) {
      const { bugs, meta } = await bugService.listBugs(req.validatedQuery, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Bugs retrieved successfully',
        data: { bugs },
        meta,
      });
    },

    async getBugById(req, res) {
      const bug = await bugService.getBugById(req.params.id, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Bug retrieved successfully',
        data: { bug },
      });
    },

    async createBug(req, res) {
      const bug = await bugService.createBug(req.body, req.user);
      return sendSuccess(res, {
        statusCode: 201,
        message: 'Bug reported successfully',
        data: { bug },
      });
    },

    async updateBug(req, res) {
      const bug = await bugService.updateBug(req.params.id, req.body, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Bug updated successfully',
        data: { bug },
      });
    },

    async updateBugStatus(req, res) {
      const bug = await bugService.updateBugStatus(req.params.id, req.body, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Bug status updated successfully',
        data: { bug },
      });
    },

    async deleteBug(req, res) {
      await bugService.deleteBug(req.params.id, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Bug deleted successfully',
        data: null,
      });
    },
  };
}
