import { Fragment, useEffect, useState } from 'react';
import { rolesApi } from './roleService';
import { useAuth } from '../../shared/auth/AuthContext';
import { projectService } from '../projects/projectService';
import PageHeader from '../../shared/components/layout/PageHeader';
import StatusBadge from '../../shared/components/data/StatusBadge';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import BuildMonitor from '../expo/BuildMonitor';
import { http, saveBlob } from '../../shared/api/httpClient';
import { PackageList } from '../projects/components/ProjectCodeChangesTab';

const packagesOf = (b) => {
  try {
    return JSON.parse(b.CodeChangePackagesJson || '[]');
  } catch {
    return [];
  }
};

/** A request's code changes (files changed by hand after download), as the Admin reviews them before approving. */
function CodeChangeReview({ request, colSpan }) {
  const [state, setState] = useState({ loading: true, set: null, error: null });
  useEffect(() => {
    let active = true;
    http
      .get(`/projects/${request.ProjectID}/code-changes/sets/${request.CodeChangeSetID}`)
      .then((r) => active && setState({ loading: false, set: r.set, error: null }))
      .catch((e) => active && setState({ loading: false, set: null, error: e }));
    return () => {
      active = false;
    };
  }, [request.ProjectID, request.CodeChangeSetID]);
  const download = async () => {
    const { blob, fileName } = await http.download(`/projects/${request.ProjectID}/code-changes/download?setId=${request.CodeChangeSetID}`);
    saveBlob(blob, fileName);
  };
  const set = state.set;
  return (
    <tr className="code-change-review-row">
      <td colSpan={colSpan}>
        <div className="code-change-review">
          {state.loading ? <span className="text-muted small">Loading code changes...</span> : null}
          <ErrorAlert error={state.error} title="Could not load the code changes" />
          {set ? (
            <>
              <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
                <div className="small">
                  <strong>Code changes #{set.codeChangeSetId}</strong> · uploaded by {set.uploadedBy}
                  {set.note ? <> · “{set.note}”</> : null}
                  {!set.isCurrent ? <span className="badge text-bg-light border ms-2">replaced or removed since the request</span> : null}
                </div>
                <button type="button" className="btn btn-outline-primary btn-sm" onClick={download}>
                  <i className="bi bi-download me-1" aria-hidden="true" />
                  Download changed files
                </button>
              </div>
              {set.conflictCount ? (
                <div className="alert alert-warning py-1 px-2 small mb-2">
                  {set.conflictCount} file(s) conflict with the Studio app as it is now: the build will stop until the Project Manager resolves them.
                </div>
              ) : null}
              <div className="code-change-review-files">
                {set.files.map((f) => (
                  <div key={f.path} className="small">
                    <span className={`badge ${f.changeType === 'Added' ? 'text-bg-info' : 'text-bg-light border'} me-2`}>{f.changeType}</span>
                    <code>{f.path}</code>
                    {f.conflict ? <span className="text-danger ms-2">{f.conflict}</span> : null}
                  </div>
                ))}
              </div>
              {set.packages.length ? (
                <div className="mt-2">
                  <div className="small fw-semibold">Packages to approve</div>
                  <PackageList packages={set.packages} />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

function normalizeIssues(details) {
  const values = Array.isArray(details) ? details : details ? [details] : [];
  return values.map((item) => {
    if (typeof item === 'string') return { message: item };
    if (!item || typeof item !== 'object') return { message: String(item) };
    return {
      code: item.code || item.errorCode || '',
      field: item.field || item.path || item.component || '',
      category: item.category || '',
      message: item.message || item.reason || item.description || 'Validation issue',
      resolution: item.resolution || item.suggestion || '',
    };
  });
}

function BuildIssuePanel({ failure, onClose }) {
  const issues = normalizeIssues(failure.details);
  return (
    <section className="alert alert-danger mb-3" role="alert" aria-live="polite">
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div>
          <strong>Build validation failed — Request #{failure.requestId}</strong>
          <div className="small">{failure.projectName}</div>
          <div>{failure.message}</div>
        </div>
        <button type="button" className="btn btn-sm btn-outline-danger" onClick={onClose} aria-label="Close build issues">Close</button>
      </div>
      {issues.length > 0 ? (
        <div className="mt-3">
          <strong>{issues.length} issue{issues.length === 1 ? '' : 's'} to resolve</strong>
          <ol className="mb-0 mt-2 ps-4">
            {issues.map((issue, index) => (
              <li key={index} className="mb-2">
                {issue.code && <span className="badge text-bg-danger me-2">{issue.code}</span>}
                <span>{issue.message}</span>
                {(issue.field || issue.category) && <div className="small">{issue.category && <span>{issue.category} · </span>}{issue.field && <code>{issue.field}</code>}</div>}
                {issue.resolution && <div className="small"><strong>Resolution:</strong> {issue.resolution}</div>}
              </li>
            ))}
          </ol>
        </div>
      ) : <div className="small mt-2">No detailed issues were returned by the server. Use the correlation ID when contacting the Studio administrator.</div>}
      {failure.correlationId && <div className="small mt-2">Correlation ID: <code>{failure.correlationId}</code></div>}
    </section>
  );
}


/** External (uploaded) Expo apps build with the EAS profile chosen in the request; no API choice, no ZIP export. */
const isExternal = (b) => b.SourceKind === 'External';

export default function BuildRequestsPage() {
  const { user } = useAuth();
  const isManager = user?.role === 'Project Manager';
  const isAdmin = user?.role === 'Admin';
  const [items, setItems] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const [buildFailure, setBuildFailure] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [history, setHistory] = useState(null);
  const [monitor, setMonitor] = useState(null); // build request shown in the APK build monitor
  const [environment, setEnvironment] = useState({}); // request id -> 'Development' | 'Testing'
  const [historyError, setHistoryError] = useState('');
  const [openChanges, setOpenChanges] = useState(null); // request whose code changes are shown
  const viewHistory = async (b) => {
    setHistoryError('');
    try { const data = await rolesApi.buildHistory(b.BuildRequestID); setHistory({ request:b, ...data }); }
    catch(e) { setHistoryError(e.message); }
  };

  // Start an APK build on Expo EAS; the monitor opens and follows it.
  const startExpo = async (b) => {
    setBuildingId(b.BuildRequestID);
    setError('');
    setMessage('');
    try {
      await rolesApi.startExpoBuild(b.BuildRequestID, environment[b.BuildRequestID] || 'Development');
      setMonitor(b);
    } catch (e) {
      setError(e);
    } finally {
      setBuildingId(null);
      refresh();
    }
  };
  const envPicker = (b) =>
    isExternal(b) ? null : (
    <select
      className="form-select form-select-sm d-inline-block w-auto me-1"
      aria-label={`API for the APK of request ${b.BuildRequestID}`}
      value={environment[b.BuildRequestID] || 'Development'}
      onChange={(e) => setEnvironment({ ...environment, [b.BuildRequestID]: e.target.value })}
    >
      <option value="Development">Development API</option>
      <option value="Testing">Testing API</option>
    </select>
    );
  const refresh = () =>
    rolesApi
      .builds()
      .then((r) => setItems(r.items || []))
      .catch((e) => setError(e));
  useEffect(() => {
    refresh();
    // A Project Manager requests builds for the projects assigned to them: choose by name, not by ID.
    if (isManager)
      projectService
        .list({ page: 1, pageSize: 200 })
        .then((r) => setProjects(r.items || []))
        .catch((e) => setError(e));
  }, [isManager]);

  const act = async (fn, done) => {
    setError('');
    setMessage('');
    try {
      await fn();
      if (done) setMessage(done);
      refresh();
    } catch (e) {
      setError(e);
    }
  };

  const buildZip = async (buildRequest) => {
    setError('');
    setMessage('');
    setBuildFailure(null);
    setBuildingId(buildRequest.BuildRequestID);
    try {
      await rolesApi.build(buildRequest.BuildRequestID);
      setMessage(`Build ZIP downloaded for request #${buildRequest.BuildRequestID}.`);
    } catch (e) {
      setBuildFailure({
        requestId: buildRequest.BuildRequestID,
        projectName: buildRequest.ProjectName,
        message: e.message || 'Build failed.',
        details: e.details,
        correlationId: e.correlationId,
      });
    } finally {
      setBuildingId(null);
      refresh();
    }
  };

  return (
    <div className="container-fluid py-2">
      <PageHeader
        breadcrumbs={[{ label: 'Build Requests' }]}
        title="Build Requests"
        subtitle={isAdmin ? 'Review build requests from Project Managers.' : 'Ask the Admin to build an installable app for one of your projects. External apps are requested from their version on External Apps.'}
      />
      <ErrorAlert error={error} title="Unable to complete build operation" onDismiss={() => setError(null)} />
      {isAdmin && buildFailure && <BuildIssuePanel failure={buildFailure} onClose={() => setBuildFailure(null)} />}
      {message && <div className="alert alert-success">{message}</div>}
      {historyError && <div className="alert alert-danger">{historyError}</div>}
      {monitor && <BuildMonitor key={monitor.BuildRequestID} request={monitor} isAdmin={isAdmin} onClose={() => setMonitor(null)} onChanged={refresh} />}
      {history && <section className="card card-body mb-3"><div className="d-flex justify-content-between"><h6>Build history — Request #{history.request.BuildRequestID}</h6><button className="btn btn-sm btn-outline-secondary" onClick={()=>setHistory(null)}>Close</button></div>{history.attempts.length===0 && <p>No attempts recorded.</p>}{history.attempts.map(a=><div key={a.AttemptID} className="border rounded p-2 mb-2"><strong>Attempt #{a.AttemptNumber} — {a.Status}</strong><div className="small">{new Date(a.StartedDate).toLocaleString()} {a.ErrorMessage && <div className="text-danger">{a.ErrorMessage}</div>}</div><ul className="small mt-2 mb-0">{history.logs.filter(l=>l.AttemptID===a.AttemptID).map(l=><li key={l.LogID}>{new Date(l.LogTime).toLocaleString()} · {l.StepCode} · {l.LogLevel}: {l.Message}</li>)}</ul></div>)}</section>}
      {isManager && (
        <form
          className="card card-body mb-3"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => rolesApi.requestBuild({ projectId: Number(projectId), remarks }), 'Build requested. The Admin will review it.').then((ok) => { if (ok) setRemarks(''); });
          }}
        >
          <h6>Request a build</h6>
          <div className="row g-2 align-items-end">
            <div className="col-md-4">
              <label className="form-label" htmlFor="build-project">
                Project
              </label>
              <select id="build-project" className="form-select" required value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">{projects.length ? 'Select project' : 'No projects assigned to you'}</option>
                {projects.map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.projectName} (v{p.currentVersion})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-5">
              <label className="form-label" htmlFor="build-remarks">
                Remarks
              </label>
              <input id="build-remarks" className="form-control" placeholder="e.g. Release candidate for UAT" maxLength="1000" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
            <div className="col-md-3">
              <button className="btn btn-primary" disabled={!projectId} title={projectId ? undefined : 'Select a project first'}>
                Submit Request
              </button>
            </div>
          </div>
        </form>
      )}
      <div className="card table-responsive">
        <table className="table table-sm mb-0">
          <thead>
            <tr>
              <th>ID</th>
              <th>Project</th>
              <th>Requested</th>
              <th>Approval Status</th>
              <th>Build Status</th>
              <th>Attempts</th>
              <th>Remarks</th>
              {isAdmin && <th>Admin Review</th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} className="text-muted p-3">
                  No build requests yet.
                </td>
              </tr>
            )}
            {items.map((b) => (
              <Fragment key={b.BuildRequestID}>
              <tr>
                <td>{b.BuildRequestID}</td>
                <td>
                  {b.ProjectName}
                  {isExternal(b) && (
                    <div className="small">
                      <span className="badge text-bg-info me-1">External app</span>
                      <span className="text-muted">profile {b.EasProfile}</span>
                    </div>
                  )}
                  {b.CodeChangeSetID ? (
                    <div className="small">
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 code-change-link"
                        aria-expanded={openChanges === b.BuildRequestID}
                        onClick={() => setOpenChanges(openChanges === b.BuildRequestID ? null : b.BuildRequestID)}
                      >
                        <i className="bi bi-file-earmark-diff me-1" aria-hidden="true" />
                        Code changes: {b.CodeChangeFileCount} file(s)
                        {packagesOf(b).length ? `, ${packagesOf(b).length} package(s)` : ''}
                      </button>
                    </div>
                  ) : null}
                </td>
                <td>{new Date(b.RequestedDate).toLocaleString()}</td>
                <td>
                  <StatusBadge status={b.ApprovalStatus} />
                </td>
                <td>
                  <StatusBadge status={b.BuildStatus} />
                  {(b.AttemptCount > 0 || b.BuildStatus === 'Building') && (
                    <button type="button" className="btn btn-link btn-sm py-0" onClick={() => setMonitor(b)}>
                      {b.BuildStatus === 'Building' ? 'Follow build' : 'View build'}
                    </button>
                  )}
                </td>
                <td>{b.AttemptCount ?? 0}</td>
                <td>{b.Remarks}</td>
                {isAdmin && (
                  <td>
                    {b.ApprovalStatus === 'Approved' && b.BuildStatus === 'NotStarted' && (
                      <span className="d-inline-flex align-items-center me-1">{envPicker(b)}<button className="btn btn-sm btn-success" disabled={buildingId!==null} onClick={()=>startExpo(b)}>{buildingId === b.BuildRequestID ? 'Starting…' : 'Build APK'}</button></span>
                    )}
                    {b.ApprovalStatus === 'Approved' && b.BuildStatus === 'NotStarted' && !isExternal(b) && (
                      <button className="btn btn-sm btn-primary" disabled={buildingId !== null} onClick={() => buildZip(b)}>
                        {buildingId === b.BuildRequestID ? 'Building...' : 'Build ZIP'}
                      </button>
                    )}
                    {b.ApprovalStatus === 'Approved' && b.BuildStatus === 'Failed' && (
                      <span className="d-inline-flex align-items-center me-1">{envPicker(b)}<button className="btn btn-sm btn-success" disabled={buildingId!==null} onClick={()=>startExpo(b)}>{buildingId === b.BuildRequestID ? 'Starting…' : 'Build APK again'}</button></span>
                    )}
                    {b.ApprovalStatus === 'Approved' && b.BuildStatus === 'Failed' && !isExternal(b) && (
                      <div className="d-flex gap-2 align-items-center">
                        <button className="btn btn-sm btn-primary" disabled={buildingId !== null} onClick={() => buildZip(b)}>
                          {buildingId === b.BuildRequestID ? 'Rebuilding...' : 'Rebuild ZIP'}
                        </button>
                        <span className="text-muted small">Attempts: {b.AttemptCount ?? 0}</span>
                      </div>
                    )}
                    {b.ApprovalStatus === 'Pending' && (
                      <div className="d-flex gap-1">
                        <button className="btn btn-sm btn-success" onClick={() => act(() => rolesApi.reviewBuild(b.BuildRequestID, 'Approved'))}>
                          Approve
                        </button>
                        <button className="btn btn-sm btn-outline-danger" onClick={() => act(() => rolesApi.reviewBuild(b.BuildRequestID, 'Rejected'))}>
                          Reject
                        </button>
                      </div>
                    )}
                    <button className="btn btn-sm btn-outline-secondary ms-2" onClick={()=>viewHistory(b)}>View Logs</button>
                  </td>
                )}
              </tr>
              {openChanges === b.BuildRequestID && b.CodeChangeSetID ? <CodeChangeReview request={b} colSpan={isAdmin ? 8 : 7} /> : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted small mt-2">Approval records a decision. The Admin then starts the APK build on Expo; the build monitor follows it until the APK is ready.</p>
    </div>
  );
}
