'use strict';
/**
 * Quick Cart demo (Increment 81): a cart kept in the app, with no stored procedure until the order is placed.
 * It shows app variables (shared by all screens) and the list functions of the formula language.
 *
 *   App variables (Project > App Settings > App variables):
 *     cart       array   the items in the cart: menu rows plus Qty
 *     cartCount  number  number of items (sum of Qty)
 *     cartTotal  number  amount (sum of Qty x Price)
 *
 *   Shop   : menu list (a screen variable), tap an item to add it; the bottom bar shows the count and amount.
 *   Basket : the cart list ("Rows from formula" = app.cart), tap an item to take one off, the bill,
 *            Clear cart and Place order.
 *
 *   masters : { AdapterKey: ComponentID } of Published master components
 */
const INK = '#2b1d12';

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

const APP_VARIABLES = [
  { name: 'cart', type: 'array', default: [], description: 'Items in the cart (menu row + Qty)' },
  { name: 'cartCount', type: 'number', default: 0, description: 'Number of items in the cart' },
  { name: 'cartTotal', type: 'number', default: 0, description: 'Cart amount (Qty x Price)' },
];

/** Demo menu (in a screen variable, so the demo needs no database). */
const MENU = [
  { ItemID: 1, ItemName: 'Masala Dosa', Price: 90, PriceText: '₹90', VegText: 'Veg' },
  { ItemID: 2, ItemName: 'Idli Vada (2 + 1)', Price: 70, PriceText: '₹70', VegText: 'Veg' },
  { ItemID: 3, ItemName: 'Chicken Biryani', Price: 240, PriceText: '₹240', VegText: 'Non-veg' },
  { ItemID: 4, ItemName: 'Paneer Butter Masala', Price: 210, PriceText: '₹210', VegText: 'Veg' },
  { ItemID: 5, ItemName: 'Butter Naan', Price: 45, PriceText: '₹45', VegText: 'Veg' },
  { ItemID: 6, ItemName: 'Filter Coffee', Price: 35, PriceText: '₹35', VegText: 'Veg' },
];

const DELIVERY_FEE = 30;
const TAX_PERCENT = 5;
/** Formulas for the bill (all from the app variables). */
const F = {
  barText: "app.cartCount = 0 ? 'Tap an item to add it' : 'View cart  |  ' + app.cartCount + (app.cartCount = 1 ? ' item' : ' items') + '  |  ₹' + app.cartTotal",
  itemTotal: "'Item total: ₹' + app.cartTotal",
  fee: `'Delivery fee: ₹' + (app.cartCount = 0 ? 0 : ${DELIVERY_FEE})`,
  tax: `'Taxes (${TAX_PERCENT}%): ₹' + round(app.cartTotal * ${TAX_PERCENT / 100})`,
  toPay: `app.cartCount = 0 ? 'Your cart is empty' : 'To pay: ₹' + (app.cartTotal + ${DELIVERY_FEE} + round(app.cartTotal * ${TAX_PERCENT / 100}))`,
  count: "app.cartCount + (app.cartCount = 1 ? ' item' : ' items') + ' in your cart'",
};

const formula = (expr) => ({ type: 'formula', expr });
const set = (id, variable, expr, next) => ({ id, action: 'SetVariable', args: { variable, value: formula(expr) }, ...(next ? { next } : {}) });
/** Count and amount are worked out again after every change of the cart. */
const recalc = (prefix, next) => [
  set(`act_${prefix}cnt001`, 'app_cartCount', "sum(app.cart, 'Qty')", `act_${prefix}amt001`),
  set(`act_${prefix}amt001`, 'app_cartTotal', "sumProduct(app.cart, 'Qty', 'Price')", next),
];

function builders(masters) {
  const node = (id, type, name, props, extra = {}) => {
    const masterComponentId = masters[type];
    if (!masterComponentId) throw new Error(`No Published master component for ${type}. Ask the Admin to publish it.`);
    return { id, type, name, masterComponentId, props, ...extra };
  };
  return { node };
}

function shopDesign({ masters }) {
  const { node } = builders(masters);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Quick Cart', routeName: 'shop', isInitial: true, parameters: [], events: {} },
    variables: [{ id: 'var_menu', type: 'array', default: MENU }],
    dataSources: [],
    components: [
      node('cmp_shhead01', 'Text', 'menuTitle', { text: 'Menu', variant: 'heading2' }),
      node('cmp_shhint01', 'Text', 'menuHint', { text: 'Tap an item to add it. The cart is kept in the app (app variables).', variant: 'caption' }),
      node(
        'cmp_shlist01',
        'CardList',
        'menuList',
        { rows: formula('vars.menu'), titleField: 'ItemName', subtitleField: 'VegText', rightField: 'PriceText', keyField: 'ItemID', layout: 'list', showChevron: false },
        { events: { onItemPress: 'wf_shadd001' } },
      ),
      node(
        'cmp_shbar001',
        'Container',
        'cartBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        {
          children: [
            node('cmp_shcart01', 'Button', 'viewCartButton', { text: formula(F.barText), variant: 'primary', fullWidth: true, icon: 'cart3' }, { events: { onPress: 'wf_shopen01' } }),
          ],
        },
      ),
    ],
    workflows: [
      {
        id: 'wf_shadd001',
        name: 'Add to cart',
        start: 'act_shadd001',
        nodes: [
          set('act_shadd001', 'app_cart', "addOrIncrease(app.cart, event.row, 'ItemID', 'Qty')", 'act_shcnt001'),
          ...recalc('sh', 'act_shmsg001'),
          { id: 'act_shmsg001', action: 'ShowMessage', args: { kind: 'toast', message: formula("'Added ' + event.row.ItemName + ' (' + findItem(app.cart, event.row.ItemID, 'ItemID').Qty + ' in cart)'") } },
        ],
      },
      {
        id: 'wf_shopen01',
        name: 'Open cart',
        start: 'act_shchk001',
        nodes: [
          { id: 'act_shchk001', action: 'Condition', args: { expr: 'app.cartCount > 0' }, nextTrue: 'act_shnav001', nextFalse: 'act_shemp001' },
          { id: 'act_shnav001', action: 'Navigate', args: { routeName: 'basket', mode: 'push', params: {} } },
          { id: 'act_shemp001', action: 'ShowMessage', args: { kind: 'toast', message: 'Your cart is empty. Tap an item to add it.' } },
        ],
      },
    ],
  };
}

function basketDesign({ masters }) {
  const { node } = builders(masters);
  const line = (id, name, expr, extra = {}) => node(id, 'Text', name, { text: formula(expr), variant: 'body' }, extra);
  return {
    schemaVersion: '1.2',
    screen: { title: 'Your Cart', routeName: 'basket', isInitial: false, parameters: [], events: {} },
    variables: [],
    dataSources: [],
    components: [
      node('cmp_bkcnt001', 'Text', 'countText', { text: formula(F.count), variant: 'heading3' }),
      node('cmp_bkhint01', 'Text', 'removeHint', { text: 'Tap an item to take one off.', variant: 'caption' }),
      node(
        'cmp_bklist01',
        'CardList',
        'cartList',
        { rows: formula('app.cart'), titleField: 'ItemName', subtitleField: 'PriceText', rightField: 'Qty', keyField: 'ItemID', layout: 'list', showChevron: false, emptyText: 'Your cart is empty.' },
        { events: { onItemPress: 'wf_bkless01' } },
      ),
      node(
        'cmp_bkbill01',
        'Container',
        'billCard',
        { direction: 'vertical', border: true },
        {
          style: { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#ffffff', marginTop: 10 },
          children: [
            node('cmp_bkbilt01', 'Text', 'billTitle', { text: 'Bill details', variant: 'heading3' }),
            line('cmp_bkitem01', 'itemTotalText', F.itemTotal),
            line('cmp_bkfee001', 'feeText', F.fee),
            line('cmp_bktax001', 'taxText', F.tax),
            line('cmp_bkpay001', 'toPayText', F.toPay, { style: { fontWeight: '700', color: INK, marginTop: 6 } }),
          ],
        },
      ),
      node(
        'cmp_bkbar001',
        'Container',
        'actionBar',
        { direction: 'vertical', border: false, dock: 'bottom' },
        {
          children: [
            node('cmp_bkplace1', 'Button', 'placeOrderButton', { text: formula(F.toPay.replace("'To pay: ", "'Place order - ")), variant: 'primary', fullWidth: true, icon: 'bag-check' }, { events: { onPress: 'wf_bkplace1' } }),
            node('cmp_bkclear1', 'Button', 'clearCartButton', { text: 'Clear cart', variant: 'secondary', fullWidth: true, icon: 'trash' }, { events: { onPress: 'wf_bkclear1' }, style: { marginTop: 8 }, common: { visible: formula('app.cartCount > 0') } }),
          ],
        },
      ),
    ],
    workflows: [
      {
        id: 'wf_bkless01',
        name: 'Take one off',
        start: 'act_bkless01',
        nodes: [set('act_bkless01', 'app_cart', "decreaseOrRemove(app.cart, event.row.ItemID, 'ItemID', 'Qty')", 'act_blcnt001'), ...recalc('bl')],
      },
      {
        id: 'wf_bkclear1',
        name: 'Clear cart',
        start: 'act_bkask001',
        nodes: [
          { id: 'act_bkask001', action: 'Confirm', args: { title: 'Clear cart', message: 'Remove every item from the cart?', okText: 'Clear', cancelText: 'Keep' }, next: 'act_bkempt01' },
          set('act_bkempt01', 'app_cart', 'emptyList()', 'act_bccnt001'),
          ...recalc('bc'),
        ],
      },
      {
        id: 'wf_bkplace1',
        name: 'Place order',
        start: 'act_bkchk001',
        nodes: [
          { id: 'act_bkchk001', action: 'Condition', args: { expr: 'app.cartCount > 0' }, nextTrue: 'act_bkdone01', nextFalse: 'act_bkemp001' },
          {
            id: 'act_bkdone01',
            action: 'ShowMessage',
            args: {
              kind: 'alert',
              title: 'Order placed',
              message: formula(`'Thank you! ' + app.cartCount + ' items, ₹' + (app.cartTotal + ${DELIVERY_FEE} + round(app.cartTotal * ${TAX_PERCENT / 100})) + '. In a real app a stored procedure saves the order here.'`),
            },
            next: 'act_bkzero01',
          },
          set('act_bkzero01', 'app_cart', 'emptyList()', 'act_bkzc0001'),
          set('act_bkzc0001', 'app_cartCount', '0', 'act_bkzt0001'),
          set('act_bkzt0001', 'app_cartTotal', '0', 'act_bkhome01'),
          { id: 'act_bkhome01', action: 'Navigate', args: { routeName: 'shop', mode: 'reset', params: {} } },
          { id: 'act_bkemp001', action: 'ShowMessage', args: { kind: 'toast', message: 'Your cart is empty.' } },
        ],
      },
    ],
  };
}

const SCREEN_BUILDERS = [
  { key: 'shop', name: 'Quick Cart Shop', description: 'Menu: tap an item to add it to the cart kept in the app.', build: shopDesign },
  { key: 'basket', name: 'Quick Cart Basket', description: 'Cart from app variables: take items off, bill, clear, place order.', build: basketDesign },
];

module.exports = { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, MENU, F, DELIVERY_FEE, TAX_PERCENT, shopDesign, basketDesign };
