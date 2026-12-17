import { useEffect, useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';

/**
 * Project > Execution Mode > App sign-in (Increment 90).
 * The app's login procedure checks the user on the company server (HRMS / ERP). When it answers OK, the Studio server
 * opens a session for the user ID in the chosen result column and the device; every later call gets @UserID and
 * @DeviceID from that session.
 * Increment 96: the names those are sent as, and the user's own API token (token column / token procedure).
 */
const fromServer = (s) => ({
  enabled: Boolean(s.enabled),
  operationKey: s.operationKey || '',
  userIdColumn: s.userIdColumn || 'UserID',
  sessionHours: s.sessionHours || 8,
  tokenColumn: s.tokenColumn || '',
  tokenOperationKey: s.tokenOperationKey || '',
  userIdParameter: s.userIdParameter || 'UserID',
  deviceIdParameter: typeof s.deviceIdParameter === 'string' ? s.deviceIdParameter : 'DeviceID',
});
export default function ProjectAppSignInPanel({ projectId }) {
  const [value, setValue] = useState(fromServer({}));
  const [procedures, setProcedures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([http.get(`/projects/${projectId}/app-signin/settings`), http.get(`/project-sql-objects/${projectId}/allowed-procedures`)])
      .then(([settings, list]) => {
        if (!active) return;
        setValue(fromServer(settings));
        setProcedures(Array.isArray(list) ? list : list?.items || []);
      })
      .catch((e) => active && setError(e))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [projectId]);

  const keyOf = (p) => `${p.ConnectionID}:${p.SchemaName}.${p.ProcedureName}`;
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved('');
    try {
      const r = await http.put(`/projects/${projectId}/app-signin/settings`, { ...value, sessionHours: Number(value.sessionHours) });
      setValue(fromServer(r));
      setSaved('App sign-in saved. Export or build the app again so it uses it.');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="surface-card p-3 mt-3 small text-muted">Loading app sign-in…</div>;
  return (
    <form className="surface-card p-3 mt-3" onSubmit={save} aria-label="App sign-in">
      <h6 className="mb-1">
        <i className="bi bi-person-lock me-1" aria-hidden="true" />
        App sign-in
      </h6>
      <p className="small text-muted mb-2">
        App users are checked by your company server (HRMS / ERP) through the login procedure. When it answers OK
        (MsgCode 0), the Studio server opens a session for that user and device. Every later call gets the user ID
        (<code>@{value.userIdParameter || 'UserID'}</code>){value.deviceIdParameter ? <> and device ID (<code>@{value.deviceIdParameter}</code>)</> : null} from the session — the app cannot send or
        change them. Add {value.deviceIdParameter ? 'these parameters' : 'this parameter'} to your app procedures.
      </p>
      <div className="form-check form-switch mb-2">
        <input id="asEnabled" className="form-check-input" type="checkbox" checked={value.enabled} onChange={(e) => setValue((v) => ({ ...v, enabled: e.target.checked }))} />
        <label className="form-check-label small" htmlFor="asEnabled">
          Installed apps must sign in (session required for every call)
        </label>
      </div>
      <div className="row g-2">
        <div className="col-md-6">
          <label className="form-label small mb-1" htmlFor="asProc">
            Login procedure
          </label>
          <select id="asProc" className="form-select form-select-sm" value={value.operationKey} onChange={(e) => setValue((v) => ({ ...v, operationKey: e.target.value }))}>
            <option value="">Choose from the allowed procedures</option>
            {procedures.map((p) => (
              <option key={p.AllowedProcedureID} value={keyOf(p)}>
                {p.SchemaName}.{p.ProcedureName}
              </option>
            ))}
          </select>
          <div className="form-text">The procedure the login screen calls (e.g. Approver_Login_sp).{value.deviceIdParameter ? ` It receives @${value.deviceIdParameter} too.` : ''}</div>
        </div>
        <div className="col-md-3">
          <label className="form-label small mb-1" htmlFor="asCol">
            User ID column
          </label>
          <input id="asCol" className="form-control form-control-sm" value={value.userIdColumn} maxLength={128} onChange={(e) => setValue((v) => ({ ...v, userIdColumn: e.target.value }))} />
          <div className="form-text">Column of the login result, e.g. ApproverCode.</div>
        </div>
        <div className="col-md-3">
          <label className="form-label small mb-1" htmlFor="asHours">
            Session length (hours)
          </label>
          <input id="asHours" type="number" min="1" max="720" className="form-control form-control-sm" value={value.sessionHours} onChange={(e) => setValue((v) => ({ ...v, sessionHours: e.target.value }))} />
          <div className="form-text">After this the app asks to sign in again.</div>
        </div>
      </div>
      <div className="row g-2 mt-1">
        <div className="col-md-3">
          <label className="form-label small mb-1" htmlFor="asUserParam">
            Send user ID as
          </label>
          <input id="asUserParam" className="form-control form-control-sm" value={value.userIdParameter} maxLength={128} onChange={(e) => setValue((v) => ({ ...v, userIdParameter: e.target.value.trim() }))} />
          <div className="form-text">Parameter name, e.g. userid.</div>
        </div>
        <div className="col-md-3">
          <label className="form-label small mb-1" htmlFor="asDeviceParam">
            Send device ID as
          </label>
          <input id="asDeviceParam" className="form-control form-control-sm" value={value.deviceIdParameter} maxLength={128} placeholder="(not sent)" onChange={(e) => setValue((v) => ({ ...v, deviceIdParameter: e.target.value.trim() }))} />
          <div className="form-text">Empty: not sent (procedures without a device parameter).</div>
        </div>
      </div>
      <h6 className="small fw-semibold mt-3 mb-1">User&apos;s API token (Generic API with a per-user token header)</h6>
      <div className="row g-2">
        <div className="col-md-3">
          <label className="form-label small mb-1" htmlFor="asTokenCol">
            Token column
          </label>
          <input id="asTokenCol" className="form-control form-control-sm" value={value.tokenColumn} maxLength={128} placeholder="AuthToken" onChange={(e) => setValue((v) => ({ ...v, tokenColumn: e.target.value.trim() }))} />
          <div className="form-text">Column of the login result with the user&apos;s token from your user table. Empty: no per-user token.</div>
        </div>
        <div className="col-md-6">
          <label className="form-label small mb-1" htmlFor="asTokenProc">
            Token procedure (when the user has no token yet)
          </label>
          <select id="asTokenProc" className="form-select form-select-sm" value={value.tokenOperationKey} disabled={!value.tokenColumn} onChange={(e) => setValue((v) => ({ ...v, tokenOperationKey: e.target.value }))}>
            <option value="">None — the login must return the token</option>
            {procedures.map((p) => (
              <option key={p.AllowedProcedureID} value={keyOf(p)}>
                {p.SchemaName}.{p.ProcedureName}
              </option>
            ))}
          </select>
          <div className="form-text">
            Called after a successful login when the token column is empty. It receives the user ID{value.deviceIdParameter ? ' and device ID' : ''} and returns the token in the same column. Login continues only with a token.
          </div>
        </div>
      </div>
      <p className="form-text mb-0">The token is kept encrypted on the Studio server with the user&apos;s session and sent in the header set under Generic API › Per-user token. It is removed from the login result: the app never receives it.</p>
      <ErrorAlert error={error} title="App sign-in not saved" onDismiss={() => setError(null)} />
      {saved && <div className="alert alert-success py-2 small mt-2 mb-0">{saved}</div>}
      <button type="submit" className="btn btn-primary btn-sm mt-2" disabled={busy || !value.operationKey}>
        {busy ? 'Saving…' : 'Save app sign-in'}
      </button>
    </form>
  );
}
