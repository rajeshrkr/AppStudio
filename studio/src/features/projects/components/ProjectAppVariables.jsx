import { useEffect, useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import { APP_VARIABLE_TYPES, MAX_APP_VARIABLES, appVariableErrors, isAppVariableName, normalizeAppVariables } from '@app-template/services/appVariables';
import { setProjectAppVariables } from '../../../shared/appVariables/projectAppVariables';

const EXAMPLES = [
  { name: 'cart', type: 'array', default: [], description: 'Items in the cart' },
  { name: 'cartCount', type: 'number', default: 0, description: 'Number of items in the cart' },
  { name: 'cartTotal', type: 'number', default: 0, description: 'Cart amount' },
];

const emptyText = (type) => (type === 'array' ? '[]' : type === 'number' ? '0' : type === 'boolean' ? 'false' : '');
const toText = (v) => (v.default === undefined || v.default === null ? '' : typeof v.default === 'object' ? JSON.stringify(v.default) : String(v.default));

/** Text in the "Starting value" box -> value of the type, or undefined when it does not fit. */
function parseDefault(type, text) {
  const t = text.trim();
  if (type === 'string') return text;
  if (t === '') return type === 'object' ? null : type === 'array' ? [] : type === 'number' ? 0 : false;
  if (type === 'number') return Number.isFinite(Number(t)) ? Number(t) : undefined;
  if (type === 'boolean') return t === 'true' ? true : t === 'false' ? false : undefined;
  try {
    const v = JSON.parse(t);
    if (type === 'array') return Array.isArray(v) ? v : undefined;
    return v === null || (typeof v === 'object' && !Array.isArray(v)) ? v : undefined;
  } catch {
    return undefined;
  }
}

/**
 * App variables (Increment 81): values every screen shares while the app is open (cart, cart count, amount).
 * Formulas read them as app.<name>; a Set variable step changes them. Nothing is stored on the phone:
 * closing the app or Clear session (sign out) starts them again from these starting values.
 */
export default function ProjectAppVariables({ projectId }) {
  const [rows, setRows] = useState(null); // [{ name, type, text, description }]
  const [state, setState] = useState({ busy: false, error: '', success: '' });

  useEffect(() => {
    let active = true;
    http
      .get(`/projects/${projectId}/device-permissions`)
      .then((r) => active && setRows(normalizeAppVariables(r?.settings?.appVariables || []).map((v) => ({ ...v, text: toText(v) }))))
      .catch((e) => active && setState({ busy: false, error: e.message, success: '' }));
    return () => {
      active = false;
    };
  }, [projectId]);

  if (!rows) return <section className="card card-body mt-3 settings-section">Loading app variables…</section>;

  const list = rows.map((r) => ({ name: r.name, type: r.type, default: parseDefault(r.type, r.text), description: r.description || '' }));
  const problems = [
    ...rows.filter((r, i) => list[i].default === undefined).map((r) => `The starting value of "${r.name || '?'}" is not a ${r.type}.`),
    ...appVariableErrors(list).map((e) => e.message),
  ];
  const update = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = (row) => setRows((rs) => [...rs, row]);

  const save = async () => {
    setState({ busy: true, error: '', success: '' });
    try {
      // Read-modify-write: keep the other device settings exactly as stored.
      const current = (await http.get(`/projects/${projectId}/device-permissions`))?.settings || {};
      const body = {
        permissions: current.permissions || {},
        orientation: current.orientation || 'portrait',
        reasons: current.reasons || {},
        ...(current.locationPolicy ? { locationPolicy: current.locationPolicy } : {}),
        ...(current.appTheme ? { appTheme: current.appTheme } : {}),
        appVariables: list,
      };
      const saved = await http.put(`/projects/${projectId}/device-permissions`, body);
      setProjectAppVariables(projectId, saved?.settings?.appVariables || list);
      setState({ busy: false, error: '', success: 'App variables saved. Screens can use them now; regenerate the app to apply them on phones.' });
    } catch (e) {
      setState({ busy: false, error: e.message, success: '' });
    }
  };

  return (
    <section className="card card-body mt-3 settings-section app-variables-section">
      <h5>
        <i className="bi bi-x-diamond me-2" aria-hidden="true" />
        App variables
      </h5>
      <p className="small text-muted mb-2">
        Values every screen shares while the app is open, e.g. the cart, its count and amount. Read them in a formula as{' '}
        <span className="text-mono">app.cartCount</span>; change them with a <strong>Set variable</strong> step. They are kept in memory only: closing the app or a{' '}
        <strong>Clear session</strong> step (sign out) starts them again from the starting value.
      </p>
      {state.error && (
        <div role="alert" className="alert alert-danger py-2">
          {state.error}
        </div>
      )}
      {state.success && (
        <div role="status" className="alert alert-success py-2">
          {state.success}
        </div>
      )}
      <div className="table-responsive">
        <table className="table table-sm align-middle mb-2">
          <thead>
            <tr>
              <th style={{ width: '22%' }}>Name</th>
              <th style={{ width: '14%' }}>Type</th>
              <th style={{ width: '24%' }}>Starting value</th>
              <th>Description</th>
              <th style={{ width: '2rem' }} aria-label="Delete" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="text-muted small">
                  No app variables.
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <input
                    className={`form-control form-control-sm text-mono ${isAppVariableName(r.name) ? '' : 'is-invalid'}`}
                    aria-label={`Name of app variable ${i + 1}`}
                    value={r.name}
                    maxLength={40}
                    placeholder="cartCount"
                    onChange={(e) => update(i, { name: e.target.value.trim() })}
                  />
                </td>
                <td>
                  <select
                    className="form-select form-select-sm"
                    aria-label={`Type of ${r.name || 'app variable'}`}
                    value={r.type}
                    onChange={(e) => update(i, { type: e.target.value, text: emptyText(e.target.value) })}
                  >
                    {APP_VARIABLE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    className={`form-control form-control-sm text-mono ${list[i].default === undefined ? 'is-invalid' : ''}`}
                    aria-label={`Starting value of ${r.name || 'app variable'}`}
                    value={r.text}
                    placeholder={r.type === 'string' ? 'empty' : emptyText(r.type)}
                    onChange={(e) => update(i, { text: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    className="form-control form-control-sm"
                    aria-label={`Description of ${r.name || 'app variable'}`}
                    value={r.description || ''}
                    maxLength={200}
                    onChange={(e) => update(i, { description: e.target.value })}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-sm btn-link text-danger p-0"
                    aria-label={`Delete app variable ${r.name}`}
                    title="Delete (screens that use it show an issue until you change them)"
                    onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                  >
                    <i className="bi bi-x-lg" aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problems.length > 0 && (
        <div className="alert alert-warning py-1 small mb-2">
          {problems.slice(0, 4).map((p) => (
            <div key={p}>{p}</div>
          ))}
        </div>
      )}
      <div className="d-flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          disabled={rows.length >= MAX_APP_VARIABLES}
          onClick={() => add({ name: '', type: 'string', text: '', description: '' })}
        >
          <i className="bi bi-plus-lg" aria-hidden="true" /> Add variable
        </button>
        {rows.length === 0 && (
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => EXAMPLES.forEach((v) => add({ ...v, text: toText(v) }))}>
            Add cart example (cart, cartCount, cartTotal)
          </button>
        )}
        <button type="button" className="btn btn-sm btn-primary ms-auto" disabled={state.busy || problems.length > 0} onClick={save}>
          {state.busy ? 'Saving…' : 'Save app variables'}
        </button>
      </div>
      <details className="small mt-2">
        <summary>List functions for formulas</summary>
        <ul className="mb-0 mt-1 text-mono">
          <li>count(app.cart)</li>
          <li>{"sum(app.cart, 'Qty') · sumProduct(app.cart, 'Qty', 'Price')"}</li>
          <li>{"addOrIncrease(app.cart, event.row, 'ItemID', 'Qty')"}</li>
          <li>{"decreaseOrRemove(app.cart, event.row.ItemID, 'ItemID', 'Qty')"}</li>
          <li>{"removeItem(app.cart, event.row.ItemID, 'ItemID') · emptyList()"}</li>
          <li>{"setItemField(list, key, 'ItemID', 'Qty', 3) · findItem(list, key, 'ItemID').Qty"}</li>
          <li>{"addItem(list, item) · filterItems(list, 'Veg', true) · withField(item, 'Note', 'Less spicy')"}</li>
        </ul>
      </details>
    </section>
  );
}
