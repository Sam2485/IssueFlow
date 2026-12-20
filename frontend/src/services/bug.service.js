import api from './api.js';

export async function listBugsRequest(params = {}, options = {}) {
  const { data } = await api.get('/bugs', { params, ...options });
  return { bugs: data.data.bugs, meta: data.meta };
}

export async function getBugByIdRequest(id, options = {}) {
  const { data } = await api.get(`/bugs/${id}`, options);
  return data.data.bug;
}

export async function createBugRequest(payload) {
  const { data } = await api.post('/bugs', payload);
  return data.data.bug;
}

export async function updateBugRequest(id, payload) {
  const { data } = await api.patch(`/bugs/${id}`, payload);
  return data.data.bug;
}

export async function updateBugStatusRequest(id, payload) {
  const { data } = await api.patch(`/bugs/${id}/status`, payload);
  return data.data.bug;
}

export async function deleteBugRequest(id) {
  const { data } = await api.delete(`/bugs/${id}`);
  return data;
}
