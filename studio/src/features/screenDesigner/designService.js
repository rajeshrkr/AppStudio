import { http } from '../../shared/api/httpClient';

export const designService = {
  getCurrent: (screenId, signal) => http.get(`/screens/${screenId}/design`, { signal }),
  save: (screenId, body) => http.put(`/screens/${screenId}/design`, body),
  validate: (screenId, design) => http.post(`/screens/${screenId}/design/validation`, { design }),
  listVersions: (screenId, signal) => http.get(`/screens/${screenId}/design/versions`, { signal }),
  getVersion: (screenId, versionNo) => http.get(`/screens/${screenId}/design/versions/${versionNo}`),
};

const toKebab = (text) =>
  String(text)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase())
    .join('-');

/** Minimal valid design for a screen that has none yet (DESIGN_JSON_SPEC 1.0). */
export function starterDesign(screen) {
  return {
    schemaVersion: '1.1',
    screen: {
      screenId: screen.screenId,
      title: screen.screenName,
      routeName: toKebab(screen.screenName) || 'screen',
      isInitial: false,
      parameters: [],
      events: { onLoad: null, onFocus: null, onRefresh: null, onLeave: null },
    },
    variables: [],
    dataSources: [],
    // Starts empty: every component must come from an Admin-published master (masterComponentId),
    // and a placeholder without one would block the first save.
    components: [],
    workflows: [],
  };
}
