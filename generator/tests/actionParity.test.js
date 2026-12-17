'use strict';

/**
 * AC-WF-001 for every action step: the Studio browser preview runs an action with runWorkflow() (services/actions.js);
 * the generated app runs the compiled action (screens/<screen>.logic.js), whose numbered steps call the same runAction()
 * with components and data calls named as in the Studio; the app's host turns the names into ids (services/nameIds.js).
 * Both are executed here against the same recording host, for every branch, and must make the same calls and
 * give the same result.
 */
const fs = require('fs');
const path = require('path');
const { generateProject, validateDesign } = require('../src');
const { loadTemplateModule } = require('../src/shared/templateModule');

const SERVICES = path.resolve(__dirname, '../app-template/services');

/** Loads an app-template ES module whose imports are given as `deps` (test-only module loader). */
function loadWith(fileName, deps) {
  const source = fs.readFileSync(path.join(SERVICES, fileName), 'utf8').replace(/^import [^;]+;$/gm, '');
  const names = [];
  const body = source.replace(/^export\s+(async\s+function|function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm, (_, kind, name) => {
    names.push(name);
    return `${kind} ${name}`;
  });
  return new Function(...Object.keys(deps), `'use strict';\n${body}\nreturn { ${names.join(', ')} };`)(...Object.values(deps));
}

const expression = loadTemplateModule('expression.js');
const runtime = loadTemplateModule('runtime.js');
const actions = loadWith('actions.js', { ...expression, ...runtime });

const { nameResolver } = loadTemplateModule('nameIds.js');

/**
 * Loads the actions of a generated logic file (section 4) with the shared runAction. Each action gets a host that
 * accepts names (as screens/<screen>.logic.js writes them) and passes design ids on, like services/screenHost.js.
 */
function loadEvents(content) {
  const section = content.slice(content.indexOf('// ── 4. Actions'));
  const body = section.replace(/^export async function/gm, 'async function').replace(/^export function/gm, 'function');
  const handlers = [...section.matchAll(/^export async function (on\w+)/gm)].map((m) => m[1]);
  const literal = (name) => new Function(`return (${content.match(new RegExp(`export const ${name} = ([\\s\\S]*?\\});`))[1]});`)();
  const { toId, toIds, toDataSourceId } = nameResolver(literal('NAMES'), /DATA_SOURCE_IDS/.test(content) ? literal('DATA_SOURCE_IDS') : {});
  const byName = (host) => ({
    ...host,
    read: (id, p) => host.read(toId(id), p),
    setComponentProp: (id, p, v) => host.setComponentProp(toId(id), p, v),
    validate: (container) => host.validate(toId(container)),
    resetFields: (container) => host.resetFields && host.resetFields(toId(container)),
    clearData: (args) => host.clearData && host.clearData(toIds(args)),
    callDataSource: (name, ctx) => host.callDataSource(toDataSourceId(name), ctx),
  });
  const startAction = (ctx) => (number, action, args, script) => actions.runAction(action, args, ctx, script);
  const loaded = new Function('startAction', 'FAILED', 'YES', 'NO', 'SCREEN', `'use strict';\n${body}\nreturn { ${handlers.join(', ')} };`)(startAction, 'onError', 'nextTrue', 'nextFalse', 'parity');
  return Object.fromEntries(Object.entries(loaded).map(([name, fn]) => [name, (ctx) => fn({ ...ctx, host: byName(ctx.host) })]));
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/** A screen host that records every call; `options` decide validation, confirm and data-source outcomes. */
// The Studio preview keeps component state by Studio id; the generated app by component name (nameBox).
const STUDIO_IDS = { nameBox: 'cmp_name0001', outField: 'cmp_out00001', details: 'cmp_dlg00001' };
const ID_TO_NAME = Object.fromEntries(Object.entries(STUDIO_IDS).map(([n, id]) => [id, n]));
/** A log with Studio ids written as component names (to compare the preview's steps with the app's). */
const byName = (log) => log.map((e) => e.map((x) => (typeof x === 'string' && ID_TO_NAME[x] ? ID_TO_NAME[x] : x)));

function recordingHost(options, { app = false } = {}) {
  const log = [];
  const names = app ? Object.fromEntries(Object.keys(STUDIO_IDS).map((n) => [n, n])) : STUDIO_IDS;
  const state = { [names.nameBox]: { value: options.name ?? 'Ravi', error: null }, [names.outField]: { value: null }, [names.details]: { open: false } };
  const vars = { var_count: 1 };
  return {
    log,
    host: {
      read: (id, p) => state[id] && state[id][p],
      readByName: (n, p) => (names[n] && state[names[n]] ? state[names[n]][p] : undefined),
      idOf: (n) => names[n] || null,
      setComponentProp: (id, p, v) => {
        log.push(['set', id, p, v]);
        state[id] = { ...state[id], [p]: v };
      },
      getVariable: (id) => vars[id],
      setVariable: (id, v) => {
        log.push(['var', id, v]);
        vars[id] = v;
      },
      validate: (container) => {
        log.push(['validate', container]);
        return options.valid;
      },
      callDataSource: async (id, ctx) => {
        log.push(['data', id]);
        if (!options.dataOk) ctx.lastError = { message: 'Server said no.' };
        return options.dataOk;
      },
      navigate: (route, params) => log.push(['navigate', route, params]),
      back: () => log.push(['back']),
      showMessage: async (m) => log.push(['message', m.kind, m.title || null, m.message]),
      confirm: async (m) => {
        log.push(['confirm', m.message]);
        return options.confirm;
      },
      runScript: async (script, app) => (typeof script === 'function' ? script(app) : new AsyncFunction('app', script)(app)),
    },
  };
}

const design = {
  schemaVersion: '1.2',
  screen: { title: 'Parity', routeName: 'parity', isInitial: true, parameters: [{ name: 'orderId', type: 'number' }], events: { onLoad: null } },
  variables: [{ id: 'var_count', type: 'number', default: 1 }],
  dataSources: [
    {
      id: 'bnd_items001',
      kind: 'rest',
      method: 'GET',
      path: '/items',
      inputs: [],
      outputs: [{ path: '$.total', target: { component: 'cmp_out00001', property: 'value' } }],
      loadOn: 'manual',
    },
  ],
  components: [
    { id: 'cmp_name0001', type: 'TextBox', name: 'nameBox', props: { label: 'Name', required: true } },
    { id: 'cmp_out00001', type: 'DisplayField', name: 'outField', props: { label: 'Out' } },
    { id: 'cmp_save0001', type: 'Button', name: 'saveButton', props: { text: 'Save' }, events: { onPress: 'wf_all00001' } },
    { id: 'cmp_dlg00001', type: 'Modal', name: 'details', props: { title: 'Details' }, children: [] },
  ],
  workflows: [
    {
      id: 'wf_all00001',
      name: 'Every step',
      start: 'act_scr00001',
      nodes: [
        {
          id: 'act_scr00001',
          action: 'CustomScript',
          args: {
            code: "const n = await app.get('nameBox');\nawait app.set('nameBox', n.trim().toUpperCase());\nawait app.setVar('count', (await app.getVar('count')) + 1);",
          },
          next: 'act_val00001',
        },
        { id: 'act_val00001', action: 'Validate', args: {}, next: 'act_cnd00001', onError: 'act_bad00001' },
        { id: 'act_bad00001', action: 'ShowMessage', args: { kind: 'toast', message: 'Fix it.' } },
        { id: 'act_cnd00001', action: 'Condition', args: { expr: "vars.count > 1 and nameBox = 'RAVI'" }, nextTrue: 'act_cfm00001', nextFalse: 'act_set00001' },
        {
          id: 'act_cfm00001',
          action: 'Confirm',
          args: { title: 'Sure?', message: { type: 'formula', expr: "'Save ' + nameBox + '?'" } },
          next: 'act_dat00001',
          onError: 'act_cls00001',
        },
        { id: 'act_cls00001', action: 'CloseModal', args: { modal: 'cmp_dlg00001' } },
        { id: 'act_dat00001', action: 'CallDataSource', args: { dataSourceId: 'bnd_items001' }, next: 'act_ref00001', onError: 'act_err00001' },
        {
          id: 'act_err00001',
          action: 'ShowMessage',
          args: { kind: 'alert', title: 'Not saved', message: { type: 'formula', expr: "'Failed: ' + error.message" } },
        },
        { id: 'act_ref00001', action: 'Refresh', args: { dataSourceId: 'bnd_items001' }, next: 'act_opn00001' },
        { id: 'act_opn00001', action: 'OpenModal', args: { modal: 'cmp_dlg00001' }, next: 'act_nav00001' },
        {
          id: 'act_nav00001',
          action: 'Navigate',
          args: {
            routeName: 'other',
            params: { id: { type: 'screenParam', name: 'orderId' }, who: { type: 'component', id: 'cmp_name0001', property: 'value' } },
          },
        },
        {
          id: 'act_set00001',
          action: 'SetProperty',
          args: { component: 'cmp_out00001', property: 'value', value: { type: 'eventArg', path: 'source' } },
          next: 'act_svr00001',
        },
        {
          id: 'act_svr00001',
          action: 'SetVariable',
          args: { variable: 'var_count', value: { type: 'formula', expr: 'vars.count * 10' } },
          next: 'act_bck00001',
        },
        { id: 'act_bck00001', action: 'Navigate', args: { back: true } },
      ],
    },
  ],
};
const other = {
  schemaVersion: '1.2',
  screen: {
    title: 'Other',
    routeName: 'other',
    isInitial: false,
    parameters: [
      { name: 'id', type: 'number' },
      { name: 'who', type: 'string' },
    ],
    events: {},
  },
  variables: [],
  dataSources: [],
  components: [{ id: 'cmp_txt00001', type: 'Text', name: 'hello', props: { text: 'Other' } }],
  workflows: [],
};

// Every component needs an approved master component to be generated (as in the Studio's component library).
const catalog = require('../src/catalog/componentCatalog.json');
const masters = Object.fromEntries(Object.keys(catalog.components).map((t, i) => [t, i + 1]));
const approved = Object.entries(masters).map(([t, id]) => ({ ComponentID: id, AdapterKey: t, PublishStatus: 'Published', SourceType: 'BuiltIn' }));
const stampMasters = (list) =>
  (list || []).forEach((c) => {
    c.masterComponentId = masters[c.type];
    stampMasters(c.children);
    Object.values(c.slots || {}).forEach(stampMasters);
  });

describe('AC-WF-001: every action step gives the same outcome in preview and in the generated app', () => {
  stampMasters(design.components);
  stampMasters(other.components);
  const project = {
    project: {
      projectId: 9,
      projectName: 'Parity',
      currentVersion: '1.0.0',
      expoSlug: 'parity',
      androidPackage: 'com.mobilecode.parity',
      apiBaseUrlDev: 'http://localhost:4100',
    },
    screens: [
      { screenId: 1, screenName: 'Parity', status: 'Active', designVersionNo: 1, design },
      { screenId: 2, screenName: 'Other', status: 'Active', designVersionNo: 1, design: other },
    ],
    gateway: { operations: [] },
    approvedComponents: approved,
  };

  test('the design is valid and generates', () => {
    expect(validateDesign(design).errors).toEqual([]);
    const r = generateProject(project);
    expect(r.errors || []).toEqual([]);
  });

  const r = generateProject(project);
  const events = loadEvents(r.files.find((f) => f.path === 'screens/parity.logic.js').content);
  const scenarios = {
    'all steps succeed (Condition yes)': { valid: true, confirm: true, dataOk: true },
    'Validate fails': { valid: false, confirm: true, dataOk: true },
    'Confirm cancelled': { valid: true, confirm: false, dataOk: true },
    'data source fails': { valid: true, confirm: true, dataOk: false },
    'Condition no (SetProperty, SetVariable, back)': { valid: true, confirm: true, dataOk: true, name: 'Asha' },
  };
  test.each(Object.entries(scenarios))('%s', async (_, options) => {
    const preview = recordingHost(options);
    const app = recordingHost(options, { app: true });
    const event = { source: 'button' };
    const params = { orderId: 42 };
    const previewResult = await actions.runWorkflow(design.workflows[0], { host: preview.host, params, event });
    const appResult = await events.onEveryStep({ host: app.host, params, event });
    // Same steps on the same components: the preview names them by Studio id, the generated app by name.
    expect(app.log).toEqual(byName(preview.log));
    expect(appResult).toBe(previewResult);
    expect(preview.log.length).toBeGreaterThan(2);
    if (_ === 'all steps succeed (Condition yes)') {
      expect(preview.log).toContainEqual(['set', 'cmp_name0001', 'value', 'RAVI']);
      expect(preview.log).toContainEqual(['confirm', 'Save RAVI?']);
      expect(preview.log).toContainEqual(['set', 'cmp_dlg00001', 'open', true]);
      expect(preview.log[preview.log.length - 1][0]).toBe('navigate');
      expect(previewResult).toBe(true);
    }
    if (_ === 'data source fails') expect(preview.log).toContainEqual(['message', 'alert', 'Not saved', 'Failed: Server said no.']);
    if (_.startsWith('Condition no')) expect(preview.log.slice(-3)).toEqual([['set', 'cmp_out00001', 'value', 'button'], ['var', 'var_count', 20], ['back']]);
  });

  test('every POC action type is covered', () => {
    const used = new Set(design.workflows[0].nodes.map((n) => n.action));
    [
      'SetVariable',
      'SetProperty',
      'Validate',
      'CallDataSource',
      'Navigate',
      'ShowMessage',
      'Confirm',
      'Condition',
      'Refresh',
      'CustomScript',
      'OpenModal',
      'CloseModal',
    ].forEach((a) => expect(used.has(a)).toBe(true));
  });
});
