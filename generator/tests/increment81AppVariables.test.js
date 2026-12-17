'use strict';

/**
 * Increment 81: app variables (shared by all screens), list functions in formulas, and lists that show a
 * formula ("Rows from formula", e.g. app.cart). Uses the Quick Cart demo (test-projects/quick-cart).
 */
const { validateDesign, generateProject, normalizeAppVariables, appVariableErrors, normalizeAppTheme } = require('../src');
const { loadTemplateModule } = require('../src/shared/templateModule');
const Q = require('../../test-projects/quick-cart/quickCartDesigns');

const { evaluateFormulaText, checkFormula } = loadTemplateModule('expression.js');
const { initialAppValues } = loadTemplateModule('appVariables.js');
const { baseState } = loadTemplateModule('shared/screenRules.js');

const masters = new Proxy({}, { get: (_, type) => (typeof type === 'string' ? 100 + type.length : undefined) });
const evalWith = (expr, app = {}, extra = {}) =>
  evaluateFormulaText(expr, { component: () => undefined, variable: () => undefined, app: (n) => app[n], param: () => undefined, event: extra.event || {}, error: null });

describe('List functions', () => {
  const dosa = { ItemID: 1, ItemName: 'Masala Dosa', Price: 90 };
  const coffee = { ItemID: 6, ItemName: 'Filter Coffee', Price: 35 };

  test('add, increase, count and amount', () => {
    let cart = [];
    cart = evalWith("addOrIncrease(app.cart, event.row, 'ItemID', 'Qty')", { cart }, { event: { row: dosa } });
    cart = evalWith("addOrIncrease(app.cart, event.row, 'ItemID', 'Qty')", { cart }, { event: { row: dosa } });
    cart = evalWith("addOrIncrease(app.cart, event.row, 'ItemID', 'Qty', 3)", { cart }, { event: { row: coffee } });
    expect(cart).toEqual([
      { ...dosa, Qty: 2 },
      { ...coffee, Qty: 3 },
    ]);
    expect(evalWith('count(app.cart)', { cart })).toBe(2);
    expect(evalWith("sum(app.cart, 'Qty')", { cart })).toBe(5);
    expect(evalWith("sumProduct(app.cart, 'Qty', 'Price')", { cart })).toBe(2 * 90 + 3 * 35);
    expect(evalWith("findItem(app.cart, 6, 'ItemID').Qty", { cart })).toBe(3);
    expect(evalWith("findItem(app.cart, 99, 'ItemID')", { cart })).toBeNull();
  });

  test('decrease, remove, change a field, filter, empty; the original list is never changed', () => {
    const cart = [
      { ...dosa, Qty: 2 },
      { ...coffee, Qty: 1 },
    ];
    const frozen = JSON.stringify(cart);
    expect(evalWith("decreaseOrRemove(app.cart, 1, 'ItemID', 'Qty')", { cart })[0].Qty).toBe(1);
    expect(evalWith("decreaseOrRemove(app.cart, 6, 'ItemID', 'Qty')", { cart }).map((x) => x.ItemID)).toEqual([1]);
    expect(evalWith("removeItem(app.cart, 1, 'ItemID')", { cart }).map((x) => x.ItemID)).toEqual([6]);
    expect(evalWith("setItemField(app.cart, 6, 'ItemID', 'Qty', 4)", { cart })[1].Qty).toBe(4);
    expect(evalWith("filterItems(app.cart, 'Price', 35)", { cart }).map((x) => x.ItemID)).toEqual([6]);
    expect(evalWith("addItem(app.cart, withField(event.row, 'Qty', 1))", { cart }, { event: { row: { ItemID: 9 } } })).toHaveLength(3);
    expect(evalWith('emptyList()')).toEqual([]);
    expect(evalWith('count(app.nothing)')).toBe(0);
    expect(JSON.stringify(cart)).toBe(frozen);
    expect(() => evalWith("setItemField(app.cart, 1, 'ItemID', '__proto__', 1)", { cart })).toThrow(/cannot be used/);
    expect(() => evalWith("addOrIncrease(app.cart, 5, 'ItemID', 'Qty')", { cart })).toThrow(/needs an item/);
  });

  test('app.<name> in formulas: checked against the project list when it is known', () => {
    expect(checkFormula('app.cartCount + 1', { components: new Set(), variables: new Set(), params: new Set(), appVariables: new Set(['cartCount']) })).toEqual([]);
    expect(checkFormula('app.total', { components: new Set(), variables: new Set(), params: new Set(), appVariables: new Set(['cartCount']) })[0]).toMatch(/Unknown app variable "app.total"/);
    expect(checkFormula('app.total', { components: new Set(), variables: new Set(), params: new Set() })).toEqual([]);
    expect(checkFormula('app', { components: new Set(), variables: new Set(), params: new Set() })[0]).toMatch(/app\.cartCount/);
  });
});

describe('App variable rules (App Settings)', () => {
  test('names, types, starting values', () => {
    expect(appVariableErrors(Q.APP_VARIABLES)).toEqual([]);
    expect(appVariableErrors([{ name: 'Cart', type: 'array' }])[0].message).toMatch(/not a valid name/);
    expect(appVariableErrors([{ name: 'a', type: 'number' }, { name: 'a', type: 'number' }])[0].message).toMatch(/defined twice/);
    expect(appVariableErrors([{ name: 'n', type: 'number', default: 'x' }])[0].message).toMatch(/must be a number/);
    expect(appVariableErrors([{ name: 'n', type: 'date' }])[0].message).toMatch(/Type must be/);
    expect(normalizeAppVariables([{ name: 'cart', type: 'array' }, { name: 'bad name', type: 'number' }])).toEqual([{ name: 'cart', type: 'array', default: [], description: '' }]);
    const values = initialAppValues(Q.APP_VARIABLES);
    expect(values).toEqual({ cart: [], cartCount: 0, cartTotal: 0 });
    values.cart.push(1);
    expect(initialAppValues(Q.APP_VARIABLES).cart).toEqual([]);
  });
});

describe('Designs: Set variable on app variables, Rows from formula', () => {
  const shop = Q.shopDesign({ masters });
  const basket = Q.basketDesign({ masters });

  test('valid with the project list; an unknown app variable is reported', () => {
    [shop, basket].forEach((d) => expect(validateDesign(d, { appVariables: Q.APP_VARIABLES }).errors).toEqual([]));
    const errors = validateDesign(shop, { appVariables: [{ name: 'cart' }] }).errors.map((e) => e.message);
    expect(errors).toEqual(expect.arrayContaining([expect.stringMatching(/App variable "app.cartCount" does not exist/), expect.stringMatching(/Unknown app variable "app.cartTotal"/)]));
    // Saved without the list (e.g. imported): any well-formed name is accepted; generation checks the list.
    expect(validateDesign(shop).valid).toBe(true);
  });

  test('a list that shows a formula cannot also be filled by a data source, a Set property step or be editable', () => {
    const d = JSON.parse(JSON.stringify(basket));
    d.dataSources.push({ id: 'bnd_bkload01', kind: 'gateway', operationId: '1:dbo.Cart_Get_sp', inputs: [], outputs: [{ resultSet: 0, path: '$', target: { component: 'cmp_bklist01', property: 'rows' } }], loadOn: 'manual' });
    d.workflows[0].nodes.push({ id: 'act_bkset001', action: 'SetProperty', args: { component: 'cmp_bklist01', property: 'rows', value: [] } });
    const messages = validateDesign(d, { appVariables: Q.APP_VARIABLES }).errors.map((e) => e.message);
    expect(messages).toEqual(expect.arrayContaining([expect.stringMatching(/a data source cannot fill it too/), expect.stringMatching(/change the variable instead/)]));
    const literal = JSON.parse(JSON.stringify(basket));
    literal.components[2].props.rows = [];
    expect(validateDesign(literal, { appVariables: Q.APP_VARIABLES }).errors[0].message).toMatch(/must be a formula/);
    // A read-only grid keeps no rows state when its rows come from a formula.
    expect(baseState({ type: 'DataGrid', props: { rows: { type: 'formula', expr: 'app.cart' } } })).toEqual({ loading: false, error: null });
    expect(baseState({ type: 'DataGrid', props: {} })).toHaveProperty('rows');
  });
});

describe('Generated app', () => {
  const generate = (appVariables) =>
    generateProject({
      project: {
        projectId: 11,
        projectName: 'Quick Cart Demo',
        currentVersion: '1.0.0',
        expoSlug: 'quick-cart',
        androidPackage: 'com.mobilecode.quickcart',
        apiBaseUrlDev: 'https://api.example.com',
        deviceSettings: { permissions: {}, appTheme: normalizeAppTheme(Q.APP_THEME), appVariables },
      },
      screens: Q.SCREEN_BUILDERS.map((s, i) => ({ screenId: 30 + i, screenName: s.name, status: 'Active', designVersionNo: 1, design: s.build({ masters }) })),
      gateway: { operations: [], baseUrls: {} },
      approvedComponents: Object.entries({ Text: 0, CardList: 0, Container: 0, Button: 0 }).map(([type]) => ({
        ComponentID: masters[type],
        AdapterKey: type,
        SourceType: 'BuiltIn',
        PublishStatus: 'Published',
      })),
    });

  test('app state store, screens that read app variables, Set variable through the host', () => {
    let r;
    try {
      r = generate(Q.APP_VARIABLES);
    } catch (e) {
      r = { error: e };
    }
    expect(r.error && JSON.stringify(r.error.details || r.error.message)).toBeFalsy();
    const file = (p) => (r.files.find((f) => f.path === p) || {}).content || '';
    expect(file('services/appState.js')).toMatch(/"cartCount": 0/);
    expect(file('services/appState.js')).toMatch(/export const useAppState = create/);
    const shop = file('screens/shop.jsx');
    // Formulas read st (components, variables, app variables) from useScreen, which follows the app state.
    expect(shop).toMatch(/const \{ [^}]*\bst\b[^}]* \} = useScreen\(logic\);/);
    expect(file('services/useScreen.js')).toMatch(/useAppState\(\(s\) => s\.values\)/);
    expect(shop).toMatch(/rows=\{renderFormula\("vars\.menu"/);
    expect(file('screens/basket.jsx')).toMatch(/rows=\{renderFormula\("app\.cart"/);
    // Visible as a formula: Clear cart only while the cart has items.
    expect(file('screens/basket.jsx')).toMatch(/visible=\{renderFormula\("app\.cartCount > 0"/);
    expect(file('services/screenHost.js')).toMatch(/useAppState\.getState\(\)\.setValue/);
    expect(file('services/screenHost.js')).toMatch(/useAppState\.getState\(\)\.reset\(\)/);
  });

  test('an app variable missing from App Settings stops generation', () => {
    expect(() => generate([{ name: 'cart', type: 'array', default: [] }])).toThrow(/cannot be generated/);
    try {
      generate([{ name: 'cart', type: 'array', default: [] }]);
    } catch (e) {
      expect(JSON.stringify(e.details)).toMatch(/app\.cartCount/);
    }
  });
});

describe('Quick Cart flow through the action steps (same code as Preview and the app)', () => {
  const { runAction } = (() => {
    // actions.js imports expression.js and runtime.js: same loader as actionParity.test.js.
    const fs = require('fs');
    const path = require('path');
    const source = fs.readFileSync(path.resolve(__dirname, '../app-template/services/actions.js'), 'utf8').replace(/^import [^;]+;$/gm, '');
    const body = source.replace(/^export\s+(async\s+function|function|const|let|class)\s+/gm, '$1 ');
    const deps = { ...loadTemplateModule('expression.js'), ...loadTemplateModule('runtime.js') };
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(deps), `'use strict';\n${body}\nreturn { runAction };`)(...Object.values(deps));
  })();

  test('add twice, add another, take one off: count and amount follow', async () => {
    const app = initialAppValues(Q.APP_VARIABLES);
    const host = {
      getVariable: (id) => (id.startsWith('app_') ? app[id.slice(4)] : undefined),
      setVariable: (id, v) => {
        app[id.slice(4)] = v;
      },
      readByName: () => undefined,
      showMessage: async () => {},
      trace: () => {},
    };
    const shop = Q.shopDesign({ masters });
    const basket = Q.basketDesign({ masters });
    const steps = (design, wfId) => design.workflows.find((w) => w.id === wfId).nodes.filter((n) => n.action === 'SetVariable');
    const run = async (design, wfId, event) => {
      for (const n of steps(design, wfId)) await runAction(n.action, n.args, { host, params: {}, event });
    };
    await run(shop, 'wf_shadd001', { row: Q.MENU[0] });
    await run(shop, 'wf_shadd001', { row: Q.MENU[0] });
    await run(shop, 'wf_shadd001', { row: Q.MENU[5] });
    expect(app.cartCount).toBe(3);
    expect(app.cartTotal).toBe(2 * 90 + 35);
    expect(evalWith(Q.F.barText, app)).toBe('View cart  |  3 items  |  ₹215');
    expect(evalWith(Q.F.toPay, app)).toBe('To pay: ₹256');
    await run(basket, 'wf_bkless01', { row: app.cart[0] });
    expect(app.cart.map((x) => [x.ItemID, x.Qty])).toEqual([
      [1, 1],
      [6, 1],
    ]);
    expect([app.cartCount, app.cartTotal]).toEqual([2, 125]);
    await run(basket, 'wf_bkless01', { row: app.cart[1] });
    expect(evalWith(Q.F.barText, app)).toBe('View cart  |  1 item  |  ₹90');
  });
});
