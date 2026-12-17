'use strict';
/**
 * CineQuick movie ticket booking sample: Design JSON for the screens, built the same way the Screen Designer saves them.
 *   connectionId : project SQL connection that holds the sample procedures (sql/CineQuick.sql)
 *   masters      : { AdapterKey: ComponentID } of Published master components (the project's library version)
 *   schema       : schema of the procedures (default dbo)
 *
 * Sign In -> Movies (search, next show banner) -> Shows (movie details, date, show times) -> Seats (Seat Map)
 * -> Summary (bill, payment method, seat hold timer) -> Ticket (QR, cancel) ; My Bookings (list -> ticket)
 */
const SP = {
  signIn: 'MobileCodeSample_CQ_Customer_SignIn_sp',
  home: 'MobileCodeSample_CQ_Home_Get_sp',
  movies: 'MobileCodeSample_CQ_Movie_List_sp',
  movie: 'MobileCodeSample_CQ_Movie_Get_sp',
  dates: 'MobileCodeSample_CQ_Show_Dates_sp',
  shows: 'MobileCodeSample_CQ_Show_List_sp',
  show: 'MobileCodeSample_CQ_Show_Get_sp',
  seats: 'MobileCodeSample_CQ_Show_Seats_sp',
  hold: 'MobileCodeSample_CQ_Booking_Hold_sp',
  summary: 'MobileCodeSample_CQ_Booking_Summary_sp',
  confirm: 'MobileCodeSample_CQ_Booking_Confirm_sp',
  booking: 'MobileCodeSample_CQ_Booking_Get_sp',
  cancel: 'MobileCodeSample_CQ_Booking_Cancel_sp',
  bookings: 'MobileCodeSample_CQ_Booking_List_sp',
};
const PROCEDURES = Object.values(SP);

const RED = '#d81b4a';
const SOFT = '#fdeef2';
const INK = '#1c1424';

/** App Theme: CineQuick red, rounded buttons, outlined inputs, red title bar. */
const APP_THEME = {
  preset: 'custom',
  colors: { primary: RED, secondary: '#6d5a73', background: '#faf7fb', surface: '#ffffff', text: '#2a2230', heading: INK, muted: '#7c7083', border: '#eadfe8', danger: '#c62828', success: '#2e7d32', warning: '#b26a00' },
  fontSize: 'normal',
  density: 'comfortable',
  radius: 12,
  buttonShape: 'rounded',
  buttonStyle: 'filled',
  inputStyle: 'outlined',
  headerStyle: 'primary',
  centerTitle: false,
};

const APP_VARIABLES = [{ name: 'customerName', type: 'string', default: '', description: 'Name of the signed-in customer (shown only)' }];

/**
 * App sign-in (Project > Execution Mode > App sign-in): the login procedure and the result column with the user ID.
 * After Customer_SignIn_sp says OK the Studio server opens a session for UserID (the mobile number) and the device;
 * every other procedure gets @UserID and @DeviceID from that session. The screens never send them.
 */
const APP_SIGN_IN = { procedure: 'MobileCodeSample_CQ_Customer_SignIn_sp', userIdColumn: 'UserID', sessionHours: 8 };

const ERROR_TEXT = { type: 'formula', expr: 'error.message' };
const param = (name) => ({ type: 'screenParam', name });
const row0 = (column) => ({ type: 'response', path: `$.resultSets[0].rows[0].${column}` });
const formula = (expr) => ({ type: 'formula', expr });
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
    node(id, 'Container', name, { direction: 'vertical', border: true }, { style: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: '#ffffff', ...style }, children });
  const bottomBar = (id, children) => node(id, 'Container', `${id.slice(4)}Bar`.replace(/[0-9]/g, ''), { direction: 'vertical', border: false, dock: 'bottom' }, { children });
  return { node, comp, ds, out, rows, card, bottomBar };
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

function loginDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, card } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Sign In',
      routeName: 'login',
      isInitial: true,
      parameters: [],
      events: { onLoad: null, onFocus: null },
      hideHeader: true,
      background: { color: '#ffffff', gradientTo: SOFT, gradientDirection: 'vertical', decoration: 'circlesTop', decorationColor: '#f7a8bb', decorationColor2: RED },
    },
    variables: [],
    dataSources: [
      ds('bnd_lgsign01', SP.signIn, [
        { param: 'Mobile', from: comp('cmp_lgmob001') },
        { param: 'CustomerName', from: comp('cmp_lgname01') },
      ]),
    ],
    components: [
      node(
        'cmp_lglogo01',
        'Icon',
        'appBadge',
        { name: 'film', size: 46, label: 'CineQuick' },
        { style: { color: RED, backgroundColor: '#ffffff', borderRadius: 999, paddingVertical: 20, paddingHorizontal: 20, alignSelf: 'center', marginTop: 56, borderWidth: 1, borderColor: '#f6c9d5' } },
      ),
      node('cmp_lgtitl01', 'Text', 'titleText', { text: 'CineQuick', variant: 'heading1' }, { style: { textAlign: 'center', marginTop: 14, color: INK } }),
      node('cmp_lgsub001', 'Text', 'subtitleText', { text: 'Book movie tickets and pick your seats in seconds', variant: 'caption' }, { style: { textAlign: 'center', marginBottom: 18 } }),
      card('cmp_lgcard01', 'signInCard', [
        node('cmp_lghead01', 'Text', 'cardTitle', { text: 'Sign in', variant: 'heading3' }),
        node('cmp_lgmob001', 'TextBox', 'mobileBox', {
          label: 'Mobile number',
          placeholder: '10-digit mobile number',
          inputType: 'phone',
          required: true,
          minLength: 10,
          maxLength: 10,
          icon: 'phone',
          iconPosition: 'left',
        }),
        node('cmp_lgname01', 'TextBox', 'nameBox', { label: 'Your name (new customers)', placeholder: 'e.g. Priya', inputType: 'text', maxLength: 80, icon: 'person', iconPosition: 'left' }),
        node(
          'cmp_lggo0001',
          'Button',
          'continueButton',
          { text: 'Continue', variant: 'primary', fullWidth: true, icon: 'arrow-right', iconPosition: 'right' },
          { events: { onPress: 'wf_lgsign01' }, style: { marginTop: 8 } },
        ),
      ]),
      node('cmp_lgfoot01', 'Text', 'footerText', { text: 'Demo customer: 9876543210 (Priya). Any other 10-digit number creates a new customer.', variant: 'caption' }, { style: { textAlign: 'center', marginTop: 16 } }),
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
          // The server opened the app session (user = UserID column); the name is kept only for display.
          { id: 'act_lgset002', action: 'SetVariable', args: { variable: 'app_customerName', value: row0('CustomerName') }, next: 'act_lgnav001' },
          nav('act_lgnav001', 'home', {}, 'reset'),
        ],
      },
    ],
  };
}

function homeDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, rows, bottomBar } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'CineQuick', routeName: 'home', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_hmload01' }, hideHeader: true, background: { color: '#faf7fb' } },
    variables: [],
    dataSources: [
      ds(
        'bnd_hmhome01',
        SP.home,
        [],
        [out('cmp_hmgreet1', 'Greeting', 'text'), out('cmp_hmcity01', 'CityText', 'text'), out('cmp_hmnext01', 'UpcomingText', 'text'), out('cmp_hmnxid01', 'UpcomingBookingID'), out('cmp_hmnxbx01', 'ShowUpcoming', 'visible')],
        'event',
      ),
      // Search sends the text only when there is some (an API may refuse an empty Search); screen load lists everything.
      ds('bnd_hmlist01', SP.movies, [{ param: 'Search', from: comp('cmp_hmsrch01') }], [rows('cmp_hmlist01')], 'event'),
      ds('bnd_hmall001', SP.movies, [], [rows('cmp_hmlist01')], 'event'),
    ],
    components: [
      node(
        'cmp_hmtop001',
        'Container',
        'topBar',
        { direction: 'vertical', border: false, dock: 'top' },
        {
          style: { backgroundColor: RED, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 14, marginTop: 8 },
          children: [
            node(
              'cmp_hmrow001',
              'Container',
              'greetingRow',
              { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' },
              {
                children: [
                  node('cmp_hmgreet1', 'Text', 'greetingText', { text: 'Hi', variant: 'heading3' }, { style: { color: '#ffffff' } }),
                  node('cmp_hmout001', 'Icon', 'signOutIcon', { name: 'box-arrow-right', size: 22, label: 'Sign out' }, { events: { onPress: 'wf_hmout001' }, style: { color: '#ffffff' } }),
                ],
              },
            ),
            node('cmp_hmcity01', 'Text', 'cinemaText', { text: '', variant: 'caption', icon: 'geo-alt-fill', iconPosition: 'left' }, { style: { color: '#ffe0e8' } }),
            node('cmp_hmsrch01', 'SearchBox', 'searchBox', { placeholder: 'Search movies, genres or languages', debounceMs: 400, minLength: 0, icon: 'search' }, { events: { onSearch: 'wf_hmsrch01' }, style: { marginTop: 10 } }),
          ],
        },
      ),
      // Next booked show: shown when the customer has an upcoming ticket.
      node(
        'cmp_hmnxbx01',
        'Container',
        'nextShowBanner',
        { direction: 'vertical', border: true },
        {
          common: hidden,
          style: { backgroundColor: '#ffffff', borderColor: '#f3b6c6', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
          children: [
            node('cmp_hmnext01', 'Text', 'nextShowText', { text: '', variant: 'body', icon: 'ticket-perforated', iconPosition: 'left' }, { events: { onPress: 'wf_hmtick01' }, style: { color: INK, fontWeight: '600' } }),
            node('cmp_hmnxid01', 'DisplayField', 'nextBookingId', { label: '', value: '', format: 'text' }, { common: hidden }),
          ],
        },
      ),
      node('cmp_hmhead01', 'Text', 'listHeading', { text: 'Now showing', variant: 'heading3' }, { style: { marginTop: 6 } }),
      node(
        'cmp_hmlist01',
        'CardList',
        'movieList',
        { title: '', titleField: 'Title', subtitleField: 'SubTitle', descriptionField: 'InfoText', statusField: 'TagText', keyField: 'MovieID', layout: 'card', showChevron: true, emptyText: 'No movies match your search.' },
        { events: { onItemPress: 'wf_hmopen01' } },
      ),
      bottomBar('cmp_hmbar001', [node('cmp_hmbook01', 'Button', 'myBookingsButton', { text: 'My bookings', variant: 'secondary', fullWidth: true, icon: 'ticket-detailed' }, { events: { onPress: 'wf_hmbook01' } })]),
    ],
    workflows: [
      loadFlow('wf_hmload01', 'Load home', 'hm', ['bnd_hmhome01', 'bnd_hmall001'], 'Movies not loaded'),
      {
        id: 'wf_hmsrch01',
        name: 'Search',
        start: 'act_hmsrc001',
        nodes: [
          // Text typed: search for it. Box empty: list all movies.
          { id: 'act_hmsrc001', action: 'Condition', args: { expr: 'not isEmpty(searchBox)' }, nextTrue: 'act_hmsrf001', nextFalse: 'act_hmsrf002' },
          { id: 'act_hmsrf001', action: 'Refresh', args: { dataSourceId: 'bnd_hmlist01' }, onError: 'act_hmserr01' },
          { id: 'act_hmsrf002', action: 'Refresh', args: { dataSourceId: 'bnd_hmall001' }, onError: 'act_hmserr01' },
          { id: 'act_hmserr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Search failed', message: ERROR_TEXT } },
        ],
      },
      { id: 'wf_hmopen01', name: 'Open movie', start: 'act_hmnav001', nodes: [nav('act_hmnav001', 'shows', { movieId: { type: 'eventArg', path: 'row.MovieID' } })] },
      { id: 'wf_hmtick01', name: 'Open next ticket', start: 'act_hmnav002', nodes: [nav('act_hmnav002', 'ticket', { bookingId: comp('cmp_hmnxid01') })] },
      { id: 'wf_hmbook01', name: 'My bookings', start: 'act_hmnav003', nodes: [nav('act_hmnav003', 'mybookings')] },
      {
        id: 'wf_hmout001',
        name: 'Sign out',
        start: 'act_hmout001',
        nodes: [
          { id: 'act_hmout001', action: 'Confirm', args: { title: 'Sign out', message: 'Sign out of CineQuick?', okText: 'Sign out', cancelText: 'Cancel' }, next: 'act_hmout002' },
          { id: 'act_hmout002', action: 'ClearSession', args: {}, next: 'act_hmout003' },
          nav('act_hmout003', 'login', {}, 'reset'),
        ],
      },
    ],
  };
}

function showsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, rows, card } = builders(masters, connectionId, schema);
  const movie = [{ param: 'MovieID', from: param('movieId') }];
  return {
    schemaVersion: '1.2',
    screen: { title: 'Book tickets', routeName: 'shows', isInitial: false, parameters: [{ name: 'movieId', type: 'number', required: true }], events: { onLoad: 'wf_swload01', onFocus: null } },
    variables: [],
    dataSources: [
      ds(
        'bnd_swmovi01',
        SP.movie,
        movie,
        [out('cmp_swtitl01', 'Title', 'text'), out('cmp_swinfo01', 'InfoLine', 'text'), out('cmp_swrate01', 'RatingText'), out('cmp_swsyno01', 'Synopsis', 'text'), out('cmp_swcast01', 'CastText', 'text')],
        'event',
      ),
      // Dates fill the dropdown and select the first date.
      ds('bnd_swdate01', SP.dates, movie, [rows('cmp_swdate01', 'options'), out('cmp_swdate01', 'ShowDate')], 'event'),
      ds('bnd_swlist01', SP.shows, [...movie, { param: 'ShowDate', from: comp('cmp_swdate01') }], [rows('cmp_swlist01')], 'event'),
    ],
    components: [
      card('cmp_swcard01', 'movieCard', [
        node('cmp_swtitl01', 'Text', 'movieTitle', { text: '', variant: 'heading2' }),
        node('cmp_swinfo01', 'Text', 'movieInfo', { text: '', variant: 'caption' }),
        node('cmp_swrate01', 'StatusBadge', 'ratingBadge', { value: '', tone: 'warning', size: 'md' }, { style: { marginTop: 6 } }),
        node('cmp_swsyno01', 'Text', 'synopsisText', { text: '', variant: 'body' }, { style: { marginTop: 8 } }),
        node('cmp_swcast01', 'Text', 'castText', { text: '', variant: 'caption' }, { style: { marginTop: 4 } }),
      ]),
      node('cmp_swdate01', 'Dropdown', 'dateChoice', { label: 'Date', placeholder: 'Choose a date', options: { source: 'static', items: [] }, valueField: 'ShowDate', displayField: 'DateText', icon: 'calendar3', iconPosition: 'left' }, { events: { onChange: 'wf_swdate01' }, style: { marginTop: 6 } }),
      node('cmp_swhead01', 'Text', 'showsHeading', { text: 'Show times - tap one to pick seats', variant: 'caption' }),
      node(
        'cmp_swlist01',
        'CardList',
        'showList',
        { title: '', titleField: 'TimeText', subtitleField: 'TheatreText', descriptionField: 'PriceText', statusField: 'AvailText', keyField: 'ShowID', layout: 'card', showChevron: true, emptyText: 'No more shows on this date. Choose another date.' },
        { events: { onItemPress: 'wf_swopen01' } },
      ),
    ],
    workflows: [
      loadFlow('wf_swload01', 'Load movie and shows', 'sw', ['bnd_swmovi01', 'bnd_swdate01', 'bnd_swlist01'], 'Shows not loaded'),
      {
        id: 'wf_swdate01',
        name: 'Date changed',
        start: 'act_swref001',
        nodes: [
          { id: 'act_swref001', action: 'Refresh', args: { dataSourceId: 'bnd_swlist01' }, onError: 'act_swrer001' },
          { id: 'act_swrer001', action: 'ShowMessage', args: { kind: 'alert', title: 'Shows not loaded', message: ERROR_TEXT } },
        ],
      },
      { id: 'wf_swopen01', name: 'Pick seats', start: 'act_swnav001', nodes: [nav('act_swnav001', 'seats', { showId: { type: 'eventArg', path: 'row.ShowID' } })] },
    ],
  };
}

function seatsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, rows, bottomBar } = builders(masters, connectionId, schema);
  const show = { param: 'ShowID', from: param('showId') };
  return {
    schemaVersion: '1.2',
    screen: { title: 'Select seats', routeName: 'seats', isInitial: false, parameters: [{ name: 'showId', type: 'number', required: true }], events: { onLoad: null, onFocus: 'wf_stload01' } },
    variables: [],
    dataSources: [
      ds('bnd_stshow01', SP.show, [show], [out('cmp_sttitl01', 'Title', 'text'), out('cmp_stwhen01', 'ShowText', 'text'), out('cmp_stwher01', 'TheatreText', 'text')], 'event'),
      ds('bnd_stseat01', SP.seats, [show], [rows('cmp_stmap001', 'seats')], 'event'),
      ds('bnd_sthold01', SP.hold, [show, { param: 'SeatCodes', from: comp('cmp_stmap001') }]),
    ],
    components: [
      node('cmp_sttitl01', 'Text', 'movieTitle', { text: '', variant: 'heading3' }),
      node('cmp_stwhen01', 'Text', 'showWhen', { text: '', variant: 'body', icon: 'clock', iconPosition: 'left' }),
      node('cmp_stwher01', 'Text', 'showWhere', { text: '', variant: 'caption', icon: 'camera-reels', iconPosition: 'left' }),
      node('cmp_stmap001', 'SeatMap', 'seatPicker', {
        label: '',
        seats: { source: 'static', items: [] },
        seatField: 'SeatCode',
        rowField: 'RowLabel',
        numberField: 'SeatNo',
        statusField: 'Status',
        classField: 'SeatClass',
        priceField: 'Price',
        aisleAfter: '4,10',
        maxSelections: 6,
        screenLabel: 'All eyes this way please',
        currency: '₹',
        showLegend: true,
        showSummary: true,
        required: true,
        requiredMessage: 'Select at least one seat.',
      }, { style: { marginTop: 8 } }),
      bottomBar('cmp_stbar001', [node('cmp_stpay001', 'Button', 'proceedButton', { text: 'Proceed', variant: 'primary', fullWidth: true, icon: 'arrow-right', iconPosition: 'right' }, { events: { onPress: 'wf_sthold01' } })]),
    ],
    workflows: [
      loadFlow('wf_stload01', 'Load seats', 'st', ['bnd_stshow01', 'bnd_stseat01'], 'Seats not loaded'),
      {
        id: 'wf_sthold01',
        name: 'Hold seats',
        start: 'act_stval001',
        nodes: [
          { id: 'act_stval001', action: 'Validate', args: {}, next: 'act_stcall01', onError: 'act_stvms001' },
          { id: 'act_stvms001', action: 'ShowMessage', args: { kind: 'toast', message: 'Select at least one seat.' } },
          // Taken by someone else meanwhile: the message is shown, then the seat map is loaded again.
          callAndCheck('act_stcall01', 'bnd_sthold01', { failTitle: 'Seats not held', onSuccess: 'none' }, 'act_stnav001', 'act_stref001'),
          nav('act_stnav001', 'summary', { bookingId: row0('BookingID') }),
          { id: 'act_stref001', action: 'Refresh', args: { dataSourceId: 'bnd_stseat01' } },
        ],
      },
    ],
  };
}

function summaryDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, card, bottomBar } = builders(masters, connectionId, schema);
  const booking = [{ param: 'BookingID', from: param('bookingId') }];
  const line = (id, name, label, bold) => node(id, 'DisplayField', name, { label, value: '', format: 'text' }, bold ? { style: { fontWeight: '700', color: INK } } : {});
  return {
    schemaVersion: '1.2',
    screen: { title: 'Booking summary', routeName: 'summary', isInitial: false, parameters: [{ name: 'bookingId', type: 'number', required: true }], events: { onLoad: null, onFocus: 'wf_smload01' } },
    variables: [],
    dataSources: [
      ds(
        'bnd_smsumm01',
        SP.summary,
        booking,
        [
          out('cmp_smtitl01', 'Title', 'text'),
          out('cmp_smwhen01', 'ShowText', 'text'),
          out('cmp_smwher01', 'TheatreText', 'text'),
          out('cmp_smseat01', 'SeatsText'),
          out('cmp_smtick01', 'TicketAmountText'),
          out('cmp_smcnt001', 'TicketCountText', 'text'),
          out('cmp_smfee001', 'FeeText'),
          out('cmp_smtax001', 'TaxText'),
          out('cmp_smtotl01', 'TotalText'),
          out('cmp_smhold01', 'HoldText', 'text'),
          out('cmp_smpay001', 'PayText', 'text'),
          out('cmp_smpay001', 'CanPay', 'visible'),
          out('cmp_smmode01', 'CanPay', 'visible'),
        ],
        'event',
      ),
      ds('bnd_smconf01', SP.confirm, [...booking, { param: 'PaymentMode', from: comp('cmp_smmode01') }]),
    ],
    components: [
      card('cmp_smcard01', 'bookingCard', [
        node('cmp_smtitl01', 'Text', 'movieTitle', { text: '', variant: 'heading3' }),
        node('cmp_smwhen01', 'Text', 'showWhen', { text: '', variant: 'body', icon: 'clock', iconPosition: 'left' }),
        node('cmp_smwher01', 'Text', 'showWhere', { text: '', variant: 'caption', icon: 'camera-reels', iconPosition: 'left' }),
        line('cmp_smseat01', 'seatsField', 'Seats', true),
      ]),
      card('cmp_smbill01', 'billCard', [
        node('cmp_smcnt001', 'Text', 'ticketCount', { text: '', variant: 'caption' }),
        line('cmp_smtick01', 'ticketAmount', 'Tickets'),
        line('cmp_smfee001', 'feeAmount', 'Convenience fee'),
        line('cmp_smtax001', 'taxAmount', 'GST on fee (18%)'),
        node('cmp_smdiv001', 'Divider', 'billDivider', {}),
        line('cmp_smtotl01', 'totalAmount', 'Amount payable', true),
      ], { marginTop: 8 }),
      node('cmp_smhold01', 'Text', 'holdText', { text: '', variant: 'caption', icon: 'hourglass-split', iconPosition: 'left' }, { style: { color: '#b26a00', marginTop: 6 } }),
      node('cmp_smmode01', 'RadioGroup', 'paymentChoice', {
        label: 'Pay with',
        options: {
          source: 'static',
          items: [
            { value: 'UPI', label: 'UPI' },
            { value: 'CARD', label: 'Card' },
            { value: 'COUNTER', label: 'Pay at counter' },
          ],
        },
        direction: 'horizontal',
        defaultValue: 'UPI',
        required: true,
      }),
      bottomBar('cmp_smbar001', [node('cmp_smpay001', 'Button', 'payButton', { text: 'Pay', variant: 'primary', fullWidth: true, icon: 'shield-check' }, { events: { onPress: 'wf_smpay001' } })]),
    ],
    workflows: [
      loadFlow('wf_smload01', 'Load summary', 'sm', ['bnd_smsumm01'], 'Summary not loaded'),
      {
        id: 'wf_smpay001',
        name: 'Pay and confirm',
        start: 'act_smval001',
        nodes: [
          { id: 'act_smval001', action: 'Validate', args: {}, next: 'act_smcall01', onError: 'act_smvms001' },
          { id: 'act_smvms001', action: 'ShowMessage', args: { kind: 'toast', message: 'Choose how you want to pay.' } },
          callAndCheck('act_smcall01', 'bnd_smconf01', { failTitle: 'Payment not completed' }, 'act_smnav001', 'act_smref001'),
          nav('act_smnav001', 'ticket', { bookingId: row0('BookingID') }, 'reset'),
          { id: 'act_smref001', action: 'Refresh', args: { dataSourceId: 'bnd_smsumm01' } },
        ],
      },
    ],
  };
}

function ticketDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, card, bottomBar } = builders(masters, connectionId, schema);
  const booking = [{ param: 'BookingID', from: param('bookingId') }];
  return {
    schemaVersion: '1.2',
    screen: { title: 'Your ticket', routeName: 'ticket', isInitial: false, parameters: [{ name: 'bookingId', type: 'number', required: true }], events: { onLoad: null, onFocus: 'wf_tkload01' } },
    variables: [],
    dataSources: [
      ds(
        'bnd_tkbook01',
        SP.booking,
        booking,
        [
          out('cmp_tkstat01', 'StatusText'),
          out('cmp_tktitl01', 'Title', 'text'),
          out('cmp_tkwhen01', 'ShowText', 'text'),
          out('cmp_tkwher01', 'TheatreText', 'text'),
          out('cmp_tkseat01', 'SeatsText'),
          out('cmp_tkcode01', 'BookingCode'),
          out('cmp_tkamnt01', 'AmountText'),
          out('cmp_tkqr0001', 'QrValue'),
          out('cmp_tkqr0001', 'ShowQr', 'visible'),
          out('cmp_tknote01', 'NoteText', 'text'),
          out('cmp_tkcanc01', 'ShowCancel', 'visible'),
        ],
        'event',
      ),
      ds('bnd_tkcanc01', SP.cancel, booking),
    ],
    components: [
      card('cmp_tkcard01', 'ticketCard', [
        node('cmp_tkstat01', 'StatusBadge', 'statusBadge', { value: '', tone: 'auto', size: 'md', icon: 'ticket-perforated' }),
        node('cmp_tktitl01', 'Text', 'movieTitle', { text: '', variant: 'heading2' }, { style: { marginTop: 6 } }),
        node('cmp_tkwhen01', 'Text', 'showWhen', { text: '', variant: 'body', icon: 'clock', iconPosition: 'left' }),
        node('cmp_tkwher01', 'Text', 'showWhere', { text: '', variant: 'caption', icon: 'camera-reels', iconPosition: 'left' }),
        node(
          'cmp_tkrow001',
          'Container',
          'ticketFacts',
          { direction: 'horizontal', border: false, justifyContent: 'space-between' },
          {
            style: { marginTop: 8 },
            children: [
              node('cmp_tkseat01', 'DisplayField', 'seatsField', { label: 'Seats', value: '', format: 'text' }, { style: { fontWeight: '700', color: INK } }),
              node('cmp_tkcode01', 'DisplayField', 'bookingCode', { label: 'Booking ID', value: '', format: 'text' }, { style: { fontWeight: '700', color: INK } }),
            ],
          },
        ),
        node('cmp_tkamnt01', 'DisplayField', 'amountField', { label: 'Amount', value: '', format: 'text' }),
        node('cmp_tkqr0001', 'BarcodeGenerate', 'entryQr', { label: '', value: '', format: 'qr', size: 190, showValue: false }, { style: { alignSelf: 'center', marginTop: 10 } }),
        node('cmp_tknote01', 'Text', 'noteText', { text: '', variant: 'caption' }, { style: { textAlign: 'center', marginTop: 6 } }),
      ]),
      node('cmp_tkcanc01', 'Button', 'cancelButton', { text: 'Cancel booking', variant: 'danger', fullWidth: true, icon: 'x-circle' }, { common: hidden, events: { onPress: 'wf_tkcanc01' }, style: { marginTop: 10 } }),
      bottomBar('cmp_tkbar001', [
        node('cmp_tkhome01', 'Button', 'moviesButton', { text: 'Book another movie', variant: 'primary', fullWidth: true, icon: 'film' }, { events: { onPress: 'wf_tkhome01' } }),
        node('cmp_tklist01', 'Button', 'bookingsButton', { text: 'My bookings', variant: 'secondary', fullWidth: true, icon: 'ticket-detailed' }, { events: { onPress: 'wf_tklist01' } }),
      ]),
    ],
    workflows: [
      loadFlow('wf_tkload01', 'Load ticket', 'tk', ['bnd_tkbook01'], 'Ticket not loaded'),
      {
        id: 'wf_tkcanc01',
        name: 'Cancel booking',
        start: 'act_tkcnf001',
        nodes: [
          { id: 'act_tkcnf001', action: 'Confirm', args: { title: 'Cancel booking', message: 'Cancel this booking? The ticket amount is refunded; the convenience fee is not.', okText: 'Cancel booking', cancelText: 'Keep it' }, next: 'act_tkcall01' },
          callAndCheck('act_tkcall01', 'bnd_tkcanc01', { failTitle: 'Not cancelled' }, 'act_tkref001'),
          { id: 'act_tkref001', action: 'Refresh', args: { dataSourceId: 'bnd_tkbook01' } },
        ],
      },
      { id: 'wf_tkhome01', name: 'Book another movie', start: 'act_tknav001', nodes: [nav('act_tknav001', 'home', {}, 'reset')] },
      { id: 'wf_tklist01', name: 'My bookings', start: 'act_tknav002', nodes: [nav('act_tknav002', 'mybookings')] },
    ],
  };
}

function myBookingsDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, rows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: { title: 'My bookings', routeName: 'mybookings', isInitial: false, parameters: [], events: { onLoad: null, onFocus: 'wf_mbload01' } },
    variables: [],
    dataSources: [ds('bnd_mblist01', SP.bookings, [], [rows('cmp_mblist01')], 'event')],
    components: [
      node(
        'cmp_mblist01',
        'CardList',
        'bookingList',
        { title: '', titleField: 'Title', subtitleField: 'SubTitle', descriptionField: 'InfoText', statusField: 'StatusText', keyField: 'BookingID', layout: 'card', showChevron: true, emptyText: 'No bookings yet. Pick a movie to book your first show.' },
        { events: { onItemPress: 'wf_mbopen01' } },
      ),
    ],
    workflows: [
      loadFlow('wf_mbload01', 'Load bookings', 'mb', ['bnd_mblist01'], 'Bookings not loaded'),
      { id: 'wf_mbopen01', name: 'Open ticket', start: 'act_mbnav001', nodes: [nav('act_mbnav001', 'ticket', { bookingId: { type: 'eventArg', path: 'row.BookingID' } })] },
    ],
  };
}

const SCREEN_BUILDERS = [
  { key: 'login', name: 'Sign In', description: 'Mobile number (and name for new customers).', build: loginDesign },
  { key: 'home', name: 'Movies', description: 'Now showing, search, next booked show and My bookings.', build: homeDesign },
  { key: 'shows', name: 'Shows', description: 'Movie details, date and show times with seats left.', build: showsDesign },
  { key: 'seats', name: 'Select Seats', description: 'Seat Map: classes, prices, sold seats, up to 6 seats; seats are held for 7 minutes.', build: seatsDesign },
  { key: 'summary', name: 'Booking Summary', description: 'Seats, bill (tickets, fee, GST), hold timer, payment method and Pay.', build: summaryDesign },
  { key: 'ticket', name: 'Ticket', description: 'Entry QR, show, seats, booking ID; cancel up to 2 hours before the show.', build: ticketDesign },
  { key: 'mybookings', name: 'My Bookings', description: 'Upcoming, watched and cancelled bookings.', build: myBookingsDesign },
];

module.exports = { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, APP_SIGN_IN, PROCEDURES, SP };
