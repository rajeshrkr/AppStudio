'use strict';

/**
 * Stand-in for Expo's build API and log files (tests only; EXPO_API_URL points here).
 * The test sets each build's state with setBuild(id, { status, queuePosition, logLines, error, artifact }).
 */
const http = require('http');

function startFakeExpoApi() {
  const builds = new Map();
  let failChecks = false; // failStatusChecks(true): every build status question fails (Expo down)
  const calls = [];
  let base = '';
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.url.startsWith('/logs/')) {
        const b = builds.get(decodeURIComponent(req.url.slice(6)));
        res.end((b?.logLines || []).map((l) => JSON.stringify(l)).join('\n'));
        return;
      }
      const { query, variables } = JSON.parse(body || '{}');
      calls.push({ auth: req.headers.authorization, query: query.split('(')[0].trim(), variables });
      res.setHeader('content-type', 'application/json');
      if (req.headers.authorization !== 'Bearer expo-token-123456789') {
        res.statusCode = 401;
        res.end('{}');
        return;
      }
      if (/StudioWhoAmI/.test(query)) {
        res.end(JSON.stringify({ data: { meActor: { __typename: 'Robot', firstName: 'build', accounts: [{ name: 'acme-mobile' }] } } }));
        return;
      }
      const b = builds.get(variables.buildId);
      if (/cancelBuild/.test(query)) {
        // Like Expo: an ended build cannot be cancelled.
        if (b && ['FINISHED', 'ERRORED', 'CANCELED'].includes(b.status)) {
          res.end(JSON.stringify({ errors: [{ message: `Build with status "${b.status.toLowerCase()}" cannot be canceled` }] }));
          return;
        }
        if (b) b.status = 'CANCELED';
        res.end(JSON.stringify({ data: { build: { cancelBuild: b ? { id: variables.buildId, status: 'PENDING_CANCEL' } : null } } }));
        return;
      }
      if (failChecks) {
        res.statusCode = 503;
        res.end(JSON.stringify({ errors: [{ message: 'Service temporarily unavailable' }] }));
        return;
      }
      const byId = b && {
        id: variables.buildId,
        status: b.status,
        queuePosition: b.queuePosition ?? null,
        estimatedWaitTimeLeftSeconds: b.waitSeconds ?? null,
        error: b.error || null,
        artifacts: b.artifact ? { buildUrl: b.artifact } : null,
        logFiles: b.logLines ? [`${base}/logs/${encodeURIComponent(variables.buildId)}`] : [],
        app: { slug: 'cine-quick', ownerAccount: { name: 'acme-mobile' } },
      };
      res.end(JSON.stringify(b ? { data: { builds: { byId } } } : { data: { builds: { byId: null } } }));
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve({
        url: base,
        calls,
        setBuild: (id, state) => builds.set(id, { ...(builds.get(id) || {}), ...state }),
        failStatusChecks: (on) => {
          failChecks = on;
        },
        getBuild: (id) => builds.get(id),
        close: () => new Promise((r) => server.close(r)),
      });
    }),
  );
}

module.exports = { startFakeExpoApi };
