import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { http } from '../../../shared/api/httpClient';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { sourceFilling } from '../model/dataSourceOps';
import { knownResultColumns, rememberResultColumns } from '../model/responseFields';

const opId = (row) => `${row.ConnectionID}:${row.SchemaName}.${row.ProcedureName}`;
const guess = (columns, patterns) => columns.find((c) => patterns.some((p) => p.test(c))) || '';

/**
 * "Fill from stored procedure" for Dropdown / Radio group / List box options: pick an allowed procedure,
 * run it once (development test runner) to see its columns, choose the value and display columns.
 * Creates (or updates) the data source that loads the options when the screen opens.
 */
export default function ProcedureOptionsSetup({ node, ctx }) {
  const { projectId } = useParams();
  const bound = sourceFilling(ctx.design, node.id, 'options');
  const [open, setOpen] = useState(false);
  const [allowed, setAllowed] = useState(null);
  const [operationId, setOperationId] = useState('');
  const [columns, setColumns] = useState([]);
  const [rows, setRows] = useState([]);
  const [valueField, setValueField] = useState('');
  const [displayField, setDisplayField] = useState('');
  const [state, setState] = useState({ busy: false, error: '' });

  useEffect(() => {
    if (!open || allowed) return;
    http
      .get(`/project-sql-objects/${projectId}/allowed-procedures`)
      .then((r) => setAllowed(Array.isArray(r) ? r : r.items || []))
      .catch((e) => setState({ busy: false, error: e.message || 'Could not load the allowed procedures.' }));
  }, [open, allowed, projectId]);

  const choose = (id, list = columns) => {
    setOperationId(id);
    const known = (knownResultColumns(projectId, id) || [])[0] || [];
    const cols = list.length && id === operationId ? list : known;
    setColumns(cols);
    setRows([]);
    setValueField(guess(cols, [/id$/i, /code$/i, /^value$/i]) || cols[0] || '');
    setDisplayField(guess(cols, [/name$/i, /desc/i, /title$/i, /^label$/i]) || cols[1] || cols[0] || '');
  };

  const start = () => {
    setOpen(true);
    setState({ busy: false, error: '' });
    if (bound?.kind === 'gateway' && bound.operationId) {
      const known = (knownResultColumns(projectId, bound.operationId) || [])[0] || [];
      setOperationId(bound.operationId);
      setColumns(known);
      setValueField(node.props?.valueField || known[0] || '');
      setDisplayField(node.props?.displayField || known[1] || '');
    }
  };

  const test = async () => {
    const row = (allowed || []).find((r) => opId(r) === operationId);
    if (!row) return;
    setState({ busy: true, error: '' });
    try {
      const response = await http.post(`/project-sql-objects/${projectId}/allowed-procedures/${row.AllowedProcedureID}/test`, { inputs: {} });
      const first = response?.resultSets?.[0] || { columns: [], rows: [] };
      rememberResultColumns(projectId, operationId, response?.resultSets);
      const cols = first.columns?.length ? first.columns : Object.keys(first.rows?.[0] || {});
      setColumns(cols);
      setRows((first.rows || []).slice(0, 5));
      setValueField((v) => (cols.includes(v) ? v : guess(cols, [/id$/i, /code$/i, /^value$/i]) || cols[0] || ''));
      setDisplayField((v) => (cols.includes(v) ? v : guess(cols, [/name$/i, /desc/i, /title$/i, /^label$/i]) || cols[1] || cols[0] || ''));
      setState({ busy: false, error: cols.length ? '' : 'The procedure returned no columns.' });
    } catch (e) {
      setState({
        busy: false,
        error: `${e.message || 'Test failed.'} If the procedure needs parameters, apply it here and map its inputs in the Data tab.`,
      });
    }
  };

  const apply = () => {
    try {
      ctx.actions.fillOptionsFromProcedure(node.id, { operationId, valueField, displayField });
      setOpen(false);
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  };

  const procedureName = useMemo(() => (bound?.kind === 'gateway' ? String(bound.operationId || '').replace(/^\d+:/, '') : null), [bound]);

  return (
    <div className="options-source">
      {bound ? (
        <div className="options-source-bound">
          <i className="bi bi-database-check" aria-hidden="true" />
          <div>
            <div>
              Filled by <strong>{procedureName || `${bound.method} ${bound.path}`}</strong>
              {bound.loadOn === 'screenLoad' || !bound.loadOn ? ' when the screen opens' : ' when an action refreshes it'}
            </div>
            <div className="text-muted">
              Value: <code>{node.props?.valueField || 'value'}</code> · Shows: <code>{node.props?.displayField || 'label'}</code>
            </div>
          </div>
          <button type="button" className="btn btn-sm btn-outline-primary ms-auto" onClick={start} disabled={ctx.readOnly}>
            Change
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-sm btn-outline-primary w-100 mb-1" onClick={start} disabled={ctx.readOnly}>
          <i className="bi bi-database me-1" aria-hidden="true" />
          Fill from stored procedure…
        </button>
      )}

      <ConfirmDialog
        show={open}
        variant="primary"
        title={`Fill ${node.name} from a stored procedure`}
        confirmLabel="Apply"
        busy={state.busy}
        onCancel={() => setOpen(false)}
        onConfirm={() => operationId && valueField && displayField && apply()}
      >
        <div className="sp-template-form">
          <label className="form-label" htmlFor={`opt-sp-${node.id}`}>
            Procedure
          </label>
          <div className="d-flex gap-1">
            <select id={`opt-sp-${node.id}`} className="form-select form-select-sm" value={operationId} onChange={(e) => choose(e.target.value)}>
              <option value="">{allowed ? 'Choose an allowed procedure…' : 'Loading…'}</option>
              {(allowed || []).map((r) => (
                <option key={r.AllowedProcedureID} value={opId(r)}>
                  {r.SchemaName}.{r.ProcedureName}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm btn-primary text-nowrap" disabled={!operationId || state.busy} onClick={test}>
              {state.busy ? 'Running…' : 'Test'}
            </button>
          </div>

          <label className="form-label" htmlFor={`opt-val-${node.id}`}>
            Value column
          </label>
          <ColumnSelect id={`opt-val-${node.id}`} columns={columns} value={valueField} onChange={setValueField} />

          <label className="form-label" htmlFor={`opt-txt-${node.id}`}>
            Display column
          </label>
          <ColumnSelect id={`opt-txt-${node.id}`} columns={columns} value={displayField} onChange={setDisplayField} />
        </div>
        {state.error && <div className="alert alert-warning small py-2 mt-2 mb-0">{state.error}</div>}
        {!columns.length && !state.error && operationId && (
          <p className="small text-muted mt-2 mb-0">Press Test to read the procedure&apos;s columns (development database).</p>
        )}
        {rows.length > 0 && (
          <div className="mt-2">
            <div className="small text-muted mb-1">Options preview</div>
            <div className="options-preview">
              {rows.map((r, i) => (
                <span key={i} className="options-preview-item" title={`value: ${r[valueField]}`}>
                  {String(r[displayField] ?? '')}
                </span>
              ))}
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

function ColumnSelect({ id, columns, value, onChange }) {
  return columns.length ? (
    <select id={id} className="form-select form-select-sm" value={value} onChange={(e) => onChange(e.target.value)}>
      {!columns.includes(value) && <option value={value}>{value || 'Choose…'}</option>}
      {columns.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  ) : (
    <input id={id} className="form-control form-control-sm" placeholder="Column name" value={value} onChange={(e) => onChange(e.target.value.trim())} />
  );
}
