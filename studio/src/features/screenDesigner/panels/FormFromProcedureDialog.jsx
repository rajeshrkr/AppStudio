import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { http } from '../../../shared/api/httpClient';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { componentService } from '../../components/componentService';
import { labelFor, suggestField, typesNeeded } from '../model/formFromProcedure';

const KINDS = [
  ['text', 'Text box'],
  ['number', 'Number'],
  ['password', 'Password'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['combo', 'Dropdown'],
  ['check', 'Checkbox'],
  ['date', 'Date'],
];
const ADAPTERS = { TextInput: 'TextBox', Label: 'DisplayField' };

/** "MobileCodeSample_Employee_Save_sp" -> "Employee". */
export function titleFromProcedure(name) {
  const parts = String(name || '')
    .split('_')
    .filter((p) => p && !/^(sp|usp|proc|save|insert|update|upsert|add|create|set|mobilecode\w*)$/i.test(p));
  return parts.length ? labelFor(parts.join('')) : 'Form';
}

/**
 * Generate form from stored procedure: choose an allowed procedure, review the field suggested for each
 * parameter (label, field type, required, include), then add the form, its Save button, the data source
 * and the Save action to the screen in one step.
 */
export default function FormFromProcedureDialog({ show, onGenerate, onCancel }) {
  const { projectId } = useParams();
  const [allowed, setAllowed] = useState(null);
  const [masters, setMasters] = useState({});
  const [chosen, setChosen] = useState('');
  const [fields, setFields] = useState([]);
  const [title, setTitle] = useState('');
  const [saveText, setSaveText] = useState('Save');
  const [resetAfterSave, setResetAfterSave] = useState(true);
  const [state, setState] = useState({ busy: false, error: '' });

  useEffect(() => {
    if (!show) return;
    setChosen('');
    setFields([]);
    setState({ busy: false, error: '' });
    http
      .get(`/project-sql-objects/${projectId}/allowed-procedures`)
      .then((r) => setAllowed(Array.isArray(r) ? r : r.items || []))
      .catch((e) => setState({ busy: false, error: e.message || 'Could not load the allowed procedures.' }));
    componentService
      .list()
      .then((r) => {
        const map = {};
        (r.items || [])
          .filter((c) => c.PublishStatus === 'Published' && c.SourceType !== 'ThirdParty')
          .forEach((c) => {
            const type = ADAPTERS[c.AdapterKey] || c.AdapterKey;
            if (!map[type]) map[type] = Number(c.ComponentID);
          });
        setMasters(map);
      })
      .catch(() => setMasters({}));
  }, [show, projectId]);

  const choose = async (allowedId) => {
    setChosen(allowedId);
    setFields([]);
    if (!allowedId) return;
    const row = (allowed || []).find((r) => String(r.AllowedProcedureID) === String(allowedId));
    setTitle(titleFromProcedure(row?.ProcedureName));
    setState({ busy: true, error: '' });
    try {
      const meta = await http.get(`/project-sql-objects/${projectId}/allowed-procedures/${allowedId}/metadata`);
      const params = meta.parameters || [];
      setFields(params.map(suggestField));
      setState({ busy: false, error: params.length ? '' : 'This procedure has no parameters, so there is nothing to put in a form.' });
    } catch (e) {
      setState({ busy: false, error: e.message || 'Could not read the procedure parameters.' });
    }
  };

  const setField = (i, patch) => setFields((list) => list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const row = (allowed || []).find((r) => String(r.AllowedProcedureID) === String(chosen));
  const missing = fields.length ? typesNeeded(fields).filter((t) => !masters[t]) : [];
  const included = fields.filter((f) => f.include).length;

  const generate = () => {
    if (!row || !included || missing.length) return;
    try {
      onGenerate({
        operationId: `${row.ConnectionID}:${row.SchemaName}.${row.ProcedureName}`,
        title: title.trim() || 'Form',
        fields,
        masters,
        saveText: saveText.trim() || 'Save',
        resetAfterSave,
      });
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  };

  return (
    <ConfirmDialog
      show={show}
      variant="primary"
      title="Generate form from stored procedure"
      confirmLabel={included ? `Add form (${included} field${included === 1 ? '' : 's'})` : 'Add form'}
      busy={state.busy}
      onCancel={onCancel}
      onConfirm={generate}
    >
      <div className="form-gen">
        <div className="sp-template-form">
          <label className="form-label" htmlFor="fg-sp">
            Procedure
          </label>
          <select id="fg-sp" className="form-select form-select-sm" value={chosen} onChange={(e) => choose(e.target.value)}>
            <option value="">{allowed ? 'Choose an allowed procedure…' : 'Loading…'}</option>
            {(allowed || []).map((r) => (
              <option key={r.AllowedProcedureID} value={r.AllowedProcedureID}>
                {r.SchemaName}.{r.ProcedureName}
              </option>
            ))}
          </select>
          {fields.length > 0 && (
            <>
              <label className="form-label" htmlFor="fg-title">
                Form name
              </label>
              <input id="fg-title" className="form-control form-control-sm" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
              <label className="form-label" htmlFor="fg-save">
                Button text
              </label>
              <div className="d-flex align-items-center gap-2">
                <input
                  id="fg-save"
                  className="form-control form-control-sm"
                  style={{ maxWidth: 140 }}
                  value={saveText}
                  maxLength={40}
                  onChange={(e) => setSaveText(e.target.value)}
                />
                <div className="form-check mb-0">
                  <input
                    id="fg-reset"
                    className="form-check-input"
                    type="checkbox"
                    checked={resetAfterSave}
                    onChange={(e) => setResetAfterSave(e.target.checked)}
                  />
                  <label className="form-check-label small" htmlFor="fg-reset">
                    Reset form after a successful save
                  </label>
                </div>
              </div>
            </>
          )}
        </div>

        {fields.length > 0 && (
          <table className="table table-sm form-gen-table mt-2 mb-1">
            <thead>
              <tr>
                <th aria-label="Include" />
                <th>Parameter</th>
                <th>Label</th>
                <th>Field</th>
                <th>Required</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f, i) => (
                <tr key={f.param} className={f.include ? '' : 'is-excluded'}>
                  <td>
                    <input
                      type="checkbox"
                      className="form-check-input"
                      aria-label={`Include ${f.param}`}
                      checked={f.include}
                      onChange={(e) => setField(i, { include: e.target.checked })}
                    />
                  </td>
                  <td className="text-mono">
                    @{f.param}
                    <div className="form-gen-type">{fieldTypeText(f)}</div>
                  </td>
                  <td>
                    <input
                      className="form-control form-control-sm"
                      aria-label={`Label for ${f.param}`}
                      value={f.label}
                      maxLength={100}
                      onChange={(e) => setField(i, { label: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      aria-label={`Field type for ${f.param}`}
                      value={f.kind}
                      onChange={(e) => setField(i, { kind: e.target.value })}
                    >
                      {KINDS.map(([k, text]) => (
                        <option key={k} value={k}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      aria-label={`${f.param} required`}
                      checked={Boolean(f.required)}
                      onChange={(e) => setField(i, { required: e.target.checked })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {fields.length > 0 && (
          <p className="small text-muted mb-0">
            Adds the fields, a {saveText || 'Save'} button, the data source (inputs mapped to the fields) and its action: check the fields → call → MsgCode →
            MsgDesc. Excluded parameters (e.g. UserId) can be mapped later in the Data tab. Dropdowns are filled with &quot;Fill from stored procedure…&quot;.
          </p>
        )}
        {missing.length > 0 && (
          <div className="alert alert-warning small py-2 mt-2 mb-0">
            Not published as master components: {missing.join(', ')}. Ask the Admin to publish them.
          </div>
        )}
        {state.error && <div className="alert alert-warning small py-2 mt-2 mb-0">{state.error}</div>}
      </div>
    </ConfirmDialog>
  );
}

function fieldTypeText(f) {
  const kind = KINDS.find(([k]) => k === f.kind)?.[1] || f.kind;
  return f.maxLength ? `${kind.toLowerCase()} · max ${f.maxLength}` : kind.toLowerCase();
}
