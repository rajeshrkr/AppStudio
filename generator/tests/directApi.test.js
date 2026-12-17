'use strict';

/**
 * Generic API called directly by the app (Execution Mode: Generic API, apps connect "Directly"): no Studio gateway
 * address in the app, the mapping and procedures in app.json, the sign-in details, the manifest list and DIRECT_API.md.
 */
const { generateProject, normalizeAppTheme, genericApiContract } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');
const D = require('../../test-projects/fieldvisit-pro/fieldVisitDesigns');

const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const screens = D.SCREEN_BUILDERS.map((b, i) => ({ screenId: i + 1, screenName: b.name, status: 'Active', designVersionNo: 1, design: b.build({ connectionId: 2, masters }) }));
const procedures = [...new Set(screens.flatMap((s) => s.design.dataSources.map((x) => x.operationId)))];
const LOGIN = {
  operationKey: `2:dbo.${D.APP_SIGN_IN.procedure}`,
  sessionHours: 12,
  userIdColumn: 'UserID',
  tokenColumn: 'ApiToken',
  tokenOperationKey: '',
  userIdParameter: 'UserID',
  deviceIdParameter: 'DeviceID',
};
const contract = { ...genericApiContract.DEFAULT_CONTRACT, userTokenHeader: 'Authtoken' };
const run = (directApi, extra = {}) =>
  generateProject({
    project: { projectId: 12, projectName: 'FieldVisit Pro', currentVersion: '0.1.0', expoSlug: 'fieldvisit-pro', androidPackage: 'com.mobilecode.fieldvisit', deviceSettings: { permissions: D.DEVICE_PERMISSIONS, appTheme: normalizeAppTheme(D.APP_THEME), appVariables: D.APP_VARIABLES } },
    appLogin: LOGIN,
    screens,
    gateway: { operations: [], projectProcedures: procedures, baseUrls: { development: 'http://172.16.10.208:4000/' } },
    approvedComponents: approved,
    plugins: D.PLUGINS,
    directApi,
    ...extra,
  });
const file = (r, p) => (r.files.find((f) => f.path === p) || {}).content;
const errorsOf = (fn) => {
  try {
    fn();
    return [];
  } catch (e) {
    return (e.details || []).map((d) => d.message);
  }
};

describe('Generic API called directly', () => {
  const DIRECT = { urls: { development: 'http://172.16.10.50:8080/api/sp', testing: 'https://unify-test.example.in/api/sp', production: 'https://unify.example.in/api/sp' }, contract };

  test('no Studio gateway address; the API addresses, mapping, procedures and sign-in are in app.json', () => {
    const r = run(DIRECT);
    const extra = JSON.parse(file(r, 'app.json')).expo.extra;
    expect(extra.gatewayBaseUrls).toBeUndefined();
    expect(extra.directApi.urls).toEqual(DIRECT.urls);
    expect(extra.directApi.contract.userTokenHeader).toBe('Authtoken');
    expect(extra.directApi.procedures[LOGIN.operationKey]).toEqual({ schema: 'dbo', procedure: D.APP_SIGN_IN.procedure });
    expect(Object.keys(extra.directApi.procedures).sort()).toEqual(procedures.slice().sort());
    expect(extra.mobileCode.appLogin).toEqual(LOGIN);
    // Plain http (office network) needs Android cleartext.
    expect(JSON.parse(file(r, 'app.json')).expo.plugins).toContainEqual(['expo-build-properties', { android: { usesCleartextTraffic: true } }]);
    expect(JSON.stringify(extra)).not.toMatch(/secret|password|apiKey/i);
    expect(file(r, 'services/genericApiContract.js')).toContain('export function buildRequest');
  });

  test('manifest and DIRECT_API.md tell the API team what to check', () => {
    const r = run(DIRECT);
    expect(r.manifest.directApi.allowedProcedures).toEqual(D.PROCEDURES.map((p) => `dbo.${p}`).sort());
    expect(r.manifest.directApi.userTokenHeader).toBe('Authtoken');
    const doc = file(r, 'DIRECT_API.md');
    expect(doc).toContain('**Run only these procedures**');
    expect(doc).toContain('`dbo.MobileCodeSample_FV_Visit_CheckIn_sp`');
    expect(doc).toContain('the `Authtoken` header (from the login column `ApiToken`');
    expect(doc).toContain('**Do not trust `@UserID`**');
  });

  test('stops when no URL, a http production URL, or a per-user token without a token column', () => {
    expect(errorsOf(() => run({ urls: {}, contract }))).toContain('Apps call the Generic API directly, but no Generic API URL is set (Project > Execution Mode).');
    expect(errorsOf(() => run({ urls: { production: 'http://unify.example.in/api' }, contract }))).toContain('The production Generic API URL must use https.');
    expect(errorsOf(() => run(DIRECT, { appLogin: { ...LOGIN, tokenColumn: '' } }))).toContain('The Generic API needs each user\'s token ("Authtoken"): set the token column in Project > Execution Mode > App sign-in.');
  });

  test('through the Studio server (no directApi): unchanged', () => {
    const r = run(undefined);
    const extra = JSON.parse(file(r, 'app.json')).expo.extra;
    expect(extra.gatewayBaseUrls).toEqual({ development: 'http://172.16.10.208:4000/', testing: null });
    expect(extra.directApi).toBeUndefined();
    expect(extra.mobileCode.appLogin).toEqual({ operationKey: LOGIN.operationKey });
    expect(file(r, 'DIRECT_API.md')).toBeUndefined();
  });
});
