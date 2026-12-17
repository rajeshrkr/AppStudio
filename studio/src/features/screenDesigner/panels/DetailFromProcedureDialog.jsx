import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { http } from '../../../shared/api/httpClient';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { componentService } from '../../components/componentService';
import { knownResultColumns, rememberResultColumns } from '../model/responseFields';
import { detailTypesNeeded, guessTitleColumn, suggestDetailField } from '../model/detailFromProcedure';
import { titleFromProcedure } from './FormFromProcedureDialog';

const ADAPTERS = { TextInput: 'TextBox', Label: 'DisplayField' };
const opId = (row) => `${row.ConnectionID}:${row.SchemaName}.${row.ProcedureName}`;

/**
 * Details from stored procedure: choose an allowed procedure (e.g. Order_Get_sp), run it once with test values to
 * read its result columns, pick the columns, labels and icons, and add a card of Display Fields filled from it
 * when the screen opens. Inputs are matched by name to screen parameters, components and variables.
 */
export default function DetailFromProcedureDialog({ show, onGenerate, onCancel }) {
  const { projectId } = useParams();
  const [allowed, setAllowed] = useState(null);
  const [masters, setMasters] = useState({});
  const [chosen, setChosen] = useState('');
  const [parameters, setParameters] = useState([]);
  const [testValues, setTestValues] = useState({});
  const [fields, setFields] = useState([]);
  const [titleColumn, setTitleColumn] = useState('');
  const [title, setTitle] = useState('');
  const [columns, setColumns] = useState(2);
  const [showLabels, setShowLabels] = useState(true);
  const [showIcons, setShowIcons] = useState(true);
  const [state, setState] = useState({ busy: false, error: '' });

  useEffect(() => {
    if (!show) return;
    setChosen('');
    setFields([]);
    setParameters([]);
    setTestValues({});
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

  const row = (allowed || []).find((r) => String(r.AllowedProcedureID) === String(chosen));

  const applyColumns = (cols) => {
    setFields(cols.map(suggestDetailField));
    setTitleColumn(guessTitleColumn(cols));
  };

  const choose = async (allowedId) => {
    setChosen(allowedId);
    setFields([]);
    setParameters([]);
    setTestValues({});
    if (!allowedId) return;
    const r = (allowed || []).find((x) => String(x.AllowedProcedureID) === String(allowedId));
    // "Cert_Get_sp" -> "Cert": read verbs are dropped like the form's Save / Insert.
    setTitle(titleFromProcedure(String(r?.ProcedureName || '').replace(/_(get|select|fetch|read|details?|view)(?=_|$)/gi, '')));
    const known = (knownResultColumns(projectId, opId(r)) || [])[0] || [];
    if (known.length) applyColumns(known);
    setState({ busy: true, error: '' });
    try {
      const meta = await http.get(`/project-sql-objects/${projectId}/allowed-procedures/${allowedId}/metadata`);
      setParameters((meta.parameters || []).filter((p) => !p.isOutput));
      setState({ busy: false, error: '' });
    } catch (e) {
      setState({ busy: false, error: e.message || 'Could not read the procedure parameters.' });
    }
  };

  const test = async () => {
    if (!row) return;
    setState({ busy: true, error: '' });
    try {
      const inputs = Object.fromEntries(parameters.map((p) => [String(p.name).replace(/^@/, ''), testValues[p.name] ?? '']));
      const response = await http.post(`/project-sql-objects/${projectId}/allowed-procedures/${row.AllowedProcedureID}/test`, { inputs });
      rememberResultColumns(projectId, opId(row), response?.resultSets);
      const first = response?.resultSets?.[0] || { columns: [], rows: [] };
      const cols = first.columns?.length ? first.columns : Object.keys(first.rows?.[0] || {});
      applyColumns(cols);
      setState({
        busy: false,
        error: cols.length ? (first.rows?.length ? '' : 'Columns read, but no row came back - check the test values.') : 'The procedure returned no columns.',
      });
    } catch (e) {
      setState({ busy: false, error: e.message || 'Test failed.' });
    }
  };

  const setField = (i, patch) => setFields((list) => list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const included = fields.filter((f) => f.include && f.column !== titleColumn).length;
  const missing = fields.length ? detailTypesNeeded({ fields, columns, titleColumn }).filter((t) => !masters[t]) : [];

  const generate = () => {
    if (!row || (!included && !titleColumn) || missing.length) return;
    try {
      onGenerate({ operationId: opId(row), title: title.trim() || 'Details', parameters, fields, titleColumn, columns, showLabels, showIcons, masters });
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  };

  return (
    <ConfirmDialog
      show={show}
      variant="primary"
      title="Details from stored procedure"
      confirmLabel={included ? `Add details (${included} field${included === 1 ? '' : 's'})` : 'Add details'}
      busy={state.busy}
      onCancel={onCancel}
      onConfirm={generate}
    >
      <div className="form-gen">
        <div className="sp-template-form">
          <label className="form-label" htmlFor="dg-sp">
            Procedure
          </label>
          <select id="dg-sp" className="form-select form-select-sm" value={chosen} onChange={(e) => choose(e.target.value)}>
            <option value="">{allowed ? 'Choose an allowed procedure…' : 'Loading…'}</option>
            {(allowed || []).map((r) => (
              <option key={r.AllowedProcedureID} value={r.AllowedProcedureID}>
                {r.SchemaName}.{r.ProcedureName}
              </option>
            ))}
          </select>

          {row && (
            <>
              <div className="form-label mb-0">Test values (development database)</div>
              <div className="detail-gen-params">
                {parameters.map((p) => (
                  <input
                    key={p.name}
                    className="form-control form-control-sm"
                    aria-label={`Test value for @${p.name}`}
                    placeholder={`@${p.name}`}
                    autoComplete="off"
                    value={testValues[p.name] ?? ''}
                    onChange={(e) => setTestValues((v) => ({ ...v, [p.name]: e.target.value }))}
                  />
                ))}
                <button type="button" className="btn btn-sm btn-primary text-nowrap" disabled={state.busy} onClick={test}>
                  {state.busy ? 'Running…' : fields.length ? 'Run again' : 'Run to read columns'}
                </button>
              </div>
            </>
          )}

          {fields.length > 0 && (
            <>
              <label className="form-label" htmlFor="dg-title">
                Name
              </label>
              <input id="dg-title" className="form-control form-control-sm" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
              <label className="form-label" htmlFor="dg-titlecol">
                Card title column
              </label>
              <select id="dg-titlecol" className="form-select form-select-sm" value={titleColumn} onChange={(e) => setTitleColumn(e.target.value)}>
                <option value="">No title</option>
                {fields.map((f) => (
                  <option key={f.column} value={f.column}>
                    {f.column}
                  </option>
                ))}
              </select>
              <div className="form-label mb-0">Layout</div>
              <div className="d-flex flex-wrap gap-3 small">
                {[1, 2].map((n) => (
                  <label key={n} className="form-check mb-0">
                    <input type="radio" className="form-check-input" name="dg-cols" checked={columns === n} onChange={() => setColumns(n)} />
                    <span className="form-check-label">{n === 1 ? 'One column' : 'Two columns'}</span>
                  </label>
                ))}
                <label className="form-check mb-0">
                  <input type="checkbox" className="form-check-input" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
                  <span className="form-check-label">Labels</span>
                </label>
                <label className="form-check mb-0">
                  <input type="checkbox" className="form-check-input" checked={showIcons} onChange={(e) => setShowIcons(e.target.checked)} />
                  <span className="form-check-label">Icons</span>
                </label>
              </div>
            </>
          )}
        </div>

        {fields.length > 0 && (
          <table className="table table-sm form-gen-table mt-2 mb-1">
            <thead>
              <tr>
                <th aria-label="Include" />
                <th>Column</th>
                <th>Label</th>
                <th>Icon</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f, i) => {
                const isTitle = f.column === titleColumn;
                return (
                  <tr key={f.column} className={f.include && !isTitle ? '' : 'is-excluded'}>
                    <td>
                      <input
                        type="checkbox"
                        className="form-check-input"
                        aria-label={`Include ${f.column}`}
                        checked={f.include && !isTitle}
                        disabled={isTitle}
                        onChange={(e) => setField(i, { include: e.target.checked })}
                      />
                    </td>
                    <td className="text-mono">
                      {f.column}
                      {isTitle && <div className="form-gen-type">card title</div>}
                    </td>
                    <td>
                      <input
                        className="form-control form-control-sm"
                        aria-label={`Label for ${f.column}`}
                        value={f.label}
                        maxLength={100}
                        disabled={isTitle}
                        onChange={(e) => setField(i, { label: e.target.value })}
                      />
                    </td>
                    <td>
                      <div className="d-flex align-items-center gap-1">
                        {f.icon ? <i className={`bi bi-${f.icon}`} aria-hidden="true" /> : null}
                        <input
                          className="form-control form-control-sm"
                          aria-label={`Icon for ${f.column}`}
                          placeholder="none"
                          value={f.icon}
                          maxLength={40}
                          disabled={isTitle || !showIcons}
                          onChange={(e) => setField(i, { icon: e.target.value.trim().replace(/^bi-/, '') })}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {fields.length > 0 && (
          <p className="small text-muted mb-0">
            Adds a card of Display Fields and a data source that fills them from the first row when the screen opens. Its parameters are matched by name to
            screen parameters, components and variables; check them in the Data tab.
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
