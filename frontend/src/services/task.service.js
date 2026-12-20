import api from './api.js';

export async function listTasksRequest(params = {}, options = {}) {
  const { data } = await api.get('/tasks', { params, ...options });
  return { tasks: data.data.tasks, meta: data.meta };
}

export async function getTaskByIdRequest(id, options = {}) {
  const { data } = await api.get(`/tasks/${id}`, options);
  return data.data.task;
}

export async function createTaskRequest(payload) {
  const { data } = await api.post('/tasks', payload);
  return data.data.task;
}

export async function updateTaskRequest(id, payload) {
  const { data } = await api.patch(`/tasks/${id}`, payload);
  return data.data.task;
}

export async function updateTaskStatusRequest(id, payload) {
  const { data } = await api.patch(`/tasks/${id}/status`, payload);
  return data.data.task;
}

export async function deleteTaskRequest(id) {
  const { data } = await api.delete(`/tasks/${id}`);
  return data;
}
