import { useCallback, useEffect, useState } from 'react';
import { http } from '../../shared/api/httpClient';
import PageHeader from '../../shared/components/layout/PageHeader';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../shared/components/feedback/ConfirmDialog';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { projectService } from '../projects/projectService';

const TZ = 'Asia/Kolkata';
const ist = (v) => {
  if (!v) return '-';
  const d = new Date(String(v).endsWith('Z') || String(v).includes('+') ? v : `${v}Z`);
  return Number.isNaN(d.getTime()) ? '-' : new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
};
const tone = { Active: 'success', Expired: 'secondary', 'Signed out': 'secondary', 'Device blocked': 'danger' };

/**
 * App Sessions (Admin / Project Manager): who is signed in to an installed app, on which device; sign out a session or
 * all sessions of a user, block or unblock a device (Increment 90).
 */
export default function AppSessionsPage() {
  const projects = useApiQuery((signal) => projectService.list({ page: 1, pageSize: 200 }, signal), []);
  const [projectId, setProjectId] = useState('');
  const [activeOnly, setActiveOnly] = useState(true);
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [done, setDone] = useState('');

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await http.get(`/projects/${projectId}/app-signin/sessions`, { params: { active: activeOnly ? '1' : '0', search } }));
    } catch (e) {
      setError(e);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [projectId, activeOnly, search]);
  useEffect(() => {
    load();
  }, [projectId, activeOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (title, message, okText, run) => setConfirm({ title, message, okText, run });
  const runConfirmed = async () => {
    const c = confirm;
    setConfirm(null);
    setError(null);
    try {
      const text = await c.run();
      setDone(text);
      await load();
    } catch (e) {
      setError(e);
    }
  };
  const base = `/projects/${projectId}/app-signin`;
  const signOut = (s) => act('Sign out session', `Sign out ${s.UserID} on this device? The app asks to sign in again.`, 'Sign out', async () => {
    await http.post(`${base}/sessions/${s.SessionID}/sign-out`, {});
    return `${s.UserID} signed out on ${s.DeviceName || s.Platform || 'the device'}.`;
  });
  const signOutUser = (s) => act('Sign out on all devices', `Sign out ${s.UserID} on every device?`, 'Sign out all', async () => {
    const r = await http.post(`${base}/sign-out-user`, { userId: s.UserID });
    return `${s.UserID} signed out on ${r.signedOut} device${r.signedOut === 1 ? '' : 's'}.`;
  });
  const block = (deviceId) => act('Block device', `Block device ${deviceId}? It is signed out and cannot sign in to this app until unblocked.`, 'Block device', async () => {
    await http.post(`${base}/devices/block`, { deviceId, reason: 'Blocked in App Sessions' });
    return `Device ${deviceId} blocked.`;
  });
  const unblock = (deviceId) => act('Unblock device', `Allow device ${deviceId} to sign in again?`, 'Unblock', async () => {
    await http.post(`${base}/devices/unblock`, { deviceId });
    return `Device ${deviceId} unblocked.`;
  });

  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'App Sessions' }]} title="App Sessions" subtitle="Users signed in to installed apps, by device. Sign out a session or block a device." />
      <div className="surface-card p-3">
        <div className="row g-2 align-items-end mb-2">
          <div className="col-md-4">
            <label className="form-label small mb-1" htmlFor="asProject">
              Project
            </label>
            <select id="asProject" className="form-select form-select-sm" value={projectId} onChange={(e) => { setProjectId(e.target.value); setDone(''); }}>
              <option value="">{projects.loading ? 'Loading projects…' : 'Select a project'}</option>
              {(projects.data?.items || []).map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectName}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-3">
            <label className="form-label small mb-1" htmlFor="asSearch">
              User or device
            </label>
            <input id="asSearch" className="form-control form-control-sm" value={search} placeholder="e.g. M01625" onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} />
          </div>
          <div className="col-md-3">
            <label className="form-check-label small">
              <input type="checkbox" className="form-check-input me-1" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
              Active sessions only
            </label>
          </div>
          <div className="col-md-2 text-end">
            <button type="button" className="btn btn-primary btn-sm" disabled={!projectId || loading} onClick={load}>
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </div>
        <ErrorAlert error={error} title="App sessions" onDismiss={() => setError(null)} />
        {projects.error && <ErrorAlert error={projects.error} title="Projects not loaded" />}
        {done && <div className="alert alert-success py-2 small">{done}</div>}
        {data && (
          <div className="table-responsive">
            <table className="table table-sm align-middle">
              <thead>
                <tr>
                  <th>User ID</th>
                  <th>Device</th>
                  <th>Environment</th>
                  <th>Signed in (IST)</th>
                  <th>Last call</th>
                  <th>Expires</th>
                  <th>State</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.map((s) => (
                  <tr key={s.SessionID}>
                    <td className="fw-semibold">{s.UserID}</td>
                    <td className="small">
                      <div>{[s.Platform, s.DeviceName, s.AppVersion && `v${s.AppVersion}`].filter(Boolean).join(' · ') || '-'}</div>
                      <code className="small text-muted">{s.DeviceID}</code>
                    </td>
                    <td className="small">{s.Environment}</td>
                    <td className="small">{ist(s.CreatedAtUtc)}</td>
                    <td className="small">{ist(s.LastSeenAtUtc)}</td>
                    <td className="small">{ist(s.ExpiresAtUtc)}</td>
                    <td>
                      <span className={`badge text-bg-${tone[s.SessionState] || 'secondary'}`}>{s.SessionState}</span>
                    </td>
                    <td className="text-end text-nowrap">
                      {s.SessionState === 'Active' && (
                        <>
                          <button type="button" className="btn btn-outline-secondary btn-sm me-1" onClick={() => signOut(s)}>
                            Sign out
                          </button>
                          <button type="button" className="btn btn-outline-secondary btn-sm me-1" onClick={() => signOutUser(s)}>
                            All devices
                          </button>
                        </>
                      )}
                      {s.DeviceBlocked ? (
                        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => unblock(s.DeviceID)}>
                          Unblock device
                        </button>
                      ) : (
                        <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => block(s.DeviceID)}>
                          Block device
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.sessions.length && <p className="small text-muted">No {activeOnly ? 'active ' : ''}sessions for this project.</p>}
            {data.blockedDevices.length > 0 && (
              <>
                <h6 className="mt-3">Blocked devices</h6>
                <ul className="small mb-0">
                  {data.blockedDevices.map((d) => (
                    <li key={d.DeviceID}>
                      <code>{d.DeviceID}</code> · {ist(d.BlockedAtUtc)} by {d.BlockedByName || '-'}
                      <button type="button" className="btn btn-link btn-sm py-0" onClick={() => unblock(d.DeviceID)}>
                        Unblock
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog show={Boolean(confirm)} title={confirm?.title || ''} confirmLabel={confirm?.okText} onConfirm={runConfirmed} onCancel={() => setConfirm(null)}>
        {confirm?.message}
      </ConfirmDialog>
    </>
  );
}
