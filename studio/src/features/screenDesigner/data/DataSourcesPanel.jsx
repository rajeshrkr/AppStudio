import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { http } from '../../../shared/api/httpClient';
import { useDesigner } from '../DesignerContext';
import { useApiQuery } from '../../../shared/hooks/useApiQuery';
import { useAuth } from '../../../shared/auth/AuthContext';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { gatewayService, envKeyOf } from '../../dataSources/gatewayService';
import ParameterInputs, { toParameterValues } from '../../dataSources/components/ParameterInputs';
import { knownResultColumns, rememberResultColumns } from '../model/responseFields';
import { autoMatchInputs, autoMatchOutputs, bindableProperties, bindableTargets, createDataSource, pathSuggestions, previewValues, valueSources } from '../model/dataSourceOps';

const LOAD_ON = [
  { value: 'screenLoad', label: 'When the screen opens' },
  { value: 'event', label: 'From an event (workflow Refresh)' },
  { value: 'manual', label: 'Only when a workflow calls it' },
];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Encodes an input source as a <select> value and back. */
function sourceKey(from) {
  if (from && typeof from === 'object') {
    if (from.type === 'component') return `c:${from.id}`;
    if (from.type === 'screenParam') return `p:${from.name}`;
    if (from.type === 'variable') return `v:${from.id}`;
  }
  return 'k';
}
function sourceFromKey(key, previous) {
  if (key.startsWith('c:')) return { type: 'component', id: key.slice(2), property: 'value' };
  if (key.startsWith('p:')) return { type: 'screenParam', name: key.slice(2) };
  if (key.startsWith('v:')) return { type: 'variable', id: key.slice(2) };
  return previous && typeof previous !== 'object' ? previous : '';
}

/** Picks the Development registration of an operation identifier when there is one (what the app uses). */
// eslint-disable-next-line no-unused-vars -- kept for the gateway preview flow; not wired in Increment 37
function preferredRegistration(items, key) {
  const regs = (items || []).filter((o) => o.operationKey === key);
  return regs.find((o) => o.environment === 'Development') || regs[0] || null;
}

/** Parameters the server fills from the app session (Increment 90). */
const SERVER_FILLED = ['userid', 'deviceid'];

function InputsEditor({ ds, parameters, onChange, idPrefix, testControl = null }) {
  const ctx = useDesigner();
  const sources = valueSources(ctx.design);
  const screenParams = ctx.design.screen?.parameters || [];
  const variables = ctx.design.variables || [];
  const inputs = ds.inputs || [];
  const setInput = (i, patch) => onChange({ ...ds, inputs: inputs.map((x, j) => (j === i ? { ...x, ...patch } : x)) }, `${ds.id}:inputs:${i}`);
  // App sign-in (Increment 90): @UserID / @DeviceID come from the app session on the server, never from the screen.
  const serverFilled = (parameters || []).filter((p) => p.direction !== 'out' && SERVER_FILLED.includes(String(p.name).replace(/^@/, '').toLowerCase())).map((p) => p.name);
  const paramNames = (parameters || []).filter((p) => p.direction !== 'out' && !serverFilled.includes(p.name)).map((p) => p.name);
  const unmapped = paramNames.filter((n) => !inputs.some((i) => i.param.toLowerCase() === n.toLowerCase()));

  return (
    <div className="ds-section">
      <div className="ds-section-head">
        <span>Inputs</span>
        {parameters && (
          <button
            type="button"
            className="btn btn-link btn-sm p-0 ms-auto"
            onClick={() => onChange({ ...ds, inputs: autoMatchInputs((parameters || []).filter((p) => !serverFilled.includes(p.name)), ctx.design, inputs) })}
            title="Map parameters to screen parameters, components or variables with the same name"
          >
            <i className="bi bi-magic me-1" aria-hidden="true" />
            Match by name
          </button>
        )}
      </div>
      {serverFilled.length > 0 && (
        <p className="designer-hint mb-1" title="Filled from the app session: the user who signed in and this device. The app cannot send or change them.">
          <i className="bi bi-person-lock me-1" aria-hidden="true" />
          {serverFilled.map((n) => `@${String(n).replace(/^@/, '')}`).join(' and ')} filled by the server (signed-in user and device).
        </p>
      )}
      {inputs.length === 0 && (
        <p className="designer-hint mb-1">No inputs mapped.{unmapped.length ? ' Parameters left out use their procedure default.' : ''}</p>
      )}
      {inputs.map((inp, i) => {
        const key = sourceKey(inp.from);
        const ignored = SERVER_FILLED.includes(String(inp.param || '').replace(/^@/, '').toLowerCase());
        return (
          <div className="ds-row" key={i} title={ignored ? 'Ignored when the app runs: the server fills this from the app session.' : undefined}>
            {ignored && <span className="badge text-bg-warning align-self-center">Server fills</span>}
            {parameters ? (
              <select
                className="form-select form-select-sm"
                aria-label={`Input ${i + 1} parameter`}
                value={inp.param}
                onChange={(e) => setInput(i, { param: e.target.value })}
              >
                {!paramNames.includes(inp.param) && <option value={inp.param}>{inp.param} (unknown)</option>}
                {paramNames.map((n) => (
                  <option key={n} value={n}>
                    @{n}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="form-control form-control-sm"
                aria-label={`Input ${i + 1} name`}
                placeholder="name"
                value={inp.param}
                onChange={(e) => setInput(i, { param: e.target.value })}
              />
            )}
            <span className="ds-arrow" aria-hidden="true">
              ←
            </span>
            <select
              className="form-select form-select-sm"
              aria-label={`Input ${i + 1} source`}
              value={key}
              onChange={(e) => setInput(i, { from: sourceFromKey(e.target.value, inp.from) })}
            >
              <option value="k">Constant value</option>
              {sources.length > 0 && (
                <optgroup label="Component value">
                  {sources.map((c) => (
                    <option key={c.id} value={`c:${c.id}`}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {screenParams.length > 0 && (
                <optgroup label="Screen parameter">
                  {screenParams.map((p) => (
                    <option key={p.name} value={`p:${p.name}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {variables.length > 0 && (
                <optgroup label="Variable">
                  {variables.map((v) => (
                    <option key={v.id} value={`v:${v.id}`}>
                      {v.id.replace(/^var_/, '')}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <button
              type="button"
              className="row-action danger"
              title="Remove input"
              aria-label={`Remove input ${inp.param}`}
              onClick={() => onChange({ ...ds, inputs: inputs.filter((_, j) => j !== i) })}
            >
              <i className="bi bi-x-lg" />
            </button>
            {key === 'k' && (
              <input
                id={`${idPrefix}-const-${i}`}
                className="form-control form-control-sm ds-const"
                aria-label={`Constant value for ${inp.param}`}
                placeholder="value"
                value={inp.from ?? ''}
                onChange={(e) => setInput(i, { from: e.target.value })}
              />
            )}
          </div>
        );
      })}
      <div className="d-flex align-items-center flex-wrap gap-2">
      <button
        type="button"
        className="btn btn-outline-primary btn-sm"
        onClick={() => onChange({ ...ds, inputs: [...inputs, { param: unmapped[0] || '', from: '' }] })}
        disabled={parameters && unmapped.length === 0}
      >
        <i className="bi bi-plus-lg me-1" aria-hidden="true" />
        Add input
      </button>
      {testControl}
      </div>
    </div>
  );
}

function OutputsEditor({ ds, resultSets, onChange, idPrefix }) {
  const ctx = useDesigner();
  const { projectId } = useParams();
  const [matched, setMatched] = useState(null);
  // Result columns seen when this procedure last ran (Test SP / Preview), for "Match result columns".
  const knownColumns = ds.kind === 'gateway' && ds.operationId ? (knownResultColumns(projectId, ds.operationId) || [])[0] || [] : [];
  const matchColumns = () => {
    const r = autoMatchOutputs(ctx.design, knownColumns, ds.outputs || [], 0);
    setMatched(r.added);
    if (r.added.length) onChange({ ...ds, outputs: r.outputs });
  };
  const targets = bindableTargets(ctx.design);
  const outputs = ds.outputs || [];
  const isGateway = ds.kind === 'gateway';
  const setOutput = (i, patch) => onChange({ ...ds, outputs: outputs.map((x, j) => (j === i ? { ...x, ...patch } : x)) }, `${ds.id}:outputs:${i}`);
  const defaultTarget = targets[0];

  return (
    <div className="ds-section">
      <div className="ds-section-head">
        <span>Outputs → components</span>
      </div>
      {outputs.length === 0 && <p className="designer-hint mb-1">Map each result set or JSON value to a component property.</p>}
      {outputs.map((o, i) => {
        const set = isGateway && resultSets ? resultSets[o.resultSet] : null;
        const jsonFields = set ? set.fields.filter((f) => f.isJson) : [];
        const target = targets.find((t) => t.id === o.target?.component);
        const props = target ? bindableProperties(target.type) : [];
        const listId = `${idPrefix}-paths-${i}`;
        return (
          <div className="ds-out" key={i}>
            {isGateway && (
              <div className="ds-row">
                <select
                  className="form-select form-select-sm"
                  aria-label={`Output ${i + 1} result set`}
                  value={o.resultSet ?? 0}
                  onChange={(e) => setOutput(i, { resultSet: Number(e.target.value), jsonColumn: undefined, path: '$' })}
                >
                  {(resultSets || [{}, {}, {}]).map((_, n) => (
                    <option key={n} value={n}>
                      Result set {n + 1}
                    </option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm"
                  aria-label={`Output ${i + 1} JSON column`}
                  value={o.jsonColumn || ''}
                  onChange={(e) => setOutput(i, { jsonColumn: e.target.value || undefined, path: '$' })}
                >
                  <option value="">Rows</option>
                  {jsonFields.map((f) => (
                    <option key={f.name} value={f.name}>
                      JSON in {f.name}
                    </option>
                  ))}
                  {o.jsonColumn && !jsonFields.some((f) => f.name === o.jsonColumn) && <option value={o.jsonColumn}>JSON in {o.jsonColumn} (?)</option>}
                </select>
              </div>
            )}
            <div className="ds-row">
              <input
                className="form-control form-control-sm ds-path"
                aria-label={`Output ${i + 1} path`}
                list={listId}
                placeholder="$"
                value={o.path ?? '$'}
                onChange={(e) => setOutput(i, { path: e.target.value.trim() || '$' })}
              />
              <datalist id={listId}>
                {(isGateway ? pathSuggestions(set, o.jsonColumn) : ['$', '$.items']).map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              <span className="ds-arrow" aria-hidden="true">
                →
              </span>
              <select
                className="form-select form-select-sm"
                aria-label={`Output ${i + 1} target component`}
                value={o.target?.component || ''}
                onChange={(e) => {
                  const t = targets.find((x) => x.id === e.target.value);
                  setOutput(i, { target: { component: e.target.value, property: t ? bindableProperties(t.type)[0] : '' } });
                }}
              >
                <option value="">Component…</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                className="form-select form-select-sm ds-prop"
                aria-label={`Output ${i + 1} target property`}
                value={o.target?.property || ''}
                onChange={(e) => setOutput(i, { target: { ...o.target, property: e.target.value } })}
              >
                {props.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="row-action danger"
                title="Remove output"
                aria-label={`Remove output ${i + 1}`}
                onClick={() => onChange({ ...ds, outputs: outputs.filter((_, j) => j !== i) })}
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        className="btn btn-outline-primary btn-sm"
        disabled={!defaultTarget}
        title={defaultTarget ? undefined : 'Add a Data Grid, Display Field, Dropdown or List Box first'}
        onClick={() =>
          onChange({
            ...ds,
            outputs: [
              ...outputs,
              {
                ...(isGateway ? { resultSet: 0 } : {}),
                path: '$',
                target: { component: defaultTarget.id, property: bindableProperties(defaultTarget.type)[0] },
              },
            ],
          })
        }
      >
        <i className="bi bi-plus-lg me-1" aria-hidden="true" />
        Add output
      </button>
      {ds.kind === 'gateway' && (
        <button
          type="button"
          className="btn btn-outline-primary btn-sm ms-1"
          disabled={!knownColumns.length}
          title={
            knownColumns.length
              ? `Fill components whose name or label matches a column: ${knownColumns.join(', ')}`
              : 'Run the procedure once (Test SP) so its result columns are known'
          }
          onClick={matchColumns}
        >
          <i className="bi bi-magic me-1" aria-hidden="true" />
          Match result columns
        </button>
      )}
      {matched && (
        <div className="ds-automatch" role="status">
          {matched.length
            ? `Matched ${matched.length}: ${matched.map((m) => `${m.column} → ${m.name}`).join(', ')}`
            : 'No new matches. Name a component like the column (e.g. "location" or "locationField" for Location), or set its label.'}
        </div>
      )}
    </div>
  );
}

/** Runs a gateway data source as the signed-in developer and shows the result on the canvas (Studio preview). */
// eslint-disable-next-line no-unused-vars -- kept for the gateway preview flow; not wired in Increment 37
function PreviewRun({ ds, operation }) {
  const ctx = useDesigner();
  const { user } = useAuth();
  const constants = Object.fromEntries((ds.inputs || []).filter((i) => typeof i.from !== 'object' && i.from !== '').map((i) => [i.param, String(i.from)]));
  const [values, setValues] = useState(constants);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const allowed = operation.allowedRoles.includes(user?.role);

  const run = async (confirmWrite) => {
    setRunning(true);
    setError(null);
    setConfirming(false);
    try {
      const response = await gatewayService.execute(envKeyOf(operation.environment), operation.operationKey, toParameterValues(operation.parameters, values), {
        confirmWrite,
      });
      const live = previewValues(ds, response);
      ctx.setLivePreview(ds.id, live);
      setSummary(
        `${response.resultSets.map((rs, i) => `${rs.rowCount} row(s) in result set ${i + 1}`).join(', ')} in ${response.durationMs} ms → ${Object.keys(live).length} component(s) updated on the canvas.`,
      );
    } catch (err) {
      setError(err);
      setSummary(null);
    } finally {
      setRunning(false);
    }
  };

  if (!allowed) return <p className="designer-hint">Your role ({user?.role}) cannot run this operation, so it cannot be previewed here.</p>;
  return (
    <div className="ds-section ds-preview">
      <div className="ds-section-head">
        <span>Preview with live data</span>
      </div>
      <p className="designer-hint mb-1">Test values for this run ({operation.environment}). Empty values use the procedure default.</p>
      <ParameterInputs
        idPrefix={`pv-${ds.id}`}
        parameters={operation.parameters}
        values={values}
        onChange={setValues}
        errors={error?.fieldErrors}
        disabled={running}
      />
      <button
        type="button"
        className={`btn btn-sm ${operation.accessType === 'Write' ? 'btn-outline-danger' : 'btn-primary'}`}
        onClick={() => (operation.accessType === 'Write' ? setConfirming(true) : run(false))}
        disabled={running || !(ds.outputs || []).length}
        title={(ds.outputs || []).length ? undefined : 'Map at least one output first'}
      >
        {running ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" /> : <i className="bi bi-play-fill me-1" aria-hidden="true" />}
        Run preview
      </button>
      {summary && (
        <div className="small text-success mt-1">
          <i className="bi bi-check-circle me-1" aria-hidden="true" />
          {summary}
        </div>
      )}
      <ErrorAlert error={error} title="Preview failed" onDismiss={() => setError(null)} />
      <ConfirmDialog
        show={confirming}
        title="Run a write operation"
        confirmLabel="Run and change data"
        busy={running}
        onConfirm={() => run(true)}
        onCancel={() => setConfirming(false)}
      >
        <strong>{operation.operationKey}</strong> changes data in <strong>{operation.environment}</strong>. The call is audited. Continue?
      </ConfirmDialog>
    </div>
  );
}

function TestOperation({ ds, projectId, chosen, onChange, inline = false }) {
  const [values,setValues]=useState({});
  const [running,setRunning]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [visible,setVisible]=useState(inline);
  const inputs=ds.inputs||[];
  const run=async()=>{
    setRunning(true);setError('');setResult(null);
    try{
      const response=await http.post(`/project-sql-objects/${projectId}/allowed-procedures/${chosen.AllowedProcedureID}/test`,{inputs:Object.fromEntries(inputs.filter(i=>i.param).map(i=>[i.param,values[i.param]??'']))});
      setResult(response);
      rememberResultColumns(projectId, ds.operationId, response?.resultSets);
    }catch(e){setError(e.message||'Test failed');}finally{setRunning(false);}
  };
  return <div className="d-inline-block">
    {!inline && <button type="button" className="btn btn-primary btn-sm" disabled={running} onClick={()=>setVisible(!visible)}><i className="bi bi-play-circle me-1"/>Test SP / API</button>}
    {visible&&<div className="border rounded p-2 mt-2" style={{minWidth:0}} role="region" aria-label="Procedure test inspector">
      <p className="small text-muted">Development database only. Enter temporary test values; never use real passwords or production data.</p>
      {inputs.map((i,n)=><div className="mb-2" key={n}><label className="form-label small">@{i.param}</label><input className="form-control form-control-sm" type={/pass|secret|token/i.test(i.param)?'password':'text'} autoComplete="off" value={values[i.param]??''} onChange={e=>setValues(v=>({...v,[i.param]:e.target.value}))}/></div>)}
      <button type="button" className="btn btn-primary btn-sm" disabled={running||!inputs.length} onClick={run}>{running?'Executing…':'Execute test'}</button>
      {error&&<div className="alert alert-danger small mt-2" role="alert">{error}</div>}
      {result&&<div className="mt-2"><div className="small text-success">Completed in {result.durationMs} ms</div>
        {(result.resultSets||[]).map((set,si)=><div key={si} className="mt-2"><div className="fw-semibold small">Result set {si+1} — {set.rowCount} row(s)</div>
          <div className="d-flex flex-wrap gap-1 my-1">{(set.columns||[]).map(col=><button type="button" key={col} className="btn btn-outline-secondary btn-sm" title="Add an output mapping for this field" onClick={()=>onChange({...ds,outputs:[...(ds.outputs||[]),{resultSet:si,path:`$[0][${JSON.stringify(col)}]`,target:{component:'',property:'value'}}]})}>Use {col}</button>)}</div>
          <pre className="small border rounded p-2" style={{maxHeight:220,overflow:'auto'}}>{JSON.stringify(set.rows,null,2)}</pre></div>)}
        {result.truncated&&<p className="text-warning small">Output limited to 100 rows per result set.</p>}
      </div>}
    </div>}
  </div>;
}

function GatewayEditor({ ds, allowed, onChange, projectId }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('configure');
  const chosen = (allowed || []).find(row => `${row.ConnectionID}:${row.SchemaName}.${row.ProcedureName}` === ds.operationId);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return <>
    <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
      <div className="small text-muted text-break">{chosen ? `${chosen.SchemaName}.${chosen.ProcedureName}` : 'No stored procedure selected'}</div>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => { setTab('configure'); setOpen(true); }}>
        <i className="bi bi-window me-1" aria-hidden="true"/> Configure / Test / Assign Result
      </button>
    </div>
    <div className="small text-muted mt-2">{(ds.inputs || []).length} input mappings · {(ds.outputs || []).length} result assignments</div>
    {open && createPortal(
      <div className="rnlcs-sp-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <section className="rnlcs-sp-modal" role="dialog" aria-modal="true" aria-label="Stored procedure configuration and testing">
          <header className="rnlcs-sp-modal-head">
            <div><div className="fw-semibold">Stored Procedure Workspace</div><div className="small text-muted">Configure inputs · Test execution · Assign results</div></div>
            <button type="button" className="btn btn-outline-secondary btn-sm" aria-label="Close stored procedure workspace" onClick={() => setOpen(false)}><i className="bi bi-x-lg"/></button>
          </header>
          <nav className="rnlcs-sp-modal-tabs" aria-label="Stored procedure workspace sections">
            {[['configure','1. Configuration'],['test','2. Test SP'],['results','3. Assign Result']].map(([key,label]) =>
              <button key={key} type="button" className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setTab(key)}>{label}</button>
            )}
          </nav>
          <div className="rnlcs-sp-modal-content">
            {tab === 'configure' && <>
              <div className="prop-row"><label htmlFor={`ds-op-${ds.id}`}>Allowed stored procedure</label><div className="prop-control">
                <select id={`ds-op-${ds.id}`} className="form-select form-select-sm" value={ds.operationId || ''}
                  onChange={e => onChange({ ...ds, operationId: e.target.value, inputs: [], outputs: [] })}>
                  <option value="">Select allowed procedure…</option>
                  {(allowed || []).map(row => <option key={row.AllowedProcedureID} value={`${row.ConnectionID}:${row.SchemaName}.${row.ProcedureName}`}>{row.SchemaName}.{row.ProcedureName}</option>)}
                </select></div></div>
              {chosen ? <><div className="small text-muted my-2">Project {projectId} · Connection {chosen.ConnectionID} · Project Manager approved</div>
                <InputsEditor ds={ds} parameters={null} onChange={onChange} idPrefix={`ds-${ds.id}`} />
              </> : <div className="alert alert-info small">Choose a project-approved stored procedure to configure its input parameters.</div>}
            </>}
            {tab === 'test' && (chosen ? <><div className="alert alert-warning small py-2">Development database only. Testing executes the stored procedure and may change data. Use safe test values.</div>
              <TestOperation key={`${ds.id}:${ds.operationId}`} ds={ds} projectId={projectId} chosen={chosen} onChange={onChange} inline />
            </> : <div className="alert alert-info small">Select a stored procedure in Configuration first.</div>)}
            {tab === 'results' && (chosen ? <><p className="small text-muted">Map returned result-set fields to screen components. Run Test SP to inspect actual returned columns.</p>
              <OutputsEditor ds={ds} resultSets={null} onChange={onChange} idPrefix={`ds-${ds.id}`} />
            </> : <div className="alert alert-info small">Select a stored procedure in Configuration first.</div>)}
          </div>
          <footer className="rnlcs-sp-modal-foot"><span className="small text-muted">Changes use the existing Screen Designer undo/save workflow.</span><button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>Done</button></footer>
        </section>
      </div>, document.body
    )}
  </>;
}

function RestEditor({ ds, onChange, approved = [], loading = false, error = null }) {
  const selected = approved.find((item) => Number(item.EndpointID) === Number(ds.endpointId));
  return (
    <>
      <div className="alert alert-info small py-2">Only Project Manager-approved endpoints can be selected. Preview (Development) calls it through the Studio backend; the generated app does not use the approval yet.</div>
      {error && <div className="alert alert-warning small">Could not load approved endpoints: {error.message || String(error)}</div>}
      <div className="prop-row">
        <label htmlFor={`ds-endpoint-${ds.id}`}>Approved project API</label>
        <div className="prop-control">
          <select id={`ds-endpoint-${ds.id}`} className="form-select form-select-sm" value={ds.endpointId || ''} disabled={loading}
            onChange={(e) => {
              const endpoint = approved.find((item) => String(item.EndpointID) === e.target.value);
              onChange({ ...ds, endpointId: endpoint?.EndpointID || undefined, method: endpoint?.HttpMethod || 'GET', path: endpoint?.RelativePath || '/', inputs: [], outputs: [] });
            }}>
            <option value="">Choose an approved endpoint…</option>
            {approved.map((item) => <option key={item.EndpointID} value={item.EndpointID}>{item.EndpointName} — {item.HttpMethod} {item.RelativePath}</option>)}
          </select>
          {!loading && !approved.length && <div className="designer-hint">No active endpoints. Ask the Project Manager to register one under Data → REST API Endpoints.</div>}
          {ds.endpointId && !selected && <div className="text-danger small">Previously selected endpoint is no longer approved. Select another endpoint.</div>}
        </div>
      </div>
      <div className="prop-row">
        <label htmlFor={`ds-method-${ds.id}`}>Method</label>
        <div className="prop-control">
          <select
            id={`ds-method-${ds.id}`}
            className="form-select form-select-sm"
            value={selected?.HttpMethod || ds.method}
            disabled
            onChange={(e) => onChange({ ...ds, method: e.target.value })}
          >
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="prop-row">
        <label htmlFor={`ds-path-${ds.id}`}>Path</label>
        <div className="prop-control">
          <input
            id={`ds-path-${ds.id}`}
            className="form-control form-control-sm"
            value={selected?.RelativePath || ds.path}
            disabled
            placeholder="/work-orders/{orderId}"
            onChange={(e) => onChange({ ...ds, path: e.target.value }, `${ds.id}:path`)}
          />
          <div className="designer-hint">Relative to the project&apos;s API base URL. {'{name}'} placeholders are filled from inputs.</div>
        </div>
      </div>
      <InputsEditor ds={ds} parameters={null} onChange={onChange} idPrefix={`ds-${ds.id}`} />
      <OutputsEditor ds={ds} resultSets={null} onChange={onChange} idPrefix={`ds-${ds.id}`} />
      <p className="designer-hint">Development Preview can call an approved REST endpoint by ID. Only registered HTTPS endpoints are allowed; write methods require confirmation. Path placeholders and API authentication are not supported yet.</p>
    </>
  );
}

/**
 * Screen data sources (FR-BND-001..005): REST endpoints and registered gateway operations, inputs mapped
 * from components / screen parameters / variables / constants, outputs mapped per result set or JSON path.
 */
export default function DataSourcesPanel({ focusIndex }) {
  const ctx = useDesigner();
  const list = ctx.design.dataSources || [];
  const [selected, setSelected] = useState(focusIndex ?? (list.length ? 0 : null));
  const [pendingRemove, setPendingRemove] = useState(null);
  const { projectId } = useParams();
  const registry = useApiQuery((signal) => http.get(`/project-sql-objects/${projectId}/allowed-procedures`, { signal }), [projectId], { enabled: Boolean(projectId) });
  const apiRegistry = useApiQuery((signal) => http.get(`/project-api/${projectId}/endpoints`, { signal }), [projectId], { enabled: Boolean(projectId) });

  useEffect(() => {
    if (focusIndex !== undefined && focusIndex !== null) setSelected(focusIndex);
  }, [focusIndex]);

  const ds = selected !== null ? list[selected] : null;
  const update = (next, key) =>
    ctx.actions.setDataSources(
      list.map((d, i) => (i === selected ? next : d)),
      key,
    );
  const add = (kind) => {
    const next = createDataSource(ctx.design, kind);
    ctx.actions.setDataSources([...list, next]);
    setSelected(list.length);
  };
  const remove = () => {
    ctx.setLivePreview(pendingRemove.id, null);
    ctx.actions.setDataSources(list.filter((d) => d.id !== pendingRemove.id));
    setSelected(null);
    setPendingRemove(null);
  };
  const usedBy = (id) => (ctx.design.workflows || []).filter((w) => (w.nodes || []).some((n) => n.args?.dataSourceId === id)).map((w) => w.name);

  return (
    <div className="prop-panel ds-panel">
      <div className="prop-head">
        <i className="bi bi-database" aria-hidden="true" />
        <div>
          <div className="fw-semibold">Data sources</div>
          <div className="small text-muted">
            {list.length} on this screen ·{' '}
            <Link to="/data-sources" target="_blank" rel="noreferrer">
              allowed procedures
            </Link>
          </div>
        </div>
      </div>
      <div className="prop-body">
        <ErrorAlert error={registry.error} title="Could not load allowed stored procedures" onRetry={registry.reload} retrying={registry.loading} />
        <div className="ds-list" role="listbox" aria-label="Data sources">
          {list.map((d, i) => (
            <button
              type="button"
              key={d.id}
              role="option"
              aria-selected={selected === i}
              className={`ds-item ${selected === i ? 'active' : ''}`}
              onClick={() => setSelected(i)}
            >
              <i className={`bi ${d.kind === 'gateway' ? 'bi-database' : 'bi-cloud'} me-1`} aria-hidden="true" />
              <span className="ds-item-name">{d.kind === 'gateway' ? d.operationId || '(choose operation)' : `${d.method} ${d.path}`}</span>
              <span className="ds-item-meta">
                {(d.inputs || []).length} in · {(d.outputs || []).length} out
              </span>
            </button>
          ))}
        </div>
        <div className="d-flex gap-2 my-2">
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => add('gateway')}>
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            Stored procedure
          </button>
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => add('rest')}>
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            REST endpoint
          </button>
        </div>
        {ds && (
          <fieldset className="prop-group ds-editor">
            <legend>
              {ds.kind === 'gateway' ? 'Gateway operation' : 'REST endpoint'} <code className="small">{ds.id}</code>
            </legend>
            {ds.kind === 'gateway' ? <GatewayEditor ds={ds} allowed={registry.data?.items} projectId={projectId} onChange={update} /> : <RestEditor ds={ds} onChange={update} approved={apiRegistry.data?.items || []} loading={apiRegistry.loading} error={apiRegistry.error} />}
            <div className="prop-row">
              <label htmlFor={`ds-load-${ds.id}`}>Load</label>
              <div className="prop-control">
                <select
                  id={`ds-load-${ds.id}`}
                  className="form-select form-select-sm"
                  value={ds.loadOn || 'screenLoad'}
                  onChange={(e) => update({ ...ds, loadOn: e.target.value })}
                >
                  {LOAD_ON.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setPendingRemove(ds)}>
              <i className="bi bi-trash me-1" aria-hidden="true" />
              Remove data source
            </button>
          </fieldset>
        )}
      </div>
      <ConfirmDialog show={Boolean(pendingRemove)} title="Remove data source" confirmLabel="Remove" onConfirm={remove} onCancel={() => setPendingRemove(null)}>
        Remove <code>{pendingRemove?.id}</code>?
        {pendingRemove && usedBy(pendingRemove.id).length > 0 && (
          <> It is used by workflow(s) {usedBy(pendingRemove.id).join(', ')}, which will then fail validation until changed.</>
        )}{' '}
        You can undo with Ctrl+Z.
      </ConfirmDialog>
    </div>
  );
}
