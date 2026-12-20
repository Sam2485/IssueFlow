import * as userService from '../services/user.service.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createUserController() {
  return {
    async listUsers(req, res) {
      const { users, meta } = await userService.listUsers(req.validatedQuery, req.user);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Users retrieved successfully',
        data: { users },
        meta,
      });
    },

    async getUserById(req, res) {
      const user = await userService.getUserById(req.params.id);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'User retrieved successfully',
        data: { user },
      });
    },

    async createUser(req, res) {
      const user = await userService.createUser(req.body);
      return sendSuccess(res, {
        statusCode: 201,
        message: 'User created successfully',
        data: { user },
      });
    },

    async updateUser(req, res) {
      const user = await userService.updateUser(req.params.id, req.body);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'User updated successfully',
        data: { user },
      });
    },
  };
}
