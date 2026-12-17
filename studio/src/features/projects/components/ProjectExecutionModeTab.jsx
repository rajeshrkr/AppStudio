import { useEffect, useMemo, useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import { projectService } from '../projectService';

const OPTIONS = [
  ['DIRECT_SP', 'Direct SP Call', 'The Studio gateway runs the project\'s allowed stored procedures on the project SQL connection.'],
  ['REST_API', 'API Call', 'Screens call the REST API endpoints approved in Data > REST API Endpoints.'],
  ['GENERIC_API', 'Generic API', 'Each stored-procedure call goes to the company\'s single generic API (procedure name + parameters). Screens do not change.'],
];
const DEFAULT_CONTRACT = {
  method: 'POST',
  procedureField: 'procedureName',
  includeSchema: true,
  parametersField: 'parameters',
  parametersStyle: 'object',
  arrayNameField: 'name',
  arrayValueField: 'value',
  parameterPrefix: '',
  extraFields: {},
  userTokenHeader: '',
  response: { resultSetsPath: '$.resultSets', rowsField: 'rows', returnValuePath: '$.returnValue', outputParametersPath: '$.outputParameters', successPath: '', successValue: 'true', messagePath: '$.message' },
};

/** Example request body for the current mapping (what the Studio / app sends). */
function exampleRequest(c) {
  const params = { CustomerID: 1, Search: 'pizza' };
  const entries = Object.entries(params).map(([k, v]) => [`${c.parameterPrefix}${k}`, v]);
  const p = c.parametersStyle === 'array' ? entries.map(([k, v]) => ({ [c.arrayNameField]: k, [c.arrayValueField]: v })) : Object.fromEntries(entries);
  return { ...(c.extraFields || {}), [c.procedureField]: c.includeSchema ? 'dbo.MobileCodeSample_FD_Restaurant_List_sp' : 'MobileCodeSample_FD_Restaurant_List_sp', [c.parametersField]: p };
}

function Field({ id, label, hint, children }) {
  return (
    <div className="col-md-6 mb-2">
      <label className="form-label small mb-1" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint ? <div className="form-text">{hint}</div> : null}
    </div>
  );
}

export default function ProjectExecutionModeTab({ projectId }) {
  const [value, setValue] = useState({ mode: 'DIRECT_SP', genericApiUrlDev: '', genericApiUrlTest: '', genericApiUrlProd: '', contract: DEFAULT_CONTRACT, authType: 'None', authHeaderName: '', hasSecret: false, appConnection: 'STUDIO' });
  const [secret, setSecret] = useState('');
  const [testToken, setTestToken] = useState('');
  const [username, setUsername] = useState('');
  const [extraText, setExtraText] = useState('{}');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [procedures, setProcedures] = useState([]);
  const [test, setTest] = useState({ allowedProcedureId: '', environment: 'Development', inputs: '{}' });
  const [testResult, setTestResult] = useState(null);
  const [testBusy, setTestBusy] = useState(false);

  useEffect(() => {
    let active = true;
    projectService
      .getExecutionMode(projectId)
      .then((v) => {
        if (!active) return;
        const contract = { ...DEFAULT_CONTRACT, ...(v.contract || {}), response: { ...DEFAULT_CONTRACT.response, ...((v.contract && v.contract.response) || {}) } };
        setValue({ ...v, contract });
        setExtraText(JSON.stringify(contract.extraFields || {}, null, 0));
      })
      .catch((e) => active && setMessage({ kind: 'danger', text: e.message }))
      .finally(() => active && setLoading(false));
    http
      .get(`/project-sql-objects/${projectId}/allowed-procedures`)
      .then((r) => active && setProcedures(Array.isArray(r) ? r : r?.items || []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId]);

  const update = (key, v) => setValue((old) => ({ ...old, [key]: v }));
  const setContract = (key, v) => setValue((old) => ({ ...old, contract: { ...old.contract, [key]: v } }));
  const setResponse = (key, v) => setValue((old) => ({ ...old, contract: { ...old.contract, response: { ...old.contract.response, [key]: v } } }));
  const c = value.contract || DEFAULT_CONTRACT;
  const extraFields = useMemo(() => {
    try {
      const parsed = JSON.parse(extraText || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }, [extraText]);
  const preview = useMemo(() => {
    const body = JSON.stringify(exampleRequest({ ...c, extraFields: extraFields || {} }), null, 2);
    // The user's token header (value from the signed-in user's session on the server; shown as a placeholder).
    return c.userTokenHeader ? `Headers:\n  ${c.userTokenHeader}: <signed-in user's token>\n\nBody:\n${body}` : body;
  }, [c, extraFields]);

  async function save(e) {
    e.preventDefault();
    if (extraFields === null) {
      setMessage({ kind: 'danger', text: 'Fixed fields must be a JSON object, e.g. {"appCode":"MOBILE"}.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await projectService.saveExecutionMode(projectId, {
        mode: value.mode,
        genericApiUrlDev: value.genericApiUrlDev || '',
        genericApiUrlTest: value.genericApiUrlTest || '',
        genericApiUrlProd: value.genericApiUrlProd || '',
        contract: { ...c, extraFields },
        authType: value.authType,
        authHeaderName: value.authHeaderName || '',
        appConnection: value.appConnection || 'STUDIO',
        ...(secret ? { secret } : {}),
        ...(username ? { username } : {}),
        ...(testToken.trim() ? { testToken: testToken.trim() } : {}),
      });
      if (testToken.trim()) update('hasTestToken', true);
      setTestToken('');
      setSecret('');
      setUsername('');
      if (value.authType !== 'None' && secret) update('hasSecret', true);
      if (value.authType === 'None') update('hasSecret', false);
      setMessage({ kind: 'success', text: 'Execution mode settings saved.' });
    } catch (err) {
      setMessage({ kind: 'danger', text: err.message || 'Could not save execution mode.' });
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    let inputs;
    try {
      inputs = JSON.parse(test.inputs || '{}');
    } catch {
      setTestResult({ error: 'Inputs must be JSON, e.g. {"CustomerID":1}.' });
      return;
    }
    setTestBusy(true);
    setTestResult(null);
    try {
      const r = await http.post(`/projects/${projectId}/execution-mode/test`, { allowedProcedureId: Number(test.allowedProcedureId), environment: test.environment, inputs });
      setTestResult({ data: r });
    } catch (err) {
      setTestResult({ error: err.message || 'The test call failed.' });
    } finally {
      setTestBusy(false);
    }
  }

  return (
    <form className="card-section" onSubmit={save} style={{ maxWidth: 980 }}>
      <h5>Application Data Execution Mode</h5>
      <p className="text-muted small">{"How the app's stored-procedure calls reach your data."} Screens and actions stay the same in every mode; only the route changes.</p>
      {loading ? (
        <p>Loading settings...</p>
      ) : (
        <>
          {OPTIONS.map(([id, label, description]) => (
            <label key={id} className="d-flex gap-2 align-items-start mb-2">
              <input type="radio" name="executionMode" checked={value.mode === id} onChange={() => update('mode', id)} />
              <span>
                <strong>{label}</strong>
                <br />
                <small className="text-muted">{description}</small>
              </span>
            </label>
          ))}
          {value.mode === 'GENERIC_API' && (
            <div className="border rounded p-3 mb-3">
              <h6 className="mb-2">Generic API addresses</h6>
              {[
                ['genericApiUrlDev', 'Development (Preview)'],
                ['genericApiUrlTest', 'Simulation / Testing'],
                ['genericApiUrlProd', 'Live / Production (https only)'],
              ].map(([key, label]) => (
                <div key={key} className="mb-2">
                  <label className="form-label small mb-1" htmlFor={key}>
                    {label}
                  </label>
                  <input className="form-control form-control-sm" id={key} type="url" maxLength={400} value={value[key] || ''} onChange={(e) => update(key, e.target.value)} placeholder="https://erp-api.company.com/api/execute" />
                </div>
              ))}
              <p className="form-text mb-3">Internal (intranet or http) addresses must also be listed in RNLCS_GENERIC_API_ALLOWED_HOSTS on the Studio server.</p>
              <h6 className="mb-2">How the installed app connects</h6>
              {[
                ['STUDIO', 'Through the Studio server', 'The app calls the Studio server, which adds the sign-in key, checks the allowed procedures, fills @UserID / @DeviceID from the session and records calls in the App Monitor.'],
                ['DIRECT', 'Directly to the Generic API (no middle server)', 'The app calls the Generic API itself; the Studio is not needed at run time. The company API must do the checks (see below).'],
              ].map(([id, label, description]) => (
                <label key={id} className="d-flex gap-2 align-items-start mb-2">
                  <input type="radio" name="appConnection" checked={(value.appConnection || 'STUDIO') === id} onChange={() => update('appConnection', id)} />
                  <span>
                    <strong>{label}</strong>
                    <br />
                    <small className="text-muted">{description}</small>
                  </span>
                </label>
              ))}
              {value.appConnection === 'DIRECT' && (
                <div className="alert alert-warning small mb-3">
                  <strong>The Generic API must check what the Studio server would:</strong>
                  <ol className="mb-1 ps-3">
                    <li>Run only the app&apos;s procedures (the export lists them in DIRECT_API.md and mobilecode.manifest.json).</li>
                    <li>Check each user&apos;s token (Per-user token below, token column in App sign-in) and use the user it belongs to: @UserID from the app can be changed.</li>
                    <li>Limit sign-in attempts, use https outside the office network, and keep its own log (the App Monitor does not see these calls).</li>
                  </ol>
                  No shared key: anything in the APK can be read, so &quot;Sign-in to the Generic API&quot; must be <strong>None</strong>.
                  {value.authType !== 'None' && <div className="text-danger fw-semibold mt-1">Now set to {value.authType}: change it to None (use a per-user token) before saving.</div>}
                  <div className="mt-1">Preview and the Test call still go through the Studio server.</div>
                </div>
              )}

              <h6 className="mb-2">Request: how a procedure call is sent</h6>
              <div className="row">
                <Field id="gaMethod" label="HTTP method">
                  <select id="gaMethod" className="form-select form-select-sm" value={c.method} onChange={(e) => setContract('method', e.target.value)}>
                    <option>POST</option>
                    <option>PUT</option>
                  </select>
                </Field>
                <Field id="gaProcField" label="Procedure name field" hint="JSON field that holds the procedure name.">
                  <input id="gaProcField" className="form-control form-control-sm" value={c.procedureField} onChange={(e) => setContract('procedureField', e.target.value)} />
                </Field>
                <Field id="gaSchema" label="Procedure name">
                  <select id="gaSchema" className="form-select form-select-sm" value={c.includeSchema ? 'yes' : 'no'} onChange={(e) => setContract('includeSchema', e.target.value === 'yes')}>
                    <option value="yes">With schema (dbo.Name)</option>
                    <option value="no">Name only</option>
                  </select>
                </Field>
                <Field id="gaParamsField" label="Parameters field">
                  <input id="gaParamsField" className="form-control form-control-sm" value={c.parametersField} onChange={(e) => setContract('parametersField', e.target.value)} />
                </Field>
                <Field id="gaStyle" label="Parameters as">
                  <select id="gaStyle" className="form-select form-select-sm" value={c.parametersStyle} onChange={(e) => setContract('parametersStyle', e.target.value)}>
                    <option value="object">Object: {'{ "Name": value }'}</option>
                    <option value="array">List: {'[{ "name": ..., "value": ... }]'}</option>
                  </select>
                </Field>
                <Field id="gaPrefix" label="Parameter names">
                  <select id="gaPrefix" className="form-select form-select-sm" value={c.parameterPrefix} onChange={(e) => setContract('parameterPrefix', e.target.value)}>
                    <option value="">Without @ (CustomerID)</option>
                    <option value="@">With @ (@CustomerID)</option>
                  </select>
                </Field>
                {c.parametersStyle === 'array' && (
                  <>
                    <Field id="gaNameField" label="List item: name field">
                      <input id="gaNameField" className="form-control form-control-sm" value={c.arrayNameField} onChange={(e) => setContract('arrayNameField', e.target.value)} />
                    </Field>
                    <Field id="gaValueField" label="List item: value field">
                      <input id="gaValueField" className="form-control form-control-sm" value={c.arrayValueField} onChange={(e) => setContract('arrayValueField', e.target.value)} />
                    </Field>
                  </>
                )}
                <Field id="gaExtra" label="Fixed fields sent with every call (JSON)" hint='e.g. {"appCode":"MOBILE","company":"01"}. No secrets here.'>
                  <input id="gaExtra" className={`form-control form-control-sm${extraFields === null ? ' is-invalid' : ''}`} value={extraText} onChange={(e) => setExtraText(e.target.value)} />
                </Field>
              </div>
              <details className="mb-3">
                <summary className="small">Example request</summary>
                <pre className="small bg-light p-2 mb-0">{preview}</pre>
              </details>

              <h6 className="mb-2">Response: where the results are</h6>
              <div className="row">
                <Field id="gaSets" label="Result sets path" hint="e.g. $.resultSets, $.data or $.Table. Accepts a row list, a list of lists, a list of { rows } or { Table: [...], Table1: [...] }.">
                  <input id="gaSets" className="form-control form-control-sm" value={c.response.resultSetsPath} onChange={(e) => setResponse('resultSetsPath', e.target.value)} />
                </Field>
                <Field id="gaRows" label="Rows field inside a result set" hint="Used when a result set is an object, e.g. { rows: [...] }.">
                  <input id="gaRows" className="form-control form-control-sm" value={c.response.rowsField} onChange={(e) => setResponse('rowsField', e.target.value)} />
                </Field>
                <Field id="gaReturn" label="Return value path">
                  <input id="gaReturn" className="form-control form-control-sm" value={c.response.returnValuePath} onChange={(e) => setResponse('returnValuePath', e.target.value)} />
                </Field>
                <Field id="gaOutput" label="Output parameters path">
                  <input id="gaOutput" className="form-control form-control-sm" value={c.response.outputParametersPath} onChange={(e) => setResponse('outputParametersPath', e.target.value)} />
                </Field>
                <Field id="gaMessage" label="Error / message path">
                  <input id="gaMessage" className="form-control form-control-sm" value={c.response.messagePath} onChange={(e) => setResponse('messagePath', e.target.value)} />
                </Field>
                <Field id="gaSuccess" label="Success flag path and value (optional)" hint="e.g. $.success = true. Empty: any HTTP 2xx is success.">
                  <div className="d-flex gap-1">
                    <input id="gaSuccess" className="form-control form-control-sm" value={c.response.successPath} onChange={(e) => setResponse('successPath', e.target.value)} placeholder="$.success" />
                    <input aria-label="Success value" className="form-control form-control-sm" style={{ maxWidth: 110 }} value={c.response.successValue} onChange={(e) => setResponse('successValue', e.target.value)} />
                  </div>
                </Field>
              </div>
              <p className="form-text mb-3">
                Designing screens (Test SP) always runs the procedure directly on the development database; only Preview and the app call the Generic API. Screens read the result the same way as Direct SP: result set rows, <code>$.returnValue</code> and <code>$.outputParameters</code>; Call &amp; check result still checks MsgCode / MsgDesc (or the return value).
              </p>

              <h6 className="mb-2">Sign-in to the Generic API (kept on the server)</h6>
              <div className="row">
                <Field id="gaAuth" label="Type">
                  <select id="gaAuth" className="form-select form-select-sm" value={value.authType} onChange={(e) => update('authType', e.target.value)}>
                    <option value="None">None</option>
                    <option value="ApiKey">API key header</option>
                    <option value="Bearer">Bearer token</option>
                    <option value="Basic">Basic (user + password)</option>
                  </select>
                </Field>
                {value.authType === 'ApiKey' && (
                  <Field id="gaHeader" label="Header name">
                    <input id="gaHeader" className="form-control form-control-sm" value={value.authHeaderName || ''} onChange={(e) => update('authHeaderName', e.target.value)} placeholder="X-API-Key" />
                  </Field>
                )}
                {value.authType === 'Basic' && (
                  <Field id="gaUser" label="User name" hint={value.hasSecret ? 'Leave empty to keep the saved user.' : ''}>
                    <input id="gaUser" className="form-control form-control-sm" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
                  </Field>
                )}
                {value.authType !== 'None' && (
                  <Field id="gaSecret" label={value.authType === 'Basic' ? 'Password' : value.authType === 'Bearer' ? 'Token' : 'API key'} hint={value.hasSecret ? 'Saved (encrypted). Leave empty to keep it.' : 'Stored encrypted; never shown again.'}>
                    <input id="gaSecret" type="password" autoComplete="new-password" className="form-control form-control-sm" value={secret} onChange={(e) => setSecret(e.target.value)} />
                  </Field>
                )}
              </div>
              <p className="form-text mt-0">Used for every call when the API has one shared key, and for the login call itself.</p>

              <h6 className="mb-2">Per-user token (each app user&apos;s own token)</h6>
              <div className="row">
                <Field id="gaUserToken" label="Header for the user's token" hint="e.g. Authtoken. Empty: off. The token comes from the user's login (App sign-in below: token column / token procedure) and stays on the Studio server.">
                  <input id="gaUserToken" className="form-control form-control-sm" value={c.userTokenHeader || ''} onChange={(e) => setContract('userTokenHeader', e.target.value.trim())} placeholder="Authtoken" />
                </Field>
                {c.userTokenHeader && (
                  <Field id="gaTestToken" label="Test user's token (Preview and Test call)" hint={value.hasTestToken ? 'Saved (encrypted). Leave empty to keep it.' : 'Optional. Stored encrypted; never shown again. Without it, Preview calls go without the user header.'}>
                    <div className="d-flex gap-1">
                      <input id="gaTestToken" type="password" autoComplete="new-password" className="form-control form-control-sm" value={testToken} onChange={(e) => setTestToken(e.target.value)} />
                      {value.hasTestToken && (
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm text-nowrap"
                          onClick={async () => {
                            try {
                              await projectService.saveExecutionMode(projectId, { mode: value.mode, clearTestToken: true });
                              update('hasTestToken', false);
                              setMessage({ kind: 'success', text: 'Test token removed.' });
                            } catch (err) {
                              setMessage({ kind: 'danger', text: err.message || 'Could not remove the test token.' });
                            }
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </Field>
                )}
              </div>
            </div>
          )}
          {message && (
            <div role="status" className={`alert alert-${message.kind} py-2`}>
              {message.text}
            </div>
          )}
          <button className="btn btn-primary btn-sm" disabled={busy}>
            {busy ? 'Saving...' : 'Save Execution Mode'}
          </button>

          {value.mode === 'GENERIC_API' && (
            <div className="border rounded p-3 mt-3">
              <h6 className="mb-1">Test call</h6>
              <p className="form-text mt-0">Save first. Runs one allowed procedure through the Generic API and shows what screens will receive. It is not rolled back.</p>
              <div className="row">
                <Field id="gaTestProc" label="Allowed stored procedure">
                  <select id="gaTestProc" className="form-select form-select-sm" value={test.allowedProcedureId} onChange={(e) => setTest((t) => ({ ...t, allowedProcedureId: e.target.value }))}>
                    <option value="">Choose...</option>
                    {procedures.map((p) => (
                      <option key={p.AllowedProcedureID} value={p.AllowedProcedureID}>
                        {p.SchemaName}.{p.ProcedureName}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="gaTestEnv" label="Environment">
                  <select id="gaTestEnv" className="form-select form-select-sm" value={test.environment} onChange={(e) => setTest((t) => ({ ...t, environment: e.target.value }))}>
                    <option>Development</option>
                    <option>Testing</option>
                    <option>Production</option>
                  </select>
                </Field>
                <Field id="gaTestInputs" label="Parameters (JSON)" hint='e.g. {"CustomerID":1,"Search":"pizza"}'>
                  <input id="gaTestInputs" className="form-control form-control-sm" value={test.inputs} onChange={(e) => setTest((t) => ({ ...t, inputs: e.target.value }))} />
                </Field>
              </div>
              <button type="button" className="btn btn-outline-primary btn-sm" disabled={testBusy || !test.allowedProcedureId} onClick={runTest}>
                {testBusy ? 'Calling...' : 'Run test call'}
              </button>
              {testResult?.error && <div className="alert alert-danger py-2 mt-2 mb-0">{testResult.error}</div>}
              {testResult?.data?.mappingNote && <div className="alert alert-warning py-2 mt-2 mb-0 small">{testResult.data.mappingNote}</div>}
              {testResult?.data && (
                <div className="row g-2 mt-1">
                  <div className="col-lg-6">
                    <div className="small fw-semibold">What screens receive</div>
                    <pre className="small bg-light p-2 mb-0" style={{ maxHeight: 320, overflow: 'auto' }}>{JSON.stringify((({ apiReply, mappingNote, ...rest }) => rest)(testResult.data), null, 2)}</pre>
                  </div>
                  <div className="col-lg-6">
                    <div className="small fw-semibold">The API&apos;s own reply (password / token fields masked)</div>
                    <pre className="small bg-light p-2 mb-0" style={{ maxHeight: 320, overflow: 'auto' }}>{typeof testResult.data.apiReply === 'string' ? testResult.data.apiReply : JSON.stringify(testResult.data.apiReply ?? null, null, 2)}</pre>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </form>
  );
}
