import { Suspense, lazy, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { allNodes } from '../model/treeOps';
import { edgesFor, stepSummary, stepType, wouldCycle } from '../model/workflowOps';
import ValueEditor, { FormulaInput, ResponseFieldPicker } from './ValueEditor';
import { responseFieldsFor } from '../model/responseFields';
import { STATE_PROPERTIES } from './stepMeta';
import { stepTone } from './stepStyle';
import { appVariableId } from '@app-template/services/appVariables';
import { useProjectAppVariables } from '../../../shared/appVariables/projectAppVariables';
import { PLUGINS, PLUGIN_KEYS } from '@app-template/shared/pluginCatalog';
import { useProjectPlugins } from '../../../shared/plugins/useProjectPlugins';

const CodeEditor = lazy(() => import('./CodeEditor'));

const VALIDATABLE = ['TextBox', 'Dropdown', 'CascadingDropdown', 'ListBox', 'DatePicker', 'FileUpload', 'Checkbox', 'RadioGroup', 'DataGrid'];
const CONTAINERS = ['Container', 'Columns', 'Tabs', 'Modal'];

function Field({ id, label, children, hint }) {
  return (
    <div className="step-field">
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint && <div className="form-text">{hint}</div>}
    </div>
  );
}

function TextInput({ id, value, onChange, placeholder, maxLength = 200 }) {
  return (
    <input
      id={id}
      className="form-control form-control-sm"
      value={value ?? ''}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
    />
  );
}

/**
 * Call plugin step: plugin and method from the fixed catalogue (Data > Plugins), the method's settings, and the
 * variable that receives the result (e.g. vars.photo.uri for an Image, vars.photo.base64 for a stored procedure).
 */
function PluginStepEditor({ a, design, id, set, setArgs, responseFields }) {
  const { projectId } = useParams();
  const project = useProjectPlugins(projectId);
  const plugin = PLUGINS[a.plugin];
  const method = plugin && plugin.methods[a.method];
  const state = project.items.find((p) => p.key === a.plugin);
  const inputs = a.inputs || {};
  const variables = design.variables || [];
  const setInput = (key, value, def) => {
    const next = { ...inputs };
    if (value === undefined || value === def) delete next[key];
    else next[key] = value;
    set('inputs', next);
  };
  const values = a.values || {};
  const setValue = (key, v) => {
    const next = { ...values };
    if (v === undefined || v === '') delete next[key];
    else next[key] = v;
    set('values', Object.keys(next).length ? next : undefined);
  };
  const value = (i) => (inputs[i.key] === undefined ? i.default : inputs[i.key]);
  const groups = [...new Set(PLUGIN_KEYS.map((k) => PLUGINS[k].group || 'Plugins'))];
  const outputs = method ? method.outputs.filter((o) => o.key !== 'ok') : [];
  return (
    <>
      <Field id={id('plugin')} label="Plugin">
        <select id={id('plugin')} className="form-select form-select-sm" value={a.plugin || ''} onChange={(e) => setArgs({ ...a, plugin: e.target.value, method: Object.keys(PLUGINS[e.target.value]?.methods || {})[0], inputs: {}, values: undefined })}>
          {!plugin && <option value="">Choose a plugin…</option>}
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {PLUGIN_KEYS.filter((k) => (PLUGINS[k].group || 'Plugins') === g).map((k) => {
                const on = project.items.find((p) => p.key === k)?.enabled;
                return (
                  <option key={k} value={k}>
                    {PLUGINS[k].label}
                    {project.items.length && !on ? ' (off for this project)' : ''}
                  </option>
                );
              })}
            </optgroup>
          ))}
        </select>
      </Field>
      {plugin && state && !state.enabled && (
        <div className="alert alert-warning py-1 px-2 small mb-2">
          {plugin.label} is off for this project. The Project Manager turns it on in <strong>Data &gt; Plugins</strong>; until then the app cannot be exported.
        </div>
      )}
      {plugin && (
        <Field id={id('method')} label="Do">
          <select id={id('method')} className="form-select form-select-sm" value={a.method || ''} onChange={(e) => setArgs({ ...a, method: e.target.value, inputs: {}, values: undefined })}>
            {!method && <option value="">Choose…</option>}
            {Object.entries(plugin.methods).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {method && <div className="form-text mb-2">{method.help}</div>}
      {method &&
        method.inputs
          .filter((i) => !i.when || value(method.inputs.find((x) => x.key === i.when)) === true)
          .map((i) =>
            i.type === 'value' ? (
              <Field key={i.key} id={id(`v-${i.key}`)} label={`${i.label}${i.required ? ' *' : ''}`} hint={i.help}>
                <ValueEditor responseFields={responseFields} id={id(`v-${i.key}`)} label={i.label} value={values[i.key] ?? ''} design={design} onChange={(v) => setValue(i.key, v)} />
              </Field>
            ) : i.type === 'boolean' ? (
              <div key={i.key} className="form-check mb-2">
                <input id={id(`in-${i.key}`)} type="checkbox" className="form-check-input" checked={value(i) === true} onChange={(e) => setInput(i.key, e.target.checked, i.default)} />
                <label className="form-check-label small" htmlFor={id(`in-${i.key}`)}>
                  {i.label}
                </label>
                {i.help && <div className="form-text mt-0">{i.help}</div>}
              </div>
            ) : (
              <Field key={i.key} id={id(`in-${i.key}`)} label={i.label} hint={i.help}>
                {i.type === 'select' ? (
                  <select id={id(`in-${i.key}`)} className="form-select form-select-sm" value={value(i)} onChange={(e) => setInput(i.key, e.target.value, i.default)}>
                    {i.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={id(`in-${i.key}`)}
                    type="number"
                    className="form-control form-control-sm"
                    min={i.min}
                    max={i.max}
                    value={value(i)}
                    onChange={(e) => setInput(i.key, e.target.value === '' ? undefined : Math.round(Number(e.target.value)), i.default)}
                  />
                )}
              </Field>
            ),
          )}
      {method && outputs.length > 0 && (
        <Field
          id={id('result')}
          label="Save the result to"
          hint={
            a.resultVariable
              ? `Fields: ${outputs.map((o) => `vars.${String(a.resultVariable).replace(/^var_/, '')}.${o.key}`).join(', ')}`
              : `An object variable (add one under Variables). It gets: ${outputs.map((o) => o.key).join(', ')}.`
          }
        >
          <select id={id('result')} className="form-select form-select-sm" value={a.resultVariable || ''} onChange={(e) => set('resultVariable', e.target.value || undefined)}>
            <option value="">Do not save</option>
            {a.resultVariable && !variables.some((v) => v.id === a.resultVariable) && <option value={a.resultVariable}>missing {a.resultVariable}</option>}
            {variables.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id.replace(/^var_/, '')} ({v.type})
              </option>
            ))}
          </select>
        </Field>
      )}
      {method && (
        <div className="form-check mb-2">
          <input id={id('msg')} type="checkbox" className="form-check-input" checked={a.showMessage !== false} onChange={(e) => set('showMessage', e.target.checked ? undefined : false)} />
          <label className="form-check-label small" htmlFor={id('msg')}>
            Show the reason when it fails (e.g. permission off)
          </label>
        </div>
      )}
      <div className="form-text">Cancelled by the user → On error, without a message. In Preview, phone-only features return a sample result.</div>
    </>
  );
}

/** Arguments of one step, edited with plain controls (FR-WF-002). */
function ArgsEditor({ node, design, routes, setArgs, responseFields = [] }) {
  const a = node.args || {};
  const appVariables = useProjectAppVariables().list;
  const set = (key, value) => {
    const next = { ...a };
    if (value === undefined) delete next[key];
    else next[key] = value;
    setArgs(next);
  };
  const id = (key) => `step-${node.id}-${key}`;
  const components = allNodes(design).map((x) => x.node);
  const dataSources = design.dataSources || [];

  switch (node.action) {
    case 'ClearData':
    case 'ResetToDefault': {
      const scope = a.scope || 'screen';
      const choices = components.filter((c) => CONTAINERS.includes(c.type));
      const clearable = components.filter((c) => !CONTAINERS.includes(c.type) && !['Button','Text','Divider','Icon'].includes(c.type));
      return <>
        <Field id={id('scope')} label="Clear target">
          <select id={id('scope')} className="form-select form-select-sm" value={scope} onChange={(e) => setArgs({ ...a, scope: e.target.value, container: undefined, targets: [] })}>
            <option value="screen">Entire screen</option><option value="container">Container / form</option><option value="selected">Selected components</option>
          </select>
        </Field>
        {scope === 'container' && <Field id={id('container')} label="Container">
          <select id={id('container')} className="form-select form-select-sm" value={a.container || ''} onChange={(e) => set('container', e.target.value)}>
            <option value="">Choose container…</option>{choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>}
        {scope === 'selected' && <Field id={id('targets')} label="Components">
          <div style={{ maxHeight: 180, overflowY: 'auto' }} className="border rounded p-2">
            {clearable.map((c) => <label key={c.id} className="d-flex align-items-center gap-2 small mb-1">
              <input type="checkbox" checked={(a.targets || []).includes(c.id)} onChange={(e) => set('targets', e.target.checked ? [...(a.targets || []), c.id] : (a.targets || []).filter((x) => x !== c.id))}/>{c.name} ({c.type})
            </label>)}
          </div>
        </Field>}
        {node.action === 'ClearData' && <Field id={id('mode')} label="Clear behavior">
          <select id={id('mode')} className="form-select form-select-sm" value={a.mode || 'empty'} onChange={(e) => set('mode', e.target.value)}>
            <option value="empty">Empty / null</option><option value="initial">Restore initial values</option>
          </select>
        </Field>}
        <label className="d-flex align-items-center gap-2 small"><input type="checkbox" checked={a.clearValidation !== false} onChange={(e) => set('clearValidation', e.target.checked)}/>Clear validation errors</label>
      </>;
    }
    case 'Validate':
    case 'ResetForm': {
      const choices = components.filter((c) => CONTAINERS.includes(c.type) || VALIDATABLE.includes(c.type));
      return (
        <Field
          id={id('container')}
          label={node.action === 'ResetForm' ? 'Empty' : 'Check'}
          hint={
            node.action === 'ResetForm'
              ? 'Clears the values and messages of these fields (editable grids are not changed).'
              : 'Required fields and their rules (length, pattern, range, dates, files, grid cells). Hidden fields are skipped.'
          }
        >
          <select
            id={id('container')}
            className="form-select form-select-sm"
            value={a.container || ''}
            onChange={(e) => set('container', e.target.value || undefined)}
          >
            <option value="">Whole screen</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {CONTAINERS.includes(c.type) ? `Fields in ${c.name}` : c.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    case 'CallDataSource':
    case 'Refresh':
      return (
        <Field id={id('ds')} label="Data source" hint="Data sources are set up in the designer's Data tab.">
          <select id={id('ds')} className="form-select form-select-sm" value={a.dataSourceId || ''} onChange={(e) => set('dataSourceId', e.target.value)}>
            {!dataSources.some((d) => d.id === a.dataSourceId) && (
              <option value={a.dataSourceId || ''}>{a.dataSourceId ? `missing ${a.dataSourceId}` : 'Choose…'}</option>
            )}
            {dataSources.map((d) => (
              <option key={d.id} value={d.id}>
                {d.kind === 'gateway' ? `Stored procedure ${d.operationId || '(not chosen)'}` : `${d.endpointId ? 'Approved API' : 'Unmapped API'} ${d.method} ${d.path}`}
              </option>
            ))}
          </select>
        </Field>
      );
    case 'CallAndCheck': {
      const MSG_CODE = '$.resultSets[0].rows[0].MsgCode';
      const MSG_DESC = '$.resultSets[0].rows[0].MsgDesc';
      const show = (key, fallback) => (
        <select id={id(key)} className="form-select form-select-sm" value={a[key] || fallback} onChange={(e) => set(key, e.target.value)}>
          <option value="toast">Toast</option>
          <option value="alert">Alert (OK button)</option>
          <option value="none">Nothing</option>
        </select>
      );
      return (
        <>
          <Field id={id('ds')} label="Stored procedure / data source" hint="Set up in the designer's Data tab.">
            <select id={id('ds')} className="form-select form-select-sm" value={a.dataSourceId || ''} onChange={(e) => set('dataSourceId', e.target.value)}>
              {!dataSources.some((d) => d.id === a.dataSourceId) && (
                <option value={a.dataSourceId || ''}>{a.dataSourceId ? `missing ${a.dataSourceId}` : 'Choose…'}</option>
              )}
              {dataSources.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.kind === 'gateway' ? `Stored procedure ${d.operationId || '(not chosen)'}` : `${d.endpointId ? 'Approved API' : 'Unmapped API'} ${d.method} ${d.path}`}
                </option>
              ))}
            </select>
          </Field>
          <div className="d-flex gap-2">
            <Field id={id('codePath')} label="Result code field">
              <ResponseFieldPicker
                id={id('codePath')}
                label="Result code field"
                value={a.codePath || MSG_CODE}
                fields={responseFields}
                onChange={(v) => set('codePath', v === MSG_CODE ? undefined : v)}
              />
            </Field>
            <Field id={id('successValue')} label="Success when it equals">
              <TextInput id={id('successValue')} value={a.successValue} onChange={(v) => set('successValue', v)} placeholder="0" maxLength={40} />
            </Field>
          </div>
          <Field id={id('messagePath')} label="Message field">
            <ResponseFieldPicker
              id={id('messagePath')}
              label="Message field"
              value={a.messagePath || MSG_DESC}
              fields={responseFields}
              onChange={(v) => set('messagePath', v === MSG_DESC ? undefined : v)}
            />
          </Field>
          <div className="d-flex gap-2">
            <Field id={id('onSuccess')} label="On success show">
              {show('onSuccess', 'toast')}
            </Field>
            <Field id={id('successTitle')} label="Title">
              <TextInput id={id('successTitle')} value={a.successTitle} onChange={(v) => set('successTitle', v)} placeholder="(none)" maxLength={60} />
            </Field>
          </div>
          <div className="d-flex gap-2">
            <Field id={id('onFailure')} label="On failure show">
              {show('onFailure', 'alert')}
            </Field>
            <Field id={id('failureTitle')} label="Title">
              <TextInput id={id('failureTitle')} value={a.failureTitle} onChange={(v) => set('failureTitle', v)} placeholder="Could not complete" maxLength={60} />
            </Field>
          </div>
          <div className="form-text">
            Success follows <strong>If successful</strong>; a refused request (other code) or a failed call follows <strong>If not successful</strong>, after its message.
            A failed call shows the server error with the title &quot;{a.errorTitle || 'Cannot reach the server'}&quot;.
          </div>
        </>
      );
    }
    case 'ShowMessage':
      return (
        <>
          <Field id={id('kind')} label="Show as">
            <select id={id('kind')} className="form-select form-select-sm" value={a.kind || 'toast'} onChange={(e) => set('kind', e.target.value)}>
              <option value="toast">Toast (disappears by itself)</option>
              <option value="alert">Alert (OK button; waits)</option>
            </select>
          </Field>
          <Field id={id('title')} label="Title">
            <TextInput id={id('title')} value={a.title} onChange={(v) => set('title', v)} maxLength={60} />
          </Field>
          <Field id={id('message')} label="Message">
            <ValueEditor responseFields={responseFields} id={id('message')} label="Message" value={a.message ?? ''} design={design} onChange={(v) => set('message', v)} />
          </Field>
        </>
      );
    case 'Confirm':
      return (
        <>
          <Field id={id('title')} label="Title">
            <TextInput id={id('title')} value={a.title} onChange={(v) => set('title', v)} maxLength={60} />
          </Field>
          <Field id={id('message')} label="Question">
            <ValueEditor responseFields={responseFields} id={id('message')} label="Question" value={a.message ?? ''} design={design} onChange={(v) => set('message', v)} />
          </Field>
          <div className="d-flex gap-2">
            <Field id={id('ok')} label="OK button">
              <TextInput id={id('ok')} value={a.okText} onChange={(v) => set('okText', v)} placeholder="OK" maxLength={60} />
            </Field>
            <Field id={id('cancel')} label="Cancel button">
              <TextInput id={id('cancel')} value={a.cancelText} onChange={(v) => set('cancelText', v)} placeholder="Cancel" maxLength={60} />
            </Field>
          </div>
        </>
      );
    case 'ResponseCondition':
      return <>
        <Field id={id('path')} label="Response field" hint="Fields of the stored procedures called in this action (seen in Test SP / API or Preview), plus the standard MsgCode / MsgDesc.">
          <ResponseFieldPicker id={id('path')} label="Response field" value={a.path} fields={responseFields} onChange={(v) => set('path', v)} />
        </Field>
        <Field id={id('operator')} label="Comparison">
          <select id={id('operator')} className="form-select form-select-sm" value={a.operator || 'equals'} onChange={(e) => set('operator', e.target.value)}>
            <option value="equals">Equals</option><option value="notEquals">Not equals</option>
            <option value="empty">Empty / no records</option><option value="notEmpty">Not empty</option>
          </select>
        </Field>
        {['equals', 'notEquals'].includes(a.operator || 'equals') && <Field id={id('value')} label="Expected value"><TextInput id={id('value')} value={a.value} onChange={(v) => set('value', v)} placeholder="0" /></Field>}
        <div className="form-text">The response is the one from the preceding data source call. Tip: the &quot;Call SP with standard handling&quot; template builds this check, its messages and the error path in one click.</div>
      </>;
    case 'StopWorkflow':
      return <div className="form-text">End this action without running subsequent steps.</div>;
    case 'Condition':
      return (
        <Field id={id('expr')} label="Condition (formula)" hint="Yes when the formula is true (not empty, not 0).">
          <FormulaInput id={id('expr')} value={a.expr} onChange={(v) => set('expr', v)} design={design} label="Condition" rows={3} />
        </Field>
      );
    case 'SaveSession':
      return (
        <>
          <Field id={id('token')} label="Session token">
            <ValueEditor responseFields={responseFields} id={id('token')} label="Token from login API response" value={a.token ?? ''} design={design} onChange={(v) => set('token', v)} />
          </Field>
          <Field id={id('user')} label="User code (optional)" hint="Sent to the Location & Tracking procedures (approved sites, GPS points), e.g. the employee code typed at login.">
            <ValueEditor responseFields={responseFields} id={id('user')} label="User code" value={a.userCode ?? ''} design={design} onChange={(v) => set('userCode', v === '' ? undefined : v)} />
          </Field>
        </>
      );
    case 'StartTrip':
      return (
        <>
          <Field id={id('trip')} label="Trip ID (optional)" hint="E.g. the trip number returned by a Start Duty procedure. Leave empty to let the phone create one.">
            <ValueEditor responseFields={responseFields} id={id('trip')} label="Trip ID" value={a.tripId ?? ''} design={design} onChange={(v) => set('tripId', v)} />
          </Field>
          <div className="form-text">Needs Tracking mode &quot;Trip-based&quot; or &quot;Both&quot; in Project &gt; Settings &gt; Location &amp; Tracking.</div>
        </>
      );
    case 'StopTrip':
      return <div className="form-text">Stops the trip and sends the GPS points still on the phone. In &quot;Both&quot; mode, tracking continues without a trip ID until sign-out.</div>;
    case 'CheckLocation': {
      const variables = design.variables || [];
      const pickVar = (key, label) => (
        <Field id={id(key)} label={label}>
          <select id={id(key)} className="form-select form-select-sm" value={a[key] || ''} onChange={(e) => set(key, e.target.value || undefined)}>
            <option value="">Do not save</option>
            {a[key] && !variables.some((v) => v.id === a[key]) && <option value={a[key]}>missing {a[key]}</option>}
            {variables.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id.replace(/^var_/, '')} ({v.type})
              </option>
            ))}
          </select>
        </Field>
      );
      return (
        <>
          <div className="form-check mb-2">
            <input id={id('inside')} type="checkbox" className="form-check-input" checked={a.requireInside !== false} onChange={(e) => set('requireInside', e.target.checked)} />
            <label className="form-check-label small" htmlFor={id('inside')}>
              Must be inside an approved area (when the project has a geofence)
            </label>
          </div>
          <div className="form-check mb-2">
            <input id={id('msg')} type="checkbox" className="form-check-input" checked={a.showMessage !== false} onChange={(e) => set('showMessage', e.target.checked)} />
            <label className="form-check-label small" htmlFor={id('msg')}>
              Show the reason when location is not OK
            </label>
          </div>
          {pickVar('latitudeVariable', 'Save latitude to')}
          {pickVar('longitudeVariable', 'Save longitude to')}
          {pickVar('accuracyVariable', 'Save accuracy (m) to')}
          {pickVar('siteVariable', 'Save approved site name to')}
          <div className="form-text">Use the saved variables as inputs of an attendance procedure (e.g. Punch In). Location and geofence are set in Project &gt; Settings.</div>
        </>
      );
    }
    case 'ClearSession':
      return <div className="form-text">Removes the locally stored session token. Configure a Navigate → Login action next.</div>;
    case 'CallPlugin':
      return <PluginStepEditor a={a} design={design} id={id} set={set} setArgs={setArgs} responseFields={responseFields} />;
    case 'OpenLink': {
      const kind = a.kind || 'call';
      const TARGET = {
        call: ['Phone number', 'e.g. engineerMobile.value or 9840012345'],
        whatsapp: ['WhatsApp number', 'A 10-digit number gets the country code below'],
        sms: ['Phone number', ''],
        email: ['E-mail address', ''],
        web: ['Web address', 'Starts with https://'],
        map: ['Place or address', 'e.g. a site address from a data source'],
        upi: ['Pay to UPI ID', 'e.g. shop@okhdfc or a value from a data source'],
      }[kind];
      return (
        <>
          <Field id={id('kind')} label="Open">
            <select id={id('kind')} className="form-select form-select-sm" value={kind} onChange={(e) => set('kind', e.target.value)}>
              <option value="call">Phone call (dialer)</option>
              <option value="whatsapp">WhatsApp chat</option>
              <option value="sms">SMS</option>
              <option value="email">E-mail</option>
              <option value="web">Web page</option>
              <option value="map">Map</option>
              <option value="upi">UPI payment (GPay, PhonePe, …)</option>
            </select>
          </Field>
          <Field id={id('target')} label={TARGET[0]} hint={TARGET[1] || undefined}>
            <ValueEditor responseFields={responseFields} id={id('target')} label={TARGET[0]} value={a.target ?? ''} design={design} onChange={(v) => set('target', v)} />
          </Field>
          {kind === 'upi' && (
            <>
              <Field id={id('payee')} label="Payee name (optional)">
                <ValueEditor responseFields={responseFields} id={id('payee')} label="Payee name" value={a.payeeName ?? ''} design={design} onChange={(v) => set('payeeName', v === '' ? undefined : v)} />
              </Field>
              <Field id={id('amount')} label="Amount in ₹ (optional)" hint="Empty: the user types the amount in the UPI app.">
                <ValueEditor responseFields={responseFields} id={id('amount')} label="Amount" value={a.amount ?? ''} design={design} onChange={(v) => set('amount', v === '' ? undefined : v)} />
              </Field>
              <Field id={id('note')} label="Note (optional)" hint="Shown in the UPI app, up to 80 characters.">
                <ValueEditor responseFields={responseFields} id={id('note')} label="Note" value={a.message ?? ''} design={design} onChange={(v) => set('message', v === '' ? undefined : v)} />
              </Field>
              <div className="form-text mb-2">The app cannot see whether the payment went through: the user pays in the UPI app. Confirm payments on the server (bank / gateway callback) before giving value.</div>
            </>
          )}
          {['whatsapp', 'sms', 'email'].includes(kind) && (
            <Field id={id('message')} label="Message (optional)" hint="Typed in for the user; they still press Send.">
              <ValueEditor responseFields={responseFields} id={id('message')} label="Message" value={a.message ?? ''} design={design} onChange={(v) => set('message', v)} />
            </Field>
          )}
          {kind === 'email' && (
            <Field id={id('subject')} label="Subject (optional)">
              <ValueEditor responseFields={responseFields} id={id('subject')} label="Subject" value={a.subject ?? ''} design={design} onChange={(v) => set('subject', v)} />
            </Field>
          )}
          {kind === 'whatsapp' && (
            <Field id={id('cc')} label="Country code for 10-digit numbers">
              <TextInput id={id('cc')} value={a.countryCode ?? ''} onChange={(v) => set('countryCode', v || undefined)} placeholder="91" maxLength={4} />
            </Field>
          )}
          <div className="form-text">The phone opens its own app; nothing is sent until the user does it. If it cannot open (e.g. WhatsApp not installed) the step goes to On error. Preview opens web pages and WhatsApp in a new tab.</div>
        </>
      );
    }
    case 'Navigate': {
      const target = routes.find((r) => r.routeName === a.routeName);
      const params = a.params || {};
      return (
        <>
          <Field id={id('to')} label="Go to">
            <select
              id={id('to')}
              className="form-select form-select-sm"
              value={a.back ? '__back' : a.routeName || ''}
              onChange={(e) => setArgs(e.target.value === '__back' ? { back: true } : { routeName: e.target.value, params: {} })}
            >
              <option value="__back">Back (previous screen)</option>
              {!a.back && a.routeName && !target && <option value={a.routeName}>{a.routeName} (not in this project)</option>}
              {routes.map((r) => (
                <option key={r.routeName} value={r.routeName}>
                  {r.title} ({r.routeName})
                </option>
              ))}
            </select>
          </Field>
          {a.back && (
            <>
              <Field id={id('result-name')} label="Return parameter name" hint="Optional: send one value to the previous screen (for example selectedId).">
                <input id={id('result-name')} className="form-control form-control-sm" value={Object.keys(a.resultParams || {})[0] || ''} onChange={(e) => {
                  const key = e.target.value.trim();
                  const oldValue = Object.values(a.resultParams || {})[0] || '';
                  setArgs({ ...a, resultParams: key ? { [key]: oldValue } : {} });
                }} placeholder="selectedId" />
              </Field>
              {Object.keys(a.resultParams || {}).length > 0 && (
                <Field id={id('result-value')} label="Return value">
                  <ValueEditor responseFields={responseFields} id={id('result-value')} label="Return value" value={Object.values(a.resultParams)[0]} design={design} onChange={(v) => setArgs({ ...a, resultParams: { [Object.keys(a.resultParams)[0]]: v } })} />
                </Field>
              )}
            </>
          )}
          {!a.back && <Field id={id('mode')} label="Navigation mode"><select id={id('mode')} className="form-select form-select-sm" value={a.mode || 'push'} onChange={(e) => set('mode', e.target.value)}><option value="push">Push</option><option value="replace">Replace</option><option value="reset">Reset (clear history)</option></select></Field>}
          {!a.back && (target?.parameters || []).some(p => p.required && (params[p.name] === undefined || params[p.name] === '')) && <div className="alert alert-warning py-1 small">Required target parameters must be mapped.</div>}
          {!a.back &&
            (target?.parameters || []).map((p) => (
              <Field key={p.name} id={id(`p-${p.name}`)} label={`Parameter ${p.name} (${p.type})${p.required ? " *" : ""}`}>
                <ValueEditor
                  id={id(`p-${p.name}`)}
                  label={`Parameter ${p.name}`}
                  value={params[p.name] ?? ''}
                  design={design}
                  onChange={(v) => setArgs({ ...a, params: { ...params, [p.name]: v } })}
                />
              </Field>
            ))}
          {!a.back && target && !(target.parameters || []).length && <p className="designer-hint">{target.title} has no parameters.</p>}
        </>
      );
    }
    case 'SetVariable': {
      const variables = design.variables || [];
      return (
        <>
          <Field id={id('var')} label="Variable" hint="Screen variables: Variables list on the left. App variables (shared by all screens): Project > App Settings > App variables.">
            <select id={id('var')} className="form-select form-select-sm" value={a.variable || ''} onChange={(e) => set('variable', e.target.value)}>
              {!variables.some((v) => v.id === a.variable) && !appVariables.some((v) => appVariableId(v.name) === a.variable) && (
                <option value={a.variable || ''}>{a.variable || 'No variables yet'}</option>
              )}
              {variables.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id.replace(/^var_/, '')} ({v.type})
                </option>
              ))}
              {appVariables.length > 0 && (
                <optgroup label="App variables (all screens)">
                  {appVariables.map((v) => (
                    <option key={v.name} value={appVariableId(v.name)}>
                      app.{v.name} ({v.type})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          <Field id={id('value')} label="Value">
            <ValueEditor responseFields={responseFields} id={id('value')} label="Value" value={a.value ?? ''} design={design} onChange={(v) => set('value', v)} />
          </Field>
        </>
      );
    }
    case 'SetProperty': {
      const target = components.find((c) => c.id === a.component);
      const props = target ? [...new Set([...(STATE_PROPERTIES[target.type] || ['value']), a.property].filter(Boolean))] : [a.property || 'value'];
      return (
        <>
          <Field id={id('cmp')} label="Component">
            <select
              id={id('cmp')}
              className="form-select form-select-sm"
              value={a.component || ''}
              onChange={(e) => setArgs({ ...a, component: e.target.value })}
            >
              {!target && <option value={a.component || ''}>{a.component ? `missing ${a.component}` : 'Choose…'}</option>}
              {components.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id={id('prop')} label="Property">
            <select id={id('prop')} className="form-select form-select-sm" value={a.property || 'value'} onChange={(e) => set('property', e.target.value)}>
              {props.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
          <Field id={id('value')} label="New value">
            <ValueEditor responseFields={responseFields} id={id('value')} label="New value" value={a.value ?? ''} design={design} onChange={(v) => set('value', v)} />
          </Field>
        </>
      );
    }
    case 'OpenModal':
    case 'CloseModal': {
      const modals = components.filter((c) => c.type === 'Modal');
      return (
        <Field id={id('modal')} label="Modal" hint={modals.length ? null : 'Add a Modal / Popup component to the screen first.'}>
          <select id={id('modal')} className="form-select form-select-sm" value={a.modal || ''} onChange={(e) => set('modal', e.target.value)}>
            {!modals.some((m) => m.id === a.modal) && <option value={a.modal || ''}>{a.modal ? `missing ${a.modal}` : 'Choose…'}</option>}
            {modals.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    case 'CustomScript':
      return (
        <div className="step-field">
          <label className="form-label">Code</label>
          <Suspense fallback={<div className="code-editor code-loading">Loading editor…</div>}>
            <CodeEditor value={a.code || ''} onChange={(code) => set('code', code)} />
          </Suspense>
          <details className="script-help">
            <summary>What the code can use</summary>
            <ul>
              <li>
                <code>{"await app.get('orderTitle')"}</code>, <code>{"await app.set('saveButton.text', 'Saving…')"}</code>
              </li>
              <li>
                <code>{"app.getVar('total')"}</code>, <code>{"app.setVar('total', 3)"}</code>, <code>app.params</code>, <code>app.event</code>
              </li>
              <li>
                <code>{"app.callDataSource('bnd_…')"}</code>, <code>{"app.navigate('route', { id: 1 })"}</code>, <code>app.back()</code>
              </li>
              <li>
                <code>app.showMessage(text)</code>, <code>app.alert(text)</code>, <code>await app.confirm(text)</code>, <code>app.log(…)</code>
              </li>
            </ul>
            A thrown error takes the step&apos;s &quot;If it fails&quot; path. In browser preview the code runs in a sandbox without network access; in the app
            it is a named function in <code>backend/&lt;screen&gt;/&lt;screen&gt;.actions.js</code>.
          </details>
        </div>
      );
    default:
      return null;
  }
}

/** Right-hand panel of the Action editor: one step's settings and where it continues. */
export default function StepPanel({ design, workflow, node, routes, onChange, onDelete, notify }) {
  const { projectId } = useParams();
  const responseFields = useMemo(() => responseFieldsFor(design, workflow, projectId), [design, workflow, projectId]);
  const t = stepType(node.action);
  const steps = workflow.nodes.filter((n) => n.id !== node.id);
  const setEdge = (key, target) => {
    if (target && wouldCycle(workflow, node.id, target)) {
      notify('That would make a loop. Loops are not supported in the POC.', 'error');
      return;
    }
    const next = { ...node };
    if (target) next[key] = target;
    else delete next[key];
    onChange(next);
  };
  return (
    <div className="step-panel">
      <div className={`prop-head step-head tone-${stepTone(node.action)}`}>
        <span className="flow-step-icon">
          <i className={`bi ${t.icon}`} aria-hidden="true" />
        </span>
        <div>
          <div className="fw-semibold">{t.label}</div>
          <div className="text-mono text-muted" title="Step id (never changes)">
            {node.id}
          </div>
        </div>
        <button type="button" className="btn btn-sm btn-outline-danger ms-auto" onClick={onDelete} title="Delete step (Del)">
          <i className="bi bi-trash" aria-hidden="true" /> Delete
        </button>
      </div>
      <div className="prop-body">
        <p className="designer-hint mt-0">{t.help}</p>
        <ArgsEditor node={node} design={design} routes={routes} responseFields={responseFields} setArgs={(args) => onChange({ ...node, args })} />
        <fieldset className="prop-group mt-3">
          <legend>Continue with</legend>
          {edgesFor(node.action).map((e) => (
            <div className="prop-row" key={e.key}>
              <label htmlFor={`edge-${node.id}-${e.key}`}>{e.label}</label>
              <div className="prop-control">
                <select
                  id={`edge-${node.id}-${e.key}`}
                  className="form-select form-select-sm"
                  value={node[e.key] || ''}
                  onChange={(ev) => setEdge(e.key, ev.target.value || null)}
                >
                  <option value="">{e.key === 'onError' ? 'Stop the action' : 'End of the action'}</option>
                  {steps.map((s) => (
                    <option key={s.id} value={s.id}>
                      {stepType(s.action).label}: {stepSummary(s, design).slice(0, 40)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </fieldset>
      </div>
    </div>
  );
}
