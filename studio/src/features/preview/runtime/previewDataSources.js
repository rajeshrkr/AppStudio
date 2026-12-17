import { resolveValue } from '@app-template/services/actions';
import { emptyGridEdits } from '@app-template/services/gridState';
import { gatewayOutput, jsonPath } from '@app-template/services/runtime';
import { gatewayService } from '../../dataSources/gatewayService';
import { http } from '../../../shared/api/httpClient';
import { rememberResultColumns } from '../../screenDesigner/model/responseFields';

/** Inputs as shown in the step inspector: secrets are masked. */
const SECRET = /pass(word)?|pwd|secret|token|pin$/i;
export const maskInputs = (values) =>
  Object.fromEntries(Object.entries(values || {}).map(([k, v]) => [k, SECRET.test(k) && v !== null && v !== undefined && v !== '' ? '••••••' : v]));

/** "connectionId:schema.procedure": a procedure on the project's allow-list (Projects > App Settings). */
export const PROJECT_PROCEDURE = /^(\d+):([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;

/**
 * Preview of App sign-in (Increment 90). With sign-in set up, the login procedure's result decides the Preview user;
 * every project procedure call then sends it as previewIdentity, and the server fills @UserID / @DeviceID
 * (DeviceID = "PREVIEW-<Studio user>") exactly as for an installed app's session.
 */
const previewSignIn = { settings: null, userId: null, listeners: new Set() };
const notifySignIn = () => previewSignIn.listeners.forEach((fn) => fn(previewSignIn.userId));
export function setPreviewSignIn(settings) {
  previewSignIn.settings = settings && settings.enabled && settings.operationKey ? settings : null;
  previewSignIn.userId = null;
  notifySignIn();
}
export function clearPreviewUser() {
  previewSignIn.userId = null;
  notifySignIn();
}
export const previewUser = () => previewSignIn.userId;
export function onPreviewUser(fn) {
  previewSignIn.listeners.add(fn);
  return () => previewSignIn.listeners.delete(fn);
}
function rememberLogin(operationId, response) {
  const s = previewSignIn.settings;
  if (!s || operationId !== s.operationKey) return;
  const row = response?.resultSets?.[0]?.rows?.[0];
  if (!row || (Object.prototype.hasOwnProperty.call(row, 'MsgCode') && Number(row.MsgCode) !== 0)) return;
  const key = Object.keys(row).find((k) => k.toLowerCase() === String(s.userIdColumn || '').toLowerCase());
  if (key && row[key] !== null && row[key] !== undefined && String(row[key]).trim()) {
    previewSignIn.userId = String(row[key]).trim();
    notifySignIn();
  }
}

/**
 * Runs a project-allowed procedure with confirmed, persisted Development execution as the signed-in Studio user.
 * The ID is resolved against the server-maintained project allow-list; a client-supplied ID is never trusted.
 * Used by data sources and by File Upload (gateway upload target) in Preview.
 */
export async function runProjectProcedure({ projectId, environment, operationId, parameters, trace, confirmWrite }) {
  const direct = PROJECT_PROCEDURE.exec(String(operationId || ''));
  if (!direct) throw new Error('Not a project procedure.');
  if (environment !== 'development') throw new Error('Direct procedure preview is available only in Development.');
  const listed = await http.get(`/project-sql-objects/${projectId}/allowed-procedures`);
  const items = Array.isArray(listed) ? listed : listed?.items || [];
  const match = items.find(
    (item) =>
      Number(item.ConnectionID) === Number(direct[1]) &&
      String(item.SchemaName).toLowerCase() === direct[2].toLowerCase() &&
      String(item.ProcedureName).toLowerCase() === direct[3].toLowerCase(),
  );
  if (!match) throw new Error('This stored procedure is not allowed for the selected project.');
  if (!confirmWrite || !(await confirmWrite(`Run "${direct[3]}" on Development? Changes will be saved and can affect subsequent workflow steps.`))) {
    throw new Error('Cancelled in preview.');
  }
  const count = Object.keys(parameters || {}).length;
  if (trace) trace({ kind: 'data', message: `Running ${direct[3]} with ${count} input${count === 1 ? '' : 's'} (development execution)`, title: `${direct[2]}.${direct[3]} on connection ${direct[1]}` });
  const body = { inputs: parameters || {}, confirmWrite: true };
  if (previewSignIn.settings) body.previewIdentity = { userId: previewSignIn.userId };
  const response = await http.post(`/project-sql-objects/${projectId}/allowed-procedures/${match.AllowedProcedureID}/execute`, body);
  rememberLogin(operationId, response);
  return response;
}

/** Label of a data source for messages and the step trace. */
export const dataSourceLabel = (d) => (d.kind === 'gateway' ? `operation ${d.operationId}` : `${d.method} ${d.path}`);
/** Short name for the step trace: the procedure name without connection id and schema ("2:dbo.X_sp" -> "X_sp"). */
export const dataSourceShortLabel = (d) => {
  if (d.kind !== 'gateway') return `${d.method} ${d.path}`;
  const direct = /^\d+:[A-Za-z_][A-Za-z0-9_]*\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(String(d.operationId || ''));
  return direct ? direct[1] : String(d.operationId || 'operation');
};

/**
 * The data sources of one preview screen, as { id: async (ctx) => boolean } - the same contract and the same
 * input / output mapping as the generated backend/<screen>/<screen>.data.js. Calls go through the Studio server:
 * gateway operations run as the signed-in Studio user; REST calls are relayed to the project's Dev/Test API.
 * Calls that can change data are confirmed first (FR-PRV-002).
 *
 * options: { design, store, editableGrids, projectId, environment, gatewayOperations, confirmWrite(text) -> Promise<boolean>, trace }
 */
export function createPreviewDataSources({ design, store, editableGrids, projectId, environment, gatewayOperations = [], confirmWrite, trace }) {
  const fns = {};
  (design.dataSources || []).forEach((d) => {
    const targets = (d.outputs || []).map((o) => [o.target.component, o.target.property]);
    const gridResets = [
      ...new Set((d.outputs || []).filter((o) => o.target.property === 'rows' && editableGrids.has(o.target.component)).map((o) => o.target.component)),
    ];

    // `capture` records what was sent (inputs / request) so the response line of the trace can show it.
    const call = async (ctx, capture = () => {}) => {
      if (d.kind === 'gateway') {
        const parameters = Object.fromEntries((d.inputs || []).map((inp) => [inp.param.replace(/^@/, ''), resolveValue(inp.from, ctx)]));
        capture({ inputs: maskInputs(parameters) });
        // Project-allowed procedures use a connection-scoped identifier, not a gateway registry key.
        if (PROJECT_PROCEDURE.test(String(d.operationId || ''))) {
          const response = await runProjectProcedure({ projectId, environment, operationId: d.operationId, parameters, trace, confirmWrite });
          // Lets the action step pickers offer this procedure's result columns.
          rememberResultColumns(projectId, d.operationId, response?.resultSets);
          return response;
        }
        const op = gatewayOperations.find((o) => o.operationKey === d.operationId && o.environment === (environment === 'testing' ? 'Testing' : 'Development'));
        const write = op ? op.accessType === 'Write' : false;
        if (
          write &&
          !(await confirmWrite(`Run the write operation "${d.operationId}" on ${environment === 'testing' ? 'Testing' : 'Development'}? It can change data.`))
        ) {
          throw new Error('Cancelled in preview.');
        }
        try {
          return await gatewayService.execute(environment, d.operationId, parameters, { confirmWrite: write });
        } catch (error) {
          throw new Error(error.message || 'The gateway call failed.');
        }
      }
      // Approved REST endpoint IDs are the sole authority for network destinations.
      // Do not fall back to the legacy arbitrary-path preview relay.
      if (!Number.isSafeInteger(Number(d.endpointId)) || Number(d.endpointId) <= 0) {
        throw new Error('Select a project-approved REST endpoint before preview execution.');
      }
      if (environment !== 'development') {
        throw new Error('Approved REST API preview is currently limited to Development.');
      }
      if (/\{[A-Za-z_]\w*\}/.test(d.path || '')) {
        throw new Error('REST path parameters are not supported by the approved endpoint runner yet.');
      }
      const approved = await http.get(`/project-api/${projectId}/endpoints`);
      const entry = (approved?.items || []).find((item) => Number(item.EndpointID) === Number(d.endpointId));
      if (!entry || String(entry.HttpMethod).toUpperCase() !== String(d.method).toUpperCase() || entry.RelativePath !== d.path) {
        throw new Error('The approved REST endpoint is missing, disabled, or changed. Refresh the screen mapping.');
      }
      const apiInputs = Object.fromEntries((d.inputs || []).map((inp) => [inp.param, resolveValue(inp.from, ctx)]));
      const sendsBody = ['POST', 'PUT', 'PATCH'].includes(entry.HttpMethod);
      const request = sendsBody ? { body: apiInputs } : { query: apiInputs };
      if (entry.HttpMethod !== 'GET' && !(await confirmWrite(`Send ${entry.HttpMethod} ${entry.RelativePath} to the approved Development API? It may change data.`))) {
        throw new Error('Cancelled in preview.');
      }
      capture({ request: { method: entry.HttpMethod, path: entry.RelativePath, inputs: maskInputs(apiInputs) } });
      if (trace) trace({ kind: 'data', message: `Calling approved ${entry.HttpMethod} ${entry.RelativePath}` });
      const response = await http.post(`/project-api/${projectId}/endpoints/${d.endpointId}/execute`, request);
      if (response.MsgCode !== 0) throw new Error(response.Message || `API request failed (${response.StatusCode}).`);
      return response.Data;

    };

    fns[d.id] = async (ctx = {}) => {
      const st = store.getState();
      st.setLoading(targets, true);
      if (trace) trace({ kind: 'data', dataSourceId: d.id, message: `Calling ${dataSourceShortLabel(d)}`, title: dataSourceLabel(d) });
      let sent = {};
      try {
        ctx.lastResponse = undefined;
        ctx.lastError = null;
        const data = await call(ctx, (x) => {
          sent = x;
        });
        ctx.lastResponse = data;
        // One line per call carries everything the inspector shows: what was sent and what came back.
        if (trace) trace({ kind: 'data', dataSourceId: d.id, message: `Response from ${dataSourceShortLabel(d)}`, title: dataSourceLabel(d), detail: { ...sent, response: data } });
        const next = store.getState();
        (d.outputs || []).forEach((o) => {
          const value =
            d.kind === 'gateway'
              ? gatewayOutput(data, { resultSet: o.resultSet, ...(o.jsonColumn !== undefined ? { jsonColumn: o.jsonColumn } : {}), path: o.path || '$' })
              : jsonPath(data, o.path || '$');
          next.setComponentProp(o.target.component, o.target.property, value);
        });
        gridResets.forEach((id) => next.setComponentProps(id, emptyGridEdits()));
        next.setLoading(targets, false);
        return true;
      } catch (error) {
        // The message is shown on the first target and is available to a following step as error.message.
        ctx.lastError = { message: error.message };
        if (trace) trace({kind:'error', message:'Data source execution stopped; success branch will not run.'});
        store.getState().setError(targets, error.message);
        if (trace) trace({ kind: 'error', dataSourceId: d.id, message: `${dataSourceShortLabel(d)}: ${error.message}`, title: dataSourceLabel(d), detail: { ...sent, error: error.message } });
        return false;
      }
    };
  });
  return fns;
}
