import { http, saveBlob } from '../../shared/api/httpClient';

/** External apps (Increment 95): Expo apps developed outside the Studio, uploaded as a ZIP and built to an APK. */
export const externalAppService = {
  list: () => http.get('/external-apps'),
  get: (id) => http.get(`/external-apps/${id}`),
  create: (body) => http.post('/external-apps', body),
  update: (id, body) => http.put(`/external-apps/${id}`, body),
  /** The ZIP goes as the request body; the server checks it before keeping it (422 with the problems if not). */
  uploadVersion: (id, file, { versionLabel, notes, tested }) => http.upload(`/external-apps/${id}/versions`, file, { versionLabel, notes, tested: tested ? '1' : '0' }),
  downloadVersion: async (versionId) => {
    const { blob, fileName } = await http.download(`/external-apps/versions/${versionId}/download`);
    saveBlob(blob, fileName);
  },
  requestBuild: (versionId, easProfile, remarks) => http.post('/roles/build-requests', { externalAppVersionId: versionId, easProfile, remarks }),
  /** Active Project Managers (Admin only): who can own an app. */
  projectManagers: async () => {
    const r = await http.get('/roles/users');
    return (r.items || []).filter((u) => u.RoleName === 'Project Manager' && (u.IsActive === true || u.IsActive === 1));
  },
};

/** "1.2 MB" */
export const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
