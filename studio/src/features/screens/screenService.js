import { http } from '../../shared/api/httpClient';

export const screenService = {
  listForProject: (projectId, { page, pageSize, search, status }, signal) =>
    http.get(`/projects/${projectId}/screens`, { params: { page, pageSize, search, status }, signal }),
  listAll: ({ page, pageSize, search, status, projectId }, signal) => http.get('/screens', { params: { page, pageSize, search, status, projectId }, signal }),
  get: (screenId, signal) => http.get(`/screens/${screenId}`, { signal }),
  create: (projectId, body) => http.post(`/projects/${projectId}/screens`, body),
  update: (screenId, body) => http.put(`/screens/${screenId}`, body),
  remove: (screenId) => http.delete(`/screens/${screenId}`),
};
