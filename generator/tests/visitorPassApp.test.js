'use strict';

/**
 * Visitor Pass app (test-projects/visitor-pass): the visit flow on the mock (same rules as sql/01, 02, 04, 05),
 * the Indoor Navigation Map route helpers, the designs and generation of the whole app.
 */
const { validateDesign, validateProjectDesigns, generateProject, normalizeAppTheme, normalizeAppVariables } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');
const D = require('../../test-projects/visitor-pass/visitorPassDesigns');
const mock = require('../../test-projects/visitor-pass/mock/visitorPassMock');
const { loadTemplateModule } = require('../src/shared/templateModule');

const run = (sp, inputs) => mock.execute(`MobileCode_Visitor_${sp}_sp`, inputs).resultSets;
const row = (sp, inputs) => run(sp, inputs)[0].rows[0];
const PHOTO = 'iVBORw0KGgo'.padEnd(400, 'A');

describe('Visit flow (mock = SQL rules)', () => {
  beforeEach(() => mock.reset());

  test('sign in returns the role; a wrong password is refused', () => {
    expect(row('Login', { UserCode: 'security1', Password: 'demo123' })).toMatchObject({ MsgCode: 0, UserRole: 'SECURITY', DisplayName: 'Gate Security' });
    expect(row('Login', { UserCode: 'emp101', Password: 'demo123' })).toMatchObject({ MsgCode: 0, UserRole: 'EMPLOYEE', EmployeeID: 101 });
    expect(row('Login', { UserCode: 'emp101', Password: 'x' })).toMatchObject({ MsgCode: 1, MsgDesc: 'Invalid login' });
  });

  test('register, assign the route, Gate In only with a photo, host steps, Gate Out, feedback once', () => {
    expect(row('CreatePass', { VisitorName: 'A', MobileNo: '12345', EmployeeID: 102, Purpose: 'x', CreatedBy: 'security1' }).MsgCode).toBe(1);
    expect(row('CreatePass', { VisitorName: 'A', MobileNo: '9840098400', EmployeeID: 102, Purpose: 'x', CreatedBy: 'emp101' }).MsgCode).toBe(1);
    const created = row('CreatePass', { VisitorName: 'Priya Nair', MobileNo: '9840098400', EmployeeID: 102, Purpose: 'Review', CreatedBy: 'security1' });
    expect(created).toMatchObject({ MsgCode: 0, PassNo: 'VP-000007' });
    const PassID = created.PassID;
    // No route yet: Gate In refused.
    expect(row('GateIn', { PassID, PhotoID: null, UserCode: 'security1' }).MsgDesc).toBe('Assign the entry gate and the destination first.');
    expect(row('AssignNavigation', { PassID, GateID: 2, LocationID: 4, UserCode: 'security1' }).MsgCode).toBe(0);
    expect(row('GateIn', { PassID, PhotoID: null, UserCode: 'security1' }).MsgDesc).toBe('Take the visitor photo before Gate In.');
    expect(row('PhotoSave', { Content: PHOTO, FileName: 'a.pdf', ContentType: 'application/pdf' }).MsgDesc).toBe('Use a JPG, PNG or WebP photo.');
    const photo = row('PhotoSave', { Content: PHOTO, FileName: 'v.png', ContentType: 'image/png' });
    expect(photo).toMatchObject({ MsgCode: 0, PhotoID: 1 });
    expect(row('GateIn', { PassID, PhotoID: photo.PhotoID, UserCode: 'emp102' }).MsgDesc).toBe('Only the security desk can confirm Gate In.');
    expect(row('GateIn', { PassID, PhotoID: photo.PhotoID, UserCode: 'security1' })).toMatchObject({ MsgCode: 0, StatusCode: 'GATE_IN' });

    const sec = (id) => row('PassGet', { PassID: id, UserCode: 'security1', PublicBaseUrl: 'https://visit.example.com/' });
    let p = sec(PassID);
    expect(p).toMatchObject({ StatusText: 'Checked in', ShowPhoto: true, ShowNavigationQr: true, CanGateIn: false, RouteText: 'North Gate to Conference Hall' });
    expect(p.NavigationLink).toMatch(/^https:\/\/visit\.example\.com\/visitor\/navigation\?token=[0-9A-F-]{36}$/);
    expect(JSON.parse(p.RoutePoints)).toEqual([[85, 10], [85, 20], [65, 20], [65, 62]]);
    // The host only: another employee cannot even open the pass, nor accept it.
    expect(row('PassGet', { PassID, UserCode: 'emp101' }).MsgDesc).toBe('Visitor pass not found.');
    expect(row('Transition', { PassID, Action: 'ACCEPT', UserCode: 'emp101' }).MsgCode).toBe(1);
    const host = () => row('PassGet', { PassID, UserCode: 'emp102' });
    expect(host()).toMatchObject({ CanAccept: true, ShowNavigationQr: false, NavigationLink: null });
    // Gate Out before the meeting ends is refused.
    expect(row('Transition', { PassID, Action: 'GATE_OUT', UserCode: 'security1' }).MsgCode).toBe(1);
    ['ACCEPT', 'MEETING_START', 'MEETING_END'].forEach((Action) => expect(row('Transition', { PassID, Action, UserCode: 'emp102' }).MsgCode).toBe(0));
    expect(host()).toMatchObject({ StatusText: 'Ready to leave', CanEndMeeting: false });
    expect(sec(PassID)).toMatchObject({ CanGateOut: true, ShowNavigationQr: false });
    expect(row('Transition', { PassID, Action: 'GATE_OUT', UserCode: 'security1' }).MsgCode).toBe(0);
    p = sec(PassID);
    expect(p).toMatchObject({ StatusText: 'Checked out', ShowFeedback: true });
    expect(p.FeedbackLink).toBe(`https://visit.example.com/visitor/feedback?token=${p.FeedbackToken}`);
    expect(row('FeedbackSubmit', { Token: p.FeedbackToken, Rating: 0 }).MsgCode).toBe(1);
    expect(row('FeedbackSubmit', { Token: p.FeedbackToken, Rating: 4, Remarks: 'Smooth' }).MsgDesc).toBe('Thank you for your feedback.');
    expect(row('FeedbackSubmit', { Token: p.FeedbackToken, Rating: 5 }).MsgDesc).toBe('Feedback link invalid, expired, or already used.');
    p = sec(PassID);
    expect(p).toMatchObject({ ShowFeedback: false, FeedbackLink: null, FeedbackText: 'Visitor feedback: 4 / 5 - "Smooth"' });
    // Timeline: every step in order, then the feedback.
    const steps = run('PassGet', { PassID, UserCode: 'security1' })[1].rows.map((s) => s.StepName);
    expect(steps).toEqual(['Registered', 'Route assigned', 'Checked in at the gate', 'Met the host', 'Meeting started', 'Meeting ended', 'Checked out', 'Feedback received']);
  });

  test('dashboard counts and the list by role, filter and search', () => {
    expect(row('Dashboard', { UserCode: 'security1' })).toMatchObject({ ExpectedCount: 2, OnSiteCount: 3, ReadyToLeaveCount: 1, CheckedOutTodayCount: 1 });
    expect(row('Dashboard', { UserCode: 'emp101' })).toMatchObject({ ArrivingCount: 1, ExpectedCount: 2, CheckedOutTodayCount: 1 });
    expect(row('Dashboard', { UserCode: 'nobody' }).MsgCode).toBe(1);
    const names = (inputs) => run('PassSearch', inputs)[0].rows.map((r) => r.VisitorName);
    // Ready to leave first, then checked in, then registered.
    expect(names({ UserCode: 'security1' })).toEqual(['Arjun Mehta', 'Suresh Babu', 'Rahul Verma', 'Demo Visitor', 'Lakshmi Narayanan']);
    expect(names({ UserCode: 'security1', Filter: 'OUT' })).toEqual(['Fatima Sheikh']);
    expect(names({ UserCode: 'security1', Filter: 'ALL', Search: 'meena' })).toEqual(['Arjun Mehta']);
    expect(names({ UserCode: 'emp102', Filter: 'ALL' })).toEqual(['Lakshmi Narayanan']);
    expect(run('PassSearch', { UserCode: 'security1' })[0].rows[0]).toMatchObject({ StatusText: 'Ready to leave', SubTitle: 'Host: Meena Raj (HR)' });
  });
});

describe('Indoor Navigation Map route helpers (services/indoorRoute.js)', () => {
  const { parseRoutePoints, mapPins, parseMarkers } = loadTemplateModule('indoorRoute.js');

  test('route points from SQL text, arrays or objects; bad values are left out', () => {
    expect(parseRoutePoints('[[10,85],[20,85.000],[20,35.000]]')).toEqual([{ x: 10, y: 85 }, { x: 20, y: 85 }, { x: 20, y: 35 }]);
    expect(parseRoutePoints([{ x: 5, y: 150 }, { x: 'a', y: 1 }, [3, 4]])).toEqual([{ x: 5, y: 100 }, { x: 3, y: 4 }]);
    expect(parseRoutePoints('not json')).toEqual([]);
    expect(parseRoutePoints(null)).toEqual([]);
  });

  test('pins: the given markers, or the first and last route points as gate and destination', () => {
    const points = parseRoutePoints('[[85,10],[85,20],[65,20],[65,62]]');
    expect(mapPins([], points, 'North Gate', 'Conference Hall')).toEqual([
      { x: 85, y: 10, label: 'North Gate', type: 'origin' },
      { x: 65, y: 62, label: 'Conference Hall', type: 'destination' },
    ]);
    expect(mapPins('[{"x":1,"y":2,"label":"Gate","type":"origin"}]', points, 'a', 'b')).toEqual([{ x: 1, y: 2, label: 'Gate', type: 'origin' }]);
    expect(parseMarkers([[1, 2]])).toEqual([{ x: 1, y: 2, label: '', type: '' }]);
  });
});

describe('Designs and the generated app', () => {
  const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
  const names = D.APP_VARIABLES.map((v) => v.name);
  const build = () => D.SCREEN_BUILDERS.map((b, i) => ({ screenId: i + 1, screenName: b.name, status: 'Active', designVersionNo: 1, design: b.build({ connectionId: 2, masters }) }));

  test('every design, the navigation, the app variables and the Corporate Blue theme are valid', () => {
    const screens = build();
    screens.forEach((s) => expect(validateDesign(s.design, { appVariables: names }).errors).toEqual([]));
    expect(validateProjectDesigns(screens, { requireInitial: true }).errors).toEqual([]);
    expect(normalizeAppTheme(D.APP_THEME).colors.primary).toBe('#1a5fd0');
    expect(normalizeAppVariables(D.APP_VARIABLES).map((v) => v.name)).toEqual(['userCode', 'userName', 'userRole', 'publicLinkBase']);
    // Every procedure the screens call is in the list the setup allows.
    const used = new Set(screens.flatMap((s) => s.design.dataSources.map((d) => d.operationId.split('.').pop())));
    screens.forEach((s) => JSON.stringify(s.design).replace(/"operationId":"2:dbo\.(\w+)"/g, (_, sp) => used.add(sp)));
    expect([...used].sort()).toEqual([...D.PROCEDURES].sort());
  });

  test('visitor pass screen: buttons and cards follow the procedure, Gate In needs the photo', () => {
    const pass = build()[3].design;
    const get = pass.dataSources.find((d) => d.id === 'bnd_psget001');
    const visible = Object.fromEntries(get.outputs.filter((o) => o.target.property === 'visible').map((o) => [o.target.component, o.path.slice(4).replace(/^\./, '')]));
    expect(visible).toMatchObject({
      cmp_psginbtn: 'CanGateIn',
      cmp_pspcap01: 'CanGateIn',
      cmp_psaccbtn: 'CanAccept',
      cmp_psstmbtn: 'CanStartMeeting',
      cmp_psenmbtn: 'CanEndMeeting',
      cmp_psgoubtn: 'CanGateOut',
      cmp_psnav001: 'ShowNavigationQr',
      cmp_psfbk001: 'ShowFeedback',
      cmp_psmap001: 'ShowRoute',
    });
    expect(get.outputs.find((o) => o.resultSet === 1)).toMatchObject({ target: { component: 'cmp_pstime01', property: 'rows' } });
    const upload = JSON.stringify(pass.components).match(/"uploadTarget":(\{[^}]+\})/)[1];
    expect(JSON.parse(upload)).toMatchObject({ kind: 'gateway', operationId: '2:dbo.MobileCode_Visitor_PhotoSave_sp', contentParam: 'Content' });
    const gateIn = pass.workflows.find((w) => w.id === 'wf_psginflw');
    expect(gateIn.nodes[0]).toMatchObject({ action: 'Condition', args: { expr: 'isEmpty(vars.photoId)' } });
  });

  test('sign in keeps the user in app variables and opens the home screen for the role', () => {
    const login = build()[0].design.workflows[0].nodes;
    expect(login.filter((n) => n.action === 'SetVariable').map((n) => n.args.variable)).toEqual(['app_userCode', 'app_userName', 'app_userRole']);
    expect(login.find((n) => n.action === 'Condition').args.expr).toBe("app.userRole = 'SECURITY'");
    expect(login.filter((n) => n.action === 'Navigate').map((n) => n.args.routeName)).toEqual(['security', 'my-visitors']);
  });

  test('generates the whole app: app variables, map and photo, icons for the map', () => {
    const screens = build();
    const ops = screens
      .flatMap((s) => s.design.dataSources.map((x) => [x.operationId, x.inputs.map((i) => i.param)]))
      // File Upload sends the photo to this procedure (it is on the project's allowed list too).
      .concat([['2:dbo.MobileCode_Visitor_PhotoSave_sp', ['Content', 'FileName', 'ContentType']]])
      .flatMap(([operationKey, params]) =>
        ['Development', 'Testing'].map((environment) => ({
          operationKey,
          environment,
          accessType: 'Write',
          riskLevel: 'Low',
          allowedRoles: ['Anonymous'],
          parameters: params.map((name) => ({ name, direction: 'in' })),
          resultSets: null,
        })),
      );
    let r;
    try {
      r = generateProject({
        project: {
          projectId: 12,
          projectName: 'Visitor Pass',
          currentVersion: '1.0.0',
          expoSlug: 'visitor-pass',
          androidPackage: 'com.mobilecode.visitorpass',
          apiBaseUrlDev: 'https://api.example.com',
          deviceSettings: { permissions: { camera: true, gallery: true }, appTheme: normalizeAppTheme(D.APP_THEME), appVariables: D.APP_VARIABLES },
        },
        screens,
        gateway: { operations: ops, projectProcedures: ops.map((o) => o.operationKey), baseUrls: { development: 'https://gateway.example.com', testing: 'https://gateway-test.example.com' } },
        approvedComponents: Object.entries(masters).map(([type, id]) => ({ ComponentID: id, AdapterKey: type, SourceType: 'BuiltIn', PublishStatus: 'Published' })),
      });
    } catch (e) {
      r = { error: e };
    }
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const file = (p) => (r.files.find((f) => f.path === p) || {}).content || '';
    expect(file('services/appState.js')).toMatch(/"publicLinkBase": "https:\/\/visitor\.example\.com"/);
    expect(file('services/indoorRoute.js')).toMatch(/export function parseRoutePoints/);
    expect(file('screens/pass.jsx')).toMatch(/IndoorNavigationMap/);
    expect(file('screens/pass.jsx')).toMatch(/FileUpload/);
    ['signpost-split', 'door-open', 'building'].forEach((icon) => expect(file('services/icons.js')).toContain(`"${icon}"`));
  });
});
