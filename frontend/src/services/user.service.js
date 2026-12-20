import api from './api.js';

export async function listUsersRequest(params = {}, options = {}) {
  const { data } = await api.get('/users', { params, ...options });
  return { users: data.data.users, meta: data.meta };
}

export async function getUserByIdRequest(id) {
  const { data } = await api.get(`/users/${id}`);
  return data.data.user;
}

export async function createUserRequest(payload) {
  const { data } = await api.post('/users', payload);
  return data.data.user;
}

export async function updateUserRequest(id, payload) {
  const { data } = await api.patch(`/users/${id}`, payload);
  return data.data.user;
}
