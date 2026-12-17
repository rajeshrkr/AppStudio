'use strict';
/**
 * CineQuick on REST endpoints: the same 7 screens as test-projects/cine-quick, but every data source calls a
 * project-approved REST endpoint (see endpoints.js) instead of a stored procedure.
 *
 * The screens are NOT copied: each design is built by cine-quick/cineQuickDesigns.js and converted here, so a
 * change to a screen there shows up here too. The conversion:
 *   - data source: gateway (procedure) -> rest { method, path, endpointId }
 *   - inputs: unchanged, plus CustomerID (app variable customerId) where the endpoint needs the customer
 *   - outputs: no result-set index; "$[0].Col" -> "$.Col" for single records (lists are arrays and keep "$" / "$[0].Col")
 *   - Call & check reads the reply's own $.MsgCode / $.MsgDesc
 *   - Sign In keeps the customer's mobile number in the app variable customerId (REST has no app session)
 */
const base = require('../cine-quick/cineQuickDesigns');
const { ENDPOINTS, BY_PROC } = require('./endpoints');

const { SCREEN_BUILDERS: BASE_SCREENS, APP_THEME } = base;
const APP_VARIABLES = [
  { name: 'customerId', type: 'string', default: '', description: 'Mobile number of the signed-in customer (sent as CustomerID on API calls)' },
  ...base.APP_VARIABLES,
];

const CUSTOMER_INPUT = { param: 'CustomerID', from: { type: 'variable', id: 'app_customerId' } };

function convertDataSource(ds, endpointIds) {
  const procedure = String(ds.operationId).split('.').pop();
  const endpoint = BY_PROC[procedure];
  if (!endpoint) throw new Error(`No REST endpoint for ${procedure}.`);
  const outputs = (ds.outputs || []).map((o) => {
    const path = endpoint.reply === 'object' && /^\$\[0\]\./.test(o.path || '') ? o.path.replace('$[0].', '$.') : o.path || '$';
    return { path, target: o.target };
  });
  return {
    id: ds.id,
    kind: 'rest',
    endpointId: endpointIds[endpoint.key] || 0,
    method: endpoint.method,
    path: endpoint.path,
    inputs: [...(ds.inputs || []), ...(endpoint.identity ? [CUSTOMER_INPUT] : [])],
    outputs,
    loadOn: ds.loadOn,
  };
}

/** "$.resultSets[0].rows[0].X" (a procedure reply) -> "$.X" (the REST reply is the record itself), anywhere in the design. */
function convertResponsePaths(value) {
  if (Array.isArray(value)) return value.map(convertResponsePaths);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convertResponsePaths(v)]));
  if (typeof value === 'string') return value.replace(/^\$\.resultSets\[0\]\.rows\[0\]\./, '$.');
  return value;
}

function convertWorkflows(workflows) {
  return workflows.map((w) => ({
    ...w,
    nodes: w.nodes.map((n) => (n.action === 'CallAndCheck' ? { ...n, args: { ...n.args, codePath: '$.MsgCode', messagePath: '$.MsgDesc' } } : n)),
  }));
}

/** Sign In: remember the mobile number (UserID in the reply) before going to the movies. */
function keepCustomerId(workflows) {
  return workflows.map((w) => {
    if (w.id !== 'wf_lgsign01') return w;
    const nodes = w.nodes.map((n) => (n.id === 'act_lgcall01' ? { ...n, next: 'act_lgset003' } : n));
    nodes.push({ id: 'act_lgset003', action: 'SetVariable', args: { variable: 'app_customerId', value: { type: 'response', path: '$.UserID' } }, next: 'act_lgset002' });
    return { ...w, nodes };
  });
}

function toRest(design, endpointIds) {
  const converted = convertResponsePaths(JSON.parse(JSON.stringify(design)));
  return {
    ...converted,
    dataSources: converted.dataSources.map((ds) => convertDataSource(ds, endpointIds)),
    workflows: keepCustomerId(convertWorkflows(converted.workflows)),
  };
}

/** build(options): options.endpointIds = { endpointKey: EndpointID } of the project's registered endpoints. */
const SCREEN_BUILDERS = BASE_SCREENS.map((s) => ({
  key: s.key,
  name: s.name,
  description: s.description,
  build: (options = {}) => toRest(s.build(options), options.endpointIds || {}),
}));

module.exports = { SCREEN_BUILDERS, APP_THEME, APP_VARIABLES, ENDPOINTS, toRest };
