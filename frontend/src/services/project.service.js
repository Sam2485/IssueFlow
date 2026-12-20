import api from './api.js';

export async function listProjectsRequest(params = {}, options = {}) {
  const { data } = await api.get('/projects', { params, ...options });
  return { projects: data.data.projects, meta: data.meta };
}

export async function getProjectByIdRequest(id, options = {}) {
  const { data } = await api.get(`/projects/${id}`, options);
  return data.data.project;
}

export async function createProjectRequest(payload) {
  const { data } = await api.post('/projects', payload);
  return data.data.project;
}

export async function updateProjectRequest(id, payload) {
  const { data } = await api.patch(`/projects/${id}`, payload);
  return data.data.project;
}

export async function setProjectArchivedRequest(id, archived) {
  const { data } = await api.patch(`/projects/${id}/archive`, { archived });
  return data.data.project;
}

export async function deleteProjectRequest(id) {
  const { data } = await api.delete(`/projects/${id}`);
  return data;
}

export async function addProjectMembersRequest(id, userIds) {
  const { data } = await api.post(`/projects/${id}/members`, { userIds });
  return data.data.project;
}

export async function removeProjectMemberRequest(id, userId) {
  const { data } = await api.delete(`/projects/${id}/members/${userId}`);
  return data.data.project;
}

export async function getProjectActivityRequest(id, params = {}, options = {}) {
  const { data } = await api.get(`/projects/${id}/activity`, { params, ...options });
  return { activities: data.data.activities, meta: data.meta };
}
