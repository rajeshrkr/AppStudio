'use strict';
/**
 * BuildMate Rewards: Design JSON for the screens, built the same way the Screen Designer saves them.
 *   connectionId : project SQL connection that holds the sample procedures (sql/BuildMateRewards.sql); in Generic API
 *                  mode it names the procedures, the company API runs them
 *   masters      : { AdapterKey: ComponentID } of Published master components (the project's library version)
 *   schema       : schema of the procedures (default dbo)
 *
 * Sign In -> Home (points, ready cash, quick actions, bottom menu)
 *   Scan (QR or typed code) | Payment dashboard (paid, ready to claim, processing, PAN / Aadhaar notes) -> History
 *   Purchased products | Rewards -> Cart (order, recent orders) | Notifications | Profile (PAN, Aadhaar, sign out)
 */
const SP = {
  signIn: 'MobileCodeSample_BM_Member_SignIn_sp',
  home: 'MobileCodeSample_BM_Home_Get_sp',
  scan: 'MobileCodeSample_BM_Coupon_Scan_sp',
  wallet: 'MobileCodeSample_BM_Wallet_Get_sp',
  claim: 'MobileCodeSample_BM_Claim_Request_sp',
  history: 'MobileCodeSample_BM_Wallet_History_sp',
  purchases: 'MobileCodeSample_BM_Purchase_Summary_sp',
  rewards: 'MobileCodeSample_BM_Reward_List_sp',
  cartAdd: 'MobileCodeSample_BM_Cart_Add_sp',
  cartRemove: 'MobileCodeSample_BM_Cart_Remove_sp',
  cartList: 'MobileCodeSample_BM_Cart_List_sp',
  cartSummary: 'MobileCodeSample_BM_Cart_Summary_sp',
  orderPlace: 'MobileCodeSample_BM_Order_Place_sp',
  orders: 'MobileCodeSample_BM_Order_List_sp',
  notifications: 'MobileCodeSample_BM_Notification_List_sp',
  readAll: 'MobileCodeSample_BM_Notification_ReadAll_sp',
  profile: 'MobileCodeSample_BM_Profile_Get_sp',
  pan: 'MobileCodeSample_BM_Pan_Update_sp',
  aadhaar: 'MobileCodeSample_BM_Aadhaar_Update_sp',
};
const PROCEDURES = Object.values(SP);

const NAVY = '#1f3a7a';
const GOLD = '#f2a900';
const INK = '#1b2433';
const TEAL = '#8ee6dd';

/** App Theme: navy and gold, rounded cards and buttons, white title bar. */
const APP_THEME = {
  preset: 'custom',
  colors: { primary: NAVY, secondary: '#8a6d1d', background: '#f5f7fb', surface: '#ffffff', text: '#2b3445', heading: INK, muted: '#6b768a', border: '#dfe5ef', danger: '#c62828', success: '#2e7d32', warning: '#b26a00' },
  fontSize: 'normal',
  density: 'comfortable',
  radius: 14,
  buttonShape: 'rounded',
  buttonStyle: 'filled',
  inputStyle: 'outlined',
  headerStyle: 'light',
  centerTitle: false,
};

const APP_VARIABLES = [{ name: 'memberName', type: 'string', default: '', description: 'Name of the signed-in member (shown only)' }];

/**
 * App sign-in (Project > Execution Mode > App sign-in): after Member_SignIn_sp answers MsgCode 0 the Studio server opens
 * a session for UserID (the mobile number) and the device; every other procedure gets @UserID and @DeviceID from it.
 */
const APP_SIGN_IN = { procedure: SP.signIn, userIdColumn: 'UserID', sessionHours: 12 };

/** Device permissions the app needs: the camera for the QR scanner. */
const DEVICE_PERMISSIONS = { camera: true };
const PERMISSION_REASONS = { camera: 'Allow BuildMate Rewards to use the camera to scan the coupon QR code on each bag.' };

const ERROR_TEXT = { type: 'formula', expr: 'error.message' };
const row0 = (column) => ({ type: 'response', path: `$.resultSets[0].rows[0].${column}` });
const eventRow = (column) => ({ type: 'eventArg', path: `row.${column}` });
const hidden = { visible: false };

function builders(masters, connectionId, schema) {
  const node = (id, type, name, props, extra = {}) => {
    const masterComponentId = masters[type];
    if (!masterComponentId) throw new Error(`No Published master component for ${type}. Ask the Admin to publish it.`);
    return { id, type, name, masterComponentId, props, ...extra };
  };
  const comp = (id, property = 'value') => ({ type: 'component', id, property });
  const ds = (id, sp, inputs, outputs = [], loadOn = 'manual') => ({ id, kind: 'gateway', operationId: `${connectionId}:${schema}.${sp}`, inputs, outputs, loadOn });
  const out = (component, column, property = 'value') => ({ resultSet: 0, path: `$[0].${column}`, target: { component, property } });
  const rows = (component, property = 'rows') => ({ resultSet: 0, path: '$', target: { component, property } });
  const card = (id, name, children, style = {}) =>
    node(id, 'Container', name, { direction: 'vertical', border: false }, { style: { borderRadius: 18, paddingVertical: 16, paddingHorizontal: 16, backgroundColor: '#ffffff', marginTop: 6, ...style }, children });
  const text = (id, name, value, variant = 'body', style = {}, extra = {}) => node(id, 'Text', name, { text: value, variant, ...(extra.props || {}) }, { ...(Object.keys(style).length ? { style } : {}), ...(extra.events ? { events: extra.events } : {}), ...(extra.common ? { common: extra.common } : {}) });
  /** Quick action tile: icon in a circle and a label; both open the same workflow. */
  const tile = (p, key, label, icon, color, workflowId) =>
    node(`cmp_${p}${key}cnt`, 'Container', `${key}Tile`, { direction: 'vertical', border: false, alignItems: 'center' }, {
      style: { backgroundColor: color, borderRadius: 18, paddingVertical: 18, paddingHorizontal: 8 },
      children: [
        node(`cmp_${p}${key}ico`, 'Icon', `${key}Icon`, { name: icon, size: 30, label }, { events: { onPress: workflowId }, style: { color: NAVY, backgroundColor: '#ffffff', borderRadius: 999, paddingVertical: 14, paddingHorizontal: 14, alignSelf: 'center' } }),
        node(`cmp_${p}${key}txt`, 'Text', `${key}Label`, { text: label, variant: 'body' }, { events: { onPress: workflowId }, style: { textAlign: 'center', fontWeight: '700', color: INK, marginTop: 8 } }),
      ],
    });
  /** Bottom menu of the four main screens; the current one is gold. */
  const TABS = [
    ['hm', 'home', 'house-door', 'Home'],
    ['sc', 'scan', 'qr-code-scan', 'Scan'],
    ['rw', 'rewards', 'gift', 'Rewards'],
    ['pf', 'profile', 'person', 'Profile'],
  ];
  const bottomNav = (p, active) =>
    node(`cmp_${p}nav001`, 'Container', 'bottomMenu', { direction: 'horizontal', border: false, dock: 'bottom', justifyContent: 'space-around', alignItems: 'center' }, {
      style: { backgroundColor: NAVY, borderRadius: 22, paddingVertical: 8, paddingHorizontal: 6, marginTop: 4 },
      children: TABS.map(([key, , icon, label]) =>
        node(`cmp_${p}nv${key}01`, 'Container', `${key}Tab`, { direction: 'vertical', border: false, alignItems: 'center' }, {
          children: [
            node(`cmp_${p}nv${key}ic`, 'Icon', `${key}TabIcon`, { name: icon, size: 24, label }, { events: key === active ? {} : { onPress: `wf_${p}tb${key}01` }, style: { color: key === active ? GOLD : '#ffffff' } }),
            node(`cmp_${p}nv${key}tx`, 'Text', `${key}TabText`, { text: label, variant: 'caption' }, { events: key === active ? {} : { onPress: `wf_${p}tb${key}01` }, style: { color: key === active ? GOLD : '#dbe4ff', textAlign: 'center' } }),
          ],
        }),
      ),
    });
  const navWorkflows = (p, active) =>
    TABS.filter(([key]) => key !== active).map(([key, route, , label]) => ({ id: `wf_${p}tb${key}01`, name: `Go to ${label}`, start: `act_${p}tb${key}01`, nodes: [nav(`act_${p}tb${key}01`, route, {}, 'replace')] }));
  return { node, comp, ds, out, rows, card, text, tile, bottomNav, navWorkflows };
}

/** Call & check result: call, MsgCode = 0, show MsgDesc. */
const callAndCheck = (id, dataSourceId, { failTitle, onSuccess = 'toast' }, next, onError) => ({
  id,
  action: 'CallAndCheck',
  args: { dataSourceId, onSuccess, onFailure: 'alert', failureTitle: failTitle },
  ...(next ? { next } : {}),
  ...(onError ? { onError } : {}),
});
/** Load data sources one after the other; an error shows an alert. */
const loadFlow = (id, name, prefix, dataSourceIds, failTitle) => ({
  id,
  name,
  start: `act_${prefix}load01`,
  nodes: [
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
const nav = (id, routeName, params = {}, mode = 'push') => ({ id, action: 'Navigate', args: { routeName, mode, params } });
const go = (id, name, prefix, routeName) => ({ id, name, start: `act_${prefix}`, nodes: [nav(`act_${prefix}`, routeName)] });

function loginDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, card, text } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Sign In',
      routeName: 'login',
      isInitial: true,
      parameters: [],
      events: { onLoad: null, onFocus: null },
      hideHeader: true,
      background: { color: '#ffffff', gradientTo: '#e8eefb', gradientDirection: 'vertical', decoration: 'circlesTop', decorationColor: '#c9d6f5', decorationColor2: NAVY },
    },
    variables: [],
    dataSources: [
      ds('bnd_lgsign01', SP.signIn, [
        { param: 'Mobile', from: comp('cmp_lgmob001') },
        { param: 'MemberName', from: comp('cmp_lgname01') },
      ]),
    ],
    components: [
      node('cmp_lglogo01', 'Icon', 'appBadge', { name: 'building', size: 46, label: 'BuildMate Rewards' }, { style: { color: NAVY, backgroundColor: '#ffffff', borderRadius: 999, paddingVertical: 20, paddingHorizontal: 20, alignSelf: 'center', marginTop: 56, borderWidth: 1, borderColor: '#c9d6f5' } }),
      text('cmp_lgtitl01', 'titleText', 'BuildMate Rewards', 'heading1', { textAlign: 'center', marginTop: 14, color: INK }),
      text('cmp_lgsub001', 'subtitleText', 'Scan every bag. Earn points and cash.', 'caption', { textAlign: 'center', marginBottom: 18 }),
      card('cmp_lgcard01', 'signInCard', [
        text('cmp_lghead01', 'cardTitle', 'Sign in', 'heading3'),
        node('cmp_lgmob001', 'TextBox', 'mobileBox', { label: 'Mobile number', placeholder: '10-digit mobile number', inputType: 'phone', required: true, minLength: 10, maxLength: 10, icon: 'phone', iconPosition: 'left' }),
        node('cmp_lgname01', 'TextBox', 'nameBox', { label: 'Your name (new members)', placeholder: 'e.g. Parthipan', inputType: 'text', maxLength: 80, icon: 'person', iconPosition: 'left' }),
        node('cmp_lggo0001', 'Button', 'continueButton', { text: 'Continue', variant: 'primary', fullWidth: true, icon: 'arrow-right', iconPosition: 'right' }, { events: { onPress: 'wf_lgsign01' }, style: { marginTop: 8 } }),
      ]),
      text('cmp_lgfoot01', 'footerText', 'Demo member: 9876543210 (Parthipan). Any other 10-digit number with a name registers a new member.', 'caption', { textAlign: 'center', marginTop: 16 }),
    ],
    workflows: [
      {
        id: 'wf_lgsign01',
        name: 'Sign in',
        start: 'act_lgval001',
        nodes: [
          { id: 'act_lgval001', action: 'Validate', args: {}, next: 'act_lgcall01', onError: 'act_lgvmsg01' },
          { id: 'act_lgvmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Enter your 10-digit mobile number.' } },
          callAndCheck('act_lgcall01', 'bnd_lgsign01', { failTitle: 'Sign in failed' }, 'act_lgset002'),
          { id: 'act_lgset002', action: 'SetVariable', args: { variable: 'app_memberName', value: row0('MemberName') }, next: 'act_lgnav001' },
          nav('act_lgnav001', 'home', {}, 'reset'),
        ],
      },
    ],
  };
}

function homeDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, card, text, tile, bottomNav, navWorkflows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'BuildMate Rewards', routeName: 'home', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_hmload01' }, hideHeader: true, background: { color: '#f5f7fb' } },
    variables: [],
    dataSources: [
      ds(
        'bnd_hmhome01',
        SP.home,
        [],
        [
          out('cmp_hmname01', 'MemberName', 'text'),
          out('cmp_hmfy0001', 'FinYearText', 'text'),
          out('cmp_hmpts001', 'PointsText', 'text'),
          out('cmp_hmavl001', 'AvailableText', 'text'),
          out('cmp_hmcash01', 'ReadyText', 'text'),
          out('cmp_hmunrd01', 'UnreadText'),
          out('cmp_hmunrd01', 'ShowUnread', 'visible'),
          out('cmp_hmeng001', 'EngineerText', 'text'),
          out('cmp_hmengm01', 'EngineerMobile'),
        ],
        'event',
      ),
    ],
    components: [
      node('cmp_hmtop001', 'Container', 'topBar', { direction: 'horizontal', border: false, dock: 'top', justifyContent: 'space-between', alignItems: 'center' }, {
        style: { backgroundColor: '#ffffff', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14, marginTop: 8 },
        children: [
          node('cmp_hmhi0001', 'Container', 'greeting', { direction: 'vertical', border: false }, {
            children: [text('cmp_hmhello1', 'helloText', 'Hello', 'caption'), text('cmp_hmname01', 'memberNameText', '', 'heading3', { color: INK })],
          }),
          node('cmp_hmbell01', 'Container', 'bellArea', { direction: 'horizontal', border: false, alignItems: 'center' }, {
            children: [
              node('cmp_hmbelli1', 'Icon', 'bellIcon', { name: 'bell', size: 24, label: 'Notifications' }, { events: { onPress: 'wf_hmnote01' }, style: { color: NAVY, borderWidth: 1, borderColor: '#dfe5ef', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 10 } }),
              node('cmp_hmunrd01', 'StatusBadge', 'unreadBadge', { value: '', tone: 'danger', size: 'sm' }, { common: hidden, events: { onPress: 'wf_hmnote01' } }),
            ],
          }),
        ],
      }),
      card('cmp_hmpcrd01', 'pointsCard', [
        text('cmp_hmpttl01', 'pointsTitle', 'Total Points', 'heading3', { textAlign: 'center', color: INK }),
        text('cmp_hmfy0001', 'finYearText', '', 'caption', { textAlign: 'center' }),
        text('cmp_hmpts001', 'pointsText', '0', 'heading1', { textAlign: 'center', color: NAVY }, { props: { icon: 'coin', iconPosition: 'left' } }),
        text('cmp_hmavl001', 'availableText', '', 'caption', { textAlign: 'center' }),
      ], { backgroundColor: '#dfe7fb' }),
      card('cmp_hmwcrd01', 'cashCard', [
        text('cmp_hmcash01', 'readyCashText', '₹ 0', 'heading1', { textAlign: 'center', color: INK }),
        text('cmp_hmcshl01', 'readyCashLabel', 'Ready to claim', 'caption', { textAlign: 'center' }),
        node('cmp_hmrdm001', 'Button', 'redeemButton', { text: 'Redeem Now', variant: 'secondary', fullWidth: true, icon: 'wallet2' }, { events: { onPress: 'wf_hmwalt01' }, style: { marginTop: 8 } }),
      ], { backgroundColor: '#fffbf2', borderWidth: 1, borderColor: '#f3e2b5' }),
      node('cmp_hmqarw01', 'Container', 'quickActionRow', { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' }, {
        style: { marginTop: 10 },
        children: [
          text('cmp_hmqatl01', 'quickActionTitle', 'Quick Action', 'heading3', { color: INK }),
          node('cmp_hmcont01', 'Container', 'contactEngineer', { direction: 'vertical', border: false, alignItems: 'end' }, {
            children: [
              text('cmp_hmeng001', 'engineerText', 'Contact Engineer', 'caption'),
              node('cmp_hmcicn01', 'Container', 'contactIcons', { direction: 'horizontal', border: false }, {
                children: [
                  node('cmp_hmcall01', 'Icon', 'callIcon', { name: 'telephone-fill', size: 22, label: 'Call engineer' }, { events: { onPress: 'wf_hmcall01' }, style: { color: '#e4572e', paddingHorizontal: 8 } }),
                  node('cmp_hmwapp01', 'Icon', 'whatsAppIcon', { name: 'whatsapp', size: 22, label: 'WhatsApp engineer' }, { events: { onPress: 'wf_hmwapp01' }, style: { color: '#25d366', paddingHorizontal: 8 } }),
                ],
              }),
              node('cmp_hmengm01', 'DisplayField', 'engineerMobile', { label: '', value: '', format: 'text' }, { common: hidden }),
            ],
          }),
        ],
      }),
      node('cmp_hmrow101', 'Columns', 'actionsRow1', { count: 2, gap: 'md', phone: 'keep' }, {
        slots: {
          col1: [tile('hm', 'prd', 'Purchased Products', 'bag', '#fff1c7', 'wf_hmprod01')],
          col2: [tile('hm', 'scn', 'Scan QR Code', 'qr-code-scan', '#dcecfd', 'wf_hmscan01')],
        },
      }),
      node('cmp_hmrow201', 'Columns', 'actionsRow2', { count: 2, gap: 'md', phone: 'keep' }, {
        style: { marginTop: 8 },
        slots: {
          col1: [tile('hm', 'rwd', 'Rewards Catalogue', 'gift', '#dff5e6', 'wf_hmrwds01')],
          col2: [tile('hm', 'wal', 'Wallet & History', 'wallet2', '#f3e6fb', 'wf_hmwalt01')],
        },
      }),
      bottomNav('hm', 'hm'),
    ],
    workflows: [
      loadFlow('wf_hmload01', 'Load home', 'hm', ['bnd_hmhome01'], 'Home not loaded'),
      go('wf_hmnote01', 'Notifications', 'hmnote01', 'notifications'),
      go('wf_hmwalt01', 'Payment dashboard', 'hmwalt01', 'wallet'),
      go('wf_hmprod01', 'Purchased products', 'hmprod01', 'purchases'),
      go('wf_hmscan01', 'Scan coupon', 'hmscan01', 'scan'),
      go('wf_hmrwds01', 'Rewards', 'hmrwds01', 'rewards'),
      // Call / WhatsApp the engineer: the phone opens the dialer or WhatsApp with the engineer's number.
      { id: 'wf_hmcall01', name: 'Call engineer', start: 'act_hmcall01', nodes: [{ id: 'act_hmcall01', action: 'OpenLink', args: { kind: 'call', target: { type: 'component', id: 'cmp_hmengm01', property: 'value' } } }] },
      {
        id: 'wf_hmwapp01',
        name: 'WhatsApp engineer',
        start: 'act_hmwapp01',
        nodes: [{ id: 'act_hmwapp01', action: 'OpenLink', args: { kind: 'whatsapp', target: { type: 'component', id: 'cmp_hmengm01', property: 'value' }, message: { type: 'formula', expr: "'Hello, this is ' + memberNameText.text + ' (BuildMate Rewards).'" }, countryCode: '91' } }],
      },
      ...navWorkflows('hm', 'hm'),
    ],
  };
}

function scanDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, card, text, bottomNav, navWorkflows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Scan coupon', routeName: 'scan', isInitial: false, parameters: [], events: { onLoad: null, onFocus: null } },
    variables: [],
    dataSources: [
      ds('bnd_scscan01', SP.scan, [{ param: 'CouponCode', from: comp('cmp_sccode01') }], [out('cmp_scprod01', 'ProductName', 'text'), out('cmp_scpnts01', 'PointsText', 'text'), out('cmp_sccash01', 'CashText', 'text')]),
    ],
    components: [
      node('cmp_scscnr01', 'BarcodeScan', 'couponScanner', { label: 'Scan the QR code on the bag', scanType: 'qr' }, { events: { onScan: 'wf_scscan01' } }),
      card('cmp_sctype01', 'typeCodeCard', [
        node('cmp_sccode01', 'TextBox', 'couponCodeBox', { label: 'Or type the coupon code', placeholder: 'e.g. BMA900001', inputType: 'text', maxLength: 40, icon: 'upc-scan', iconPosition: 'left' }),
        node('cmp_scsubm01', 'Button', 'submitCodeButton', { text: 'Submit code', variant: 'primary', fullWidth: true, icon: 'check-circle' }, { events: { onPress: 'wf_scsubm01' } }),
      ]),
      // Shown after a credited coupon.
      { ...card('cmp_screst01', 'resultCard', [
        node('cmp_scokic01', 'Icon', 'creditedIcon', { name: 'check-circle-fill', size: 40, label: 'Credited' }, { style: { color: '#2e7d32', alignSelf: 'center' } }),
        text('cmp_scprod01', 'productText', '', 'heading3', { textAlign: 'center', color: INK }),
        node('cmp_scamrw01', 'Columns', 'earnedRow', { count: 2, gap: 'md', phone: 'keep' }, {
          slots: {
            col1: [text('cmp_scpnts01', 'pointsEarned', '', 'heading2', { textAlign: 'center', color: NAVY })],
            col2: [text('cmp_sccash01', 'cashEarned', '', 'heading2', { textAlign: 'center', color: '#2e7d32' })],
          },
        }),
        node('cmp_scagan01', 'Button', 'scanAgainButton', { text: 'Scan another coupon', variant: 'secondary', fullWidth: true, icon: 'qr-code-scan' }, { events: { onPress: 'wf_scagan01' }, style: { marginTop: 8 } }),
      ], { borderWidth: 1, borderColor: '#bfe3c4' }), common: hidden },
      text('cmp_schint01', 'demoHint', 'Demo coupons: BMA900001 to BMA900050 (also BMB, BMC, BMD). BMA990001 is expired, BMB990001 is blocked.', 'caption', { textAlign: 'center', marginTop: 10 }),
      bottomNav('sc', 'sc'),
    ],
    workflows: [
      {
        // A scan fills the code box, then submits it.
        id: 'wf_scscan01',
        name: 'Coupon scanned',
        start: 'act_scset001',
        nodes: [
          { id: 'act_scset001', action: 'SetProperty', args: { component: 'cmp_sccode01', property: 'value', value: { type: 'eventArg', path: 'value' } }, next: 'act_schide01' },
          { id: 'act_schide01', action: 'SetProperty', args: { component: 'cmp_screst01', property: 'visible', value: false }, next: 'act_sccall01' },
          callAndCheck('act_sccall01', 'bnd_scscan01', { failTitle: 'Coupon not credited' }, 'act_scshow01'),
          { id: 'act_scshow01', action: 'SetProperty', args: { component: 'cmp_screst01', property: 'visible', value: true }, next: 'act_scclr001' },
          { id: 'act_scclr001', action: 'SetProperty', args: { component: 'cmp_sccode01', property: 'value', value: '' } },
        ],
      },
      {
        id: 'wf_scsubm01',
        name: 'Submit typed code',
        start: 'act_schide02',
        nodes: [
          { id: 'act_schide02', action: 'SetProperty', args: { component: 'cmp_screst01', property: 'visible', value: false }, next: 'act_sccall02' },
          callAndCheck('act_sccall02', 'bnd_scscan01', { failTitle: 'Coupon not credited' }, 'act_scshow02'),
          { id: 'act_scshow02', action: 'SetProperty', args: { component: 'cmp_screst01', property: 'visible', value: true }, next: 'act_scclr002' },
          { id: 'act_scclr002', action: 'SetProperty', args: { component: 'cmp_sccode01', property: 'value', value: '' } },
        ],
      },
      { id: 'wf_scagan01', name: 'Scan again', start: 'act_schide03', nodes: [{ id: 'act_schide03', action: 'SetProperty', args: { component: 'cmp_screst01', property: 'visible', value: false } }] },
      ...navWorkflows('sc', 'sc'),
    ],
  };
}

function walletDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, card, text } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Payment Dashboard', routeName: 'wallet', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_wlload01' } },
    variables: [],
    dataSources: [
      ds(
        'bnd_wlwalt01',
        SP.wallet,
        [],
        [
          out('cmp_wlpaid01', 'PaidText', 'text'),
          out('cmp_wlredy01', 'ReadyText', 'text'),
          out('cmp_wlproc01', 'ProcessingText', 'text'),
          out('cmp_wlclam01', 'CanClaim', 'visible'),
          out('cmp_wlpann01', 'PanNoteText', 'text'),
          out('cmp_wlpanb01', 'ShowPanNote', 'visible'),
          out('cmp_wlaadh01', 'ShowAadhaarLink', 'visible'),
          out('cmp_wllimt01', 'LimitText', 'text'),
        ],
        'event',
      ),
      ds('bnd_wlclam01', SP.claim, []),
    ],
    components: [
      card('cmp_wlcard01', 'paymentCard', [
        text('cmp_wlpdtl01', 'paidTitle', 'Payment Completed', 'heading3', { textAlign: 'center', color: INK }),
        text('cmp_wlpaid01', 'paidText', '₹ 0', 'heading1', { textAlign: 'center', color: INK }),
        node('cmp_wlhist01', 'Button', 'viewHistoryButton', { text: 'View history', variant: 'secondary', icon: 'clock-history' }, { events: { onPress: 'wf_wlhist01' }, style: { alignSelf: 'center', marginTop: 4 } }),
        node('cmp_wlcols01', 'Columns', 'balanceRow', { count: 2, gap: 'md', phone: 'keep' }, {
          style: { marginTop: 12 },
          slots: {
            col1: [
              card('cmp_wlrcrd01', 'readyCard', [
                node('cmp_wlrico01', 'Icon', 'readyIcon', { name: 'check-circle-fill', size: 28, label: 'Ready to claim' }, { style: { color: '#43a047', alignSelf: 'center' } }),
                text('cmp_wlredy01', 'readyText', '₹ 0', 'heading2', { textAlign: 'center', color: INK }),
                text('cmp_wlrlbl01', 'readyLabel', 'Scanned (Ready to claim)', 'caption', { textAlign: 'center' }),
                node('cmp_wlclam01', 'Button', 'claimButton', { text: 'Claim', variant: 'primary', fullWidth: true }, { common: hidden, events: { onPress: 'wf_wlclam01' }, style: { marginTop: 6 } }),
              ], { marginTop: 0 }),
            ],
            col2: [
              card('cmp_wlpcrd01', 'processingCard', [
                node('cmp_wlpico01', 'Icon', 'processingIcon', { name: 'arrow-repeat', size: 28, label: 'Refresh' }, { events: { onPress: 'wf_wlload01' }, style: { color: '#1e88e5', alignSelf: 'center' } }),
                text('cmp_wlproc01', 'processingText', '₹ 0', 'heading2', { textAlign: 'center', color: INK }),
                text('cmp_wlplbl01', 'processingLabel', 'Processing (Tap to refresh)', 'caption', { textAlign: 'center' }, { events: { onPress: 'wf_wlload01' } }),
              ], { marginTop: 0 }),
            ],
          },
        }),
        node('cmp_wlpanb01', 'Container', 'panNote', { direction: 'vertical', border: false }, {
          common: hidden,
          style: { marginTop: 12 },
          children: [
            text('cmp_wlpann01', 'panNoteText', '', 'body', { color: INK }),
            text('cmp_wlpanl01', 'panLink', 'Click here to update PAN details.', 'body', { fontWeight: '700', color: INK }, { events: { onPress: 'wf_wlprof01' } }),
          ],
        }),
        text('cmp_wlaadh01', 'aadhaarLink', 'Click here to update Aadhaar details', 'body', { fontWeight: '700', color: INK, textAlign: 'center', marginTop: 12 }, { props: { icon: 'person-badge', iconPosition: 'left' }, events: { onPress: 'wf_wlprof01' }, common: hidden }),
        text('cmp_wllimt01', 'limitText', '', 'caption', { textAlign: 'center', marginTop: 8 }),
      ], { backgroundColor: TEAL, borderRadius: 24 }),
      card('cmp_wlscan01', 'scanCard', [
        node('cmp_wlscic01', 'Icon', 'scanIcon', { name: 'qr-code-scan', size: 40, label: 'Scan your coupon' }, { events: { onPress: 'wf_wlscan01' }, style: { color: NAVY, alignSelf: 'center' } }),
        text('cmp_wlsctx01', 'scanText', 'Scan your coupon', 'heading3', { textAlign: 'center', color: INK }, { events: { onPress: 'wf_wlscan01' } }),
      ], { backgroundColor: '#f1f4fa', marginTop: 12 }),
    ],
    workflows: [
      loadFlow('wf_wlload01', 'Load wallet', 'wl', ['bnd_wlwalt01'], 'Wallet not loaded'),
      {
        id: 'wf_wlclam01',
        name: 'Claim ready cash',
        start: 'act_wlcnf001',
        nodes: [
          { id: 'act_wlcnf001', action: 'Confirm', args: { title: 'Claim', message: 'Send the ready amount to your bank account? It is paid in 2-3 working days.', okText: 'Claim', cancelText: 'Cancel' }, next: 'act_wlcall01' },
          callAndCheck('act_wlcall01', 'bnd_wlclam01', { failTitle: 'Not claimed', onSuccess: 'alert' }, 'act_wlref001'),
          { id: 'act_wlref001', action: 'Refresh', args: { dataSourceId: 'bnd_wlwalt01' } },
        ],
      },
      go('wf_wlhist01', 'History', 'wlhist01', 'history'),
      go('wf_wlprof01', 'Update KYC', 'wlprof01', 'profile'),
      go('wf_wlscan01', 'Scan coupon', 'wlscan01', 'scan'),
    ],
  };
}

function historyDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, rows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Wallet history', routeName: 'history', isInitial: false, parameters: [], events: { onLoad: 'wf_hiload01', onFocus: null } },
    variables: [],
    dataSources: [ds('bnd_hilist01', SP.history, [], [rows('cmp_hilist01')], 'event')],
    components: [
      node('cmp_hilist01', 'CardList', 'historyList', { title: '', titleField: 'Title', subtitleField: 'SubTitle', statusField: 'StatusText', rightField: 'AmountText', keyField: 'EntryKey', layout: 'list', showChevron: false, emptyText: 'No scans or claims yet.' }),
    ],
    workflows: [loadFlow('wf_hiload01', 'Load history', 'hi', ['bnd_hilist01'], 'History not loaded')],
  };
}

function purchasesDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, rows, text } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Purchased products', routeName: 'purchases', isInitial: false, parameters: [], events: { onLoad: 'wf_puload01', onFocus: null } },
    variables: [],
    dataSources: [ds('bnd_pulist01', SP.purchases, [], [rows('cmp_pulist01')], 'event')],
    components: [
      text('cmp_puhint01', 'hintText', 'Bags you bought, from the coupons you scanned.', 'caption'),
      node('cmp_pulist01', 'CardList', 'productList', { title: '', titleField: 'ProductName', subtitleField: 'LastText', descriptionField: 'EarnedText', rightField: 'BagsText', keyField: 'ProductID', layout: 'card', showChevron: false, emptyText: 'Scan the coupon in each bag to see your purchases here.' }),
    ],
    workflows: [loadFlow('wf_puload01', 'Load purchases', 'pu', ['bnd_pulist01'], 'Purchases not loaded')],
  };
}

function rewardsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, rows, card, text, bottomNav, navWorkflows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Rewards', routeName: 'rewards', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_rwload01' } },
    variables: [],
    dataSources: [
      ds('bnd_rwsumm01', SP.cartSummary, [], [out('cmp_rwavl001', 'AvailableText', 'text'), out('cmp_rwcart01', 'TotalText', 'text')], 'event'),
      ds('bnd_rwlist01', SP.rewards, [], [rows('cmp_rwlist01')], 'event'),
      ds('bnd_rwadd001', SP.cartAdd, [{ param: 'RewardID', from: eventRow('RewardID') }]),
    ],
    components: [
      card('cmp_rwhead01', 'pointsHeader', [
        text('cmp_rwavl001', 'availableText', '', 'heading3', { color: INK }, { props: { icon: 'coin', iconPosition: 'left' } }),
        node('cmp_rwcrow01', 'Container', 'cartRow', { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' }, {
          style: { marginTop: 6 },
          children: [
            text('cmp_rwcart01', 'cartTotalText', '', 'caption', {}, { props: { icon: 'cart3', iconPosition: 'left' } }),
            node('cmp_rwgoct01', 'Button', 'goToCartButton', { text: 'Go to cart', variant: 'primary', icon: 'cart3' }, { events: { onPress: 'wf_rwcart01' } }),
          ],
        }),
      ], { backgroundColor: '#dfe7fb' }),
      text('cmp_rwhint01', 'hintText', 'Tap a reward to add it to your cart.', 'caption', { marginTop: 6 }),
      node('cmp_rwlist01', 'CardList', 'rewardList', { title: '', titleField: 'RewardName', subtitleField: 'Description', descriptionField: 'PointsText', statusField: 'StockText', keyField: 'RewardID', layout: 'card', showChevron: false, emptyText: 'No rewards right now.' }, { events: { onItemPress: 'wf_rwadd001' } }),
      bottomNav('rw', 'rw'),
    ],
    workflows: [
      loadFlow('wf_rwload01', 'Load rewards', 'rw', ['bnd_rwsumm01', 'bnd_rwlist01'], 'Rewards not loaded'),
      {
        id: 'wf_rwadd001',
        name: 'Add to cart',
        start: 'act_rwcall01',
        nodes: [callAndCheck('act_rwcall01', 'bnd_rwadd001', { failTitle: 'Not added' }, 'act_rwref001'), { id: 'act_rwref001', action: 'Refresh', args: { dataSourceId: 'bnd_rwsumm01' } }],
      },
      go('wf_rwcart01', 'Cart', 'rwcart01', 'cart'),
      ...navWorkflows('rw', 'rw'),
    ],
  };
}

function cartDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, rows, card, text } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'My cart', routeName: 'cart', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_ctload01' } },
    variables: [],
    dataSources: [
      ds('bnd_ctsumm01', SP.cartSummary, [], [out('cmp_cttotl01', 'TotalText', 'text'), out('cmp_ctavl001', 'AvailableText', 'text'), out('cmp_ctnote01', 'NoteText', 'text'), out('cmp_ctordr01', 'CanOrder', 'visible')], 'event'),
      ds('bnd_ctlist01', SP.cartList, [], [rows('cmp_ctlist01')], 'event'),
      ds('bnd_ctords01', SP.orders, [], [rows('cmp_ctords01')], 'event'),
      ds('bnd_ctrmv001', SP.cartRemove, [{ param: 'RewardID', from: eventRow('RewardID') }]),
      ds('bnd_ctplce01', SP.orderPlace, []),
    ],
    components: [
      card('cmp_ctsumc01', 'cartSummaryCard', [
        text('cmp_ctttl001', 'totalLabel', 'Cart total', 'caption'),
        text('cmp_cttotl01', 'totalText', '', 'heading2', { color: INK }),
        text('cmp_ctavl001', 'availableText', '', 'caption', {}, { props: { icon: 'coin', iconPosition: 'left' } }),
        text('cmp_ctnote01', 'noteText', '', 'caption', { color: '#b26a00' }),
      ], { backgroundColor: '#dfe7fb' }),
      text('cmp_cthint01', 'hintText', 'Tap an item to remove it.', 'caption', { marginTop: 6 }),
      node('cmp_ctlist01', 'CardList', 'cartList', { title: '', titleField: 'RewardName', subtitleField: 'QtyText', rightField: 'PointsText', keyField: 'RewardID', layout: 'list', showChevron: false, emptyText: 'No items in your cart.' }, { events: { onItemPress: 'wf_ctrmv001' } }),
      node('cmp_ctordr01', 'Button', 'placeOrderButton', { text: 'Place order', variant: 'primary', fullWidth: true, icon: 'bag' }, { common: hidden, events: { onPress: 'wf_ctplce01' }, style: { marginTop: 8 } }),
      text('cmp_ctordh01', 'ordersHeading', 'Recent orders', 'heading3', { marginTop: 14, color: INK }),
      node('cmp_ctords01', 'CardList', 'orderList', { title: '', titleField: 'ItemsText', subtitleField: 'OrderCode', descriptionField: 'InfoText', statusField: 'StatusText', keyField: 'OrderID', layout: 'card', showChevron: false, emptyText: 'No orders yet.' }),
    ],
    workflows: [
      loadFlow('wf_ctload01', 'Load cart', 'ct', ['bnd_ctsumm01', 'bnd_ctlist01', 'bnd_ctords01'], 'Cart not loaded'),
      {
        id: 'wf_ctrmv001',
        name: 'Remove item',
        start: 'act_ctcnf001',
        nodes: [
          { id: 'act_ctcnf001', action: 'Confirm', args: { title: 'Remove item', message: 'Remove this reward from your cart?', okText: 'Remove', cancelText: 'Keep' }, next: 'act_ctcall01' },
          callAndCheck('act_ctcall01', 'bnd_ctrmv001', { failTitle: 'Not removed' }, 'act_ctref001'),
          { id: 'act_ctref001', action: 'Refresh', args: { dataSourceId: 'bnd_ctsumm01' }, next: 'act_ctref002' },
          { id: 'act_ctref002', action: 'Refresh', args: { dataSourceId: 'bnd_ctlist01' } },
        ],
      },
      {
        id: 'wf_ctplce01',
        name: 'Place order',
        start: 'act_ctcnf002',
        nodes: [
          { id: 'act_ctcnf002', action: 'Confirm', args: { title: 'Place order', message: 'Order these rewards with your points? Your engineer delivers them.', okText: 'Place order', cancelText: 'Cancel' }, next: 'act_ctcall02' },
          callAndCheck('act_ctcall02', 'bnd_ctplce01', { failTitle: 'Order not placed', onSuccess: 'alert' }, 'act_ctref003'),
          { id: 'act_ctref003', action: 'Refresh', args: { dataSourceId: 'bnd_ctsumm01' }, next: 'act_ctref004' },
          { id: 'act_ctref004', action: 'Refresh', args: { dataSourceId: 'bnd_ctlist01' }, next: 'act_ctref005' },
          { id: 'act_ctref005', action: 'Refresh', args: { dataSourceId: 'bnd_ctords01' } },
        ],
      },
    ],
  };
}

function notificationsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, rows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Notifications', routeName: 'notifications', isInitial: false, parameters: [], events: { onLoad: 'wf_ntload01', onFocus: null } },
    variables: [],
    dataSources: [ds('bnd_ntlist01', SP.notifications, [], [rows('cmp_ntlist01')], 'event'), ds('bnd_ntread01', SP.readAll, [])],
    components: [
      node('cmp_ntread01', 'Button', 'markReadButton', { text: 'Mark all as read', variant: 'secondary', icon: 'check-all' }, { events: { onPress: 'wf_ntread01' }, style: { alignSelf: 'flex-end' } }),
      node('cmp_ntlist01', 'CardList', 'notificationList', { title: '', titleField: 'Title', subtitleField: 'TimeText', descriptionField: 'Body', statusField: 'StatusText', keyField: 'NotificationID', layout: 'card', showChevron: false, emptyText: 'No notifications.' }),
    ],
    workflows: [
      loadFlow('wf_ntload01', 'Load notifications', 'nt', ['bnd_ntlist01'], 'Notifications not loaded'),
      {
        id: 'wf_ntread01',
        name: 'Mark all as read',
        start: 'act_ntcall01',
        nodes: [callAndCheck('act_ntcall01', 'bnd_ntread01', { failTitle: 'Not updated' }, 'act_ntref001'), { id: 'act_ntref001', action: 'Refresh', args: { dataSourceId: 'bnd_ntlist01' } }],
      },
    ],
  };
}

function profileDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, card, text, bottomNav, navWorkflows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Profile', routeName: 'profile', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_pfload01' } },
    variables: [],
    dataSources: [
      ds(
        'bnd_pfprof01',
        SP.profile,
        [],
        [
          out('cmp_pfname01', 'MemberName', 'text'),
          out('cmp_pfmobl01', 'MobileText', 'text'),
          out('cmp_pftype01', 'MemberTypeText', 'text'),
          out('cmp_pfpan001', 'PanText'),
          out('cmp_pfpans01', 'PanStatusText'),
          out('cmp_pfadh001', 'AadhaarText'),
          out('cmp_pfadhs01', 'AadhaarStatusText'),
          out('cmp_pfpanf01', 'ShowPanForm', 'visible'),
          out('cmp_pfadhf01', 'ShowAadhaarForm', 'visible'),
          out('cmp_pfeng001', 'EngineerText', 'text'),
        ],
        'event',
      ),
      ds('bnd_pfpan001', SP.pan, [{ param: 'PanNumber', from: comp('cmp_pfpanx01') }]),
      ds('bnd_pfadh001', SP.aadhaar, [{ param: 'AadhaarNumber', from: comp('cmp_pfadhx01') }]),
    ],
    components: [
      card('cmp_pfcard01', 'memberCard', [
        node('cmp_pfavtr01', 'Icon', 'avatarIcon', { name: 'person-circle', size: 52, label: 'Member' }, { style: { color: NAVY, alignSelf: 'center' } }),
        text('cmp_pfname01', 'memberName', '', 'heading2', { textAlign: 'center', color: INK }),
        text('cmp_pfmobl01', 'mobileText', '', 'body', { textAlign: 'center' }),
        text('cmp_pftype01', 'memberTypeText', '', 'caption', { textAlign: 'center' }),
      ]),
      card('cmp_pfkyc001', 'kycCard', [
        text('cmp_pfkyct01', 'kycTitle', 'KYC details', 'heading3', { color: INK }),
        node('cmp_pfpnrw01', 'Container', 'panRow', { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' }, {
          children: [
            node('cmp_pfpan001', 'DisplayField', 'panField', { label: 'PAN', value: '', format: 'text' }),
            node('cmp_pfpans01', 'StatusBadge', 'panStatus', { value: '', tone: 'auto', size: 'sm' }),
          ],
        }),
        node('cmp_pfadrw01', 'Container', 'aadhaarRow', { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' }, {
          children: [
            node('cmp_pfadh001', 'DisplayField', 'aadhaarField', { label: 'Aadhaar', value: '', format: 'text' }),
            node('cmp_pfadhs01', 'StatusBadge', 'aadhaarStatus', { value: '', tone: 'auto', size: 'sm' }),
          ],
        }),
        node('cmp_pfpanf01', 'Container', 'panForm', { direction: 'vertical', border: false }, {
          common: hidden,
          style: { marginTop: 8 },
          children: [
            node('cmp_pfpanx01', 'TextBox', 'panBox', { label: 'PAN number', placeholder: 'ABCDE1234F', inputType: 'text', maxLength: 10, minLength: 10, required: true, icon: 'credit-card', iconPosition: 'left' }),
            node('cmp_pfpanb01', 'Button', 'savePanButton', { text: 'Submit PAN', variant: 'primary', fullWidth: true }, { events: { onPress: 'wf_pfpan001' } }),
          ],
        }),
        node('cmp_pfadhf01', 'Container', 'aadhaarForm', { direction: 'vertical', border: false }, {
          common: hidden,
          style: { marginTop: 8 },
          children: [
            node('cmp_pfadhx01', 'TextBox', 'aadhaarBox', { label: 'Aadhaar number', placeholder: '12-digit Aadhaar number', inputType: 'number', maxLength: 12, minLength: 12, required: true, icon: 'person-badge', iconPosition: 'left', helpText: 'Only the last 4 digits are kept.' }),
            node('cmp_pfadhb01', 'Button', 'saveAadhaarButton', { text: 'Save Aadhaar', variant: 'primary', fullWidth: true }, { events: { onPress: 'wf_pfadh001' } }),
          ],
        }),
      ]),
      card('cmp_pfengc01', 'engineerCard', [text('cmp_pfengt01', 'engineerTitle', 'Your engineer', 'caption'), text('cmp_pfeng001', 'engineerText', '', 'body', { fontWeight: '700', color: INK }, { props: { icon: 'person-badge', iconPosition: 'left' } })]),
      node('cmp_pfout001', 'Button', 'signOutButton', { text: 'Sign out', variant: 'danger', fullWidth: true, icon: 'box-arrow-right' }, { events: { onPress: 'wf_pfout001' }, style: { marginTop: 10 } }),
      bottomNav('pf', 'pf'),
    ],
    workflows: [
      loadFlow('wf_pfload01', 'Load profile', 'pf', ['bnd_pfprof01'], 'Profile not loaded'),
      {
        id: 'wf_pfpan001',
        name: 'Submit PAN',
        start: 'act_pfcall01',
        nodes: [callAndCheck('act_pfcall01', 'bnd_pfpan001', { failTitle: 'PAN not saved' }, 'act_pfref001'), { id: 'act_pfref001', action: 'Refresh', args: { dataSourceId: 'bnd_pfprof01' } }],
      },
      {
        id: 'wf_pfadh001',
        name: 'Save Aadhaar',
        start: 'act_pfcall02',
        nodes: [
          callAndCheck('act_pfcall02', 'bnd_pfadh001', { failTitle: 'Aadhaar not saved' }, 'act_pfclr001'),
          // The full number is not kept on the screen either.
          { id: 'act_pfclr001', action: 'SetProperty', args: { component: 'cmp_pfadhx01', property: 'value', value: '' }, next: 'act_pfref002' },
          { id: 'act_pfref002', action: 'Refresh', args: { dataSourceId: 'bnd_pfprof01' } },
        ],
      },
      {
        id: 'wf_pfout001',
        name: 'Sign out',
        start: 'act_pfout001',
        nodes: [
          { id: 'act_pfout001', action: 'Confirm', args: { title: 'Sign out', message: 'Sign out of BuildMate Rewards?', okText: 'Sign out', cancelText: 'Cancel' }, next: 'act_pfout002' },
          { id: 'act_pfout002', action: 'ClearSession', args: {}, next: 'act_pfout003' },
          nav('act_pfout003', 'login', {}, 'reset'),
        ],
      },
      ...navWorkflows('pf', 'pf'),
    ],
  };
}

const SCREEN_BUILDERS = [
  { key: 'login', name: 'Sign In', description: 'Mobile number (and name for new members).', build: loginDesign },
  { key: 'home', name: 'Home', description: 'Points this year, cash ready to claim, quick actions, engineer contact, bottom menu.', build: homeDesign },
  { key: 'scan', name: 'Scan Coupon', description: 'QR scanner or typed code; credits points and cash once per coupon.', build: scanDesign },
  { key: 'wallet', name: 'Payment Dashboard', description: 'Paid this year, ready to claim (Claim), processing; PAN and Aadhaar notes.', build: walletDesign },
  { key: 'history', name: 'Wallet History', description: 'Scans by day and claims.', build: historyDesign },
  { key: 'purchases', name: 'Purchased Products', description: 'Bags bought per product, points and cash earned.', build: purchasesDesign },
  { key: 'rewards', name: 'Rewards', description: 'Reward catalogue; tap to add to the cart.', build: rewardsDesign },
  { key: 'cart', name: 'Cart', description: 'Cart total, remove items, place the order with points, recent orders.', build: cartDesign },
  { key: 'notifications', name: 'Notifications', description: 'Credits, claims, orders and KYC messages; mark all as read.', build: notificationsDesign },
  { key: 'profile', name: 'Profile', description: 'Member details, PAN and Aadhaar (KYC), engineer, sign out.', build: profileDesign },
];

module.exports = { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, APP_SIGN_IN, DEVICE_PERMISSIONS, PERMISSION_REASONS, PROCEDURES, SP };
