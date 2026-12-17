import { http } from '../../shared/api/httpClient';

export const exportService = {
  /** projectVersionId exports that version's recorded snapshot (FR-SCR-004); omit for current designs. */
  check: (projectId, projectVersionId) => http.post(`/projects/${projectId}/exports/check${projectVersionId ? `?projectVersionId=${projectVersionId}` : ''}`),
  download: (projectId, projectVersionId) => http.download(`/projects/${projectId}/exports${projectVersionId ? `?projectVersionId=${projectVersionId}` : ''}`),
};
