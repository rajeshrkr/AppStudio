'use strict';
/**
 * Setup scripts: give the new project a component library version that contains every component its screens use.
 * The Screen Designer palette, the canvas and the app export only use components from the project's library
 * version, so a project on an older version (or with none) misses components such as Tracking Map.
 *
 *   1. the newest Published library version that has all the components, else
 *   2. a new library version published now (Admin) with every Published master component.
 * Returns { masters: { AdapterKey: ComponentID }, versionLabel } from that version.
 */

/** Component types a set of design builders uses. buildFns: [(options) => design]. */
function usedTypes(buildFns, options = {}) {
  const masters = new Proxy({}, { get: (_, type) => `__MASTER_${String(type)}__` });
  const types = new Set();
  buildFns.forEach((build) => {
    const json = JSON.stringify(build({ connectionId: 1, schema: 'dbo', ...options, masters }));
    for (const m of json.matchAll(/"__MASTER_([A-Za-z]+)__"/g)) types.add(m[1]);
  });
  return [...types].sort();
}

function mastersOf(items) {
  const masters = {};
  (items || []).forEach((c) => {
    if (c.PublishStatus === 'Published' && c.SourceType !== 'ThirdParty' && !masters[c.AdapterKey]) masters[c.AdapterKey] = Number(c.ComponentID);
  });
  return masters;
}

async function pinLibraryVersion({ api, admin, pm, projectId, types }) {
  const releases = ((await api(admin, 'GET', '/components/releases')) || {}).items || [];
  let chosen = null;
  for (const release of releases) {
    const items = ((await api(admin, 'GET', `/components/releases/${release.ReleaseID}/items`)) || {}).items || [];
    const masters = mastersOf(items);
    if (types.every((t) => masters[t])) {
      chosen = { release, masters };
      break;
    }
  }
  if (!chosen) {
    const label = `v${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
    const created = await api(admin, 'POST', '/components/releases', { versionLabel: label, releaseNotes: 'Published by a setup script: every Published component.' });
    const releaseId = created.ReleaseID || created.releaseId;
    const items = ((await api(admin, 'GET', `/components/releases/${releaseId}/items`)) || {}).items || [];
    const masters = mastersOf(items);
    const missing = types.filter((t) => !masters[t]);
    if (missing.length) throw new Error(`These components are not Published master components: ${missing.join(', ')}. Run sql/03_MobileCode_Base_ComponentSeed.sql.`);
    chosen = { release: { ReleaseID: releaseId, VersionLabel: label }, masters };
  }
  await api(pm, 'PUT', `/components/releases/projects/${projectId}`, { releaseId: Number(chosen.release.ReleaseID) });
  return { masters: chosen.masters, versionLabel: chosen.release.VersionLabel };
}

module.exports = { usedTypes, pinLibraryVersion };
