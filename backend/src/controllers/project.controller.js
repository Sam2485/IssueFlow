import * as projectService from '../services/project.service.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createProjectController() {
  return {
    async listProjects(req, res) {
      const { projects, meta } = await projectService.listProjects(req.validatedQuery, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Projects retrieved successfully',
        data: { projects },
        meta,
      });
    },

    async getProjectById(req, res) {
      const project = await projectService.getProjectById(req.params.id, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Project retrieved successfully',
        data: { project },
      });
    },

    async createProject(req, res) {
      const project = await projectService.createProject(req.body, req.user);
      return sendSuccess(res, {
        statusCode: 201,
        message: 'Project created successfully',
        data: { project },
      });
    },

    async updateProject(req, res) {
      const project = await projectService.updateProject(req.params.id, req.body, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Project updated successfully',
        data: { project },
      });
    },

    async setProjectArchived(req, res) {
      const project = await projectService.setProjectArchived(
        req.params.id,
        req.body.archived,
        req.user,
      );
      return sendSuccess(res, {
        statusCode: 200,
        message: req.body.archived
          ? 'Project archived successfully'
          : 'Project unarchived successfully',
        data: { project },
      });
    },

    async deleteProject(req, res) {
      await projectService.deleteProject(req.params.id, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Project deleted successfully',
        data: null,
      });
    },

    async addMembers(req, res) {
      const project = await projectService.addMembers(req.params.id, req.body.userIds, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Project members updated successfully',
        data: { project },
      });
    },

    async removeMember(req, res) {
      const project = await projectService.removeMember(req.params.id, req.params.userId, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Member removed from project successfully',
        data: { project },
      });
    },

    async getProjectActivity(req, res) {
      const { activities, meta } = await projectService.getProjectActivity(
        req.params.id,
        req.validatedQuery,
        req.user,
      );
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Project activity retrieved successfully',
        data: { activities },
        meta,
      });
    },
  };
}
