'use strict';

/**
 * Expo's build API (the same GraphQL queries the EAS command-line tool uses), called from the Studio server with
 * the Expo token. Used by the monitor: one small request per running build, no project folder needed.
 * EXPO_API_URL can point elsewhere (a stand-in Expo for tests).
 */
const BUILD_FIELDS = `
  id status platform buildProfile appVersion createdAt updatedAt completedAt
  queuePosition estimatedWaitTimeLeftSeconds
  error { errorCode message docsUrl }
  artifacts { buildUrl }
  logFiles
  app { slug ownerAccount { name } }`;

const apiBase = () => (process.env.EXPO_API_URL || 'https://api.expo.dev').replace(/\/+$/, '');
const websiteBase = () => (process.env.EXPO_WEBSITE_URL || 'https://expo.dev').replace(/\/+$/, '');

async function graphql(token, query, variables, timeoutMs = 20000) {
  let res;
  try {
    res = await fetch(`${apiBase()}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Error(`Expo could not be reached from the Studio server (${e.cause?.code || e.name}).`);
  }
  if (res.status === 401 || res.status === 403) throw new Error('Expo refused the access token.');
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(`Expo answered HTTP ${res.status}.`);
  if (body.errors?.length) throw new Error(`Expo: ${body.errors.map((e) => e.message).join('; ')}`);
  return body.data;
}

async function getBuild(token, buildId) {
  const data = await graphql(token, `query StudioBuild($buildId: ID!) { builds { byId(buildId: $buildId) { ${BUILD_FIELDS} } } }`, { buildId });
  return data?.builds?.byId || null;
}

async function cancelBuild(token, buildId) {
  const data = await graphql(token, 'mutation StudioCancelBuild($buildId: ID!) { build { cancelBuild(buildId: $buildId) { id status } } }', { buildId });
  return data?.build?.cancelBuild || null;
}

/** Who the token belongs to and which Expo accounts it can build for: { who, kind, accounts: [names] } */
async function whoAmI(token) {
  const data = await graphql(token, 'query StudioWhoAmI { meActor { __typename ... on UserActor { username } ... on Robot { firstName } accounts { name } } }', {});
  const me = data?.meActor;
  if (!me) throw new Error('Expo did not recognise the access token.');
  return { who: me.username || me.firstName || 'robot', kind: me.__typename === 'Robot' ? 'robot user' : 'user', accounts: (me.accounts || []).map((a) => a.name).sort() };
}

/** The build's page on expo.dev (full logs). */
function buildPageUrl(build) {
  const owner = build?.app?.ownerAccount?.name;
  const slug = build?.app?.slug;
  if (!owner || !slug || !build?.id) return null;
  return `${websiteBase()}/accounts/${encodeURIComponent(owner)}/projects/${encodeURIComponent(slug)}/builds/${encodeURIComponent(build.id)}`;
}

/** Raw build log (JSON lines) from the signed URL Expo gives in build.logFiles. Empty text when not available. */
async function fetchLogText(url, timeoutMs = 10000) {
  if (!url || !/^https?:\/\//.test(url)) return '';
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return '';
    const text = await res.text();
    return text.length > 2000000 ? text.slice(-2000000) : text;
  } catch {
    return '';
  }
}

module.exports = { getBuild, cancelBuild, whoAmI, buildPageUrl, fetchLogText };
