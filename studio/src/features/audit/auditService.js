import { http } from '../../shared/api/httpClient';

export const AUDIT_MODULES = ['Auth', 'Users', 'Projects', 'Versions', 'Screens', 'Designs', 'Settings', 'Generation', 'Gateway'];

export const auditService = {
  list: (filters, signal) => http.get('/audit-logs', { params: filters, signal }),
  listForProject: (projectId, filters, signal) => http.get(`/projects/${projectId}/audit-logs`, { params: filters, signal }),
};
