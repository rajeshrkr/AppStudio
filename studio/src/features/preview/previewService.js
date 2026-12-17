import { http } from '../../shared/api/httpClient';

/** Browser preview API (Phase 4). */
export const previewService = {
  /** Saved designs, environments and gateway classifications of a project. */
  get: (projectId, signal) => http.get(`/projects/${projectId}/preview`, { signal }),
  /** One REST data-source call relayed to the project's Dev/Test API. Resolves to { status, body }. */
  rest: (projectId, body) => http.post(`/projects/${projectId}/preview/rest-calls`, body),
  /** A File Upload with a REST target. Resolves to { status, body }. */
  upload: (projectId, body) => http.post(`/projects/${projectId}/preview/uploads`, body),
};

/** Screens of a project as Navigate targets: [{ routeName, title, parameters }]. */
export const routesOf = (data) =>
  (data?.screens || [])
    .map((s) => ({ routeName: s.design.screen.routeName, title: s.design.screen.title, parameters: s.design.screen.parameters || [], screenId: s.screenId }))
    .sort((a, b) => a.title.localeCompare(b.title));
