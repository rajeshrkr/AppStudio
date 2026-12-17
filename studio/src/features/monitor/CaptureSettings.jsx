import { useEffect, useState } from 'react';
import { http } from '../../shared/api/httpClient';

const DURATIONS = [
  [15, '15 minutes'],
  [60, '1 hour'],
  [120, '2 hours'],
  [480, '8 hours'],
  [1440, '24 hours'],
];
const istTime = (iso) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' IST';

/**
 * Capture settings of a project (App Monitor). Parameters of app calls are always kept (masked). Results: always in
 * Development; elsewhere only while Full capture is on, for a limited time, for every app user or one.
 * Admin and the Project Manager change them; the team sees them.
 */
export default function CaptureSettings({ projectId, canChange }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState(120);
  const [appUser, setAppUser] = useState('');
  const [fields, setFields] = useState('');
  const [editFields, setEditFields] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    setS(null);
    setError('');
    http
      .get(`/monitor/capture-settings/${projectId}`)
      .then((d) => {
        if (!live) return;
        setS(d);
        setFields((d.sensitiveFields || []).join(', '));
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [projectId]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const change = async (body) => {
    setBusy(true);
    setError('');
    try {
      const d = await http.put(`/monitor/capture-settings/${projectId}`, body);
      setS(d);
      setFields((d.sensitiveFields || []).join(', '));
      setEditFields(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !s) return <div className="alert alert-warning py-2 small">{error}</div>;
  if (!s) return null;
  const on = s.fullCaptureUntilUtc && Date.parse(s.fullCaptureUntilUtc) > now;
  return (
    <section className="capture-settings border rounded p-2 mb-3" aria-label="Capture settings">
      <div className="d-flex flex-wrap align-items-center gap-2">
        <span className="fw-semibold small">Call details</span>
        <span className="small text-muted">Parameters: always (masked) · Results: always in Development, elsewhere only with Full capture ·</span>
        {on ? (
          <span className="badge text-bg-warning">
            Full capture on until {istTime(s.fullCaptureUntilUtc)}
            {s.fullCaptureAppUser ? ` · user ${s.fullCaptureAppUser}` : ' · all users'}
            {s.fullCaptureBy ? ` · by ${s.fullCaptureBy}` : ''}
          </span>
        ) : (
          <span className="badge text-bg-light border">Full capture off</span>
        )}
        {canChange && (
          <div className="d-flex flex-wrap align-items-center gap-1 ms-auto">
            {on ? (
              <button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => change({ action: 'StopFull' })}>
                Stop full capture
              </button>
            ) : (
              <>
                <select className="form-select form-select-sm w-auto" aria-label="Full capture for" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                  {DURATIONS.map(([m, label]) => (
                    <option key={m} value={m}>
                      {label}
                    </option>
                  ))}
                </select>
                <input className="form-control form-control-sm" style={{ width: 150 }} aria-label="Only app user (optional)" placeholder="App user (all if empty)" value={appUser} maxLength={128} onChange={(e) => setAppUser(e.target.value)} />
                <button type="button" className="btn btn-sm btn-warning" disabled={busy} onClick={() => change({ action: 'StartFull', minutes, appUser: appUser.trim() || null })}>
                  Start full capture
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="d-flex flex-wrap align-items-center gap-2 mt-2 small">
        <span className="text-muted">Masked:</span>
        <span>password, OTP, PIN, token, Aadhaar, PAN, card / account no.</span>
        {!editFields && (
          <span>
            {s.sensitiveFields && s.sensitiveFields.length ? (
              <>
                + <span className="text-mono">{s.sensitiveFields.join(', ')}</span>
              </>
            ) : (
              <span className="text-muted">(no project fields)</span>
            )}
          </span>
        )}
        {canChange && !editFields && (
          <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setEditFields(true)}>
            Edit project fields
          </button>
        )}
        {editFields && (
          <>
            <input className="form-control form-control-sm" style={{ maxWidth: 380 }} aria-label="Project sensitive fields" placeholder="e.g. MobileNo, Salary, DOB" value={fields} onChange={(e) => setFields(e.target.value)} />
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={() => change({ action: 'SetFields', sensitiveFields: fields.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean) })}
            >
              Save
            </button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setEditFields(false)}>
              Cancel
            </button>
          </>
        )}
      </div>
      {error && <div className="text-danger small mt-1">{error}</div>}
    </section>
  );
}
