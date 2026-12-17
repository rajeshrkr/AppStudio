import { useState } from 'react';
import { http, saveBlob } from '../../shared/api/httpClient';
import { projectService } from '../projects/projectService';
import WhyDisabled from '../../shared/components/feedback/WhyDisabled';
import PageHeader from '../../shared/components/layout/PageHeader';

export default function ProjectTransferPage() {
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [incoming, setIncoming] = useState(null);
  const [releases, setReleases] = useState([]);
  const [releaseId, setReleaseId] = useState('');
  const [targetName, setTargetName] = useState('');
  const [preflight, setPreflight] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [error, setError] = useState('');
  const [activity, setActivity] = useState([]);
  const [stage, setStage] = useState('idle');
  const [dependencyFilter, setDependencyFilter] = useState('all');
  const [dependencySearch, setDependencySearch] = useState('');
  const [showActivity, setShowActivity] = useState(true);
  const [targetCandidates, setTargetCandidates] = useState({});
  const [mappingNotes, setMappingNotes] = useState({});
  const [mappingOnly, setMappingOnly] = useState(false);
  const [catalogProjectId, setCatalogProjectId] = useState('');
  const [targetCatalog, setTargetCatalog] = useState(null);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [verification, setVerification] = useState(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [portableComparison, setPortableComparison] = useState(null);
  const [portableBusy, setPortableBusy] = useState(false);

  const log = (message, status = 'info') => setActivity(old => [...old, { time: new Date().toLocaleTimeString(), message, status }]);
  function downloadDependencyReport() {
    if (!preflight) return;
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const rows = [['Screen','Dependency Type','Source ID','Metadata Path','Status'],...(preflight.dependencies || []).map(d=>[d.screenName,d.kind,d.sourceId,d.path,'UNRESOLVED'])];
    const csv = '\uFEFF' + rows.map(row=>row.map(quote).join(',')).join('\r\n');
    const blob = new Blob([csv],{type:'text/csv;charset=utf-8'});
    saveBlob(blob,'rnlcs-transfer-dependency-audit.csv');
    log('Dependency audit exported as CSV. No project data was changed.','success');
  }
  function dependencyKey(d) { return `${d.kind}:${d.sourceId}`; }
  function updateCandidate(d, value) {
    setVerification(null);
    setTargetCandidates(old => ({ ...old, [dependencyKey(d)]: value.replace(/[^0-9]/g, '') }));
  }
  function exportMappingWorksheet() {
    if (!preflight) return;
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const rows = [['Type','Source ID','Target ID (unverified)','Operator Notes','References','Verification Status']];
    for (const d of uniqueDependencies) {
      const key = dependencyKey(d);
      rows.push([d.kind,d.sourceId,targetCandidates[key] || '',mappingNotes[key] || '',d.references,'NOT VERIFIED - DO NOT IMPORT']);
    }
    saveBlob(new Blob(['\uFEFF' + rows.map(row=>row.map(quote).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}),'rnlcs-target-mapping-worksheet.csv');
    log('Unverified mapping worksheet exported. This does not approve or apply mappings.', 'success');
  }
  const uniqueDependencies = Object.values((preflight?.dependencies || []).reduce((acc,d) => {
    const key = dependencyKey(d);
    if (!acc[key]) acc[key] = { ...d, references:0 };
    acc[key].references += 1;
    return acc;
  }, {}));
  const candidateCount = uniqueDependencies.filter(d => Number(targetCandidates[dependencyKey(d)]) > 0).length;
  async function loadTargetCatalog() {
    if (!catalogProjectId) return;
    setCatalogBusy(true); setTargetCatalog(null); setVerification(null); setError('');
    log(`Looking up registered SQL datasources and procedures for target project ${catalogProjectId}.`);
    try {
      const result = await http.get(`/admin/project-transfer/target-projects/${Number(catalogProjectId)}/catalog`);
      setTargetCatalog(result);
      log(`Catalog loaded: ${result.datasources.length} datasource(s), ${result.storedProcedures.length} allowed procedure(s). Read-only.`, 'success');
    } catch (e) { setError(e.message); log(e.message, 'error'); }
    finally { setCatalogBusy(false); }
  }
  async function verifyCandidates() {
    if (!catalogProjectId || !targetCatalog) return;
    const candidates = uniqueDependencies.filter(d=>targetCandidates[dependencyKey(d)]).map(d=>({
      kind:d.kind, sourceId:d.sourceId, targetId:Number(targetCandidates[dependencyKey(d)]),
      expectedName:mappingNotes[dependencyKey(d)] || ''
    }));
    setVerifyBusy(true); setVerification(null); setError('');
    log(`Checking ${candidates.length} candidate(s) against target project ${catalogProjectId}.`);
    try {
      const result = await http.post(`/admin/project-transfer/target-projects/${Number(catalogProjectId)}/verify-candidates`,{candidates});
      setVerification(result);
      log(`Catalog verification finished: ${result.results.filter(r=>r.status==='NAME_MATCH').length} supplied-name matches; import remains blocked.`, 'warning');
    } catch(e) {setError(e.message);log(e.message,'error');}
    finally {setVerifyBusy(false);}
  }
  async function comparePortable() {
    if (!incoming || !catalogProjectId) return;
    setPortableBusy(true); setPortableComparison(null); setError('');
    log('Comparing exported portable datasource/procedure identities with target catalog.');
    try {
      const result = await http.post(`/admin/project-transfer/target-projects/${Number(catalogProjectId)}/compare-portable`,{package:incoming});
      setPortableComparison(result);
      log(`Portable comparison completed: ${result.results.filter(r=>r.status==='NAME_MATCH_ONLY').length} name match(es), ${result.results.length} references reviewed. Import remains protected.`, 'warning');
    } catch(e) {setError(e.message);log(e.message,'error');}
    finally {setPortableBusy(false);}
  }
  function catalogOptions(kind) {
    if (!targetCatalog) return [];
    if (kind === 'datasource') return targetCatalog.datasources;
    if (kind === 'procedure') return targetCatalog.storedProcedures;
    return [];
  }
  async function loadProjects() {
    setError('');
    try {
      const result = await projectService.list({ page: 1, pageSize: 100 });
      setProjects(result.items || []);
    } catch (e) { setError(e.message); }
  }
  async function exportProject() {
    setBusy(true); setError(''); setStage('exporting'); log('Preparing project metadata export.');
    try {
      const { blob, fileName } = await http.download(`/admin/project-transfer/projects/${projectId}/export`);
      saveBlob(blob, fileName); setStage('exported'); log(`Project package downloaded: ${fileName}`, 'success');
    } catch (e) { setError(e.message); setStage('error'); log(e.message, 'error'); }
    finally { setBusy(false); }
  }
  async function validateFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setStage('validating'); setActivity([]); log(`Reading package: ${file.name}`); setError(''); setReport(null); setPreflight(null); setIncoming(null); setImportResult(null); setTargetCandidates({}); setMappingNotes({}); setPortableComparison(null);
    try {
      if (file.size > 7 * 1024 * 1024) throw new Error('Maximum package size is 7 MB.');
      const parsed = JSON.parse(await file.text());
      const validation = await http.post('/admin/project-transfer/validate', parsed);
      setReport(validation); setStage(validation.valid ? 'validated' : 'blocked'); log(validation.valid ? `Package validated: ${validation.screenCount} screen(s).` : `Package rejected: ${(validation.errors || []).join('; ')}`, validation.valid ? 'success' : 'error');
      if (validation.valid) {
        setIncoming(parsed); setTargetName(parsed.payload.project.projectName || '');
        setReleases(await http.get('/admin/project-transfer/target-releases'));
      }
    } catch (e) { setError(e.message); setStage('error'); log(e.message, 'error'); }
    finally { setBusy(false); event.target.value = ''; }
  }
  async function checkTarget() {
    setBusy(true); setStage('checking'); log(`Checking target release ${releaseId} and cross-server dependencies.`); setError(''); setPreflight(null); setTargetCandidates({}); setMappingNotes({}); setPortableComparison(null);
    try { const result = await http.post('/admin/project-transfer/preflight', {package:incoming,releaseId:Number(releaseId)}); setPreflight(result); setStage(result.canApply ? 'ready' : 'blocked'); log(`${result.componentMappings?.length || 0} component mappings verified; ${result.dependencies?.length || 0} environment references identified.`, result.canApply ? 'success' : 'warning'); if (!result.canApply) log(`Import blocked: ${(result.errors || []).length} validation issue(s).`, 'error'); }
    catch(e) {setError(e.message); setStage('error'); log(e.message,'error');} finally {setBusy(false);}
  }
  async function applyImport() {
    if (!preflight?.canApply || !window.confirm(`Create NEW Draft project "${targetName}"? This does not overwrite any existing project.`)) return;
    setBusy(true); setStage('importing'); log('Creating new Draft project using transactional SQL import.'); setError('');
    try { const result = await http.post('/admin/project-transfer/apply',{package:incoming,releaseId:Number(releaseId),targetProjectName:targetName,confirm:'CREATE_NEW_DRAFT'}); setImportResult(result); setStage('complete'); log(`Created Draft project ${result.projectName} (ID ${result.projectId}).`, 'success'); }
    catch(e) {setError(e.message); setStage('error'); log(e.message,'error');} finally {setBusy(false);}
  }
  return <div className="container-fluid py-2">
    <PageHeader breadcrumbs={[{ label: 'Import / Export' }]} title="Project Import / Export"
      subtitle="Transfer project metadata between environments. Imports create a new Draft project only; unsupported dependencies block import." />
    <div className="surface-card p-3 mb-3" aria-live="polite">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2"><strong className="small">Transfer activity &amp; progress</strong><button type="button" className="btn btn-sm btn-outline-secondary" onClick={()=>setShowActivity(v=>!v)}>{showActivity ? "Hide log" : "Show log"}</button><span className="badge bg-secondary">{busy ? 'Working…' : stage.toUpperCase()}</span></div>
      <div className="d-flex gap-2 flex-wrap mb-2">{['Package validation', 'Target dependency check', 'Review & approval', 'Transactional import'].map((label, index) => {
        const reached = stage === 'complete' || (index === 0 && ['validated','checking','ready','blocked','importing','exported'].includes(stage)) || (index === 1 && ['ready','blocked','importing'].includes(stage)) || (index === 2 && ['ready','importing'].includes(stage)) || (index === 3 && stage === 'importing');
        return <span key={label} className={`badge ${reached ? 'bg-primary' : 'bg-light text-dark border'}`}>{index+1}. {label}</span>;
      })}</div>
      {showActivity && <div className="border rounded p-2 bg-light" style={{maxHeight:170,overflowY:'auto'}} role="log" aria-label="Project transfer activity log">
        {activity.length === 0 ? <span className="text-muted small">Choose a project to export or upload a package to begin. Every validation and import step will be shown here.</span> : activity.map((item,i) => <div key={i} className={`small ${item.status === 'error' ? 'text-danger' : item.status === 'warning' ? 'text-warning' : item.status === 'success' ? 'text-success' : ''}`}><span className="text-muted">[{item.time}]</span> {item.message}</div>)}
      </div>}
    </div>
    {error && <div className="alert alert-danger">{error}</div>}
    <div className="surface-card p-3 mb-3">
      <h3 className="h6">Export from this server</h3>
      <button type="button" className="btn btn-sm btn-outline-secondary mb-2" onClick={loadProjects}>Load projects</button>
      <div className="d-flex gap-2 flex-wrap">
        <select className="form-select form-select-sm" style={{ maxWidth: 360 }} value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">Select project</option>{projects.map((p) => <option key={p.projectId} value={p.projectId}>{p.projectName}</option>)}</select>
        <WhyDisabled reason={!projects.length ? 'Press Load projects first' : !projectId ? 'Select a project first' : null}><button type="button" className="btn btn-sm btn-primary" disabled={!projectId || busy} onClick={exportProject}>Export metadata JSON</button></WhyDisabled>
      </div>
    </div>
    <div className="surface-card p-3">
      <h3 className="h6">Validate incoming project package</h3>
      <input type="file" className="form-control form-control-sm" accept=".json,application/json" disabled={busy} onChange={validateFile}/>
      {incoming && <div className="mt-3 border-top pt-3">
        <h4 className="h6">Target server dependency check</h4>
        <label className="form-label small">Target component library release</label>
        <select className="form-select form-select-sm mb-2" value={releaseId} onChange={e=>{setReleaseId(e.target.value);setPreflight(null);}}>
          <option value="">Select published release</option>
          {releases.map(r=><option key={r.releaseId} value={r.releaseId}>{r.versionLabel} ({r.componentCount} components)</option>)}
        </select>
        <label className="form-label small">New project name</label>
        <input className="form-control form-control-sm mb-2" value={targetName} maxLength={150} onChange={e=>setTargetName(e.target.value)}/>
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={!releaseId||busy} onClick={checkTarget}>Check target dependencies</button>
        {preflight && <div className="mt-2">
          <strong>{preflight.canApply?'Ready for create-only import':'Import blocked'}</strong><div className="d-flex flex-wrap gap-2 align-items-center mt-2"><span className={`badge ${preflight.canApply ? "bg-success" : "bg-danger"}`}>{preflight.canApply ? "All checks passed" : `${(preflight.errors || []).length} blocking issue(s)`}</span><button type="button" className="btn btn-sm btn-outline-secondary" onClick={downloadDependencyReport}>Export dependency audit CSV</button></div>
          {!!preflight.componentMappings?.length && <div className="small mt-2"><strong>Verified component mappings</strong><div className="table-responsive"><table className="table table-sm"><thead><tr><th>Component</th><th>Source ID</th><th>Target ID</th><th>Version</th></tr></thead><tbody>{preflight.componentMappings.map(m=><tr key={m.sourceId}><td>{m.componentKey}</td><td>{m.sourceId}</td><td>{m.targetId}</td><td>{m.version}</td></tr>)}</tbody></table></div></div>}
          {!!preflight.dependencies?.length && <div className="mt-3"><strong>Cross-server references requiring mapping</strong><div className="small text-muted">Source IDs are not portable. Configure equivalent datasource, procedure and gateway registrations on Live; import stays blocked until verified remapping is supported.</div><div className="d-flex flex-wrap gap-2 my-2"><select aria-label="Filter dependency type" className="form-select form-select-sm" style={{maxWidth:180}} value={dependencyFilter} onChange={e=>setDependencyFilter(e.target.value)}><option value="all">All dependency types</option>{[...new Set(preflight.dependencies.map(d=>d.kind))].map(kind=><option key={kind} value={kind}>{kind}</option>)}</select><input aria-label="Search dependencies" className="form-control form-control-sm" style={{maxWidth:280}} placeholder="Search screen, ID or path" value={dependencySearch} onChange={e=>setDependencySearch(e.target.value)}/></div><div className="table-responsive" style={{maxHeight:260,overflowY:'auto'}}><table className="table table-sm"><thead><tr><th>Screen</th><th>Dependency</th><th>Source ID</th><th>Metadata path</th><th>Status</th></tr></thead><tbody>{preflight.dependencies.filter(d=>(dependencyFilter==='all'||d.kind===dependencyFilter)&&[d.screenName,d.kind,d.sourceId,d.path].some(v=>String(v||'').toLowerCase().includes(dependencySearch.toLowerCase()))).map((d,i)=><tr key={`${d.path}-${i}`}><td>{d.screenName}</td><td>{d.kind}</td><td>{d.sourceId}</td><td><code>{d.path}</code></td><td className="text-warning">Unresolved — blocked</td></tr>)}</tbody></table></div></div>}
          {!!uniqueDependencies.length && <section className="border rounded p-2 mt-3" aria-label="Target mapping worksheet">
            <div className="border rounded p-2 mb-2">
              <strong className="small">Read-only target server catalog lookup</strong>
              <p className="small text-muted mb-2">Select an existing target project to inspect its registered SQL datasources and approved stored procedures. This is an operator reference, not a mapping approval.</p>
              <div className="d-flex gap-2 flex-wrap">
                <select className="form-select form-select-sm" style={{maxWidth:300}} value={catalogProjectId} onChange={e=>{setCatalogProjectId(e.target.value);setTargetCatalog(null);setVerification(null);}} aria-label="Target catalog project"><option value="">Select target project</option>{projects.map(p=><option key={p.projectId} value={p.projectId}>{p.projectName}</option>)}</select>
                <button type="button" className="btn btn-sm btn-outline-primary" disabled={!catalogProjectId||catalogBusy} onClick={loadTargetCatalog}>{catalogBusy?'Loading catalog…':'Load target catalog'}</button>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={loadProjects}>Refresh project list</button>
              </div>
              <div className="mt-2 d-flex align-items-center gap-2 flex-wrap"><button type="button" className="btn btn-sm btn-outline-primary" disabled={!incoming||!catalogProjectId||portableBusy} onClick={comparePortable}>{portableBusy?'Comparing identities…':'Compare portable identities'}</button><span className="small text-muted">Compares exported datasource and schema.procedure names; does not modify target data.</span></div>
              {portableComparison && <div className="mt-2" aria-live="polite"><strong className="small">Portable identity comparison</strong><div className="table-responsive" style={{maxHeight:240,overflowY:'auto'}}><table className="table table-sm small"><thead><tr><th>Type</th><th>Source ID</th><th>Source identity</th><th>Target candidate</th><th>Result</th></tr></thead><tbody>{portableComparison.results.map((r,i)=><tr key={i}><td>{r.kind}</td><td>{r.sourceId}</td><td>{r.sourceIdentity ? [r.sourceIdentity.datasourceName,r.sourceIdentity.schema,r.sourceIdentity.name].filter(Boolean).join('.') : 'Missing from export'}</td><td>{r.candidates.map(c=>c.targetId).join(', ')||'—'}</td><td className={r.status==='NAME_MATCH_ONLY'?'text-warning':'text-danger'}>{r.status}</td></tr>)}</tbody></table></div><div className="alert alert-warning small py-2">{portableComparison.warning}</div></div>}
              {targetCatalog && <div className="small mt-2"><span className="badge bg-secondary">{targetCatalog.datasources.length} datasources</span> <span className="badge bg-secondary">{targetCatalog.storedProcedures.length} procedures</span><div className="text-warning mt-1">{targetCatalog.warning}</div></div>}
            </div>
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div><strong>Visual target mapping worksheet</strong><div className="small text-muted">Enter candidate Live IDs for review. These entries are NOT verified against SQL Server and are never sent to the import API.</div></div>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={exportMappingWorksheet}>Export mapping worksheet CSV</button>
            </div>
            <div className="d-flex gap-2 align-items-center flex-wrap my-2"><span className="badge bg-secondary">{candidateCount} / {uniqueDependencies.length} candidate IDs entered</span><span className="badge bg-warning text-dark">0 verified — import remains blocked</span><label className="small mb-0"><input type="checkbox" className="me-1" checked={mappingOnly} onChange={e=>setMappingOnly(e.target.checked)}/>Show only missing candidates</label></div>
            <div className="table-responsive" style={{maxHeight:300,overflowY:'auto'}}><table className="table table-sm align-middle"><thead><tr><th>Dependency</th><th>Development ID</th><th>Live candidate ID</th><th>References</th><th>Notes</th><th>Verification</th></tr></thead><tbody>
              {uniqueDependencies.filter(d=>!mappingOnly || !targetCandidates[dependencyKey(d)]).map(d=>{const key=dependencyKey(d);return <tr key={key}><td>{d.kind}</td><td>{d.sourceId}</td><td><div className="d-flex gap-1 flex-wrap"><input className="form-control form-control-sm" style={{maxWidth:105}} inputMode="numeric" aria-label={`Candidate target ID for ${d.kind} ${d.sourceId}`} placeholder="Target ID" value={targetCandidates[key]||''} onChange={e=>updateCandidate(d,e.target.value)}/>{catalogOptions(d.kind).length>0 && <select className="form-select form-select-sm" style={{maxWidth:220}} aria-label={`Catalog suggestion for ${d.kind} ${d.sourceId}`} value="" onChange={e=>updateCandidate(d,e.target.value)}><option value="">Choose catalog candidate…</option>{catalogOptions(d.kind).map(c=><option key={c.id} value={c.id}>{c.name} (ID {c.id})</option>)}</select>}</div></td><td>{d.references}</td><td><input className="form-control form-control-sm" style={{minWidth:150}} aria-label={`Notes for ${d.kind} ${d.sourceId}`} placeholder="Name / owner" value={mappingNotes[key]||''} onChange={e=>{setVerification(null);setMappingNotes(old=>({...old,[key]:e.target.value}));}}/></td><td className="text-warning small">Unverified</td></tr>})}
            </tbody></table></div>
            <div className="d-flex align-items-center flex-wrap gap-2 mt-2 mb-2"><button type="button" className="btn btn-sm btn-outline-primary" disabled={!targetCatalog||!candidateCount||verifyBusy} onClick={verifyCandidates}>{verifyBusy?'Verifying…':'Verify candidates against target catalog'}</button><span className="small text-muted">Operator notes may contain the expected datasource or schema.procedure name for label comparison.</span></div>
            {verification && <div className="table-responsive" aria-live="polite"><table className="table table-sm"><thead><tr><th>Type</th><th>Source → Target</th><th>Target catalog name</th><th>Catalog check</th></tr></thead><tbody>{verification.results.map((r,i)=><tr key={i}><td>{r.kind}</td><td>{r.sourceId} → {r.targetId}</td><td>{r.targetName||'—'}</td><td><span className={r.status==='NAME_MATCH'?'text-success':r.status==='CATALOG_FOUND'?'text-warning':'text-danger'}>{r.status}</span><div className="small text-muted">{r.reason}</div></td></tr>)}</tbody></table><div className="alert alert-warning small py-2">{verification.warning}</div></div>}
            <p className="small text-muted mb-0">Target catalog lookup is read-only. Choosing a candidate does not verify identity, unlock import, or modify SQL. Navigation and gateway catalog lookup are not yet supported.</p>
          </section>}
          <div className="small mt-2"><strong>Dependency summary: </strong>{Object.entries(preflight.dependencyCounts || {}).map(([kind,count])=>`${kind}: ${count}`).join(' · ') || 'No external references detected'}</div>
          {(preflight.errors||[]).map((e,i)=><div className="text-danger small" key={i}>{e}</div>)}
          {(preflight.warnings||[]).map((w,i)=><div className="text-warning small" key={i}>{w}</div>)}
          <div className="mt-2"><button type="button" className="btn btn-sm btn-primary" disabled={!preflight.canApply||!targetName.trim()||busy||!!importResult} onClick={applyImport}>Import as NEW Draft project</button></div>
        </div>}
        {importResult && <div className="alert alert-success mt-2">Created Draft project {importResult.projectName} (ID {importResult.projectId}).</div>}
      </div>}
      {report && <div className="mt-3"><strong>{report.valid ? 'Package structure valid' : 'Validation failed'}</strong><div>Project: {report.projectName} · Screens: {report.screenCount}</div>{report.errors.map((e,i)=><div className="text-danger" key={i}>{e}</div>)}{report.warnings.map((w,i)=><div className="text-warning" key={i}>{w}</div>)}<p className="small mt-2">{report.reason}</p></div>}
    </div>
  </div>;
}
