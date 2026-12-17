'use strict';
/**
 * Visitor Pass app: Design JSON for the screens, built the same way the Screen Designer saves them.
 *   connectionId : project SQL connection that holds the Visitor Pass procedures (sql/01 - 05)
 *   masters      : { AdapterKey: ComponentID } of Published master components
 *   schema       : schema of the procedures (default dbo)
 *
 * One app for both roles; the sign-in decides the home screen:
 *   Sign In -> Security Desk  (counts, search, visitor list, Register visitor)
 *           -> My Visitors    (employee: own visitors)
 *   Register Visitor (visitor, host, entry gate, destination, live route preview) -> Visitor Pass
 *   Visitor Pass (status, photo, next step, buttons for the user's role, navigation QR, route, timeline,
 *                 feedback QR / Take feedback) -> Visitor Feedback (stars and remarks on this device)
 *
 * The signed-in user is kept in app variables (memory only; Sign out clears them).
 */
const SP = {
  login: 'MobileCode_Visitor_Login_sp',
  employees: 'MobileCode_Visitor_EmployeeList_sp',
  create: 'MobileCode_Visitor_CreatePass_sp',
  assign: 'MobileCode_Visitor_AssignNavigation_sp',
  transition: 'MobileCode_Visitor_Transition_sp',
  masters: 'MobileCode_Visitor_NavigationMasters_sp',
  routePreview: 'MobileCode_Visitor_RoutePreview_sp',
  feedbackSubmit: 'MobileCode_Visitor_FeedbackSubmit_sp',
  photoSave: 'MobileCode_Visitor_PhotoSave_sp',
  gateIn: 'MobileCode_Visitor_GateIn_sp',
  dashboard: 'MobileCode_Visitor_Dashboard_sp',
  search: 'MobileCode_Visitor_PassSearch_sp',
  passGet: 'MobileCode_Visitor_PassGet_sp',
};
const PROCEDURES = Object.values(SP);

const NAVY = '#0b2a4a';
const BLUE = '#1a5fd0';
const SOFT = '#eaf1fc';
const INK = '#13293d';

/** App Theme: Corporate Blue, rounded buttons, outlined inputs, blue title bar. */
const APP_THEME = {
  preset: 'corporateBlue',
  fontSize: 'normal',
  density: 'comfortable',
  radius: 12,
  buttonShape: 'rounded',
  buttonStyle: 'filled',
  inputStyle: 'outlined',
  headerStyle: 'primary',
  centerTitle: false,
};

/** App variables (App Settings > App variables): the signed-in user, shared by every screen while the app is open. */
const APP_VARIABLES = [
  { name: 'userCode', type: 'string', default: '', description: 'Signed-in user code (Login_sp)' },
  { name: 'userName', type: 'string', default: '', description: 'Display name of the signed-in user' },
  { name: 'userRole', type: 'string', default: '', description: 'SECURITY or EMPLOYEE' },
  { name: 'publicLinkBase', type: 'string', default: 'https://visitor.example.com', description: 'Public HTTPS site of the visitor navigation / feedback pages' },
];

const ERROR_TEXT = { type: 'formula', expr: 'error.message' };
const param = (name) => ({ type: 'screenParam', name });
const row0 = (column) => ({ type: 'response', path: `$.resultSets[0].rows[0].${column}` });
const formula = (expr) => ({ type: 'formula', expr });
const variable = (id) => ({ type: 'variable', id });
const appVar = (name) => formula(`app.${name}`);
const hidden = { visible: false };
const card = { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#ffffff' };

function builders(masters, connectionId, schema) {
  const node = (id, type, name, props, extra = {}) => {
    const masterComponentId = masters[type];
    if (!masterComponentId) throw new Error(`No Published master component for ${type}. Ask the Admin to publish it.`);
    return { id, type, name, masterComponentId, props, ...extra };
  };
  const comp = (id, property = 'value') => ({ type: 'component', id, property });
  const op = (name) => `${connectionId}:${schema}.${name}`;
  const ds = (id, sp, inputs, outputs = [], loadOn = 'manual') => ({ id, kind: 'gateway', operationId: op(sp), inputs, outputs, loadOn });
  const out = (component, column, property = 'value', resultSet = 0) => ({ resultSet, path: `$[0].${column}`, target: { component, property } });
  const rows = (component, property = 'rows', resultSet = 0) => ({ resultSet, path: '$', target: { component, property } });
  return { node, comp, op, ds, out, rows };
}

/** Call & check result: call, MsgCode = 0, show MsgDesc. */
const callAndCheck = (id, dataSourceId, { failTitle, onSuccess = 'toast' }, next) => ({
  id,
  action: 'CallAndCheck',
  args: { dataSourceId, onSuccess, onFailure: 'alert', failureTitle: failTitle },
  ...(next ? { next } : {}),
});
/** Load data sources one after the other; an error shows an alert. */
const loadFlow = (id, name, prefix, dataSourceIds, failTitle, guard = true) => ({
  id,
  name,
  start: guard ? `act_${prefix}auth01` : `act_${prefix}load01`,
  nodes: [
    // Opened without a signed-in user (e.g. Preview started on this screen): back to Sign In.
    ...(guard
      ? [
          { id: `act_${prefix}auth01`, action: 'Condition', args: { expr: 'isEmpty(app.userCode)' }, nextTrue: `act_${prefix}auth02`, nextFalse: `act_${prefix}load01` },
          { id: `act_${prefix}auth02`, action: 'Navigate', args: { routeName: 'login', mode: 'reset', params: {} } },
        ]
      : []),
    ...dataSourceIds.map((dsId, i) => ({
      id: `act_${prefix}load0${i + 1}`,
      action: 'Refresh',
      args: { dataSourceId: dsId },
      onError: `act_${prefix}lerr01`,
      ...(i < dataSourceIds.length - 1 ? { next: `act_${prefix}load0${i + 2}` } : {}),
    })),
    { id: `act_${prefix}lerr01`, action: 'ShowMessage', args: { kind: 'alert', title: failTitle, message: ERROR_TEXT } },
  ],
});
const signOutFlow = (id, prefix) => ({
  id,
  name: 'Sign out',
  start: `act_${prefix}out001`,
  nodes: [
    { id: `act_${prefix}out001`, action: 'Confirm', args: { title: 'Sign out', message: 'Sign out of Visitor Pass?', okText: 'Sign out', cancelText: 'Cancel' }, next: `act_${prefix}out002` },
    { id: `act_${prefix}out002`, action: 'ClearSession', args: {}, next: `act_${prefix}out003` },
    { id: `act_${prefix}out003`, action: 'Navigate', args: { routeName: 'login', mode: 'reset', params: {} } },
  ],
});

/* ------------------------------------------------------------------ Sign In */
function loginDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Sign In',
      routeName: 'login',
      isInitial: true,
      parameters: [],
      events: { onLoad: null, onFocus: null },
      hideHeader: true,
      background: { color: NAVY, gradientTo: BLUE, gradientDirection: 'vertical' },
    },
    variables: [],
    dataSources: [
      ds('bnd_lglogin1', SP.login, [
        { param: 'UserCode', from: comp('cmp_lguser01') },
        { param: 'Password', from: comp('cmp_lgpass01') },
      ]),
    ],
    components: [
      node(
        'cmp_lglogo01',
        'Icon',
        'appBadge',
        { name: 'person-badge-fill', size: 44, label: 'Visitor Pass' },
        { style: { color: BLUE, backgroundColor: '#ffffff', borderRadius: 999, paddingVertical: 18, paddingHorizontal: 18, alignSelf: 'center', marginTop: 56 } },
      ),
      node('cmp_lgtitl01', 'Text', 'titleText', { text: 'Visitor Pass', variant: 'heading1' }, { style: { textAlign: 'center', marginTop: 14, color: '#ffffff' } }),
      node('cmp_lgsub001', 'Text', 'subtitleText', { text: 'Gate entry, host approval and visitor navigation', variant: 'body' }, { style: { textAlign: 'center', marginBottom: 20, color: '#cfe0fb' } }),
      node(
        'cmp_lgcard01',
        'Container',
        'signInCard',
        { direction: 'vertical', border: false },
        {
          style: { ...card, borderRadius: 18, paddingVertical: 18, paddingHorizontal: 16 },
          children: [
            node('cmp_lghead01', 'Text', 'cardTitle', { text: 'Sign in', variant: 'heading2' }),
            node('cmp_lghint01', 'Text', 'cardHint', { text: 'Security desk and employees use the same app.', variant: 'caption' }, { style: { marginBottom: 6 } }),
            node('cmp_lguser01', 'TextBox', 'userBox', { label: 'User ID', placeholder: 'e.g. security1', inputType: 'text', required: true, maxLength: 50, icon: 'person', iconPosition: 'left' }),
            node('cmp_lgpass01', 'TextBox', 'passwordBox', { label: 'Password', placeholder: 'Password', inputType: 'password', required: true, maxLength: 100, icon: 'lock', iconPosition: 'left' }),
            node(
              'cmp_lgsign01',
              'Button',
              'signInButton',
              { text: 'Sign in', variant: 'primary', fullWidth: true, icon: 'box-arrow-in-right', iconPosition: 'right' },
              { events: { onPress: 'wf_lgsign01' }, style: { marginTop: 8 } },
            ),
          ],
        },
      ),
      node(
        'cmp_lgdemo01',
        'Text',
        'demoUsers',
        { text: 'Demo users: security1 (Security desk), emp101 / emp102 / emp103 (employees). The demo password is in the README.', variant: 'caption', icon: 'info-circle', iconPosition: 'left' },
        { style: { textAlign: 'center', marginTop: 16, color: '#dbe7fb' } },
      ),
    ],
    workflows: [
      {
        id: 'wf_lgsign01',
        name: 'Sign in',
        start: 'act_lgval001',
        nodes: [
          { id: 'act_lgval001', action: 'Validate', args: {}, next: 'act_lgcall01', onError: 'act_lgvmsg01' },
          { id: 'act_lgvmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Enter your user ID and password.' } },
          callAndCheck('act_lgcall01', 'bnd_lglogin1', { failTitle: 'Sign in failed', onSuccess: 'none' }, 'act_lgset001'),
          { id: 'act_lgset001', action: 'SetVariable', args: { variable: 'app_userCode', value: row0('UserCode') }, next: 'act_lgset002' },
          { id: 'act_lgset002', action: 'SetVariable', args: { variable: 'app_userName', value: row0('DisplayName') }, next: 'act_lgset003' },
          { id: 'act_lgset003', action: 'SetVariable', args: { variable: 'app_userRole', value: row0('UserRole') }, next: 'act_lgrole01' },
          { id: 'act_lgrole01', action: 'Condition', args: { expr: "app.userRole = 'SECURITY'" }, nextTrue: 'act_lgnav001', nextFalse: 'act_lgnav002' },
          { id: 'act_lgnav001', action: 'Navigate', args: { routeName: 'security', mode: 'reset', params: {} } },
          { id: 'act_lgnav002', action: 'Navigate', args: { routeName: 'my-visitors', mode: 'reset', params: {} } },
        ],
      },
    ],
  };
}

/* ------------------------------------------------- Security Desk / My Visitors */
function homeDesign(role) {
  const security = role === 'security';
  const p = security ? 'sd' : 'mv';
  const c = (s) => `cmp_${p}${s}`;
  return function build({ connectionId, masters, schema = 'dbo' }) {
    const { node, comp, ds, out, rows } = builders(masters, connectionId, schema);
    const metric = (id, name, title, icon) =>
      node(id, 'MetricCard', name, { title, value: '0', format: 'number', icon, iconPosition: 'left' }, { style: { paddingVertical: 10, paddingHorizontal: 12 } });
    const kpis = security
      ? [
          [c('kpi001'), 'expectedCard', 'Expected', 'calendar-check', 'ExpectedCount'],
          [c('kpi002'), 'onSiteCard', 'On site', 'people-fill', 'OnSiteCount'],
          [c('kpi003'), 'readyCard', 'Ready to leave', 'box-arrow-right', 'ReadyToLeaveCount'],
          [c('kpi004'), 'outCard', 'Out today', 'check2-circle', 'CheckedOutTodayCount'],
        ]
      : [
          [c('kpi001'), 'arrivingCard', 'Arriving now', 'person-walking', 'ArrivingCount'],
          [c('kpi002'), 'meetingCard', 'With me', 'people-fill', 'InMeetingCount'],
          [c('kpi003'), 'expectedCard', 'Expected', 'calendar-check', 'ExpectedCount'],
          [c('kpi004'), 'outCard', 'Out today', 'check2-circle', 'CheckedOutTodayCount'],
        ];
    const filters = security
      ? [
          { value: 'ACTIVE', label: 'Active' },
          { value: 'EXPECTED', label: 'Expected' },
          { value: 'OUT', label: 'Checked out' },
        ]
      : [
          { value: 'ACTIVE', label: 'Active' },
          { value: 'OUT', label: 'Checked out' },
          { value: 'ALL', label: 'All' },
        ];
    return {
      schemaVersion: '1.2',
      screen: {
        title: security ? 'Security Desk' : 'My Visitors',
        routeName: security ? 'security' : 'my-visitors',
        isInitial: false,
        parameters: [],
        events: { onLoad: null, onFocus: `wf_${p}load01` },
        hideHeader: true,
        background: { color: '#f4f7fb' },
      },
      variables: [],
      dataSources: [
        ds(
          `bnd_${p}dash01`,
          SP.dashboard,
          [{ param: 'UserCode', from: appVar('userCode') }],
          [out(c('greet1'), 'Greeting', 'text'), out(c('today1'), 'TodayText', 'text'), ...kpis.map(([id, , , , col]) => out(id, col))],
          'event',
        ),
        ds(
          `bnd_${p}list01`,
          SP.search,
          [
            { param: 'UserCode', from: appVar('userCode') },
            { param: 'Search', from: comp(c('srch01')) },
            { param: 'Filter', from: comp(c('filt01')) },
          ],
          [rows(c('list01'))],
          'event',
        ),
      ],
      components: [
        node(
          c('top001'),
          'Container',
          'topBar',
          { direction: 'vertical', border: false },
          {
            style: { backgroundColor: NAVY, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 14, marginTop: 8 },
            children: [
              node(
                c('row001'),
                'Container',
                'greetingRow',
                { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' },
                {
                  children: [
                    node(c('role01'), 'Text', 'roleText', { text: security ? 'SECURITY DESK' : 'MY VISITORS', variant: 'caption', icon: security ? 'shield-check' : 'person-badge', iconPosition: 'left' }, { style: { color: '#9fc0f5', fontWeight: '700' } }),
                    node(c('out001'), 'Icon', 'signOutIcon', { name: 'box-arrow-right', size: 22, label: 'Sign out' }, { events: { onPress: `wf_${p}out001` }, style: { color: '#ffffff' } }),
                  ],
                },
              ),
              node(c('greet1'), 'Text', 'greetingText', { text: 'Welcome', variant: 'heading2' }, { style: { color: '#ffffff', marginTop: 2 } }),
              node(c('today1'), 'Text', 'todayText', { text: '', variant: 'caption' }, { style: { color: '#cfe0fb' } }),
              node(
                c('srch01'),
                'SearchBox',
                'searchBox',
                { placeholder: security ? 'Search name, mobile, pass no. or host' : 'Search my visitors', debounceMs: 400, minLength: 0, icon: 'search' },
                { events: { onSearch: `wf_${p}srch01` }, style: { marginTop: 10 } },
              ),
            ],
          },
        ),
        node(
          c('cols01'),
          'Columns',
          'countColumns',
          { count: 2, gap: 'sm', phone: 'keep' },
          {
            style: { marginTop: 4 },
            slots: {
              col1: [metric(kpis[0][0], kpis[0][1], kpis[0][2], kpis[0][3]), metric(kpis[2][0], kpis[2][1], kpis[2][2], kpis[2][3])],
              col2: [metric(kpis[1][0], kpis[1][1], kpis[1][2], kpis[1][3]), metric(kpis[3][0], kpis[3][1], kpis[3][2], kpis[3][3])],
            },
          },
        ),
        node(
          c('filt01'),
          'RadioGroup',
          'statusFilter',
          { label: '', options: { source: 'static', items: filters }, direction: 'horizontal', defaultValue: 'ACTIVE' },
          { events: { onChange: `wf_${p}srch01` }, style: { marginTop: 2 } },
        ),
        node(
          c('list01'),
          'CardList',
          'visitorList',
          {
            title: security ? 'Visitors' : 'Your visitors',
            titleField: 'VisitorName',
            subtitleField: 'SubTitle',
            descriptionField: 'InfoText',
            statusField: 'StatusText',
            rightField: 'TimeText',
            keyField: 'PassID',
            layout: 'card',
            showChevron: true,
            emptyText: security ? 'No visitors here. Register a visitor to get started.' : 'No visitors for you right now.',
          },
          { events: { onItemPress: `wf_${p}open01` } },
        ),
        ...(security
          ? [
              node(
                c('bar001'),
                'Container',
                'bottomBar',
                { direction: 'vertical', border: false, dock: 'bottom' },
                {
                  children: [
                    node(c('reg001'), 'Button', 'registerButton', { text: 'Register visitor', variant: 'primary', fullWidth: true, icon: 'person-plus-fill' }, { events: { onPress: `wf_${p}reg001` } }),
                  ],
                },
              ),
            ]
          : []),
      ],
      workflows: [
        loadFlow(`wf_${p}load01`, security ? 'Load security desk' : 'Load my visitors', p, [`bnd_${p}dash01`, `bnd_${p}list01`], 'Visitors not loaded'),
        {
          id: `wf_${p}srch01`,
          name: 'Search',
          start: `act_${p}srf001`,
          nodes: [
            { id: `act_${p}srf001`, action: 'Refresh', args: { dataSourceId: `bnd_${p}list01` }, onError: `act_${p}serr01` },
            { id: `act_${p}serr01`, action: 'ShowMessage', args: { kind: 'alert', title: 'Search failed', message: ERROR_TEXT } },
          ],
        },
        {
          id: `wf_${p}open01`,
          name: 'Open visitor pass',
          start: `act_${p}nav001`,
          nodes: [{ id: `act_${p}nav001`, action: 'Navigate', args: { routeName: 'pass', mode: 'push', params: { passId: { type: 'eventArg', path: 'row.PassID' } } } }],
        },
        ...(security ? [{ id: `wf_${p}reg001`, name: 'Register visitor', start: `act_${p}nav002`, nodes: [{ id: `act_${p}nav002`, action: 'Navigate', args: { routeName: 'register', mode: 'push', params: {} } }] }] : []),
        signOutFlow(`wf_${p}out001`, p),
      ],
    };
  };
}

/* --------------------------------------------------------- Register Visitor */
function registerDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, rows } = builders(masters, connectionId, schema);
  const section = (id, name, title, icon, children) =>
    node(id, 'Container', name, { direction: 'vertical', border: true }, { style: card, children: [node(`${id.slice(0, 10)}h1`, 'Text', `${name}Title`, { text: title, variant: 'heading3', icon, iconPosition: 'left' }), ...children] });
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Register Visitor',
      routeName: 'register',
      isInitial: false,
      parameters: [],
      events: { onLoad: 'wf_rgload01', onFocus: null },
      background: { color: '#f4f7fb' },
    },
    variables: [
      { id: 'var_gateId', type: 'number', defaultValue: null },
      { id: 'var_locationId', type: 'number', defaultValue: null },
      { id: 'var_passId', type: 'number', defaultValue: null },
      { id: 'var_passNo', type: 'string', defaultValue: '' },
    ],
    dataSources: [
      ds('bnd_rgemps01', SP.employees, [], [rows('cmp_rghost01', 'options')]),
      ds('bnd_rgmast01', SP.masters, [], [rows('cmp_rggate01', 'options', 0), rows('cmp_rgdest01', 'options', 1)]),
      ds(
        'bnd_rgrout01',
        SP.routePreview,
        [
          { param: 'GateID', from: variable('var_gateId') },
          { param: 'LocationID', from: variable('var_locationId') },
        ],
        [out('cmp_rgmap001', 'RoutePoints', 'routePoints'), out('cmp_rgmap001', 'GateName', 'originLabel'), out('cmp_rgmap001', 'LocationName', 'destinationLabel'), out('cmp_rginst01', 'Instructions', 'text')],
      ),
      ds('bnd_rgcrea01', SP.create, [
        { param: 'VisitorName', from: comp('cmp_rgname01') },
        { param: 'MobileNo', from: comp('cmp_rgmob001') },
        { param: 'EmployeeID', from: comp('cmp_rghost01') },
        { param: 'Purpose', from: comp('cmp_rgpurp01') },
        { param: 'CreatedBy', from: appVar('userCode') },
      ]),
      ds('bnd_rgasgn01', SP.assign, [
        { param: 'PassID', from: variable('var_passId') },
        { param: 'GateID', from: variable('var_gateId') },
        { param: 'LocationID', from: variable('var_locationId') },
        { param: 'UserCode', from: appVar('userCode') },
      ]),
    ],
    components: [
      node('cmp_rgintr01', 'Text', 'introText', { text: 'Fill in the visitor and the host, then choose where they enter and where they go.', variant: 'caption' }, { style: { marginBottom: 4 } }),
      section('cmp_rgvis001', 'visitorSection', 'Visitor', 'person-vcard', [
        node('cmp_rgname01', 'TextBox', 'nameBox', { label: 'Full name', placeholder: 'As on the ID card', inputType: 'text', required: true, maxLength: 120, icon: 'person', iconPosition: 'left' }),
        node('cmp_rgmob001', 'TextBox', 'mobileBox', { label: 'Mobile number', placeholder: '10-digit mobile number', inputType: 'phone', required: true, minLength: 10, maxLength: 10, pattern: '^[6-9][0-9]{9}$', icon: 'phone', iconPosition: 'left' }),
        node('cmp_rgpurp01', 'TextBox', 'purposeBox', { label: 'Purpose of visit', placeholder: 'e.g. Vendor meeting, interview, audit', inputType: 'text', required: true, maxLength: 250, icon: 'briefcase', iconPosition: 'left' }),
      ]),
      section('cmp_rghst001', 'hostSection', 'Host', 'person-check', [
        node('cmp_rghost01', 'Dropdown', 'hostPicker', { label: 'Whom are they meeting?', placeholder: 'Select employee', options: { source: 'static', items: [] }, valueField: 'EmployeeID', displayField: 'EmployeeName', searchable: true, required: true, icon: 'person-badge', iconPosition: 'left' }),
      ]),
      section('cmp_rgrte001', 'routeSection', 'Entry and destination', 'signpost-split', [
        node(
          'cmp_rggate01',
          'Dropdown',
          'gatePicker',
          { label: 'Entry gate', placeholder: 'Select gate', options: { source: 'static', items: [] }, valueField: 'GateID', displayField: 'GateName', required: true, icon: 'door-open', iconPosition: 'left' },
          { events: { onChange: 'wf_rggate01' } },
        ),
        node(
          'cmp_rgdest01',
          'Dropdown',
          'destinationPicker',
          { label: 'Destination', placeholder: 'Select building', options: { source: 'static', items: [] }, valueField: 'LocationID', displayField: 'LocationName', required: true, icon: 'building', iconPosition: 'left' },
          { events: { onChange: 'wf_rgdest01' } },
        ),
        node('cmp_rgmap001', 'IndoorNavigationMap', 'routeMap', { title: 'Route preview', mapUrl: '', originLabel: 'Entry gate', destinationLabel: 'Destination', height: 220, markers: [], routePoints: [] }),
        node('cmp_rginst01', 'Text', 'instructionsText', { text: '', variant: 'caption', icon: 'info-circle', iconPosition: 'left' }),
      ]),
      node(
        'cmp_rgbar001',
        'Container',
        'bottomBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        { children: [node('cmp_rgsave01', 'Button', 'createButton', { text: 'Create visitor pass', variant: 'primary', fullWidth: true, icon: 'person-check-fill' }, { events: { onPress: 'wf_rgsave01' } })] },
      ),
    ],
    workflows: [
      loadFlow('wf_rgload01', 'Load hosts and gates', 'rg', ['bnd_rgemps01', 'bnd_rgmast01'], 'Lists not loaded'),
      {
        id: 'wf_rggate01',
        name: 'Gate chosen',
        start: 'act_rggset01',
        nodes: [
          { id: 'act_rggset01', action: 'SetVariable', args: { variable: 'var_gateId', value: { type: 'eventArg', path: 'value' } }, next: 'act_rggchk01' },
          { id: 'act_rggchk01', action: 'Condition', args: { expr: 'not isEmpty(vars.gateId) and not isEmpty(vars.locationId)' }, nextTrue: 'act_rggref01' },
          { id: 'act_rggref01', action: 'Refresh', args: { dataSourceId: 'bnd_rgrout01' } },
        ],
      },
      {
        id: 'wf_rgdest01',
        name: 'Destination chosen',
        start: 'act_rgdset01',
        nodes: [
          { id: 'act_rgdset01', action: 'SetVariable', args: { variable: 'var_locationId', value: { type: 'eventArg', path: 'value' } }, next: 'act_rgdchk01' },
          { id: 'act_rgdchk01', action: 'Condition', args: { expr: 'not isEmpty(vars.gateId) and not isEmpty(vars.locationId)' }, nextTrue: 'act_rgdref01' },
          { id: 'act_rgdref01', action: 'Refresh', args: { dataSourceId: 'bnd_rgrout01' } },
        ],
      },
      {
        id: 'wf_rgsave01',
        name: 'Create visitor pass',
        start: 'act_rgval001',
        nodes: [
          { id: 'act_rgval001', action: 'Validate', args: {}, next: 'act_rgcall01', onError: 'act_rgvmsg01' },
          { id: 'act_rgvmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Fill in the visitor, the host, the entry gate and the destination.' } },
          callAndCheck('act_rgcall01', 'bnd_rgcrea01', { failTitle: 'Pass not created', onSuccess: 'none' }, 'act_rgset001'),
          { id: 'act_rgset001', action: 'SetVariable', args: { variable: 'var_passId', value: row0('PassID') }, next: 'act_rgset002' },
          { id: 'act_rgset002', action: 'SetVariable', args: { variable: 'var_passNo', value: row0('PassNo') }, next: 'act_rgcall02' },
          callAndCheck('act_rgcall02', 'bnd_rgasgn01', { failTitle: 'Route not assigned', onSuccess: 'none' }, 'act_rgmsg001'),
          { id: 'act_rgmsg001', action: 'ShowMessage', args: { kind: 'toast', message: formula("'Visitor pass ' + vars.passNo + ' created.'") }, next: 'act_rgnav001' },
          { id: 'act_rgnav001', action: 'Navigate', args: { routeName: 'pass', mode: 'replace', params: { passId: variable('var_passId') } } },
        ],
      },
    ],
  };
}

/* ------------------------------------------------------------- Visitor Pass */
function passDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, op, ds, out, rows } = builders(masters, connectionId, schema);
  const detail = (id, name, label, icon) => node(id, 'DisplayField', name, { label, value: '', format: 'text', icon, iconPosition: 'left' });
  // One button per step; the procedure says which ones the signed-in user may use (Can... columns).
  const STEPS = [
    ['acc', 'acceptButton', 'Accept - visitor met', 'person-check-fill', 'ACCEPT', 'CanAccept', 'Accept visitor', 'Confirm that you have met your visitor. The navigation link closes.'],
    ['stm', 'startButton', 'Start meeting', 'play-circle-fill', 'MEETING_START', 'CanStartMeeting', 'Start meeting', 'Start the meeting now?'],
    ['enm', 'endButton', 'End meeting', 'stop-circle-fill', 'MEETING_END', 'CanEndMeeting', 'End meeting', 'End the meeting? Security will then check the visitor out.'],
    ['gou', 'gateOutButton', 'Confirm Gate Out', 'box-arrow-right', 'GATE_OUT', 'CanGateOut', 'Confirm Gate Out', 'Collect the visitor pass. The feedback link becomes active.'],
  ];
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Visitor Pass',
      routeName: 'pass',
      isInitial: false,
      parameters: [{ name: 'passId', type: 'number', required: true }],
      events: { onLoad: null, onFocus: 'wf_psload01' },
      background: { color: '#f4f7fb' },
    },
    variables: [
      { id: 'var_action', type: 'string', defaultValue: '' },
      { id: 'var_photoId', type: 'number', defaultValue: null },
    ],
    dataSources: [
      ds(
        'bnd_psget001',
        SP.passGet,
        [
          { param: 'PassID', from: param('passId') },
          { param: 'UserCode', from: appVar('userCode') },
          { param: 'PublicBaseUrl', from: appVar('publicLinkBase') },
        ],
        [
          out('cmp_psname01', 'VisitorName', 'text'),
          out('cmp_psno0001', 'PassNo', 'text'),
          out('cmp_psstat01', 'StatusText'),
          out('cmp_psnext01', 'NextStepText', 'text'),
          out('cmp_psphot01', 'PhotoUri', 'source'),
          out('cmp_psphot01', 'ShowPhoto', 'visible'),
          out('cmp_pspcap01', 'CanGateIn', 'visible'),
          out('cmp_psginbtn', 'CanGateIn', 'visible'),
          out('cmp_pshost01', 'HostText'),
          out('cmp_pspurp01', 'Purpose'),
          out('cmp_psmob001', 'MobileNo'),
          out('cmp_psregd01', 'RegisteredText'),
          out('cmp_psrout01', 'RouteText'),
          out('cmp_psqrnv01', 'NavigationLink'),
          out('cmp_psnav001', 'ShowNavigationQr', 'visible'),
          out('cmp_psqrfb01', 'FeedbackLink'),
          out('cmp_psfbk001', 'ShowFeedback', 'visible'),
          out('cmp_psfbtx01', 'FeedbackText', 'text'),
          out('cmp_psfbtx01', 'ShowFeedbackText', 'visible'),
          out('cmp_psfbtk01', 'FeedbackToken'),
          out('cmp_psmap001', 'RoutePoints', 'routePoints'),
          out('cmp_psmap001', 'GateName', 'originLabel'),
          out('cmp_psmap001', 'LocationName', 'destinationLabel'),
          out('cmp_psmap001', 'ShowRoute', 'visible'),
          out('cmp_psinst01', 'Instructions', 'text'),
          out('cmp_psinst01', 'ShowRoute', 'visible'),
          ...STEPS.map(([k, , , , , flag]) => out(`cmp_ps${k}btn`, flag, 'visible')),
          rows('cmp_pstime01', 'rows', 1),
        ],
        'event',
      ),
      ds('bnd_psgate01', SP.gateIn, [
        { param: 'PassID', from: param('passId') },
        { param: 'PhotoID', from: variable('var_photoId') },
        { param: 'UserCode', from: appVar('userCode') },
      ]),
      ds('bnd_pstran01', SP.transition, [
        { param: 'PassID', from: param('passId') },
        { param: 'Action', from: variable('var_action') },
        { param: 'UserCode', from: appVar('userCode') },
      ]),
    ],
    components: [
      node(
        'cmp_pshead01',
        'Container',
        'headerCard',
        { direction: 'vertical', border: true },
        {
          style: card,
          children: [
            node(
              'cmp_psrow001',
              'Container',
              'nameRow',
              { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' },
              {
                children: [
                  node('cmp_psno0001', 'Text', 'passNoText', { text: '', variant: 'caption', icon: 'person-badge', iconPosition: 'left' }, { style: { fontWeight: '700', color: BLUE } }),
                  node('cmp_psstat01', 'StatusBadge', 'statusBadge', { value: '', tone: 'auto', size: 'md' }),
                ],
              },
            ),
            node(
              'cmp_psrow002',
              'Container',
              'photoRow',
              { direction: 'horizontal', border: false, alignItems: 'center' },
              {
                style: { marginTop: 4 },
                children: [
                  node('cmp_psphot01', 'Image', 'visitorPhoto', { source: '', alt: 'Visitor photo', aspectRatio: '1:1', resizeMode: 'cover' }, { common: hidden, style: { width: 56, borderRadius: 28 } }),
                  node('cmp_psname01', 'Text', 'visitorName', { text: 'Loading...', variant: 'heading2' }, { style: { color: INK } }),
                ],
              },
            ),
            node(
              'cmp_psnxbx01',
              'Container',
              'nextStepBox',
              { direction: 'vertical', border: false },
              {
                style: { backgroundColor: SOFT, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, marginTop: 8 },
                children: [node('cmp_psnext01', 'Text', 'nextStepText', { text: '', variant: 'body' }, { style: { color: '#173f7a' } })],
              },
            ),
          ],
        },
      ),
      node(
        'cmp_pspcap01',
        'Container',
        'photoCard',
        { direction: 'vertical', border: true },
        {
          common: hidden,
          style: card,
          children: [
            node('cmp_pspcah01', 'Text', 'photoTitle', { text: 'Visitor photo', variant: 'heading3', icon: 'camera', iconPosition: 'left' }),
            node(
              'cmp_psupld01',
              'FileUpload',
              'photoUpload',
              {
                label: '',
                allowedTypes: ['image/jpeg', 'image/png'],
                maxSizeMb: 2,
                maxFiles: 1,
                uploadTarget: { kind: 'gateway', operationId: op(SP.photoSave), contentParam: 'Content', nameParam: 'FileName', typeParam: 'ContentType' },
                helpText: 'Take the photo at the gate. It is kept with the pass.',
              },
              { events: { onUploaded: 'wf_psphot01' } },
            ),
          ],
        },
      ),
      node(
        'cmp_psnav001',
        'Container',
        'navigationCard',
        { direction: 'vertical', border: true, alignItems: 'center' },
        {
          common: hidden,
          style: card,
          children: [
            node('cmp_psnavh01', 'Text', 'navigationTitle', { text: 'Visitor navigation link', variant: 'heading3', icon: 'qr-code', iconPosition: 'left' }),
            node('cmp_psqrnv01', 'BarcodeGenerate', 'navigationQr', { label: '', value: '', format: 'qr', size: 180, showValue: false }),
            node('cmp_psnavt01', 'Text', 'navigationHint', { text: 'Ask the visitor to scan this code: it opens the route on their phone. It closes when the host accepts.', variant: 'caption' }, { style: { textAlign: 'center' } }),
          ],
        },
      ),
      node(
        'cmp_psfbk001',
        'Container',
        'feedbackCard',
        { direction: 'vertical', border: true, alignItems: 'center' },
        {
          common: hidden,
          style: card,
          children: [
            node('cmp_psfbh001', 'Text', 'feedbackTitle', { text: 'Visitor feedback', variant: 'heading3', icon: 'chat-heart', iconPosition: 'left' }),
            node('cmp_psqrfb01', 'BarcodeGenerate', 'feedbackQr', { label: '', value: '', format: 'qr', size: 160, showValue: false }),
            node('cmp_psfbt001', 'Text', 'feedbackHint', { text: 'The visitor scans this to rate the visit (link valid 7 days, once), or hand them this device.', variant: 'caption' }, { style: { textAlign: 'center' } }),
            node('cmp_psfbtk01', 'DisplayField', 'feedbackToken', { label: '', value: '', format: 'text' }, { common: hidden }),
            node('cmp_psfbgo01', 'Button', 'takeFeedbackButton', { text: 'Take feedback on this device', variant: 'secondary', fullWidth: true, icon: 'star' }, { events: { onPress: 'wf_psfbgo01' } }),
          ],
        },
      ),
      node(
        'cmp_psfbtx01',
        'Text',
        'feedbackText',
        { text: '', variant: 'body' },
        { common: hidden, style: { backgroundColor: '#e3f6ec', color: '#11734a', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 } },
      ),
      node(
        'cmp_psdet001',
        'Container',
        'detailsCard',
        { direction: 'vertical', border: true },
        {
          style: card,
          children: [
            node('cmp_psdeth01', 'Text', 'detailsTitle', { text: 'Visit details', variant: 'heading3', icon: 'card-list', iconPosition: 'left' }),
            detail('cmp_pshost01', 'hostField', 'Host', 'person-check'),
            detail('cmp_pspurp01', 'purposeField', 'Purpose', 'briefcase'),
            detail('cmp_psmob001', 'mobileField', 'Mobile', 'phone'),
            detail('cmp_psrout01', 'routeField', 'Route', 'signpost-split'),
            detail('cmp_psregd01', 'registeredField', 'Registered', 'clock-history'),
          ],
        },
      ),
      node('cmp_psmap001', 'IndoorNavigationMap', 'routeMap', { title: 'Route inside the site', mapUrl: '', originLabel: '', destinationLabel: '', height: 220, markers: [], routePoints: [] }, { common: hidden }),
      node('cmp_psinst01', 'Text', 'instructionsText', { text: '', variant: 'caption', icon: 'info-circle', iconPosition: 'left' }, { common: hidden }),
      node('cmp_pstime01', 'Workflow', 'timeline', {
        title: 'Timeline',
        nameField: 'StepText',
        statusField: 'StepName',
        updatedTimeField: 'StepTime',
        orderField: 'StepNo',
        showOrder: true,
        emptyText: 'No steps yet.',
      }),
      node(
        'cmp_psbar001',
        'Container',
        'actionBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        {
          children: [
            node('cmp_psginbtn', 'Button', 'gateInButton', { text: 'Confirm Gate In', variant: 'primary', fullWidth: true, icon: 'box-arrow-in-right' }, { common: hidden, events: { onPress: 'wf_psginflw' } }),
            ...STEPS.map(([k, name, text, icon]) =>
              node(`cmp_ps${k}btn`, 'Button', name, { text, variant: 'primary', fullWidth: true, icon }, { common: hidden, events: { onPress: `wf_ps${k}flw` } }),
            ),
          ],
        },
      ),
    ],
    workflows: [
      loadFlow('wf_psload01', 'Load visitor pass', 'ps', ['bnd_psget001'], 'Visitor pass not loaded'),
      {
        id: 'wf_psphot01',
        name: 'Photo taken',
        start: 'act_pspset01',
        nodes: [
          { id: 'act_pspset01', action: 'SetVariable', args: { variable: 'var_photoId', value: { type: 'eventArg', path: 'result.PhotoID' } }, next: 'act_pspchk01' },
          { id: 'act_pspchk01', action: 'Condition', args: { expr: 'isEmpty(vars.photoId)' }, nextTrue: 'act_psperr01', nextFalse: 'act_pspmsg01' },
          { id: 'act_psperr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Photo not saved', message: formula("coalesce(event.result.MsgDesc, 'Take the photo again.')") } },
          { id: 'act_pspmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Photo saved. Now confirm Gate In.' } },
        ],
      },
      {
        id: 'wf_psginflw',
        name: 'Confirm Gate In',
        start: 'act_psginck1',
        nodes: [
          { id: 'act_psginck1', action: 'Condition', args: { expr: 'isEmpty(vars.photoId)' }, nextTrue: 'act_psginms1', nextFalse: 'act_psgincf1' },
          { id: 'act_psginms1', action: 'ShowMessage', args: { kind: 'toast', message: 'Take the visitor photo first.' } },
          { id: 'act_psgincf1', action: 'Confirm', args: { title: 'Confirm Gate In', message: 'The visitor enters now and the navigation link becomes active.', okText: 'Confirm', cancelText: 'Cancel' }, next: 'act_psgincl1' },
          callAndCheck('act_psgincl1', 'bnd_psgate01', { failTitle: 'Gate In not done' }, 'act_psginrf1'),
          { id: 'act_psginrf1', action: 'Refresh', args: { dataSourceId: 'bnd_psget001' } },
        ],
      },
      ...STEPS.map(([k, , , , action, , title, question]) => ({
        id: `wf_ps${k}flw`,
        name: title,
        start: `act_ps${k}cf1`,
        nodes: [
          { id: `act_ps${k}cf1`, action: 'Confirm', args: { title, message: question, okText: 'Confirm', cancelText: 'Cancel' }, next: `act_ps${k}st1` },
          { id: `act_ps${k}st1`, action: 'SetVariable', args: { variable: 'var_action', value: action }, next: `act_ps${k}cl1` },
          callAndCheck(`act_ps${k}cl1`, 'bnd_pstran01', { failTitle: 'Not updated' }, `act_ps${k}rf1`),
          { id: `act_ps${k}rf1`, action: 'Refresh', args: { dataSourceId: 'bnd_psget001' } },
        ],
      })),
      {
        id: 'wf_psfbgo01',
        name: 'Take feedback',
        start: 'act_psfbnav1',
        nodes: [
          {
            id: 'act_psfbnav1',
            action: 'Navigate',
            args: {
              routeName: 'feedback',
              mode: 'push',
              params: { token: comp('cmp_psfbtk01'), passNo: { type: 'component', id: 'cmp_psno0001', property: 'text' }, visitorName: { type: 'component', id: 'cmp_psname01', property: 'text' } },
            },
          },
        ],
      },
    ],
  };
}

/* ---------------------------------------------------------- Visitor Feedback */
function feedbackDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Visitor Feedback',
      routeName: 'feedback',
      isInitial: false,
      parameters: [
        { name: 'token', type: 'string', required: true },
        { name: 'passNo', type: 'string', required: false },
        { name: 'visitorName', type: 'string', required: false },
      ],
      events: { onLoad: null, onFocus: null },
      background: { color: '#ffffff', gradientTo: SOFT, gradientDirection: 'vertical' },
    },
    variables: [{ id: 'var_rating', type: 'number', defaultValue: 0 }],
    dataSources: [
      ds('bnd_fbsave01', SP.feedbackSubmit, [
        { param: 'Token', from: param('token') },
        { param: 'Rating', from: variable('var_rating') },
        { param: 'Remarks', from: comp('cmp_fbrem001') },
      ]),
    ],
    components: [
      node('cmp_fbicon01', 'Icon', 'smileIcon', { name: 'emoji-smile', size: 48, label: 'Feedback' }, { style: { color: BLUE, alignSelf: 'center', marginTop: 20 } }),
      node('cmp_fbhead01', 'Text', 'heading', { text: formula("'Thank you for visiting, ' + coalesce(params.visitorName, 'and welcome back') + '!'"), variant: 'heading2' }, { style: { textAlign: 'center', marginTop: 8, color: INK } }),
      node('cmp_fbsub001', 'Text', 'subText', { text: formula("'How was your visit today? ' + coalesce(params.passNo, '')"), variant: 'caption' }, { style: { textAlign: 'center', marginBottom: 12 } }),
      node(
        'cmp_fbcard01',
        'Container',
        'ratingCard',
        { direction: 'vertical', border: true },
        {
          style: { ...card, borderRadius: 16 },
          children: [
            node('cmp_fbrate01', 'Rating', 'visitRating', { label: 'Your rating', maxRating: 5, value: 0, allowHalf: false, readOnly: false, showValue: true }, { events: { onChange: 'wf_fbrate01' } }),
            node('cmp_fbrem001', 'TextBox', 'remarksBox', { label: 'Comments (optional)', placeholder: 'Entry, directions, the meeting room ...', inputType: 'multiline', maxLength: 1000 }),
          ],
        },
      ),
      node('cmp_fbnote01', 'Text', 'privacyNote', { text: 'Your feedback goes to the site team. It can be given once.', variant: 'caption' }, { style: { textAlign: 'center', marginTop: 10 } }),
      node(
        'cmp_fbbar001',
        'Container',
        'bottomBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        { children: [node('cmp_fbsend01', 'Button', 'submitButton', { text: 'Submit feedback', variant: 'primary', fullWidth: true, icon: 'send' }, { events: { onPress: 'wf_fbsave01' } })] },
      ),
    ],
    workflows: [
      {
        id: 'wf_fbrate01',
        name: 'Rating chosen',
        start: 'act_fbrset01',
        nodes: [{ id: 'act_fbrset01', action: 'SetVariable', args: { variable: 'var_rating', value: { type: 'eventArg', path: 'value' } } }],
      },
      {
        id: 'wf_fbsave01',
        name: 'Submit feedback',
        start: 'act_fbchk001',
        nodes: [
          { id: 'act_fbchk001', action: 'Condition', args: { expr: 'vars.rating > 0' }, nextTrue: 'act_fbcall01', nextFalse: 'act_fbmsg001' },
          { id: 'act_fbmsg001', action: 'ShowMessage', args: { kind: 'toast', message: 'Tap the stars to rate your visit.' } },
          callAndCheck('act_fbcall01', 'bnd_fbsave01', { failTitle: 'Feedback not saved' }, 'act_fbback01'),
          { id: 'act_fbback01', action: 'Navigate', args: { back: true } },
        ],
      },
    ],
  };
}

const SCREEN_BUILDERS = [
  { key: 'login', name: 'Sign In', description: 'User ID and password; opens Security Desk or My Visitors by role.', build: loginDesign },
  { key: 'security', name: 'Security Desk', description: "Today's counts, search, visitor list by status, Register visitor.", build: homeDesign('security') },
  { key: 'register', name: 'Register Visitor', description: 'Visitor, host, entry gate and destination with a live route preview; creates the pass and assigns the route.', build: registerDesign },
  { key: 'pass', name: 'Visitor Pass', description: 'Status, next step, Gate In / Accept / Start / End meeting / Gate Out by role, navigation QR, route, timeline, feedback.', build: passDesign },
  { key: 'myvisitors', name: 'My Visitors', description: "Employee's visitors: counts, search and list.", build: homeDesign('employee') },
  { key: 'feedback', name: 'Visitor Feedback', description: 'Stars and comments from the visitor, on this device.', build: feedbackDesign },
];

module.exports = { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, PROCEDURES, SP, loginDesign, homeDesign, registerDesign, passDesign, feedbackDesign };
