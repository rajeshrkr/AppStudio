import { evaluateFormulaText, isTruthy } from './expression';
import { getPath, jsonPath, toRouteParam } from './runtime';

/**
 * Action steps (FR-WF-002). Generated event handlers call runAction() for every step and compile the
 * branching between steps into plain JavaScript; the Studio's browser preview calls the same runAction()
 * through runWorkflow(). One implementation per step keeps preview and app identical (AC-WF-001).
 *
 * ctx = { host, params, event }. The host connects steps to the screen:
 *   read(id, property), readByName(name, property), setComponentProp(id, property, value),
 *   getVariable(id), setVariable(id, value), validate(containerId) -> boolean,
 *   callDataSource(id, ctx) -> Promise<boolean>, navigate(routeName, params), back(),
 *   showMessage({ title, message, kind }) -> Promise, confirm({ title, message, okText, cancelText }) -> Promise<boolean>,
 *   idOf(name), runScript(script, app) -> Promise, trace?(entry)
 * A failing step stores { message } in ctx.lastError; formulas read it as error.message.
 *
 * Every step returns the edge to follow: 'next', 'onError' (the step failed, was invalid or was cancelled),
 * or 'nextTrue' / 'nextFalse' for a Condition.
 */

/** Call & check result defaults: the standard MsgCode / MsgDesc pattern of the first result set. */
export const DEFAULT_CODE_PATH = '$.resultSets[0].rows[0].MsgCode';
export const DEFAULT_MESSAGE_PATH = '$.resultSets[0].rows[0].MsgDesc';
const RESPONSE_PATH = /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/;

const EXPRESSION_TYPES = ['component', 'variable', 'screenParam', 'eventArg', 'response', 'formula'];
export const isValueExpression = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && EXPRESSION_TYPES.includes(v.type);

/** Scope that formulas read from: components by name, vars.<name>, params.<name>, event. */
export function formulaScope(ctx) {
  return {
    component: (name, property) => ctx.host.readByName(name, property),
    variable: (name) => ctx.host.getVariable(`var_${name}`),
    app: (name) => ctx.host.getVariable(`app_${name}`),
    param: (name) => (ctx.params ? ctx.params[name] : undefined),
    event: ctx.event || {},
    error: ctx.lastError || null,
  };
}

/**
 * Formula scope over a render snapshot ({ components, variables, app } of the screen store and the app variables), for formulas
 * in component properties. names = { componentName: id }.
 */
export function snapshotScope(snapshot, names, params) {
  return {
    component: (name, property) => {
      const id = names[name];
      const state = id ? snapshot.components[id] : undefined;
      return state ? state[property] : undefined;
    },
    variable: (name) => snapshot.variables[`var_${name}`],
    app: (name) => (snapshot.app ? snapshot.app[name] : undefined),
    param: (name) => (params ? params[name] : undefined),
    event: {},
    error: null,
  };
}

/** A formula in a component property: evaluated while rendering; an error shows as an empty value. */
export function renderFormula(text, snapshot, names, params) {
  try {
    return evaluateFormulaText(text, snapshotScope(snapshot, names, params));
  } catch {
    return undefined;
  }
}

/** Value of a literal or a Design JSON value expression (component, variable, screenParam, eventArg, formula). */
export function resolveValue(value, ctx) {
  if (!isValueExpression(value)) return value;
  switch (value.type) {
    case 'component':
      return ctx.host.read(value.id, value.property);
    case 'variable':
      return ctx.host.getVariable(value.id);
    case 'screenParam':
      return ctx.params ? ctx.params[value.name] : undefined;
    case 'eventArg':
      return getPath(ctx.event || {}, value.path);
    case 'response':
      return jsonPath(ctx.lastResponse, value.path || '$');
    case 'formula':
      return evaluateFormulaText(value.expr, formulaScope(ctx));
    default:
      return undefined;
  }
}

const text = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/**
 * The `app` object a Custom JavaScript step receives (FR-WF-003). Every function may be awaited;
 * in the Studio preview the script runs in a sandbox and these calls are relayed to the screen.
 */
export function scriptApi(ctx) {
  const { host } = ctx;
  const split = (target) => {
    const [name, ...rest] = String(target).split('.');
    return { name, property: rest.length ? rest.join('.') : 'value' };
  };
  return {
    params: { ...(ctx.params || {}) },
    event: ctx.event || {},
    get: async (target) => {
      const { name, property } = split(target);
      return host.readByName(name, property);
    },
    set: async (target, value) => {
      const { name, property } = split(target);
      const id = host.idOf(name);
      if (!id) throw new Error(`No component named "${name}".`);
      host.setComponentProp(id, property, value);
    },
    getVar: async (name) => host.getVariable(`var_${name}`),
    setVar: async (name, value) => host.setVariable(`var_${name}`, value),
    getAppVar: async (name) => host.getVariable(`app_${name}`),
    setAppVar: async (name, value) => host.setVariable(`app_${name}`, value),
    callDataSource: async (id) => host.callDataSource(id, ctx),
    navigate: async (routeName, params = {}) => host.navigate(routeName, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, toRouteParam(v)]))),
    back: async () => host.back(),
    showMessage: async (message, title) => host.showMessage({ title, message: text(message), kind: 'toast' }),
    alert: async (message, title) => host.showMessage({ title, message: text(message), kind: 'alert' }),
    confirm: async (message, title) => host.confirm({ title, message: text(message) }),
    log: async (...values) => {
      if (host.trace) host.trace({ kind: 'log', message: values.map(text).join(' ') });
    },
  };
}

/** Runs one step and returns the edge to follow. Errors in a step take its onError edge. */
/**
 * The link an Open link step opens. kind: call | whatsapp | sms | email | web | map | upi. Phone numbers keep digits (and a
 * leading +); a 10-digit number gets the country code for WhatsApp (default 91). Only https / http web addresses.
 * Throws a readable message when the value cannot be used.
 */
export function linkUrl(kind, target, { message = '', subject = '', countryCode = '91', payeeName = '', amount = '' } = {}) {
  const value = target === null || target === undefined ? '' : String(target).trim();
  const enc = (v) => encodeURIComponent(v === null || v === undefined ? '' : String(v));
  const phone = () => {
    const digits = value.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '');
    if (digits.replace('+', '').length < 3) throw new Error('No phone number to open.');
    return digits;
  };
  switch (kind) {
    case 'call':
      return `tel:${phone()}`;
    case 'sms':
      return `sms:${phone()}${message ? `?body=${enc(message)}` : ''}`;
    case 'whatsapp': {
      let n = phone().replace('+', '');
      if (n.length === 10) n = `${String(countryCode || '91').replace(/\D/g, '')}${n}`;
      return `https://wa.me/${n}${message ? `?text=${enc(message)}` : ''}`;
    }
    case 'email': {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('No valid e-mail address to open.');
      const q = [subject ? `subject=${enc(subject)}` : '', message ? `body=${enc(message)}` : ''].filter(Boolean).join('&');
      return `mailto:${value}${q ? `?${q}` : ''}`;
    }
    case 'map':
      if (!value) throw new Error('No place to show on the map.');
      return `https://www.google.com/maps/search/?api=1&query=${enc(value)}`;
    case 'web':
      if (!/^https?:\/\/[^\s]+$/i.test(value)) throw new Error('The web address must start with https://');
      return value;
    case 'upi': {
      // UPI pay link: the phone offers its UPI apps (GPay, PhonePe, Paytm, BHIM); the user checks and pays there.
      if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(value)) throw new Error('No valid UPI ID to pay (e.g. shop@okhdfc).');
      const am = amount === null || amount === undefined || amount === '' ? null : Number(amount);
      if (am !== null && !(Number.isFinite(am) && am > 0 && am <= 100000)) throw new Error('The UPI amount must be between 0.01 and 1,00,000.');
      const q = [`pa=${enc(value)}`, payeeName ? `pn=${enc(payeeName)}` : '', am !== null ? `am=${am.toFixed(2)}` : '', 'cu=INR', message ? `tn=${enc(String(message).slice(0, 80))}` : ''].filter(Boolean).join('&');
      return `upi://pay?${q}`;
    }
    default:
      throw new Error(`Unknown link type "${kind}".`);
  }
}

export async function runAction(action, args, ctx, script) {
  const a = args || {};
  const { host } = ctx;
  try {
    switch (action) {
      case 'SetVariable':
        host.setVariable(a.variable, resolveValue(a.value, ctx));
        return 'next';
      case 'SetProperty':
        host.setComponentProp(a.component, a.property, resolveValue(a.value, ctx));
        return 'next';
      case 'OpenModal':
        host.setComponentProp(a.modal, 'open', true);
        return 'next';
      case 'CloseModal':
        host.setComponentProp(a.modal, 'open', false);
        return 'next';
      case 'Validate':
        if (host.validate(a.container || null)) return 'next';
        ctx.lastError = { message: 'Some fields need attention.' };
        return 'onError';
      case 'ClearData':
      case 'ResetToDefault':
        host.clearData({ ...a, mode: action === 'ResetToDefault' ? 'initial' : (a.mode || 'empty') });
        return 'next';
      case 'ResetForm':
        host.resetFields(a.container || null);
        return 'next';
      case 'CallDataSource':
      case 'Refresh':
        // A failing data source sets ctx.lastError itself (message from the server).
        return (await host.callDataSource(a.dataSourceId, ctx)) ? 'next' : 'onError';
      case 'SaveSession': {
        const userCode = a.userCode === undefined || a.userCode === null || a.userCode === '' ? undefined : resolveValue(a.userCode, ctx);
        await host.saveSession(resolveValue(a.token, ctx), userCode === undefined || userCode === null ? undefined : text(userCode));
        return 'next';
      }
      case 'StartTrip': {
        // Location & Tracking (project setting): GPS points from now on carry this trip ID.
        if (typeof host.startTrip !== 'function') throw new Error('Trip tracking is not enabled for this app (Project > Location & Tracking).');
        const tripId = a.tripId === undefined || a.tripId === null || a.tripId === '' ? '' : text(resolveValue(a.tripId, ctx));
        await host.startTrip(tripId);
        return 'next';
      }
      case 'StopTrip':
        if (typeof host.stopTrip !== 'function') throw new Error('Trip tracking is not enabled for this app (Project > Location & Tracking).');
        await host.stopTrip();
        return 'next';
      case 'CheckLocation': {
        // Reads the current position; with a geofence, also checks it is inside an approved site.
        // 'next' = OK, 'onError' = location off / denied / outside (reason in error.message).
        if (typeof host.checkLocation !== 'function') throw new Error('Location is not enabled for this app (Project > Location & Tracking).');
        const r = (await host.checkLocation({ requireInside: a.requireInside !== false })) || {};
        const save = (variable, value) => {
          if (variable) host.setVariable(variable, value === undefined ? null : value);
        };
        save(a.latitudeVariable, r.latitude);
        save(a.longitudeVariable, r.longitude);
        save(a.accuracyVariable, r.accuracy);
        save(a.siteVariable, r.siteName);
        if (r.ok) return 'next';
        ctx.lastError = { message: r.reason || 'Location is not available.' };
        if (a.showMessage !== false) await host.showMessage({ title: 'Location', message: ctx.lastError.message, kind: 'alert' });
        return 'onError';
      }
      case 'ClearSession':
        await host.clearSession();
        return 'next';
      case 'CallPlugin': {
        // A device feature from a plugin (Data > Plugins), e.g. Image Picker > Take photo. The result goes to the
        // result variable; cancelled by the user -> On error without a message; failed -> On error (with a message).
        if (typeof host.callPlugin !== 'function') throw new Error('Plugins are not available here.');
        let result;
        try {
          // Screen values (text, components, variables, formulas) are worked out now and passed with the settings.
          const values = Object.fromEntries(Object.entries(a.values || {}).map(([k, v]) => [k, resolveValue(v, ctx)]));
          result = await host.callPlugin(a.plugin, a.method, { ...(a.inputs || {}), ...values });
        } catch (error) {
          ctx.lastError = { message: error && error.message ? error.message : String(error) };
          if (a.showMessage !== false) await host.showMessage({ title: a.errorTitle || 'Could not complete', message: ctx.lastError.message, kind: 'alert' });
          return 'onError';
        }
        if (!result || result.cancelled) {
          ctx.lastError = { message: 'Cancelled.', cancelled: true };
          return 'onError';
        }
        if (a.resultVariable) host.setVariable(a.resultVariable, result);
        return 'next';
      }
      case 'OpenLink': {
        // Phone dialer, WhatsApp, SMS, e-mail, web page or map: the phone opens the matching app.
        const url = linkUrl(a.kind, resolveValue(a.target, ctx), {
          message: a.message === undefined ? '' : resolveValue(a.message, ctx),
          subject: a.subject === undefined ? '' : resolveValue(a.subject, ctx),
          countryCode: a.countryCode,
          payeeName: a.payeeName === undefined ? '' : resolveValue(a.payeeName, ctx),
          amount: a.amount === undefined ? '' : resolveValue(a.amount, ctx),
        });
        if (typeof host.openUrl !== 'function') throw new Error('Opening links is not available here.');
        await host.openUrl(url, a.kind);
        return 'next';
      }
      case 'Navigate':
        if (a.back === true) {
          const result = Object.fromEntries(Object.keys(a.resultParams || {}).sort().map((k) => [k, toRouteParam(resolveValue(a.resultParams[k], ctx))]));
          host.back(result);
        }
        else
          host.navigate(
            a.routeName,
            Object.fromEntries(
              Object.keys(a.params || {})
                .sort()
                .map((k) => [k, toRouteParam(resolveValue(a.params[k], ctx))]),
            ),
            a.mode || 'push',
          );
        return 'next';
      case 'CallAndCheck': {
        // One step for the standard stored-procedure pattern: call, check the code field (MsgCode),
        // show the message field (MsgDesc). 'next' on success; 'onError' when the call fails or the code differs.
        const codePath = (a.codePath || DEFAULT_CODE_PATH).trim();
        const messagePath = (a.messagePath || DEFAULT_MESSAGE_PATH).trim();
        if (!RESPONSE_PATH.test(codePath) || !RESPONSE_PATH.test(messagePath)) throw new Error('Invalid response field path.');
        const kindOf = (v, fallback) => (v === 'none' || v === 'alert' || v === 'toast' ? v : fallback);
        const onSuccess = kindOf(a.onSuccess, 'toast');
        const onFailure = kindOf(a.onFailure, 'alert');
        if (!(await host.callDataSource(a.dataSourceId, ctx))) {
          const message = (ctx.lastError && ctx.lastError.message) || 'The request could not be completed.';
          if (onFailure !== 'none') await host.showMessage({ title: a.errorTitle || 'Cannot reach the server', message: text(message), kind: onFailure });
          return 'onError';
        }
        const data = ctx.lastResponse;
        const code = jsonPath(data, codePath);
        const message = jsonPath(data, messagePath);
        if (code !== undefined && code !== null && String(code) === String(a.successValue ?? '0')) {
          if (onSuccess !== 'none' && message != null && message !== '')
            await host.showMessage({ title: a.successTitle, message: text(message), kind: onSuccess });
          return 'next';
        }
        const reason = message != null && message !== '' ? text(message) : code == null ? 'The response has no result code.' : `Result code ${text(code)}.`;
        ctx.lastError = { message: reason };
        if (onFailure !== 'none') await host.showMessage({ title: a.failureTitle || 'Could not complete', message: reason, kind: onFailure });
        return 'onError';
      }
      case 'ShowMessage':
        await host.showMessage({ title: a.title, message: text(resolveValue(a.message, ctx)), kind: a.kind === 'alert' ? 'alert' : 'toast' });
        return 'next';
      case 'Confirm':
        if (await host.confirm({ title: a.title, message: text(resolveValue(a.message, ctx)), okText: a.okText, cancelText: a.cancelText })) return 'next';
        ctx.lastError = { message: 'Cancelled.' };
        return 'onError';
      case 'ResponseCondition': {
        const data = ctx.lastResponse;
        if (data === undefined) throw new Error('Run a data source before checking its response.');
        const path = (a.path || '$.MsgCode').trim();
        if (!/^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/.test(path)) throw new Error('Invalid response field path.');
        const actual = jsonPath(data, path);
        const op = a.operator || 'equals';
        const expected = String(a.value ?? '0');
        const match = op === 'equals' ? String(actual) === expected : op === 'notEquals' ? String(actual) !== expected : op === 'empty' ? actual == null || actual === '' || (Array.isArray(actual) && !actual.length) : op === 'notEmpty' ? actual != null && actual !== '' && (!Array.isArray(actual) || actual.length > 0) : false;
        return match ? 'nextTrue' : 'nextFalse';
      }
      case 'StopWorkflow':
        return 'stop';
      case 'Condition':
        return isTruthy(evaluateFormulaText(a.expr, formulaScope(ctx))) ? 'nextTrue' : 'nextFalse';
      case 'CustomScript':
        await host.runScript(script || a.code || '', scriptApi(ctx));
        return 'next';
      default:
        throw new Error(`Unknown action ${action}.`);
    }
  } catch (error) {
    ctx.lastError = { message: error && error.message ? error.message : String(error) };
    if (host.trace) host.trace({ kind: 'error', action, message: error && error.message ? error.message : String(error) });
    else if (typeof console !== 'undefined') console.warn(`[action] ${action} failed:`, error && error.message ? error.message : error);
    return 'onError';
  }
}

const MAX_STEPS = 200;

/**
 * Runs a whole action (workflow) from its saved definition - used by the Studio browser preview.
 * Generated apps compile the same branching into their event handlers. Resolves to true when no step
 * took its onError edge (a grid commits its changes only then), false otherwise.
 */
export async function runWorkflow(workflow, ctx) {
  const nodes = new Map((workflow.nodes || []).map((n) => [n.id, n]));
  let ok = true;
  let id = workflow.start;
  let count = 0;
  while (id && nodes.has(id)) {
    count += 1;
    if (count > MAX_STEPS) throw new Error('The action ran more than 200 steps.');
    const node = nodes.get(id);
    if (ctx.host.trace) ctx.host.trace({ kind: 'step', workflowId: workflow.id, nodeId: node.id, action: node.action });
    // Studio Preview only: optional controller pauses before a node; generated apps omit it.
    if (ctx.debugController) {
      const proceed = await ctx.debugController.beforeStep({ workflowId: workflow.id, nodeId: node.id, action: node.action, args: node.args, event: ctx.event, params: ctx.params });
      if (!proceed) return false;
    }
    const outcome = await runAction(node.action, node.args, ctx);
    if (ctx.host.trace) ctx.host.trace({ kind: 'outcome', workflowId: workflow.id, nodeId: node.id, outcome });
    if (ctx.debugController) ctx.debugController.afterStep({ workflowId: workflow.id, nodeId: node.id, outcome, error: ctx.lastError });
    if (outcome === 'stop') return ok;
    if (outcome === 'onError') {
      if (!node.onError) return false;
      ok = false;
      id = node.onError;
    } else {
      id = node[outcome];
    }
  }
  return ok;
}
