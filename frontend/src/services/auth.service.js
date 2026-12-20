import api from './api.js';

export async function loginRequest(credentials) {
  const { data } = await api.post('/auth/login', credentials);
  return data.data.user;
}

export async function refreshRequest() {
  const { data } = await api.post('/auth/refresh');
  return data.data.user;
}

export async function logoutRequest() {
  const { data } = await api.post('/auth/logout');
  return data;
}

export async function getCurrentUserRequest(options = {}) {
  const { data } = await api.get('/auth/me', options);
  return data.data.user;
}
