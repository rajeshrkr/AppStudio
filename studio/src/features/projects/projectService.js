import { http } from '../../shared/api/httpClient';

export const projectService = {
  list: ({ page, pageSize, search, status }, signal) => http.get('/projects', { params: { page, pageSize, search, status }, signal }),
  get: (projectId, signal) => http.get(`/projects/${projectId}`, { signal }),
  create: (body) => http.post('/projects', body),
  update: (projectId, body) => http.put(`/projects/${projectId}`, body),
  remove: (projectId) => http.delete(`/projects/${projectId}`),
  getExecutionMode: (projectId) => http.get(`/projects/${projectId}/execution-mode`),
  saveExecutionMode: (projectId, body) => http.put(`/projects/${projectId}/execution-mode`, body),
  updateApiEndpoints: (projectId, body) => http.put(`/projects/${projectId}/api-endpoints`, body),
  updateSettings: (projectId, body) => http.put(`/projects/${projectId}/settings`, body),
  listIcons: (projectId) => http.get(`/projects/${projectId}/icons`),
  addIcon: (projectId, body) => http.post(`/projects/${projectId}/icons`,body),
  removeIcon: (projectId,id) => http.delete(`/projects/${projectId}/icons/${id}`),
  listVersions: (projectId, signal) => http.get(`/projects/${projectId}/versions`, { signal }),
  createVersion: (projectId, body) => http.post(`/projects/${projectId}/versions`, body),
};
