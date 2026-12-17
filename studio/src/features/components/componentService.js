import { http } from '../../shared/api/httpClient';

export const componentService = {
  releases: () => http.get('/components/releases'),
  publishRelease: (b) => http.post('/components/releases', b),
  releaseItems: (id) => http.get(`/components/releases/${id}/items`),
  projectRelease: (id) => http.get(`/components/releases/projects/${id}`),
  assignProjectRelease: (id, releaseId) => http.put(`/components/releases/projects/${id}`, { releaseId }),
  list: (all = false) => http.get(`/components${all ? '?all=1' : ''}`),
  publish: (id) => http.post(`/components/${id}/publish`, {}),
  requests: () => http.get('/components/requests'),
  request: (b) => http.post('/components/requests', b),
  review: (id, b) => http.post(`/components/requests/${id}/review`, b),
  // Built-in component editor (Admin): what it shows, and saving a customization as a Draft revision.
  editor: (id, signal) => http.get(`/components/${id}/editor`, { signal }),
  saveCustomization: (id, customization) => http.put(`/components/${id}/customization`, { customization }),
  // The customizations a project's screens use (designer).
  projectCustomizations: (projectId, signal) => http.get(`/components/projects/${projectId}/customizations`, { signal }),
};
