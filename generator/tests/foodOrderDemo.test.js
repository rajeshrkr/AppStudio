'use strict';

/**
 * QuickBite food order demo (Increment 80): the order flow on the mock (same rules as sql/FoodOrder.sql),
 * the Tracking Map component, the designs and generation of the whole app.
 */
const { validateDesign, validateProjectDesigns, generateProject, normalizeAppTheme, appThemeErrors } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');
const D = require('../../test-projects/food-order/foodOrderDesigns');
const mock = require('../../test-projects/food-order/mock/foodOrderMock');
const { loadTemplateModule } = require('../src/shared/templateModule');

const run = (sp, inputs) => mock.execute(`MobileCodeSample_FD_${sp}_sp`, inputs).resultSets[0].rows;
const ok = (rows) => rows[0].MsgCode === 0;
const T0 = new Date('2026-10-31T13:00:00');

describe('Order flow (mock = SQL rules)', () => {
  let t;
  beforeEach(() => {
    t = T0;
    mock.setClock(() => t);
    mock.reset();
  });
  afterAll(() => mock.setClock());
  const at = (seconds) => (t = new Date(T0.getTime() + seconds * 1000));

  test('OTP sign in: valid number, wrong code, code shown for the demo, new customer', () => {
    expect(run('Otp_Send', { Mobile: '12345' })[0].MsgDesc).toBe('Enter a valid 10-digit mobile number.');
    const sent = run('Otp_Send', { Mobile: '+91 98765-43210' })[0];
    expect(sent).toMatchObject({ MsgCode: 0, Mobile: '9876543210' });
    expect(sent.MsgDesc).toBe(`OTP sent to 98XXXXXX10. Demo OTP: ${sent.DemoOtp}`);
    const wrong = sent.DemoOtp === '0000' ? '1111' : '0000';
    expect(run('Otp_Verify', { Mobile: '9876543210', Otp: wrong })[0].MsgDesc).toBe('Incorrect OTP. 2 attempt(s) left.');
    expect(run('Otp_Verify', { Mobile: '9876543210', Otp: sent.DemoOtp })[0]).toMatchObject({ MsgCode: 0, CustomerID: 1, CustomerName: 'Priya', MsgDesc: 'Welcome, Priya!' });
    // A code works once; a new number becomes a new customer.
    expect(run('Otp_Verify', { Mobile: '9876543210', Otp: sent.DemoOtp })[0].MsgDesc).toBe('Request an OTP first.');
    const other = run('Otp_Send', { Mobile: '9000000001' })[0];
    expect(run('Otp_Verify', { Mobile: '9000000001', Otp: other.DemoOtp })[0]).toMatchObject({ MsgCode: 0, CustomerID: 2, CustomerName: 'Guest' });
    // Expired after 5 minutes.
    const late = run('Otp_Send', { Mobile: '9000000002' })[0];
    at(301);
    expect(run('Otp_Verify', { Mobile: '9000000002', Otp: late.DemoOtp })[0].MsgDesc).toBe('This OTP has expired. Tap Resend OTP.');
  });

  test('restaurants, menu, cart (one restaurant at a time), bill, place order', () => {
    const list = run('Restaurant_List', {});
    expect(list[0]).toMatchObject({ RestaurantName: 'Dosa Corner', OfferText: 'Free delivery' });
    expect(list[list.length - 1]).toMatchObject({ RestaurantName: 'Wok This Way', OfferText: 'Opens at 7 PM' });
    expect(run('Restaurant_List', { Search: 'pizza' }).map((r) => r.RestaurantName)).toEqual(['Pizza Piazza']);
    expect(run('Cart_Add', { CustomerID: 1, ItemID: 24 })[0].MsgDesc).toBe('This restaurant is closed now. Try another one.');
    expect(run('Cart_Add', { CustomerID: 1, ItemID: 15 })[0].MsgDesc).toBe('Pasta Alfredo is sold out.');

    expect(ok(run('Cart_Add', { CustomerID: 1, ItemID: 11 }))).toBe(true);
    // Another restaurant: the cart starts again.
    expect(run('Cart_Add', { CustomerID: 1, ItemID: 1 })[0].MsgDesc).toBe('Added Chicken Dum Biryani (1 in cart). Your earlier cart from another restaurant was cleared.');
    expect(run('Cart_Add', { CustomerID: 1, ItemID: 1 })[0].MsgDesc).toBe('Added Chicken Dum Biryani (2 in cart).');
    expect(ok(run('Cart_Add', { CustomerID: 1, ItemID: 4 }))).toBe(true);
    expect(run('Restaurant_Get', { RestaurantID: 1, CustomerID: 1 })[0]).toMatchObject({ CartText: '3 items  |  ₹687   View cart', ShowCartBar: true });
    expect(run('Menu_List', { RestaurantID: 1, CustomerID: 1 })[0]).toMatchObject({ ItemName: 'Chicken Dum Biryani', ActionText: 'In cart: 2', VegText: 'Non-veg' });
    expect(run('Cart_Remove', { CustomerID: 1, ItemID: 1 })[0].MsgDesc).toBe('Removed one Chicken Dum Biryani (1 left).');

    const bill = run('Cart_Summary', { CustomerID: 1 })[0];
    // 249 + 189 = 438; delivery 30; tax 5% = 22; to pay 490.
    expect(bill).toMatchObject({ ItemTotalText: '₹438', DeliveryFeeText: '₹30', TaxText: '₹22', ToPayText: '₹490', PlaceText: 'Place order  -  ₹490', ShowPlace: true });
    expect(run('Order_Place', { CustomerID: 1, Address: 'short', PaymentMode: 'COD' })[0].MsgDesc).toBe('Enter the full delivery address.');
    expect(run('Order_Place', { CustomerID: 1, Address: 'Flat 4B, Lotus Apartments', PaymentMode: 'CARD' })[0].MsgDesc).toBe('Choose how you will pay.');
    const placed = run('Order_Place', { CustomerID: 1, Address: 'Flat 4B, Lotus Apartments', PaymentMode: 'upi' })[0];
    expect(placed).toMatchObject({ MsgCode: 0, OrderID: 2, OrderNo: 'QB-10002', MsgDesc: 'Order QB-10002 placed. ₹490 paid by UPI (demo).' });
    expect(run('Cart_Summary', { CustomerID: 1 })[0]).toMatchObject({ ItemCount: 0, ShowPlace: false, ShowEmpty: true });
    expect(run('Order_Place', { CustomerID: 1, Address: 'Flat 4B, Lotus Apartments', PaymentMode: 'COD' })[0].MsgDesc).toBe('Your cart is empty.');
  });

  test('tracking: status moves on with time, the rider moves on the map, then rating', () => {
    run('Cart_Add', { CustomerID: 1, ItemID: 6 });
    const { OrderID } = run('Order_Place', { CustomerID: 1, Address: 'Flat 4B, Lotus Apartments', PaymentMode: 'COD' })[0];
    const track = () => run('Order_Track', { OrderID, CustomerID: 1 })[0];
    const seen = [0, 25, 45, 70, 90, 100].map((s) => {
      at(s);
      const x = track();
      return [x.StatusText, x.Progress, x.ShowRider, x.ShowRate];
    });
    expect(seen).toEqual([
      ['Order placed', 0, false, false],
      ['Order accepted', 0, false, false],
      ['Preparing your food', 0, false, false],
      ['On the way', 25, true, false],
      ['On the way', 75, true, false],
      ['Delivered', 100, true, true],
    ]);
    at(70);
    expect(track()).toMatchObject({ EtaText: 'Arriving in 6 min', RouteNo: 2, StartLabel: 'Dosa Corner', RiderLabel: 'Suresh (rider)' });
    expect(run('Order_Steps', { OrderID }).map((s) => s.StepName)).toEqual(['Picked up', 'Preparing', 'Order accepted', 'Order placed']);
    expect(run('Home_Get', { CustomerID: 1 })[0].ActiveOrderText).toBe('Your order from Dosa Corner is on the way. Tap to track.');
    expect(run('Order_Rate', { OrderID, CustomerID: 1, FoodRating: 5, DeliveryRating: 5 })[0].MsgDesc).toBe('You can rate the order after it is delivered.');
    at(100);
    expect(run('Home_Get', { CustomerID: 1 })[0].ActiveOrderText).toBe('Your order from Dosa Corner was delivered. Tap to rate it.');
    expect(run('Order_Rate', { OrderID, CustomerID: 1, FoodRating: 0, DeliveryRating: 5 })[0].MsgDesc).toBe('Rate the food from 1 to 5 stars.');
    expect(ok(run('Order_Rate', { OrderID, CustomerID: 1, FoodRating: 5, DeliveryRating: 4, Remarks: 'Crispy!' }))).toBe(true);
    expect(run('Order_Rate', { OrderID, CustomerID: 1, FoodRating: 5, DeliveryRating: 4 })[0].MsgDesc).toBe('You have already rated this order.');
    expect(track()).toMatchObject({ ShowRate: false, ShowRated: true, RatedText: 'You rated this order 5/5 for food and 4/5 for delivery. Thank you!' });
    expect(run('Home_Get', { CustomerID: 1 })[0]).toMatchObject({ ShowActiveOrder: false, ActiveOrderID: 0 });
  });
});

describe('Tracking Map component', () => {
  test('catalog entry: generated, data component, onTick event, progress 0-100', () => {
    const c = catalog.components.TrackingMap;
    expect(c).toMatchObject({ label: 'Tracking Map', group: 'Data Components', generated: true, input: false, events: ['onTick'] });
    expect(c.props.find((p) => p.key === 'progress')).toMatchObject({ min: 0, max: 100, default: 0 });
    expect(c.props.find((p) => p.key === 'refreshSeconds')).toMatchObject({ min: 0, default: 0 });
  });

  test('the rider position along the route (services/trackingRoute.js)', () => {
    const { pointAlong, ROUTES } = loadTemplateModule('trackingRoute.js');
    expect(pointAlong(ROUTES[1], 0).point).toEqual([60, 40]);
    expect(pointAlong(ROUTES[1], 1).point).toEqual([320, 190]);
    // Route 1 is 90 + 70 + 100 + 80 + 70 = 410 long; half way (205) is 45 along the third leg.
    const half = pointAlong(ROUTES[1], 0.5);
    expect(half.point).toEqual([195, 110]);
    expect(half.done).toEqual([[60, 40], [150, 40], [150, 110], [195, 110]]);
    expect(pointAlong(ROUTES[2], 2).point).toEqual([320, 40]);
  });
});

describe('Pictures (restaurant covers, menu items)', () => {
  const fs = require('fs');
  const path = require('path');
  beforeEach(() => mock.reset());

  test('every restaurant and menu item has a picture: a data URL from the stored image, or ImageBaseUrl + key', () => {
    run('Restaurant_List', {}).forEach((r) => expect(r.ImageUrl).toMatch(/^data:image\/jpeg;base64,\/9j\//));
    expect(run('Restaurant_Get', { RestaurantID: 2, CustomerID: 1 })[0].ImageUrl).toMatch(/^data:image\/jpeg;base64,/);
    for (let r = 1; r <= 6; r += 1) run('Menu_List', { RestaurantID: r, CustomerID: 1 }).forEach((i) => expect(i.ImageUrl).toMatch(/^data:image\/jpeg;base64,/));
    expect(ok(run('Cart_Add', { CustomerID: 1, ItemID: 6 }))).toBe(true);
    expect(run('Cart_Get', { CustomerID: 1 })[0].ImageUrl).toMatch(/^data:image\/jpeg;base64,/);
    mock.SETTINGS.ImageBaseUrl = 'https://cdn.example.com/food/';
    try {
      expect(run('Menu_List', { RestaurantID: 2, CustomerID: 1 })[0].ImageUrl).toBe('https://cdn.example.com/food/masala-dosa.jpg');
    } finally {
      mock.SETTINGS.ImageBaseUrl = '';
    }
  });

  test('the picture files and sql/FoodOrder_Images.sql hold the same 32 pictures, each small', () => {
    const dir = path.join(__dirname, '../../test-projects/food-order/images');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg'));
    expect(files).toHaveLength(32);
    files.forEach((f) => expect(fs.statSync(path.join(dir, f)).size).toBeLessThan(20000));
    const sql = fs.readFileSync(path.join(__dirname, '../../test-projects/food-order/sql/FoodOrder_Images.sql'), 'utf8');
    expect(sql.match(/INSERT INTO MobileCodeSample_FD_Image/g)).toHaveLength(32);
    files.forEach((f) => expect(sql).toContain(fs.readFileSync(path.join(dir, f)).toString('base64')));
  });
});

describe('Designs and the generated app', () => {
  const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
  const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
  const build = () => D.SCREEN_BUILDERS.map((b, i) => ({ screenId: i + 1, screenName: b.name, status: 'Active', designVersionNo: 1, design: b.build({ connectionId: 2, masters }) }));

  test('every design, the navigation and the orange App Theme are valid', () => {
    const screens = build();
    screens.forEach((s) => expect(validateDesign(s.design).errors).toEqual([]));
    expect(validateProjectDesigns(screens, { requireInitial: true }).errors).toEqual([]);
    const theme = normalizeAppTheme(D.APP_THEME);
    expect(theme.colors.primary).toBe('#e8630a');
    expect(appThemeErrors(theme)).toEqual([]);
  });

  test('track screen: Tracking Map filled from the order and refreshed every 5 seconds', () => {
    const track = build()[5].design;
    const map = track.components.find((c) => c.type === 'TrackingMap');
    expect(map.props.refreshSeconds).toBe(5);
    expect(map.events).toEqual({ onTick: 'wf_tkload01' });
    const targets = track.dataSources[0].outputs.filter((o) => o.target.component === map.id).map((o) => o.target.property);
    expect(targets).toEqual(['progress', 'routeNo', 'etaText', 'restaurantLabel', 'homeLabel', 'riderLabel', 'showRider']);
  });

  test('generates: OTP auto submit, cart bar, Tracking Map with onTick and its icons', () => {
    const screens = build();
    const keys = screens.flatMap((s) => s.design.dataSources.map((x) => [x.operationId, x.inputs.map((i) => i.param)]));
    const ops = keys.flatMap(([operationKey, params]) =>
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
          projectId: 9,
          projectName: 'QuickBite Food Order Demo',
          currentVersion: '1.0.0',
          expoSlug: 'quickbite',
          androidPackage: 'com.mobilecode.quickbite',
          apiBaseUrlDev: 'https://api.example.com',
          deviceSettings: { permissions: {}, appTheme: normalizeAppTheme(D.APP_THEME) },
        },
        screens,
        gateway: { operations: ops, projectProcedures: ops.map((o) => o.operationKey), baseUrls: { development: 'https://gateway.example.com', testing: 'https://gateway-test.example.com' } },
        approvedComponents: approved,
      });
    } catch (e) {
      r = { error: e };
    }
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const file = (p) => (r.files.find((f) => f.path === p) || {}).content || '';
    ['login', 'otp', 'home', 'menu', 'cart', 'track', 'rate'].forEach((route) => expect(file(`app/${route}.jsx`)).toBeTruthy());
    const trackJsx = file('screens/track.jsx');
    expect(trackJsx).toMatch(/<TrackingMap[\s\S]*?refreshSeconds=\{5\}/);
    expect(trackJsx).toMatch(/progress=\{c\.\w+\.progress\}/);
    expect(trackJsx).toMatch(/onTick=\{\(event\) => /);
    expect(file('components/TrackingMap.jsx')).toMatch(/export default function TrackingMap/);
    const icons = file('services/icons.js');
    ['shop', 'house-door-fill', 'scooter'].forEach((n) => expect(icons).toContain(`"${n}"`));
    expect(file('screens/otp.jsx')).toMatch(/<OTPInput[\s\S]*?onComplete=/);
    expect(file('theme/theme.js')).toMatch(/"primary": "#e8630a"/);
  });
});
