'use strict';
/**
 * QuickBite food order demo: Design JSON for the screens, built the same way the Screen Designer saves them.
 *   connectionId : project SQL connection that holds the demo procedures (sql/FoodOrder.sql)
 *   masters      : { AdapterKey: ComponentID } of Published master components
 *   schema       : schema of the procedures (default dbo)
 *
 * Sign In (mobile) -> Verify OTP -> Restaurants (search, active order banner) -> Menu (tap to add, View cart bar)
 * -> Cart (bill, address, payment, Place order) -> Track Order (Tracking Map, live status, timeline)
 * -> Rate Order (food and delivery stars, remarks)
 */
const SP = {
  otpSend: 'MobileCodeSample_FD_Otp_Send_sp',
  otpVerify: 'MobileCodeSample_FD_Otp_Verify_sp',
  home: 'MobileCodeSample_FD_Home_Get_sp',
  restaurants: 'MobileCodeSample_FD_Restaurant_List_sp',
  restaurant: 'MobileCodeSample_FD_Restaurant_Get_sp',
  menu: 'MobileCodeSample_FD_Menu_List_sp',
  cartAdd: 'MobileCodeSample_FD_Cart_Add_sp',
  cartRemove: 'MobileCodeSample_FD_Cart_Remove_sp',
  cart: 'MobileCodeSample_FD_Cart_Get_sp',
  cartSummary: 'MobileCodeSample_FD_Cart_Summary_sp',
  place: 'MobileCodeSample_FD_Order_Place_sp',
  track: 'MobileCodeSample_FD_Order_Track_sp',
  steps: 'MobileCodeSample_FD_Order_Steps_sp',
  rate: 'MobileCodeSample_FD_Order_Rate_sp',
};
const PROCEDURES = Object.values(SP);

const ORANGE = '#e8630a';
const SOFT = '#fff1e6';
const INK = '#2b1d12';

/** App Theme: Sunset Orange, rounded buttons, filled inputs, orange title bar. */
const APP_THEME = {
  preset: 'sunset',
  fontSize: 'normal',
  density: 'comfortable',
  radius: 12,
  buttonShape: 'rounded',
  buttonStyle: 'filled',
  inputStyle: 'filled',
  headerStyle: 'primary',
  centerTitle: false,
};

const ERROR_TEXT = { type: 'formula', expr: 'error.message' };
const param = (name) => ({ type: 'screenParam', name });
const row0 = (column) => ({ type: 'response', path: `$.resultSets[0].rows[0].${column}` });
const formula = (expr) => ({ type: 'formula', expr });
const variable = (id) => ({ type: 'variable', id });
const hidden = { visible: false };

function builders(masters, connectionId, schema) {
  const node = (id, type, name, props, extra = {}) => {
    const masterComponentId = masters[type];
    if (!masterComponentId) throw new Error(`No Published master component for ${type}. Ask the Admin to publish it.`);
    return { id, type, name, masterComponentId, props, ...extra };
  };
  const comp = (id, property = 'value') => ({ type: 'component', id, property });
  const op = (name) => `${connectionId}:${schema}.${name}`;
  const ds = (id, sp, inputs, outputs = [], loadOn = 'manual') => ({ id, kind: 'gateway', operationId: op(sp), inputs, outputs, loadOn });
  const out = (component, column, property = 'value') => ({ resultSet: 0, path: `$[0].${column}`, target: { component, property } });
  const rows = (component) => ({ resultSet: 0, path: '$', target: { component, property: 'rows' } });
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
const customerParams = [
  { name: 'customerId', type: 'number', required: true },
  { name: 'customerName', type: 'string', required: false },
];
const goHome = (id) => ({ id, action: 'Navigate', args: { routeName: 'home', mode: 'reset', params: { customerId: param('customerId') } } });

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
      background: { color: '#ffffff', gradientTo: SOFT, gradientDirection: 'vertical', decoration: 'waveTop', decorationColor: '#ffb27a', decorationColor2: ORANGE },
    },
    variables: [],
    dataSources: [ds('bnd_lgotp001', SP.otpSend, [{ param: 'Mobile', from: comp('cmp_lgmob001') }])],
    components: [
      node(
        'cmp_lglogo01',
        'Icon',
        'appBadge',
        { name: 'basket2-fill', size: 48, label: 'QuickBite' },
        { style: { color: ORANGE, backgroundColor: '#ffffff', borderRadius: 999, paddingVertical: 20, paddingHorizontal: 20, alignSelf: 'center', marginTop: 60, borderWidth: 1, borderColor: '#ffd9bd' } },
      ),
      node('cmp_lgtitl01', 'Text', 'titleText', { text: 'QuickBite', variant: 'heading1' }, { style: { textAlign: 'center', marginTop: 14, color: INK } }),
      node('cmp_lgsub001', 'Text', 'subtitleText', { text: 'Food from your favourite restaurants, delivered fast', variant: 'caption' }, { style: { textAlign: 'center', marginBottom: 18 } }),
      node(
        'cmp_lgcard01',
        'Container',
        'signInCard',
        { direction: 'vertical', border: true },
        {
          style: { borderRadius: 16, paddingVertical: 16, paddingHorizontal: 16, backgroundColor: '#ffffff' },
          children: [
            node('cmp_lghead01', 'Text', 'cardTitle', { text: 'Login or sign up', variant: 'heading3' }),
            node('cmp_lgmob001', 'TextBox', 'mobileBox', {
              label: 'Mobile number',
              placeholder: '10-digit mobile number',
              inputType: 'phone',
              required: true,
              maxLength: 10,
              minLength: 10,
              icon: 'phone',
              iconPosition: 'left',
            }),
            node(
              'cmp_lgsend01',
              'Button',
              'getOtpButton',
              { text: 'Get OTP', variant: 'primary', fullWidth: true, icon: 'arrow-right', iconPosition: 'right' },
              { events: { onPress: 'wf_lgsend01' }, style: { marginTop: 8 } },
            ),
            node('cmp_lgterm01', 'Text', 'termsText', { text: 'By continuing, you agree to the demo terms. We only use your number to sign you in.', variant: 'caption' }, { style: { textAlign: 'center', marginTop: 6 } }),
          ],
        },
      ),
      node('cmp_lgfoot01', 'Text', 'footerText', { text: 'Demo: use any 10-digit number, e.g. 9876543210. No SMS is sent; the OTP is shown on the next screen.', variant: 'caption' }, { style: { textAlign: 'center', marginTop: 16 } }),
    ],
    workflows: [
      {
        id: 'wf_lgsend01',
        name: 'Get OTP',
        start: 'act_lgval001',
        nodes: [
          { id: 'act_lgval001', action: 'Validate', args: {}, next: 'act_lgcall01', onError: 'act_lgvmsg01' },
          { id: 'act_lgvmsg01', action: 'ShowMessage', args: { kind: 'toast', message: 'Enter your 10-digit mobile number.' } },
          callAndCheck('act_lgcall01', 'bnd_lgotp001', { failTitle: 'OTP not sent' }, 'act_lgnav001'),
          { id: 'act_lgnav001', action: 'Navigate', args: { routeName: 'otp', mode: 'push', params: { mobile: row0('Mobile'), demoOtp: row0('DemoOtp') } } },
        ],
      },
    ],
  };
}

function otpDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Verify OTP',
      routeName: 'otp',
      isInitial: false,
      parameters: [
        { name: 'mobile', type: 'string', required: true },
        { name: 'demoOtp', type: 'string', required: false },
      ],
      events: { onLoad: null, onFocus: null },
    },
    variables: [],
    dataSources: [
      ds('bnd_otpver01', SP.otpVerify, [
        { param: 'Mobile', from: param('mobile') },
        { param: 'Otp', from: comp('cmp_otpcode1') },
      ]),
      ds('bnd_otpres01', SP.otpSend, [{ param: 'Mobile', from: param('mobile') }]),
    ],
    components: [
      node('cmp_otpicon1', 'Icon', 'lockIcon', { name: 'shield-lock', size: 40, label: 'Verify' }, { style: { color: ORANGE, alignSelf: 'center', marginTop: 24 } }),
      node('cmp_otphead1', 'Text', 'heading', { text: 'Enter verification code', variant: 'heading2' }, { style: { textAlign: 'center', marginTop: 8 } }),
      node('cmp_otpsub01', 'Text', 'sentTo', { text: formula("'We sent a 4-digit code to +91 ' + params.mobile"), variant: 'caption' }, { style: { textAlign: 'center', marginBottom: 12 } }),
      node(
        'cmp_otpcode1',
        'OTPInput',
        'otpBox',
        { label: '', length: 4, codeType: 'numeric', secure: false, required: true, autoFocus: true, autoSubmit: true, cellSize: 56 },
        { events: { onComplete: 'wf_otpver01' }, style: { alignSelf: 'center' } },
      ),
      node(
        'cmp_otpdmbx1',
        'Container',
        'demoHintBox',
        { direction: 'vertical', border: false, alignItems: 'center' },
        {
          style: { backgroundColor: SOFT, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginTop: 10 },
          children: [node('cmp_otpdemo1', 'Text', 'demoHint', { text: formula("'Demo OTP: ' + params.demoOtp"), variant: 'body' }, { style: { color: '#8a3c00', textAlign: 'center', fontWeight: '600' } })],
        },
      ),
      node(
        'cmp_otpver02',
        'Button',
        'verifyButton',
        { text: 'Verify and continue', variant: 'primary', fullWidth: true, icon: 'check2-circle' },
        { events: { onPress: 'wf_otpver01' }, style: { marginTop: 12 } },
      ),
      node('cmp_otpres02', 'Button', 'resendButton', { text: 'Resend OTP', variant: 'secondary', fullWidth: true, icon: 'arrow-repeat' }, { events: { onPress: 'wf_otpres01' } }),
    ],
    workflows: [
      {
        id: 'wf_otpver01',
        name: 'Verify OTP',
        start: 'act_otpval01',
        nodes: [
          { id: 'act_otpval01', action: 'Validate', args: {}, next: 'act_otpcal01', onError: 'act_otpvms01' },
          { id: 'act_otpvms01', action: 'ShowMessage', args: { kind: 'toast', message: 'Enter the 4-digit code.' } },
          callAndCheck('act_otpcal01', 'bnd_otpver01', { failTitle: 'OTP not verified' }, 'act_otpnav01'),
          {
            id: 'act_otpnav01',
            action: 'Navigate',
            args: { routeName: 'home', mode: 'reset', params: { customerId: row0('CustomerID'), customerName: row0('CustomerName') } },
          },
        ],
      },
      {
        id: 'wf_otpres01',
        name: 'Resend OTP',
        start: 'act_otprcl01',
        nodes: [
          callAndCheck('act_otprcl01', 'bnd_otpres01', { failTitle: 'OTP not sent' }, 'act_otprst01'),
          // Open the screen again with the new demo code (the code boxes start empty).
          { id: 'act_otprst01', action: 'Navigate', args: { routeName: 'otp', mode: 'replace', params: { mobile: param('mobile'), demoOtp: row0('DemoOtp') } } },
        ],
      },
    ],
  };
}

function homeDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, rows } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'QuickBite',
      routeName: 'home',
      isInitial: false,
      parameters: customerParams,
      events: { onLoad: null, onFocus: 'wf_hmload01' },
      hideHeader: true,
      background: { color: '#fffaf6' },
    },
    variables: [],
    dataSources: [
      ds(
        'bnd_hmhome01',
        SP.home,
        [{ param: 'CustomerID', from: param('customerId') }],
        [
          out('cmp_hmgreet1', 'Greeting', 'text'),
          out('cmp_hmaddr01', 'AddressText', 'text'),
          out('cmp_hmactx01', 'ActiveOrderText', 'text'),
          out('cmp_hmaoid01', 'ActiveOrderID'),
          out('cmp_hmact001', 'ShowActiveOrder', 'visible'),
        ],
        'event',
      ),
      ds('bnd_hmlist01', SP.restaurants, [{ param: 'Search', from: comp('cmp_hmsrch01') }], [rows('cmp_hmlist01')], 'event'),
    ],
    components: [
      node(
        'cmp_hmtop001',
        'Container',
        'topBar',
        { direction: 'vertical', border: false, dock: 'top' },
        {
          style: { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 14, marginTop: 8 },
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
            node('cmp_hmdlv001', 'Text', 'deliverTo', { text: 'Deliver to', variant: 'caption' }, { style: { color: '#ffe3cf' } }),
            node('cmp_hmaddr01', 'Text', 'addressText', { text: '', variant: 'body', icon: 'geo-alt-fill', iconPosition: 'left', numberOfLines: 2 }, { style: { color: '#ffffff', fontWeight: '600' } }),
            node('cmp_hmsrch01', 'SearchBox', 'searchBox', { placeholder: 'Search restaurants or dishes', debounceMs: 400, minLength: 0, icon: 'search' }, { events: { onSearch: 'wf_hmsrch01' }, style: { marginTop: 10 } }),
          ],
        },
      ),
      // Active order banner: shown while an order is on its way (or waiting for a rating).
      node(
        'cmp_hmact001',
        'Container',
        'activeOrderBanner',
        { direction: 'vertical', border: true },
        {
          common: hidden,
          style: { backgroundColor: '#ffffff', borderColor: '#ffc59b', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
          children: [
            node('cmp_hmactx01', 'Text', 'activeOrderText', { text: '', variant: 'body', icon: 'scooter', iconPosition: 'left' }, { events: { onPress: 'wf_hmtrk001' }, style: { color: INK, fontWeight: '600' } }),
            node('cmp_hmaoid01', 'DisplayField', 'activeOrderId', { label: '', value: '', format: 'text' }, { common: hidden }),
          ],
        },
      ),
      node('cmp_hmhead01', 'Text', 'listHeading', { text: 'Restaurants near you', variant: 'heading3' }, { style: { marginTop: 6 } }),
      node(
        'cmp_hmlist01',
        'CardList',
        'restaurantList',
        {
          title: '',
          titleField: 'RestaurantName',
          subtitleField: 'SubTitle',
          descriptionField: 'InfoText',
          statusField: 'OfferText',
          imageField: 'ImageUrl',
          keyField: 'RestaurantID',
          layout: 'card',
          showChevron: true,
          emptyText: 'No restaurants match your search.',
        },
        { events: { onItemPress: 'wf_hmopen01' } },
      ),
    ],
    workflows: [
      loadFlow('wf_hmload01', 'Load home', 'hm', ['bnd_hmhome01', 'bnd_hmlist01'], 'Restaurants not loaded'),
      {
        id: 'wf_hmsrch01',
        name: 'Search',
        start: 'act_hmsrf001',
        nodes: [
          { id: 'act_hmsrf001', action: 'Refresh', args: { dataSourceId: 'bnd_hmlist01' }, onError: 'act_hmserr01' },
          { id: 'act_hmserr01', action: 'ShowMessage', args: { kind: 'alert', title: 'Search failed', message: ERROR_TEXT } },
        ],
      },
      {
        id: 'wf_hmopen01',
        name: 'Open restaurant',
        start: 'act_hmnav001',
        nodes: [
          {
            id: 'act_hmnav001',
            action: 'Navigate',
            args: { routeName: 'menu', mode: 'push', params: { restaurantId: { type: 'eventArg', path: 'row.RestaurantID' }, customerId: param('customerId') } },
          },
        ],
      },
      {
        id: 'wf_hmtrk001',
        name: 'Track active order',
        start: 'act_hmnav002',
        nodes: [{ id: 'act_hmnav002', action: 'Navigate', args: { routeName: 'track', mode: 'push', params: { orderId: comp('cmp_hmaoid01'), customerId: param('customerId') } } }],
      },
      { id: 'wf_hmout001', name: 'Sign out', start: 'act_hmout001', nodes: [{ id: 'act_hmout001', action: 'Navigate', args: { routeName: 'login', mode: 'reset' } }] },
    ],
  };
}

function menuDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, rows } = builders(masters, connectionId, schema);
  const ids = [
    { param: 'RestaurantID', from: param('restaurantId') },
    { param: 'CustomerID', from: param('customerId') },
  ];
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Menu',
      routeName: 'menu',
      isInitial: false,
      parameters: [
        { name: 'restaurantId', type: 'number', required: true },
        { name: 'customerId', type: 'number', required: true },
      ],
      events: { onLoad: null, onFocus: 'wf_mnload01' },
    },
    variables: [{ id: 'var_itemId', type: 'number', defaultValue: null }],
    dataSources: [
      ds(
        'bnd_mnrest01',
        SP.restaurant,
        ids,
        [
          out('cmp_mncovr01', 'ImageUrl', 'source'),
          out('cmp_mnname01', 'RestaurantName', 'text'),
          out('cmp_mncuis01', 'Cuisine', 'text'),
          out('cmp_mninfo01', 'InfoText', 'text'),
          out('cmp_mnoffr01', 'OfferText'),
          out('cmp_mncart02', 'CartText', 'text'),
          out('cmp_mncart01', 'ShowCartBar', 'visible'),
        ],
        'event',
      ),
      ds('bnd_mnlist01', SP.menu, ids, [rows('cmp_mnlist01')], 'event'),
      ds('bnd_mnadd001', SP.cartAdd, [
        { param: 'CustomerID', from: param('customerId') },
        { param: 'ItemID', from: variable('var_itemId') },
      ]),
    ],
    components: [
      node(
        'cmp_mnhead01',
        'Container',
        'restaurantCard',
        { direction: 'vertical', border: true },
        {
          style: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: '#ffffff' },
          children: [
            node('cmp_mncovr01', 'Image', 'restaurantCover', { source: '', alt: 'Restaurant', aspectRatio: '2:1', resizeMode: 'cover' }, { style: { borderRadius: 12, marginBottom: 8 } }),
            node('cmp_mnname01', 'Text', 'restaurantName', { text: '', variant: 'heading2' }),
            node('cmp_mncuis01', 'Text', 'cuisineText', { text: '', variant: 'caption' }),
            node('cmp_mninfo01', 'Text', 'infoText', { text: '', variant: 'body' }, { style: { marginTop: 6, fontWeight: '600', color: INK } }),
            node('cmp_mnoffr01', 'StatusBadge', 'offerBadge', { value: '', tone: 'warning', size: 'md', icon: 'fire' }),
          ],
        },
      ),
      node('cmp_mnhint01', 'Text', 'menuHint', { text: 'Menu - tap an item to add it to your cart', variant: 'caption' }, { style: { marginTop: 6 } }),
      node(
        'cmp_mnlist01',
        'CardList',
        'menuList',
        {
          title: '',
          titleField: 'ItemName',
          subtitleField: 'SubTitle',
          descriptionField: 'Description',
          statusField: 'VegText',
          rightField: 'ActionText',
          imageField: 'ImageUrl',
          keyField: 'ItemID',
          layout: 'card',
          showChevron: false,
          emptyText: 'No items on the menu.',
        },
        { events: { onItemPress: 'wf_mnadd001' } },
      ),
      node(
        'cmp_mncart01',
        'Container',
        'cartBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        {
          common: hidden,
          children: [node('cmp_mncart02', 'Button', 'viewCartButton', { text: 'View cart', variant: 'primary', fullWidth: true, icon: 'cart3', iconPosition: 'left' }, { events: { onPress: 'wf_mncart01' } })],
        },
      ),
    ],
    workflows: [
      loadFlow('wf_mnload01', 'Load menu', 'mn', ['bnd_mnrest01', 'bnd_mnlist01'], 'Menu not loaded'),
      {
        id: 'wf_mnadd001',
        name: 'Add to cart',
        start: 'act_mnset001',
        nodes: [
          { id: 'act_mnset001', action: 'SetVariable', args: { variable: 'var_itemId', value: { type: 'eventArg', path: 'row.ItemID' } }, next: 'act_mncall01' },
          callAndCheck('act_mncall01', 'bnd_mnadd001', { failTitle: 'Not added' }, 'act_mnref001'),
          { id: 'act_mnref001', action: 'Refresh', args: { dataSourceId: 'bnd_mnrest01' }, next: 'act_mnref002' },
          { id: 'act_mnref002', action: 'Refresh', args: { dataSourceId: 'bnd_mnlist01' } },
        ],
      },
      {
        id: 'wf_mncart01',
        name: 'View cart',
        start: 'act_mnnav001',
        nodes: [{ id: 'act_mnnav001', action: 'Navigate', args: { routeName: 'cart', mode: 'push', params: { customerId: param('customerId') } } }],
      },
    ],
  };
}

function cartDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds, out, rows } = builders(masters, connectionId, schema);
  const cust = [{ param: 'CustomerID', from: param('customerId') }];
  const bill = (id, name, label, icon, bold) =>
    node(id, 'DisplayField', name, { label, value: '', format: 'text', icon, iconPosition: 'left' }, bold ? { style: { fontWeight: '700', color: INK } } : {});
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Cart',
      routeName: 'cart',
      isInitial: false,
      parameters: [{ name: 'customerId', type: 'number', required: true }],
      events: { onLoad: null, onFocus: 'wf_ctload01' },
    },
    variables: [{ id: 'var_itemId', type: 'number', defaultValue: null }],
    dataSources: [
      ds('bnd_ctlist01', SP.cart, cust, [rows('cmp_ctlist01')], 'event'),
      ds(
        'bnd_ctsumm01',
        SP.cartSummary,
        cust,
        [
          out('cmp_ctrest01', 'RestaurantName', 'text'),
          out('cmp_ctitem01', 'ItemTotalText'),
          out('cmp_ctfee001', 'DeliveryFeeText'),
          out('cmp_cttax001', 'TaxText'),
          out('cmp_ctpay001', 'ToPayText'),
          out('cmp_ctaddr01', 'Address'),
          out('cmp_ctplace2', 'PlaceText', 'text'),
          out('cmp_ctbill01', 'ShowPlace', 'visible'),
          out('cmp_ctdlv001', 'ShowPlace', 'visible'),
          out('cmp_ctplace1', 'ShowPlace', 'visible'),
          out('cmp_cthint01', 'ShowPlace', 'visible'),
          out('cmp_ctempt01', 'ShowEmpty', 'visible'),
        ],
        'event',
      ),
      ds('bnd_ctrem001', SP.cartRemove, [...cust, { param: 'ItemID', from: variable('var_itemId') }]),
      ds('bnd_ctplace1', SP.place, [
        ...cust,
        { param: 'Address', from: comp('cmp_ctaddr01') },
        { param: 'PaymentMode', from: comp('cmp_ctpaym01') },
        { param: 'Instructions', from: comp('cmp_ctnote01') },
      ]),
    ],
    components: [
      node('cmp_ctrest01', 'Text', 'restaurantName', { text: '', variant: 'heading2', icon: 'shop', iconPosition: 'left' }),
      node('cmp_cthint01', 'Text', 'removeHint', { text: 'Tap an item to remove one.', variant: 'caption' }, { common: hidden }),
      node('cmp_ctlist01', 'CardList', 'cartList', {
        title: '',
        titleField: 'ItemName',
        subtitleField: 'SubTitle',
        statusField: 'VegText',
        rightField: 'AmountText',
        imageField: 'ImageUrl',
        keyField: 'ItemID',
        layout: 'list',
        showChevron: false,
        emptyText: '',
      }, { events: { onItemPress: 'wf_ctrem001' } }),
      node(
        'cmp_ctempt01',
        'Container',
        'emptyCart',
        { direction: 'vertical', border: false, alignItems: 'center' },
        {
          common: hidden,
          style: { paddingVertical: 24 },
          children: [
            node('cmp_ctemic01', 'Icon', 'emptyIcon', { name: 'cart3', size: 48, label: 'Empty cart' }, { style: { color: '#f0a571' } }),
            node('cmp_ctemtx01', 'Text', 'emptyText', { text: 'Your cart is empty. Add something tasty!', variant: 'body' }, { style: { textAlign: 'center', marginTop: 8 } }),
            node('cmp_ctembt01', 'Button', 'browseButton', { text: 'Browse restaurants', variant: 'secondary', icon: 'shop' }, { events: { onPress: 'wf_cthome01' }, style: { marginTop: 8 } }),
          ],
        },
      ),
      node(
        'cmp_ctbill01',
        'Container',
        'billCard',
        { direction: 'vertical', border: true },
        {
          common: hidden,
          style: { borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#ffffff' },
          children: [
            node('cmp_ctbilh01', 'Text', 'billTitle', { text: 'Bill details', variant: 'heading3', icon: 'receipt', iconPosition: 'left' }),
            bill('cmp_ctitem01', 'itemTotal', 'Item total', 'bag'),
            bill('cmp_ctfee001', 'deliveryFee', 'Delivery fee', 'scooter'),
            bill('cmp_cttax001', 'taxes', 'Taxes (5%)', 'percent'),
            bill('cmp_ctpay001', 'toPay', 'To pay', 'cash-coin', true),
          ],
        },
      ),
      node(
        'cmp_ctdlv001',
        'Container',
        'deliveryCard',
        { direction: 'vertical', border: true },
        {
          common: hidden,
          style: { borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#ffffff' },
          children: [
            node('cmp_ctdlvh01', 'Text', 'deliveryTitle', { text: 'Delivery', variant: 'heading3', icon: 'geo-alt-fill', iconPosition: 'left' }),
            node('cmp_ctaddr01', 'TextBox', 'addressBox', { label: 'Delivery address', placeholder: 'House / flat, street, area, city', inputType: 'multiline', required: true, minLength: 10, maxLength: 300 }),
            node('cmp_ctnote01', 'TextBox', 'notesBox', { label: 'Instructions for the rider (optional)', placeholder: 'e.g. Ring the bell, leave at the door', inputType: 'text', maxLength: 200 }),
            node('cmp_ctpaym01', 'RadioGroup', 'paymentChoice', {
              label: 'Payment',
              options: {
                source: 'static',
                items: [
                  { value: 'COD', label: 'Cash on delivery' },
                  { value: 'UPI', label: 'UPI (demo)' },
                ],
              },
              direction: 'horizontal',
              defaultValue: 'COD',
              required: true,
            }),
          ],
        },
      ),
      node(
        'cmp_ctplace1',
        'Container',
        'placeBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        {
          common: hidden,
          children: [node('cmp_ctplace2', 'Button', 'placeOrderButton', { text: 'Place order', variant: 'primary', fullWidth: true, icon: 'bag-check-fill' }, { events: { onPress: 'wf_ctplace1' } })],
        },
      ),
    ],
    workflows: [
      loadFlow('wf_ctload01', 'Load cart', 'ct', ['bnd_ctlist01', 'bnd_ctsumm01'], 'Cart not loaded'),
      {
        id: 'wf_ctrem001',
        name: 'Remove one',
        start: 'act_ctset001',
        nodes: [
          { id: 'act_ctset001', action: 'SetVariable', args: { variable: 'var_itemId', value: { type: 'eventArg', path: 'row.ItemID' } }, next: 'act_ctcall01' },
          callAndCheck('act_ctcall01', 'bnd_ctrem001', { failTitle: 'Not removed' }, 'act_ctref001'),
          { id: 'act_ctref001', action: 'Refresh', args: { dataSourceId: 'bnd_ctlist01' }, next: 'act_ctref002' },
          { id: 'act_ctref002', action: 'Refresh', args: { dataSourceId: 'bnd_ctsumm01' } },
        ],
      },
      {
        id: 'wf_ctplace1',
        name: 'Place order',
        start: 'act_ctval001',
        nodes: [
          { id: 'act_ctval001', action: 'Validate', args: {}, next: 'act_ctcall02', onError: 'act_ctvms001' },
          { id: 'act_ctvms001', action: 'ShowMessage', args: { kind: 'toast', message: 'Enter the delivery address and choose how to pay.' } },
          callAndCheck('act_ctcall02', 'bnd_ctplace1', { failTitle: 'Order not placed' }, 'act_ctnav001'),
          {
            id: 'act_ctnav001',
            action: 'Navigate',
            args: { routeName: 'track', mode: 'reset', params: { orderId: row0('OrderID'), customerId: param('customerId') } },
          },
        ],
      },
      { id: 'wf_cthome01', name: 'Browse restaurants', start: 'act_cthome01', nodes: [goHome('act_cthome01')] },
    ],
  };
}

function trackDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, ds, out, rows } = builders(masters, connectionId, schema);
  const detail = (id, name, label, icon) => node(id, 'DisplayField', name, { label, value: '', format: 'text', icon, iconPosition: 'left' });
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Track Order',
      routeName: 'track',
      isInitial: false,
      parameters: [
        { name: 'orderId', type: 'number', required: true },
        { name: 'customerId', type: 'number', required: true },
      ],
      events: { onLoad: null, onFocus: 'wf_tkload01' },
    },
    variables: [],
    dataSources: [
      ds(
        'bnd_tkget001',
        SP.track,
        [
          { param: 'OrderID', from: param('orderId') },
          { param: 'CustomerID', from: param('customerId') },
        ],
        [
          out('cmp_tkstat01', 'StatusText'),
          out('cmp_tkdetl01', 'DetailText', 'text'),
          out('cmp_tkordn01', 'OrderNo', 'text'),
          out('cmp_tkrest01', 'RestaurantName', 'text'),
          out('cmp_tkmap001', 'Progress', 'progress'),
          out('cmp_tkmap001', 'RouteNo', 'routeNo'),
          out('cmp_tkmap001', 'EtaText', 'etaText'),
          out('cmp_tkmap001', 'StartLabel', 'restaurantLabel'),
          out('cmp_tkmap001', 'HomeLabel', 'homeLabel'),
          out('cmp_tkmap001', 'RiderLabel', 'riderLabel'),
          out('cmp_tkmap001', 'ShowRider', 'showRider'),
          out('cmp_tkitem01', 'ItemsText'),
          out('cmp_tkpay001', 'PaymentText'),
          out('cmp_tkaddr01', 'Address'),
          out('cmp_tkrate01', 'ShowRate', 'visible'),
          out('cmp_tkratd01', 'RatedText', 'text'),
          out('cmp_tkratd01', 'ShowRated', 'visible'),
        ],
        'event',
      ),
      ds('bnd_tkstep01', SP.steps, [{ param: 'OrderID', from: param('orderId') }], [rows('cmp_tkstep01')], 'event'),
    ],
    components: [
      node(
        'cmp_tkhead01',
        'Container',
        'statusCard',
        { direction: 'vertical', border: true },
        {
          style: { borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#ffffff' },
          children: [
            node(
              'cmp_tkrow001',
              'Container',
              'statusRow',
              { direction: 'horizontal', border: false, justifyContent: 'space-between', alignItems: 'center' },
              {
                children: [
                  node('cmp_tkordn01', 'Text', 'orderNo', { text: '', variant: 'caption', icon: 'receipt', iconPosition: 'left' }),
                  node('cmp_tkstat01', 'StatusBadge', 'statusBadge', { value: '', tone: 'auto', size: 'md' }),
                ],
              },
            ),
            node('cmp_tkrest01', 'Text', 'restaurantName', { text: '', variant: 'heading3' }),
            node('cmp_tkdetl01', 'Text', 'detailText', { text: '', variant: 'body' }, { style: { color: INK } }),
          ],
        },
      ),
      node(
        'cmp_tkmap001',
        'TrackingMap',
        'trackingMap',
        { progress: 0, routeNo: 1, restaurantLabel: 'Restaurant', homeLabel: 'Home', riderLabel: '', etaText: '', showRider: false, refreshSeconds: 5 },
        { events: { onTick: 'wf_tkload01' } },
      ),
      node('cmp_tkrate01', 'Button', 'rateButton', { text: 'Rate your order', variant: 'primary', fullWidth: true, icon: 'star-fill' }, { common: hidden, events: { onPress: 'wf_tkrate01' } }),
      node(
        'cmp_tkratd01',
        'Text',
        'ratedText',
        { text: '', variant: 'body' },
        { common: hidden, style: { backgroundColor: SOFT, color: '#8a3c00', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 } },
      ),
      node('cmp_tkstep01', 'Workflow', 'statusTimeline', {
        title: 'Order status',
        nameField: 'StepText',
        statusField: 'StepName',
        updatedTimeField: 'StepTime',
        orderField: 'StepNo',
        showOrder: true,
        emptyText: 'Waiting for the restaurant...',
      }),
      node(
        'cmp_tkdets01',
        'Accordion',
        'orderDetails',
        { title: 'Order details', defaultOpen: false, icon: 'bag' },
        {
          children: [detail('cmp_tkitem01', 'itemsField', 'Items', 'bag'), detail('cmp_tkpay001', 'paymentField', 'Bill', 'cash-coin'), detail('cmp_tkaddr01', 'addressField', 'Deliver to', 'geo-alt-fill')],
        },
      ),
      node(
        'cmp_tkbar001',
        'Container',
        'bottomBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        { children: [node('cmp_tkhome01', 'Button', 'homeButton', { text: 'Back to restaurants', variant: 'secondary', fullWidth: true, icon: 'house-door' }, { events: { onPress: 'wf_tkhome01' } })] },
      ),
    ],
    workflows: [
      loadFlow('wf_tkload01', 'Refresh status', 'tk', ['bnd_tkget001', 'bnd_tkstep01'], 'Order status not loaded'),
      {
        id: 'wf_tkrate01',
        name: 'Rate order',
        start: 'act_tknav001',
        nodes: [
          {
            id: 'act_tknav001',
            action: 'Navigate',
            args: { routeName: 'rate', mode: 'push', params: { orderId: param('orderId'), customerId: param('customerId'), restaurantName: { type: 'component', id: 'cmp_tkrest01', property: 'text' } } },
          },
        ],
      },
      { id: 'wf_tkhome01', name: 'Back to restaurants', start: 'act_tkhome01', nodes: [goHome('act_tkhome01')] },
    ],
  };
}

function rateDesign({ connectionId, masters, schema = 'dbo' }) {
  const { node, comp, ds } = builders(masters, connectionId, schema);
  return {
    schemaVersion: '1.2',
    screen: {
      title: 'Rate Order',
      routeName: 'rate',
      isInitial: false,
      parameters: [
        { name: 'orderId', type: 'number', required: true },
        { name: 'customerId', type: 'number', required: true },
        { name: 'restaurantName', type: 'string', required: false },
      ],
      events: { onLoad: null, onFocus: null },
    },
    variables: [],
    dataSources: [
      ds('bnd_rtsave01', SP.rate, [
        { param: 'OrderID', from: param('orderId') },
        { param: 'CustomerID', from: param('customerId') },
        { param: 'FoodRating', from: comp('cmp_rtfood01') },
        { param: 'DeliveryRating', from: comp('cmp_rtdlv001') },
        { param: 'Remarks', from: comp('cmp_rtrem001') },
      ]),
    ],
    components: [
      node('cmp_rticon01', 'Icon', 'starIcon', { name: 'emoji-smile', size: 44, label: 'Rate' }, { style: { color: ORANGE, alignSelf: 'center', marginTop: 16 } }),
      node('cmp_rthead01', 'Text', 'heading', { text: formula("'How was your order from ' + params.restaurantName + '?'"), variant: 'heading2' }, { style: { textAlign: 'center', marginTop: 8 } }),
      node('cmp_rtsub001', 'Text', 'subText', { text: 'Your rating helps the restaurant and the rider.', variant: 'caption' }, { style: { textAlign: 'center', marginBottom: 12 } }),
      node(
        'cmp_rtcard01',
        'Container',
        'ratingCard',
        { direction: 'vertical', border: true },
        {
          style: { borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#ffffff' },
          children: [
            node('cmp_rtfood01', 'Rating', 'foodRating', { label: 'Food', maxRating: 5, value: 0, allowHalf: false, readOnly: false, showValue: true }),
            node('cmp_rtdlv001', 'Rating', 'deliveryRating', { label: 'Delivery', maxRating: 5, value: 0, allowHalf: false, readOnly: false, showValue: true }),
            node('cmp_rtrem001', 'TextBox', 'remarksBox', { label: 'Tell us more (optional)', placeholder: 'What did you like? What can we improve?', inputType: 'multiline', maxLength: 500 }),
          ],
        },
      ),
      node(
        'cmp_rtbar001',
        'Container',
        'bottomBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        { children: [node('cmp_rtsend01', 'Button', 'submitButton', { text: 'Submit rating', variant: 'primary', fullWidth: true, icon: 'send' }, { events: { onPress: 'wf_rtsave01' } })] },
      ),
    ],
    workflows: [
      {
        id: 'wf_rtsave01',
        name: 'Submit rating',
        start: 'act_rtcall01',
        nodes: [callAndCheck('act_rtcall01', 'bnd_rtsave01', { failTitle: 'Rating not saved' }, 'act_rthome01'), goHome('act_rthome01')],
      },
    ],
  };
}

const SCREEN_BUILDERS = [
  { key: 'login', name: 'Sign In', description: 'Mobile number, then Get OTP.', build: loginDesign },
  { key: 'otp', name: 'Verify OTP', description: '4-digit OTP check (demo OTP shown on screen), Resend OTP.', build: otpDesign },
  { key: 'home', name: 'Restaurants', description: 'Delivery address, search, active order banner and the restaurant list.', build: homeDesign },
  { key: 'menu', name: 'Menu', description: 'Restaurant details and menu: tap an item to add it, View cart bar.', build: menuDesign },
  { key: 'cart', name: 'Cart', description: 'Cart items, bill, delivery address, payment and Place order.', build: cartDesign },
  { key: 'track', name: 'Track Order', description: 'Live order status on the Tracking Map, timeline and order details.', build: trackDesign },
  { key: 'rate', name: 'Rate Order', description: 'Food and delivery star ratings and remarks.', build: rateDesign },
];

module.exports = { SCREEN_BUILDERS, APP_THEME, PROCEDURES, SP, loginDesign, otpDesign, homeDesign, menuDesign, cartDesign, trackDesign, rateDesign };
