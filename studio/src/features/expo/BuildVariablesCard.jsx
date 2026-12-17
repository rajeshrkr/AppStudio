import { useCallback, useEffect, useState } from 'react';
import { http } from '../../shared/api/httpClient';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';

/**
 * Build variables (Increment 98): values a build needs that must not be in the app source, e.g. the company API
 * token EXPO_PUBLIC_API_AUTH_TOKEN. Stored encrypted on the Studio server and added to the APK build there; a saved
 * value is never shown again. kind: 'project' | 'external-app'.
 */
export default function BuildVariablesCard({ kind, id }) {
  const base = `/build-variables/${kind}/${id}`;
  const [items, setItems] = useState([]);
  const [name, setName] = useState('EXPO_PUBLIC_API_AUTH_TOKEN');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState('');

  const load = useCallback(() => {
    http
      .get(base)
      .then((r) => setItems(r.items || []))
      .catch(setError);
  }, [base]);
  useEffect(load, [load]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved('');
    try {
      await http.put(`${base}/${encodeURIComponent(name.trim())}`, { value });
      setSaved(`${name.trim()} saved. It is added to the next APK build.`);
      setValue('');
      load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (varName) => {
    setError(null);
    setSaved('');
    try {
      await http.delete(`${base}/${encodeURIComponent(varName)}`);
      load();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <form className="card card-body mb-3" onSubmit={save} aria-label="Build variables">
      <h6 className="mb-1">
        <i className="bi bi-key me-1" aria-hidden="true" />
        Build variables
      </h6>
      <p className="small text-muted mb-2">
        Values the APK build needs that must not be in the source ZIP, e.g. <code>EXPO_PUBLIC_API_AUTH_TOKEN</code> for the company API. Stored encrypted on
        the Studio server and added to the build there (not shown in Download source or View Logs). Names starting with <code>EXPO_PUBLIC_</code> are
        readable by the app — and inside the APK.
      </p>
      <ErrorAlert error={error} title="Build variables" onDismiss={() => setError(null)} />
      {saved && <div className="alert alert-success py-1 px-2 small">{saved}</div>}
      {items.length > 0 && (
        <table className="table table-sm small mb-2">
          <tbody>
            {items.map((v) => (
              <tr key={v.VarName}>
                <td>
                  <code>{v.VarName}</code>
                </td>
                <td className="text-muted">
                  •••••• set {new Date(v.UpdatedAt).toLocaleString()}
                  {v.UpdatedByName ? ` by ${v.UpdatedByName}` : ''}
                </td>
                <td className="text-end">
                  <button type="button" className="btn btn-sm btn-outline-danger py-0" onClick={() => remove(v.VarName)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row g-2 align-items-end">
        <div className="col-md-4">
          <label className="form-label small mb-1" htmlFor={`bv-name-${kind}-${id}`}>
            Name
          </label>
          <input id={`bv-name-${kind}-${id}`} className="form-control form-control-sm" value={name} maxLength={64} onChange={(e) => setName(e.target.value.toUpperCase())} />
        </div>
        <div className="col-md-6">
          <label className="form-label small mb-1" htmlFor={`bv-value-${kind}-${id}`}>
            Value {items.some((v) => v.VarName === name.trim()) ? '(replaces the saved one)' : ''}
          </label>
          <input id={`bv-value-${kind}-${id}`} type="password" autoComplete="new-password" className="form-control form-control-sm" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <div className="col-md-2">
          <button type="submit" className="btn btn-sm btn-primary w-100" disabled={busy || !name.trim() || !value.trim()}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </form>
  );
}
