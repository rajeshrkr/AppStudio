'use strict';

/**
 * BuildMate Rewards sample (coupon scan, points, cash wallet, rewards): the rules on the mock (same rules as
 * sql/BuildMateRewards.sql), the designs, the App Theme, and generation of the whole app with the QR scanner.
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');
const { validateDesign, validateProjectDesigns, generateProject, normalizeAppTheme, appThemeErrors } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');
const D = require('../../test-projects/buildmate-rewards/buildMateDesigns');
const mock = require('../../test-projects/buildmate-rewards/mock/buildMateMock');

const ME = '9876543210';
const run = (sp, inputs = {}) => mock.execute(`MobileCodeSample_BM_${sp}_sp`, { UserID: ME, ...inputs }).resultSets[0].rows;
const one = (sp, inputs) => run(sp, inputs)[0];
const T0 = new Date('2026-11-27T19:30:00');

describe('Rules (mock = SQL rules)', () => {
  let t;
  beforeEach(() => {
    t = T0;
    mock.setClock(() => t);
    mock.reset();
  });
  afterAll(() => mock.setClock());

  test('sign in: valid mobile; a new member needs a name', () => {
    expect(one('Member_SignIn', { Mobile: '12345', UserID: null })).toMatchObject({ MsgCode: 1, MsgDesc: 'Enter a valid 10-digit mobile number.' });
    expect(one('Member_SignIn', { Mobile: ME, UserID: null })).toMatchObject({ MsgCode: 0, UserID: ME, MemberName: 'Parthipan' });
    expect(one('Member_SignIn', { Mobile: '9123456780', UserID: null })).toMatchObject({ MsgCode: 1, MsgDesc: 'New member: enter your name to register.' });
    expect(one('Member_SignIn', { Mobile: '9123456780', MemberName: 'Murugan', UserID: null })).toMatchObject({ MsgCode: 0, MsgDesc: 'Welcome, Murugan!' });
  });

  test('home and wallet of the demo member: points this year, ready cash, paid, yearly limit reached', () => {
    expect(one('Home_Get')).toMatchObject({
      MemberName: 'Parthipan',
      FinYearText: 'Financial Period Apr 2026 - Mar 2027',
      PointsText: '18,600',
      AvailableText: 'Available to redeem: 15,600 points',
      ReadyText: '₹ 28,010',
      UnreadText: '2',
      ShowUnread: true,
    });
    expect(one('Wallet_Get')).toMatchObject({ PaidText: '₹ 19,990', ReadyText: '₹ 28,010', ProcessingText: '₹ 0', CanClaim: true, ShowPanNote: true, ShowAadhaarLink: true });
  });

  test('a coupon is credited once; QR links, case and spaces do not matter; expired, blocked, unknown', () => {
    expect(one('Coupon_Scan', { CouponCode: ' bmc 900001 ' })).toMatchObject({ MsgCode: 0, ProductName: 'BuildMate Super Plaster 40 kg', PointsText: '+8 points', CashText: '+ ₹20' });
    expect(one('Coupon_Scan', { CouponCode: 'https://bm.example.com/c/BMC900001' }).MsgDesc).toBe('You already scanned this coupon on 27 Nov 2026.');
    expect(one('Coupon_Scan', { CouponCode: 'BMC900001', UserID: (one('Member_SignIn', { Mobile: '9123456780', MemberName: 'Murugan', UserID: null }), '9123456780') }).MsgDesc).toBe('This coupon was already used by another member.');
    expect(one('Coupon_Scan', { CouponCode: 'BMA990001' }).MsgDesc).toBe('This coupon expired on 26 Nov 2026.');
    expect(one('Coupon_Scan', { CouponCode: 'BMB990001' }).MsgDesc).toBe('This coupon cannot be used. Contact your engineer.');
    expect(one('Coupon_Scan', { CouponCode: 'ZZ1' }).MsgDesc).toBe('Coupon ZZ1 was not found. Check the code and try again.');
    expect(one('Home_Get')).toMatchObject({ PointsText: '18,608', ReadyText: '₹ 28,030' });
  });

  test('daily scan limit', () => {
    const today = mock.state().coupons.filter((c) => c.ScannedBy === 1 && c.ScannedOn >= new Date('2026-11-27T00:00:00')).length;
    for (let n = 1; n <= 100 - today; n++) expect(one('Coupon_Scan', { CouponCode: `BM${'ABCD'[n % 4]}${900000 + Math.ceil(n / 4)}` }).MsgCode).toBe(0);
    expect(one('Coupon_Scan', { CouponCode: 'BMD900050' }).MsgDesc).toBe('You can scan up to 100 coupons a day. Try again tomorrow.');
  });

  test('claim: Aadhaar first; yearly limit without PAN; PAN verified claims everything', () => {
    expect(one('Claim_Request').MsgDesc).toBe('Update your Aadhaar details to claim.');
    expect(one('Aadhaar_Update', { AadhaarNumber: '1234 5678 9012' }).MsgDesc).toBe('Enter your 12-digit Aadhaar number.');
    expect(one('Aadhaar_Update', { AadhaarNumber: '2345-6789-0123' })).toMatchObject({ MsgCode: 0 });
    expect(one('Claim_Request').MsgDesc).toBe('You have reached the yearly limit of ₹20,000. Update your PAN details to claim more.');
    expect(one('Pan_Update', { PanNumber: 'ABC1234' }).MsgDesc).toBe('Enter a valid PAN, e.g. ABCDE1234F.');
    expect(one('Pan_Update', { PanNumber: 'abcde1234f' })).toMatchObject({ MsgCode: 0 });
    expect(one('Claim_Request').MsgDesc).toBe('You have reached the yearly limit of ₹20,000. Your PAN is being verified; claim again once it is verified.');
    expect(one('Profile_Get')).toMatchObject({ PanText: 'ABXXXXX34F', PanStatusText: 'Being verified', AadhaarText: 'XXXX XXXX 0123', ShowPanForm: false, ShowAadhaarForm: false });
    mock.backOffice.verifyKyc(ME, { pan: true });
    expect(one('Claim_Request')).toMatchObject({ MsgCode: 0, MsgDesc: '₹28,010 sent for payment.' });
    expect(one('Wallet_Get')).toMatchObject({ ReadyText: '₹ 0', ProcessingText: '₹ 28,010', CanClaim: false, ShowPanNote: false, LimitText: 'PAN verified: no yearly limit.' });
    mock.backOffice.settleClaim(3, true, 'UTR1');
    expect(one('Wallet_Get').PaidText).toBe('₹ 48,000');
    expect(run('Wallet_History')[0]).toMatchObject({ Title: 'Claim to bank account', AmountText: '- ₹28,010', StatusText: 'Paid' });
  });

  test('without PAN a claim is cut to what is left of the limit', () => {
    const other = '9123456780';
    one('Member_SignIn', { Mobile: other, MemberName: 'Murugan', UserID: null });
    one('Aadhaar_Update', { AadhaarNumber: '234567890123', UserID: other });
    // Earlier this year: Rs 19,000 earned and paid out (limit left: Rs 1,000).
    mock.state().coupons.push({ CouponID: 9001, CouponCode: 'TEST000001', ProductID: 4, Points: 0, CashValue: 19000, ExpiresOn: T0, IsBlocked: false, ScannedBy: 2, ScannedOn: T0 });
    mock.state().claims.push({ ClaimID: 99, MemberID: 2, Amount: 19000, Status: 'Paid', RequestedOn: T0, SettledOn: T0 });
    for (let n = 1; n <= 75; n++) one('Coupon_Scan', { CouponCode: `BMD${900000 + Math.min(n, 50)}`.replace(/BMD(\d+)/, n <= 50 ? 'BMD$1' : `BMC${900000 + n - 50}`), UserID: other });
    // Now ready: 50 x Rs 40 + 25 x Rs 20 = Rs 2,500.
    expect(one('Wallet_Get', { UserID: other })).toMatchObject({ ReadyText: '₹ 2,500', ShowPanNote: false });
    expect(one('Claim_Request', { UserID: other })).toMatchObject({ MsgCode: 0, MsgDesc: '₹1,000 sent for payment. The rest (₹1,500) needs a verified PAN.' });
    expect(one('Wallet_Get', { UserID: other })).toMatchObject({ ReadyText: '₹ 1,500', ProcessingText: '₹ 1,000', ShowPanNote: true });
  });

  test('rewards: cart, points and stock checks, order, recent orders', () => {
    expect(run('Reward_List').map((r) => r.RewardName)[0]).toBe('Measuring tape 5 m');
    expect(one('Cart_Add', { RewardID: 6 }).MsgCode).toBe(0);
    expect(one('Cart_Add', { RewardID: 1 }).MsgCode).toBe(0);
    expect(one('Cart_Summary')).toMatchObject({ TotalText: '16,200 points', CanOrder: false, NoteText: 'You need 600 more points. Remove an item or scan more coupons.' });
    expect(one('Order_Place').MsgDesc).toBe('You need 600 more points for this order.');
    expect(one('Cart_Remove', { RewardID: 6 }).MsgCode).toBe(0);
    for (let i = 0; i < 4; i++) one('Cart_Add', { RewardID: 1 });
    expect(one('Cart_Add', { RewardID: 1 }).MsgDesc).toBe('You can order up to 5 of one reward.');
    expect(run('Cart_List')).toEqual([{ RewardID: 1, RewardName: 'Measuring tape 5 m', QtyText: 'Qty 5 × 1,200', PointsText: '6,000 pts' }]);
    expect(one('Order_Place')).toMatchObject({ MsgCode: 0, OrderCode: 'RD000002' });
    expect(one('Home_Get').AvailableText).toBe('Available to redeem: 9,600 points');
    expect(run('Order_List')[0]).toMatchObject({ OrderCode: 'RD000002', ItemsText: '5 × Measuring tape 5 m', StatusText: 'Placed' });
    expect(run('Cart_List')).toEqual([]);
  });

  test('notifications: new ones first, mark all read', () => {
    one('Coupon_Scan', { CouponCode: 'BMA900001' });
    expect(run('Notification_List')[0]).toMatchObject({ Title: 'Coupon credited', StatusText: 'New' });
    expect(one('Notification_ReadAll').MsgDesc).toBe('All notifications marked as read.');
    expect(one('Home_Get')).toMatchObject({ UnreadText: '0', ShowUnread: false });
    expect(one('Notification_ReadAll').MsgDesc).toBe('No new notifications.');
  });
});

describe('Open link step: validation', () => {
  const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
  const withStep = (args) => {
    const d = D.SCREEN_BUILDERS[1].build({ connectionId: 2, masters });
    d.workflows.find((w) => w.id === 'wf_hmcall01').nodes[0].args = args;
    return validateDesign(d).errors.map((e) => e.message);
  };
  test('kind, target, web address and country code are checked', () => {
    expect(withStep({ kind: 'call', target: '9840012345' })).toEqual([]);
    expect(withStep({ kind: 'fax', target: '1' })[0]).toMatch(/kind must be one of call, whatsapp, sms, email, web, map/);
    expect(withStep({ kind: 'call', target: '' })).toEqual(['Enter the phone number.']);
    expect(withStep({ kind: 'web', target: 'example.com' })).toEqual(['A web address starts with https:// (or http://).']);
    expect(withStep({ kind: 'whatsapp', target: '9840012345', countryCode: '+91' })).toEqual(['Country code: 1 to 4 digits, e.g. 91.']);
    expect(withStep({ kind: 'email', target: { type: 'formula', expr: 'nope(' } }).length).toBe(1);
  });
});

describe('Designs and the generated app', () => {
  const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
  const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
  const build = () => D.SCREEN_BUILDERS.map((b, i) => ({ screenId: i + 1, screenName: b.name, status: 'Active', designVersionNo: 1, design: b.build({ connectionId: 2, masters }) }));

  test('every design, the navigation, the App Theme and the procedure list are valid', () => {
    const screens = build();
    screens.forEach((s) => expect([s.screenName, validateDesign(s.design).errors]).toEqual([s.screenName, []]));
    expect(validateProjectDesigns(screens, { requireInitial: true }).errors).toEqual([]);
    const theme = normalizeAppTheme(D.APP_THEME);
    expect(appThemeErrors(theme)).toEqual([]);
    expect(D.PROCEDURES.slice().sort()).toEqual(mock.PROCEDURES.slice().sort());
    const sql = fs.readFileSync(path.join(__dirname, '../../test-projects/buildmate-rewards/sql/BuildMateRewards.sql'), 'utf8');
    D.PROCEDURES.forEach((p) => expect(sql).toContain(`CREATE OR ALTER PROCEDURE dbo.${p}`));
    // Studio-database script: every allowed procedure, Generic API mode, App sign-in, all screens (regenerate with build-studio-sql.js).
    const studioSql = fs.readFileSync(path.join(__dirname, '../../test-projects/buildmate-rewards/sql/BuildMateRewards_StudioProject.sql'), 'utf8');
    D.PROCEDURES.forEach((p) => expect(studioSql).toContain(`@ProcedureName = N'${p}'`));
    expect(studioSql).toContain("@ExecutionMode = 'GENERIC_API'");
    expect(studioSql).toContain(`N'${D.APP_SIGN_IN.procedure}'`);
    expect((studioSql.match(/EXEC MobileCode_Screen_Createsp/g) || []).length).toBe(D.SCREEN_BUILDERS.length);
    // @UserID / @DeviceID are never sent by a screen: the server fills them from the app session.
    screens.forEach((sc) => sc.design.dataSources.forEach((d) => d.inputs.forEach((i) => expect(['userid', 'deviceid']).not.toContain(i.param.toLowerCase()))));
  });

  test('generates all ten screens; the scanner fills the code and submits it', () => {
    const screens = build();
    const keys = screens.flatMap((s) => s.design.dataSources.map((x) => [x.operationId, x.inputs.map((i) => i.param)]));
    const ops = keys.flatMap(([operationKey, params]) =>
      ['Development', 'Testing'].map((environment) => ({ operationKey, environment, accessType: 'Write', riskLevel: 'Low', allowedRoles: ['Anonymous'], parameters: params.map((name) => ({ name, direction: 'in' })), resultSets: null })),
    );
    let r;
    try {
      r = generateProject({
        project: {
          projectId: 7,
          projectName: 'BuildMate Rewards',
          currentVersion: '1.0.0',
          expoSlug: 'buildmate-rewards',
          androidPackage: 'com.mobilecode.buildmate',
          apiBaseUrlDev: 'https://api.example.com',
          deviceSettings: { permissions: D.DEVICE_PERMISSIONS, reasons: D.PERMISSION_REASONS, appTheme: normalizeAppTheme(D.APP_THEME), appVariables: D.APP_VARIABLES },
        },
        appLogin: { operationKey: `2:dbo.${D.APP_SIGN_IN.procedure}`, sessionHours: 12 },
        screens,
        gateway: { operations: ops, projectProcedures: ops.map((o) => o.operationKey), baseUrls: { development: 'https://gateway.example.com', testing: 'https://gateway-test.example.com' } },
        approvedComponents: approved,
      });
    } catch (e) {
      r = { error: e };
    }
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const file = (p) => (r.files.find((f) => f.path === p) || {}).content || '';
    D.SCREEN_BUILDERS.map((b) => b.build({ connectionId: 2, masters }).screen.routeName).forEach((route) => {
      expect(file(`app/${route}.jsx`)).toBeTruthy();
      expect(() => parse(file(`screens/${route}.jsx`), { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
      expect(() => parse(file(`screens/${route}.logic.js`), { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
    });
    const scan = file('screens/scan.jsx');
    expect(scan).toMatch(/<BarcodeScan[\s\S]*?onChange=\{\(value\) => \{\s*set\("couponScanner", 'value', value\);/);
    expect(scan).toMatch(/onScan=\{\(event\) => logic\.onCouponScanned\(/);
    expect(file('screens/home.jsx')).toMatch(/Fixed at the bottom/);
    // Contact engineer: Open link steps (dialer, WhatsApp with a message).
    expect(file('screens/home.logic.js')).toMatch(/step\(1, "OpenLink", \{"kind":"call","target":\{"id":"engineerMobile"/);
    expect(file('screens/home.logic.js')).toMatch(/step\(1, "OpenLink", \{"countryCode":"91","kind":"whatsapp"/);
    expect(JSON.parse(file('package.json')).dependencies['expo-camera']).toBeTruthy();
    expect(JSON.stringify(JSON.parse(file('app.json')).expo.plugins)).toContain('expo-camera');
  });
});
