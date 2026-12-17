import { http } from '../../shared/api/httpClient';

/** Gateway registry, discovery and executions (Phase 3). */
export const gatewayService = {
  environments: (signal) => http.get('/gateway/environments', { signal }),
  list: (filters, signal) => http.get('/gateway/operations', { params: filters, signal }),
  get: (operationId, signal) => http.get(`/gateway/operations/${operationId}`, { signal }),
  create: (body) => http.post('/gateway/operations', body),
  update: (operationId, body) => http.put(`/gateway/operations/${operationId}`, body),
  remove: (operationId) => http.delete(`/gateway/operations/${operationId}`),
  saveSchema: (operationId, resultSets, source) => http.put(`/gateway/operations/${operationId}/schema`, { resultSets, source }),
  discoverSchema: (operationId, parameters) => http.post(`/gateway/operations/${operationId}/schema-discoveries`, { parameters }),
  procedures: (environmentKey, signal) => http.get(`/gateway/environments/${environmentKey}/procedures`, { signal }),
  procedureParameters: (environmentKey, procedureName, signal) =>
    http.get(`/gateway/environments/${environmentKey}/procedures/${encodeURIComponent(procedureName)}/parameters`, { signal }),
  /** Runs a registered operation as the signed-in user (Studio preview). Writes need confirmWrite each time. */
  execute: (environmentKey, operationKey, parameters, { confirmWrite = false } = {}) =>
    http.post(`/gateway/environments/${environmentKey}/operations/${encodeURIComponent(operationKey)}/executions`, { parameters, confirmWrite }),
};

export const ENVIRONMENTS = [
  { key: 'development', name: 'Development' },
  { key: 'testing', name: 'Testing' },
];
export const envKeyOf = (name) => (name === 'Testing' ? 'testing' : 'development');
export const ACCESS_TYPES = ['Read', 'Write'];
export const RISK_LEVELS = ['Low', 'Medium', 'High', 'Unclassified'];
export const ROLES = [
  { value: 'Developer', help: 'Studio developers (data binding, preview)' },
  { value: 'Admin', help: 'Studio administrators' },
  { value: 'Anonymous', help: 'Generated apps without sign-in (Dev/Test only, until OD-04)' },
];
