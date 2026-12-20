import * as taskService from '../services/task.service.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createTaskController() {
  return {
    async listTasks(req, res) {
      const { tasks, meta } = await taskService.listTasks(req.validatedQuery, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Tasks retrieved successfully',
        data: { tasks },
        meta,
      });
    },

    async getTaskById(req, res) {
      const task = await taskService.getTaskById(req.params.id, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Task retrieved successfully',
        data: { task },
      });
    },

    async createTask(req, res) {
      const task = await taskService.createTask(req.body, req.user);
      return sendSuccess(res, {
        statusCode: 201,
        message: 'Task created successfully',
        data: { task },
      });
    },

    async updateTask(req, res) {
      const task = await taskService.updateTask(req.params.id, req.body, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Task updated successfully',
        data: { task },
      });
    },

    async updateTaskStatus(req, res) {
      const task = await taskService.updateTaskStatus(req.params.id, req.body, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Task status updated successfully',
        data: { task },
      });
    },

    async deleteTask(req, res) {
      await taskService.deleteTask(req.params.id, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Task deleted successfully',
        data: null,
      });
    },
  };
}
