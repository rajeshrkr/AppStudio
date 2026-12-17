'use strict';

/**
 * CineQuick movie booking sample (Increment 88): booking rules on the mock (same rules as sql/CineQuick.sql),
 * the designs, the App Theme and app variables, and generation of the whole app with the Seat Map.
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');
const { validateDesign, validateProjectDesigns, generateProject, normalizeAppTheme, appThemeErrors } = require('../src');
const catalog = require('../src/catalog/componentCatalog.json');
const D = require('../../test-projects/cine-quick/cineQuickDesigns');
const mock = require('../../test-projects/cine-quick/mock/cineQuickMock');
const { loadTemplateModule } = require('../src/shared/templateModule');

const { buildSeatLayout } = loadTemplateModule('seatLayout.js');
const run = (sp, inputs) => mock.execute(`MobileCodeSample_CQ_${sp}_sp`, inputs).resultSets[0].rows;
const T0 = new Date('2026-11-16T09:00:00');
// @UserID is the signed-in mobile number (the Studio fills it from the app session).
const PRIYA = '9876543210';
const WALK_IN = '0000000000';

describe('Booking rules (mock = SQL rules)', () => {
  let t;
  beforeEach(() => {
    t = T0;
    mock.setClock(() => t);
    mock.reset();
  });
  afterAll(() => mock.setClock());
  const later = (minutes) => (t = new Date(t.getTime() + minutes * 60000));
  const eveningShow = () => {
    const day = run('Show_Dates', { MovieID: 1 })[0].ShowDate;
    return run('Show_List', { MovieID: 1, ShowDate: day }).find((s) => s.TimeText === '06:30 PM').ShowID;
  };
  const free = (showId, cls = 'Gold', n = 2) =>
    run('Show_Seats', { ShowID: showId, UserID: PRIYA })
      .filter((s) => s.Status === 'Available' && s.SeatClass === cls)
      .slice(0, n)
      .map((s) => s.SeatCode);

  test('sign in: valid mobile, new customer', () => {
    expect(run('Customer_SignIn', { Mobile: '12345' })[0]).toMatchObject({ MsgCode: 1, MsgDesc: 'Enter a valid 10-digit mobile number.' });
    expect(run('Customer_SignIn', { Mobile: '9876543210' })[0]).toMatchObject({ MsgCode: 0, UserID: PRIYA, MsgDesc: 'Welcome, Priya!' });
    expect(run('Customer_SignIn', { Mobile: '9123456780', CustomerName: 'Arjun' })[0]).toMatchObject({ MsgCode: 0, CustomerName: 'Arjun' });
  });

  test('movies, dates (7 days), shows with seats left; seat map rows: 122 seats, back rows first', () => {
    expect(run('Movie_List', {}).map((m) => m.Title)).toEqual(['The Last Monsoon', 'Orbit 9', 'Kaadu Calling', 'Laugh Riot Express']);
    expect(run('Movie_List', { Search: 'tamil' })).toHaveLength(2);
    const dates = run('Show_Dates', { MovieID: 1 });
    expect(dates).toHaveLength(7);
    expect(dates[0].DateText).toBe('Today, 16 Nov');
    expect(dates[1].DateText).toBe('Tomorrow, 17 Nov');
    const shows = run('Show_List', { MovieID: 1, ShowDate: dates[0].ShowDate });
    expect(shows.map((s) => s.TimeText)).toEqual(['10:30 AM', '06:30 PM']);
    expect(shows[1].PriceText).toBe('Recliner ₹450 · Gold ₹280 · Silver ₹200');
    const seats = run('Show_Seats', { ShowID: shows[1].ShowID, UserID: PRIYA });
    expect(seats).toHaveLength(122);
    expect(seats[0]).toMatchObject({ SeatCode: 'J1', SeatClass: 'Recliner', Price: 450 });
    expect(seats.find((s) => s.SeatCode === 'E1').Status).toBe('Blocked');
    expect(seats.some((s) => s.Status === 'Booked')).toBe(true);
    const layout = buildSeatLayout(seats, {}, '4,10');
    expect(layout.classes.map((c) => c.name)).toEqual(['Recliner', 'Gold', 'Silver']);
    expect(layout.classes[2].rows.map((r) => r.label)).toEqual(['C', 'B', 'A']);
    expect(layout.classes[2].rows[2].slots.slice(0, 3).map((s) => s.seat && s.seat.code)).toEqual([null, null, 'A3']);
  });

  test('hold -> summary -> pay -> ticket; the same seats cannot be held by anyone else', () => {
    const showId = eveningShow();
    const seats = free(showId);
    const hold = run('Booking_Hold', { ShowID: showId, UserID: PRIYA, SeatCodes: seats.join(',') })[0];
    expect(hold).toMatchObject({ MsgCode: 0, MsgDesc: 'Seats held for 7 minutes. Complete the payment to confirm.' });
    const other = run('Booking_Hold', { ShowID: showId, UserID: WALK_IN, SeatCodes: seats[1] })[0];
    expect(other).toMatchObject({ MsgCode: 1, MsgDesc: `Seat ${seats[1]} was just booked by someone else. Pick another seat.` });
    // Own hold shows as Available to its owner, Booked to everyone else.
    expect(run('Show_Seats', { ShowID: showId, UserID: PRIYA }).find((s) => s.SeatCode === seats[0]).Status).toBe('Available');
    expect(run('Show_Seats', { ShowID: showId, UserID: WALK_IN }).find((s) => s.SeatCode === seats[0]).Status).toBe('Booked');
    const sum = run('Booking_Summary', { BookingID: hold.BookingID, UserID: PRIYA })[0];
    expect(sum).toMatchObject({ TicketAmountText: '₹560.00', FeeText: '₹60.00', TaxText: '₹10.80', TotalText: '₹630.80', PayText: 'Pay ₹630.80', CanPay: true });
    expect(run('Booking_Confirm', { BookingID: hold.BookingID, UserID: PRIYA, PaymentMode: 'GOLD' })[0].MsgDesc).toBe('Choose a payment method.');
    const paid = run('Booking_Confirm', { BookingID: hold.BookingID, UserID: PRIYA, PaymentMode: 'UPI' })[0];
    expect(paid).toMatchObject({ MsgCode: 0, BookingCode: `CQ${String(hold.BookingID).padStart(6, '0')}` });
    const ticket = run('Booking_Get', { BookingID: hold.BookingID, UserID: PRIYA })[0];
    expect(ticket).toMatchObject({ StatusText: 'Confirmed', ShowQr: true, ShowCancel: true, AmountText: '₹630.80 · UPI' });
    expect(ticket.QrValue).toBe(`CINEQUICK|${paid.BookingCode}|${showId}|${seats.join(',')}`);
    expect(run('Home_Get', { UserID: PRIYA })[0]).toMatchObject({ ShowUpcoming: true, UpcomingBookingID: hold.BookingID });
    expect(run('Booking_Get', { BookingID: hold.BookingID, UserID: WALK_IN })).toEqual([]);
  });

  test('a new choice replaces the earlier hold; holds expire after 7 minutes', () => {
    const showId = eveningShow();
    const [a, b, c] = free(showId, 'Silver', 3);
    const first = run('Booking_Hold', { ShowID: showId, UserID: PRIYA, SeatCodes: `${a},${b}` })[0];
    const second = run('Booking_Hold', { ShowID: showId, UserID: PRIYA, SeatCodes: c })[0];
    expect(second.MsgCode).toBe(0);
    expect(run('Booking_Hold', { ShowID: showId, UserID: WALK_IN, SeatCodes: a })[0].MsgCode).toBe(0); // released
    later(8);
    expect(run('Booking_Summary', { BookingID: second.BookingID, UserID: PRIYA })[0]).toMatchObject({ CanPay: false, HoldText: 'Your seat hold expired. Go back and select seats again.' });
    expect(run('Booking_Confirm', { BookingID: second.BookingID, UserID: PRIYA, PaymentMode: 'UPI' })[0].MsgDesc).toBe('Your seat hold expired. Go back and select seats again.');
    expect(run('Booking_Hold', { ShowID: showId, UserID: WALK_IN, SeatCodes: c })[0].MsgCode).toBe(0); // free again
    expect(first.BookingID).not.toBe(second.BookingID);
  });

  test('seat rules: none, more than 6, unknown, blocked; booking closes 10 minutes before the show', () => {
    const showId = eveningShow();
    const hold = (codes) => run('Booking_Hold', { ShowID: showId, UserID: PRIYA, SeatCodes: codes })[0].MsgDesc;
    expect(hold('')).toBe('Select at least one seat.');
    expect(hold(free(showId, 'Gold', 7).join(','))).toBe('You can book up to 6 seats at a time.');
    expect(hold('Z9')).toBe('Seat Z9 is not on this screen.');
    expect(hold('E1')).toBe('Seat E1 cannot be booked.');
    t = new Date('2026-11-16T18:21:00');
    expect(hold(free(showId, 'Gold', 1)[0])).toBe('Booking for this show has closed. Pick a later show.');
  });

  test('cancel up to 2 hours before the show; seats are free again; list order', () => {
    const showId = eveningShow();
    const seats = free(showId, 'Recliner', 1);
    const hold = run('Booking_Hold', { ShowID: showId, UserID: PRIYA, SeatCodes: seats[0] })[0];
    run('Booking_Confirm', { BookingID: hold.BookingID, UserID: PRIYA, PaymentMode: 'CARD' });
    expect(run('Booking_Cancel', { BookingID: hold.BookingID, UserID: PRIYA })[0]).toMatchObject({ MsgCode: 0, MsgDesc: 'Booking cancelled. ₹450.00 will be refunded (demo).' });
    expect(run('Booking_Cancel', { BookingID: hold.BookingID, UserID: PRIYA })[0].MsgDesc).toBe('This booking is already cancelled.');
    expect(run('Show_Seats', { ShowID: showId, UserID: WALK_IN }).find((s) => s.SeatCode === seats[0]).Status).toBe('Available');
    const again = run('Booking_Hold', { ShowID: showId, UserID: PRIYA, SeatCodes: seats[0] })[0];
    run('Booking_Confirm', { BookingID: again.BookingID, UserID: PRIYA, PaymentMode: 'UPI' });
    t = new Date('2026-11-16T17:00:00');
    expect(run('Booking_Cancel', { BookingID: again.BookingID, UserID: PRIYA })[0].MsgDesc).toBe('Cancellation closes 2 hours before the show.');
    expect(run('Booking_List', { UserID: PRIYA }).map((b) => b.StatusText)).toEqual(['Upcoming', 'Cancelled']);
  });
});

describe('Designs and the generated app', () => {
  const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
  const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
  const build = () => D.SCREEN_BUILDERS.map((b, i) => ({ screenId: i + 1, screenName: b.name, status: 'Active', designVersionNo: 1, design: b.build({ connectionId: 2, masters }) }));

  test('every design, the navigation, the App Theme and the procedure list are valid', () => {
    const screens = build();
    screens.forEach((s) => expect(validateDesign(s.design).errors).toEqual([]));
    expect(validateProjectDesigns(screens, { requireInitial: true }).errors).toEqual([]);
    const theme = normalizeAppTheme(D.APP_THEME);
    expect(theme.colors.primary).toBe('#d81b4a');
    expect(appThemeErrors(theme)).toEqual([]);
    expect(D.PROCEDURES.sort()).toEqual(mock.PROCEDURES.slice().sort());
    const sql = fs.readFileSync(path.join(__dirname, '../../test-projects/cine-quick/sql/CineQuick.sql'), 'utf8');
    D.PROCEDURES.forEach((p) => expect(sql).toContain(`CREATE OR ALTER PROCEDURE dbo.${p}`));
  });

  test('seats screen: Seat Map filled from Show_Seats_sp, its value goes to Booking_Hold_sp', () => {
    const seats = build()[3].design;
    const map = seats.components.find((c) => c.type === 'SeatMap');
    expect(map.props).toMatchObject({ aisleAfter: '4,10', maxSelections: 6, required: true });
    expect(seats.dataSources[1].outputs).toEqual([{ resultSet: 0, path: '$', target: { component: map.id, property: 'seats' } }]);
    expect(seats.dataSources[2].inputs[1]).toEqual({ param: 'SeatCodes', from: { type: 'component', id: map.id, property: 'value' } });
    // @UserID / @DeviceID are never sent by a screen: the server fills them from the app session.
    build().forEach((sc) => sc.design.dataSources.forEach((d) => d.inputs.forEach((i) => expect(['userid', 'deviceid', 'customerid']).not.toContain(i.param.toLowerCase()))));
    expect(D.APP_SIGN_IN).toEqual({ procedure: 'MobileCodeSample_CQ_Customer_SignIn_sp', userIdColumn: 'UserID', sessionHours: 8 });
  });

  test('generates all seven screens with the Seat Map', () => {
    const screens = build();
    const keys = screens.flatMap((s) => s.design.dataSources.map((x) => [x.operationId, x.inputs.map((i) => i.param)]));
    const ops = keys.flatMap(([operationKey, params]) =>
      ['Development', 'Testing'].map((environment) => ({ operationKey, environment, accessType: 'Write', riskLevel: 'Low', allowedRoles: ['Anonymous'], parameters: params.map((name) => ({ name, direction: 'in' })), resultSets: null })),
    );
    let r;
    try {
      r = generateProject({
        project: {
          projectId: 6,
          projectName: 'CineQuick',
          currentVersion: '1.0.0',
          expoSlug: 'cine-quick',
          androidPackage: 'com.mobilecode.cinequick',
          apiBaseUrlDev: 'https://api.example.com',
          deviceSettings: { permissions: {}, appTheme: normalizeAppTheme(D.APP_THEME), appVariables: D.APP_VARIABLES },
        },
        appLogin: { operationKey: `2:dbo.${D.APP_SIGN_IN.procedure}`, sessionHours: 8 },
        screens,
        gateway: { operations: ops, projectProcedures: ops.map((o) => o.operationKey), baseUrls: { development: 'https://gateway.example.com', testing: 'https://gateway-test.example.com' } },
        approvedComponents: approved,
      });
    } catch (e) {
      r = { error: e };
    }
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const file = (p) => (r.files.find((f) => f.path === p) || {}).content || '';
    ['login', 'home', 'shows', 'seats', 'summary', 'ticket', 'mybookings'].forEach((route) => {
      expect(file(`app/${route}.jsx`)).toBeTruthy();
      expect(() => parse(file(`screens/${route}.jsx`), { sourceType: 'module', plugins: ['jsx'] })).not.toThrow();
    });
    expect(file('screens/seats.jsx')).toMatch(/<SeatMap[\s\S]*?seats=\{c\.seatPicker\.seats\}/);
    expect(file('components/SeatMap.jsx')).toMatch(/export default function SeatMap/);
    expect(file('services/seatLayout.js')).toMatch(/export function seatFit/);
    expect(file('theme/theme.js')).toMatch(/"primary": "#d81b4a"/);
    // App sign-in: the login call and "session ended -> back to Sign In" are generated; the app stores no user ID.
    expect(JSON.parse(file('app.json')).expo.extra.mobileCode.appLogin).toEqual({ operationKey: `2:dbo.${D.APP_SIGN_IN.procedure}` });
    expect(file('app/_layout.jsx')).toMatch(/onSessionEnded[\s\S]*router\.replace\("\/login"\)/);
    expect(file('services/appSession.js')).toMatch(/X-App-Session|getDeviceId/);
    expect(file('services/apiClient.js')).toMatch(/\/api\/app\/\$\{generatedProjectId\}/);
  });
});
