import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { http } from '../../shared/api/httpClient';
import { projectService } from '../projects/projectService';
import WhyDisabled from '../../shared/components/feedback/WhyDisabled';
import PageHeader from '../../shared/components/layout/PageHeader';
import { useApiQuery } from '../../shared/hooks/useApiQuery';

const CodeEditor = lazy(() => import('../screenDesigner/actions/CodeEditor'));

const procedureKey = (schema, name) => `${schema}.${name}`;
const matching = (row, connectionId, proc) => Number(row.ConnectionID) === Number(connectionId) && row.SchemaName === proc.schema && row.ProcedureName === proc.name;

function ProcedureCode({ projectId, connectionId, procedure }) {
  const { data, loading, error } = useApiQuery(signal => http.get(
    `/project-sql-objects/${projectId}/connections/${connectionId}/procedure-code`,
    { params: { schema: procedure.schema, procedure: procedure.name }, signal }
  ), [projectId, connectionId, procedure.schema, procedure.name]);
  if (loading) return <p role="status" className="mt-3">Loading stored procedure code...</p>;
  if (error) return <div role="alert" className="alert alert-danger mt-3">{error.message}</div>;
  if (!data?.definition) return <div className="alert alert-warning mt-3">The SQL definition is unavailable. The procedure may be encrypted, or the saved SQL login may need VIEW DEFINITION permission.</div>;
  return <div className="border rounded mt-3 overflow-hidden">
    <div className="bg-light border-bottom px-3 py-2 small text-muted">SQL Server · Read only</div>
    <Suspense fallback={<p role="status" className="p-3 mb-0">Loading SQL viewer...</p>}>
      <CodeEditor value={data.definition} language="sql" readOnly height={420} ariaLabel="Stored procedure SQL code" />
    </Suspense>
  </div>;
}

/** Project Manager: discovery and project allowlist only. SQL credentials are configured in Project App Settings. */
export default function ProjectSqlMappingPage() {
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [connections, setConnections] = useState([]);
  const [connectionId, setConnectionId] = useState('');
  const [procedures, setProcedures] = useState([]);
  const [allowed, setAllowed] = useState([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null);

  useEffect(() => {
    let active = true;
    projectService.list({ page: 1, pageSize: 100 })
      .then(r => { if (active) setProjects(r.items || []); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);

  const reloadAllowed = async id => {
    const r = await http.get(`/project-sql-objects/${id}/allowed-procedures`);
    setAllowed(r.items || []);
  };
  const chooseProject = async e => {
    const id = e.target.value;
    setProjectId(id); setConnectionId(''); setConnections([]); setProcedures([]); setAllowed([]);
    setSelected(null); setConfirmRemove(null); setError(''); setMessage('');
    if (!id) return;
    setBusy(true);
    try {
      const [c, a] = await Promise.all([
        http.get(`/project-sql-objects/${id}/connections`),
        http.get(`/project-sql-objects/${id}/allowed-procedures`)
      ]);
      const list = (c.items || []).filter(row => row.IsActive === true || row.IsActive === 1);
      setConnections(list); setAllowed((a.items || []).filter(row => list.some(c => Number(c.ConnectionID) === Number(row.ConnectionID))));
      setConnectionId(list[0]?.ConnectionID ? String(list[0].ConnectionID) : '');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const discover = async () => {
    if (!projectId || !connectionId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const r = await http.get(`/project-sql-objects/${projectId}/connections/${connectionId}/procedures`);
      setProcedures(r.items || []);
      setMessage(`${(r.items || []).length} stored procedures discovered. No procedure was executed.`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const isAllowed = proc => allowed.some(row => matching(row, connectionId, proc));
  const allow = async proc => {
    setBusy(true); setError(''); setMessage('');
    try {
      await http.post(`/project-sql-objects/${projectId}/allowed-procedures`, {
        connectionId: Number(connectionId), schema: proc.schema, procedure: proc.name
      });
      await reloadAllowed(projectId);
      setMessage(`${procedureKey(proc.schema, proc.name)} is now allowed for this project.`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!confirmRemove) return;
    const proc = confirmRemove;
    setBusy(true); setError(''); setMessage('');
    try {
      await http.delete(`/project-sql-objects/${projectId}/allowed-procedures`, {
        body: { connectionId: Number(proc.ConnectionID), schema: proc.SchemaName, procedure: proc.ProcedureName }
      });
      await reloadAllowed(projectId);
      setMessage(`${procedureKey(proc.SchemaName, proc.ProcedureName)} removed from the project allowlist.`);
      setConfirmRemove(null);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const discovered = useMemo(() => procedures.filter(proc => procedureKey(proc.schema, proc.name).toLowerCase().includes(search.toLowerCase())), [procedures, search]);
  const mapped = useMemo(() => allowed.filter(row => !connectionId || Number(row.ConnectionID) === Number(connectionId)), [allowed, connectionId]);
  const currentConnection = connections.find(c => String(c.ConnectionID) === String(connectionId));

  return <div className="container-fluid py-2">
    <PageHeader breadcrumbs={[{ label: 'Stored Procedures' }]} title="Allowed Stored Procedures"
      subtitle="Discover, allow, inspect and remove project procedures. Configure SQL Server only in Projects → App Settings." />
    {error && <div role="alert" className="alert alert-danger">{error}</div>}
    {message && <div role="status" className="alert alert-success">{message}</div>}
    <div className="card card-body mb-3">
      <div className="row g-3 align-items-end">
        <div className="col-md-6"><label className="form-label" htmlFor="allowed-project">Project</label>
          <select id="allowed-project" className="form-select" value={projectId} onChange={chooseProject} disabled={busy}>
            <option value="">Select assigned project</option>{projects.map(p => <option key={p.projectId} value={p.projectId}>{p.projectName} ({p.projectId})</option>)}
          </select></div>
        <div className="col-md-4"><label className="form-label" htmlFor="allowed-connection">Configured SQL connection</label>
          <select id="allowed-connection" className="form-select" value={connectionId} disabled={!projectId || busy} onChange={e => { setConnectionId(e.target.value); setProcedures([]); setSelected(null); }}>
            <option value="">Select saved connection</option>{connections.map(c => <option key={c.ConnectionID} value={c.ConnectionID}>{c.DataSourceName} — {c.DatabaseName}</option>)}
          </select></div>
        <div className="col-md-2"><WhyDisabled block reason={!projectId ? 'Select a project first' : !connectionId ? 'Select a saved SQL connection first' : null}><button className="btn btn-primary w-100" type="button" disabled={!connectionId || busy} onClick={discover}>
          <i className="bi bi-arrow-repeat me-1"/>{busy ? 'Working...' : 'Discover'}</button></WhyDisabled></div>
      </div>
      {projectId && !connections.length && !busy && <div className="alert alert-warning mt-3 mb-0">SQL Server is not configured for this project. Open Projects → App Settings.</div>}
      {currentConnection && <div className="small text-muted mt-2">Using saved project connection: {currentConnection.DataSourceName} ({currentConnection.DatabaseName}). Credentials are not displayed here.</div>}
    </div>
    {projectId && <>
      <div className="card mb-3">
        <div className="card-header d-flex justify-content-between align-items-center gap-2 flex-wrap"><strong>Discover Stored Procedures ({discovered.length})</strong>
          <input className="form-control form-control-sm" style={{maxWidth:300}} aria-label="Search discovered procedures" placeholder="Search stored procedures" value={search} onChange={e => setSearch(e.target.value)}/></div>
        <div className="table-responsive" style={{maxHeight:320, overflowY:'auto'}}><table className="table table-sm table-hover mb-0">
          <thead><tr><th>Schema</th><th>Stored Procedure</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{discovered.map(proc => <tr key={procedureKey(proc.schema,proc.name)}>
            <td>{proc.schema}</td><td><button type="button" className="btn btn-link p-0 text-start" onClick={() => setSelected(proc)}>{proc.name}</button></td><td>{isAllowed(proc) ? <span className="badge bg-success">Allowed</span> : <span className="badge bg-secondary">Not allowed</span>}</td>
            <td className="text-nowrap"><button type="button" className="btn btn-sm btn-outline-secondary me-2" onClick={() => setSelected(proc)}>View code</button>
              {!isAllowed(proc) && <button type="button" className="btn btn-sm btn-outline-primary" disabled={busy} onClick={() => allow(proc)}>Allow</button>}</td>
          </tr>)}{!discovered.length && <tr><td colSpan="4" className="text-muted">{procedures.length ? 'No matching procedures.' : 'Select a configured connection and click Discover.'}</td></tr>}</tbody>
        </table></div>
        {selected && <div className="card-body border-top"><div className="d-flex justify-content-between"><strong>{procedureKey(selected.schema, selected.name)}</strong><button type="button" className="btn-close" aria-label="Close details" onClick={() => setSelected(null)}/></div>
          <p className="small text-muted mb-1">Review the stored procedure code before allowing it for this project.</p>
          <ProcedureCode key={`${projectId}:${connectionId}:${procedureKey(selected.schema,selected.name)}`} projectId={projectId} connectionId={connectionId} procedure={selected}/>
          {!isAllowed(selected) && <button type="button" className="btn btn-sm btn-primary mt-3" disabled={busy} onClick={() => allow(selected)}>Allow for this project</button>}
          {Array.isArray(selected.parameters) ? <div className="table-responsive"><table className="table table-sm"><thead><tr><th>Parameter</th><th>Type</th><th>Direction</th></tr></thead><tbody>{selected.parameters.map((x,i) => <tr key={i}><td>{x.name || x.ParameterName}</td><td>{x.type || x.DataType || '—'}</td><td>{x.direction || (x.isOutput ? 'Output' : 'Input')}</td></tr>)}</tbody></table></div> : <p className="small text-muted">Parameter metadata was not included in the discovery response.</p>}</div>}
      </div>
      <div className="card mb-2"><div className="card-header d-flex align-items-center justify-content-between"><strong>Already Mapped Stored Procedures</strong><span className="badge bg-primary">{mapped.length} allowed</span></div>
        <div className="table-responsive" style={{maxHeight:300,overflowY:'auto'}}><table className="table table-sm table-hover mb-0"><thead><tr><th>Schema</th><th>Procedure</th><th>Mapped on</th><th>Action</th></tr></thead><tbody>
          {mapped.map(row => <tr key={row.AllowedProcedureID}><td>{row.SchemaName}</td><td><button type="button" className="btn btn-link p-0 text-start" onClick={() => setSelected({schema:row.SchemaName,name:row.ProcedureName})}>{row.ProcedureName}</button></td><td>{row.ChangedOn ? new Date(row.ChangedOn).toLocaleString() : '—'}</td><td>
            <button type="button" className="btn btn-sm btn-outline-secondary me-2" onClick={() => setSelected({schema:row.SchemaName,name:row.ProcedureName})}>View code</button>
            <button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => setConfirmRemove(row)}><i className="bi bi-trash me-1"/>Remove</button></td></tr>)}
          {!mapped.length && <tr><td colSpan="4" className="text-muted">No procedures mapped for this connection.</td></tr>}</tbody></table></div>
      </div>
      <p className="small text-muted">Removing a procedure revokes its project allowlist entry. Existing screen bindings must be reviewed separately until dependency validation is integrated.</p>
    </>}
    {confirmRemove && <div className="modal d-block" role="dialog" aria-modal="true" aria-label="Confirm procedure removal" style={{background:'rgba(0,0,0,.4)'}}>
      <div className="modal-dialog modal-dialog-centered"><div className="modal-content"><div className="modal-header"><h5 className="modal-title">Remove allowed procedure?</h5></div>
        <div className="modal-body">Revoke <strong>{procedureKey(confirmRemove.SchemaName,confirmRemove.ProcedureName)}</strong> for this project? Any existing screen bindings may stop working.</div>
        <div className="modal-footer"><button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => setConfirmRemove(null)}>Cancel</button><button type="button" className="btn btn-danger" disabled={busy} onClick={revoke}>{busy ? 'Removing...' : 'Remove permission'}</button></div>
      </div></div></div>}
  </div>;
}
