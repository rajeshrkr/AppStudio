import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../shared/components/layout/PageHeader';
import { planForProject, resolveProjectCapabilities, serializeReview } from './projectCapabilityPlanner';
import { componentService } from '../components/componentService';
import { projectService } from '../projects/projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { http } from '../../shared/api/httpClient';
import WhyDisabled from '../../shared/components/feedback/WhyDisabled';
import { screenService } from '../screens/screenService';
import { starterDesign } from '../screenDesigner/designService';

export default function AiAppDesignerPage() {
  const projects = useApiQuery((signal) => projectService.list({ page: 1, pageSize: 100 }, signal), []);
  const [projectId, setProjectId] = useState('');
  const [prompt, setPrompt] = useState('Design a mobile production dashboard screen with KPI cards, shift summary, and quality alerts. Use mock data only.');
  const [mockOnly, setMockOnly] = useState(true);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [globalAccepted, setGlobalAccepted] = useState(false);
  const [exportingSql, setExportingSql] = useState(false);
  const [previewScreen, setPreviewScreen] = useState(0);
  const [previewRows, setPreviewRows] = useState({});
  const [previewRole, setPreviewRole] = useState('');
  const [useAI, setUseAI] = useState(true);
  const [projectMode, setProjectMode] = useState(false);
  const [aiAccess,setAiAccess] = useState({enabled:false,projectManagerAIEnabled:false});
  useEffect(()=>{http.get('/ai-access').then(setAiAccess).catch(()=>setAiAccess({enabled:false,projectManagerAIEnabled:false}));},[]);
  const aiAllowed=aiAccess.enabled && aiAccess.projectManagerAIEnabled;
  const projectRows = Array.isArray(projects.data) ? projects.data : (projects.data?.items || projects.data?.rows || []);
  const generate = async () => {
    if (!projectId) { setError('Select a project before generating a design.'); return; }
    setBusy(true);
    setPlan(null);
    setGlobalAccepted(false);
    setImportResult(null);
    setError('');
    try {
      const release = await componentService.projectRelease(projectId);
      const assignment = release?.assignment;
      if (!assignment?.ReleaseID) throw new Error('Project has no assigned published Component Library release.');
      const items = await componentService.releaseItems(assignment.ReleaseID);
      const capabilities = resolveProjectCapabilities(assignment, items?.items);
      if (useAI && aiAllowed) {
        const generated = await http.post(projectMode ? `/ai-project-builder/projects/${projectId}/blueprint` : `/ai-designer/projects/${projectId}/generate`, { prompt, mockOnly: true });
        const allowedTypes = new Set(capabilities.allowed.keys());
        const limitations = [...(generated.limitations || [])];
        const screens = (generated.screens || []).map(screen => ({...screen, components: (screen.components || []).filter(c => {
          if (allowedTypes.has(c.type) && capabilities.allowed.get(c.type).masterComponentId === c.masterComponentId) return true;
          limitations.push(`${screen.name}: component rejected by local release validation.`); return false;
        }).map(c => {
          const approved = capabilities.allowed.get(c.type);
          return {...c, label: approved.label, masterComponentId: approved.masterComponentId};
        }), events: []}));
        setPreviewRows(Object.fromEntries(screens.flatMap((sc,idx) => (sc.mockData||[]).map((d,j)=>[`${idx}:${j}`, (d.rows||[]).map(r=>({...r}))]))));
        setPreviewScreen(0); setPreviewRole('');
        setPlan({...generated, screens, limitations, status:'review-only', executable:false});
      } else setPlan(planForProject(prompt, { mockOnly }, capabilities));
    } catch (e) { setError(e.message || 'Unable to verify project capabilities.'); }
    finally { setBusy(false); }
  };
  const importDraftScreens = async () => {
    if (!plan || !projectMode || !aiAllowed || plan.format !== 'RNLCS_AI_PROJECT_BLUEPRINT') return;
    if (!window.confirm(`Create ${plan.screens.length} NEW Draft screens in the selected Studio project? Existing screens will not be changed.`)) return;
    setImporting(true); setError('');
    const created = [];
    try {
      // Never overwrite existing screens. Each generated screen is a Draft and
      // mock-only: no dataSources, API bindings, SQL actions, or workflows.
      for (const item of plan.screens) {
        const screen = await screenService.create(projectId, {
          screenName: item.name, description: `AI mock draft (${item.role}). Review before use.`,
          screenType: 'Screen', status: 'Draft', isAppStartScreen: false, landingConfig: null,
        });
        created.push({ screenId: screen.screenId, name: item.name, saved: false });
        const design = starterDesign(screen);
        design.schemaVersion = '1.2';
        design.components = item.components.map((c, i) => ({
          id: `cmp_ai_${String(screen.screenId)}_${String(i + 1).padStart(3, '0')}`,
          type: c.type, name: `ai_${i + 1}`, masterComponentId: c.masterComponentId,
          props: c.props || {},
        }));
        // Mock rows are retained in component props only when supported by the
        // generated component; also export the original blueprint for reference.
        await http.put(`/screens/${screen.screenId}/design`, {
          design, expectedVersionNo: 0, comment: 'AI mock-only draft; no live data or workflows',
        });
        created[created.length - 1].saved = true;
      }
      setImportResult({ created, complete: true });
    } catch (e) {
      setImportResult({ created, complete: false });
      setError(`Import stopped: ${e.message}. Already-created Draft screens are listed below; no existing screens were overwritten.`);
    } finally { setImporting(false); }
  };
  const downloadFile = (content, filename, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportMockSql = async () => {
    if (!globalAccepted || !plan || !projectMode || !aiAllowed) return;
    setExportingSql(true); setError('');
    try {
      const result = await http.post(`/ai-project-builder/projects/${projectId}/export-mock-sql`, { accepted: true, blueprint: plan });
      downloadFile(result.sql, `MobileCode_Mock_${projectId}.sql`, 'text/plain');
      downloadFile(JSON.stringify(result.manifest, null, 2), `MobileCode_Mock_${projectId}_manifest.json`, 'application/json');
    } catch (e) { setError(e.message || 'Mock SQL export failed.'); }
    finally { setExportingSql(false); }
  };
  const exportReview = () => {
    const blob = new Blob([serializeReview(plan)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `rnlcs-design-review-${projectId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  return <>
    <PageHeader breadcrumbs={[{ label: "AI Screen Generator" }]} title="AI Studio Designer" subtitle="Generate a screen or review a complete mock-data application blueprint." />
    <div className="surface-card p-3 mb-3">
      <div className="alert alert-info py-2">Review-only AI generation uses the Admin-configured provider and approved component release. Complete app blueprints include mock data and proposed navigation, but do not create project records or execute actions.</div>
      <label className="form-check mb-3"><input className="form-check-input" type="checkbox" checked={projectMode} onChange={e=>setProjectMode(e.target.checked)} /><span className="form-check-label">Generate complete multi-screen app blueprint (Project Manager)</span></label>
      <div className="mb-3"><label className="form-label" htmlFor="ai-project">Target project</label>
        <select id="ai-project" className="form-select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Select a project (for review)</option>
          {projectRows.map((p) => <option key={p.projectId} value={p.projectId}>{p.projectName}</option>)}
        </select></div>
      <div className="mb-3"><label className="form-label" htmlFor="ai-prompt">Describe {projectMode ? "the complete app" : "one screen"}</label>
        <textarea id="ai-prompt" className="form-control" rows={5} maxLength={6000} value={prompt} onChange={(e) => setPrompt(e.target.value)} /></div>
      <label className="form-check mb-3"><input className="form-check-input" type="checkbox" checked={mockOnly} onChange={(e) => setMockOnly(e.target.checked)} disabled={projectMode} /><span className="form-check-label">Mock data only</span></label>
      <label className="form-check mb-3"><input className="form-check-input" type="checkbox" checked={useAI && aiAllowed} disabled={!aiAllowed} onChange={e => setUseAI(e.target.checked)} /><span className="form-check-label">Generate with configured AI provider (uncheck for offline planner)</span></label>
      {!aiAllowed && <div className="alert alert-secondary">AI is disabled by Admin. Offline visual planning remains available.</div>}
      <WhyDisabled reason={!projectId ? 'Select a target project first' : !prompt.trim() ? 'Describe one screen first' : null}><button type="button" className="btn btn-primary" disabled={busy || !projectId || !prompt.trim()} onClick={generate}>{busy ? "Checking project library…" : (projectMode ? "Generate app blueprint" : "Generate screen draft")}</button></WhyDisabled>
      {error && <div role="alert" className="alert alert-danger mt-3">{error}</div>}
    </div>
    {plan && <div className="surface-card p-3">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3"><h5 className="m-0">Generated screen review</h5><span className="badge bg-secondary">Project Library v{plan.libraryVersion} · Review only</span></div>
      {plan.limitations.map((x, i) => <div key={i} className="alert alert-warning py-2">{x}</div>)}
      <div className="row g-3">{plan.screens.map((screen) => <div className="col-md-6 col-xl-4" key={screen.name}><div className="border rounded p-3 h-100">
        <h6>{screen.name}</h6><div className="small text-muted mb-2">Approved components: {screen.components.length} · Mock records: {screen.mockData.length}</div>
        {screen.components.map((c, i) => <div key={i} className="border rounded px-2 py-1 mb-1 small"><strong>{c.label}</strong> <span className="text-muted">({c.type}, Master #{c.masterComponentId})</span></div>)}
        <div className="small mt-2">Events: none generated; configure only supported events in Actions Designer.</div>
      </div></div>)}</div>
      {projectMode && plan.format === 'RNLCS_AI_PROJECT_BLUEPRINT' && <div className="border rounded p-3 mt-3">
        <h6>UAT Mock Preview (isolated browser session)</h6>
        <p className="small text-muted">Simulated screen navigation and mock record editing. No database, SQL procedure, API action or external integration is executed. Reset restores generated sample records.</p>
        <div className="d-flex gap-2 flex-wrap mb-2">
          <select className="form-select form-select-sm" style={{maxWidth:240}} value={previewRole} onChange={e=>setPreviewRole(e.target.value)}><option value="">All proposed roles (review)</option>{(plan.roles||[]).map(r=><option key={r} value={r}>{r}</option>)}</select>
          <button className="btn btn-outline-secondary btn-sm" onClick={()=>{setPreviewRows(Object.fromEntries(plan.screens.flatMap((sc,idx)=>(sc.mockData||[]).map((d,j)=>[`${idx}:${j}`,(d.rows||[]).map(r=>({...r}))]))));setPreviewScreen(0);}}>Reset Preview</button>
        </div>
        <div className="d-flex flex-wrap gap-2 mb-3">{plan.screens.map((sc,i)=><button key={i} className={`btn btn-sm ${previewScreen===i?'btn-primary':'btn-outline-primary'}`} disabled={!!previewRole && sc.role!==previewRole} onClick={()=>setPreviewScreen(i)}>{sc.name}</button>)}</div>
        {plan.screens[previewScreen] && (!previewRole || plan.screens[previewScreen].role===previewRole) && <>
          <strong>{plan.screens[previewScreen].name}</strong><span className="text-muted small ms-2">Role: {plan.screens[previewScreen].role}</span>
          {(plan.screens[previewScreen].mockData||[]).map((dataset,j)=>{const key=`${previewScreen}:${j}`;const rows=previewRows[key]||[];return <div className="mt-3" key={key}><div className="d-flex align-items-center justify-content-between"><strong className="small">{dataset.key}</strong><button className="btn btn-sm btn-outline-primary" onClick={()=>setPreviewRows(prev=>({...prev,[key]:[...(prev[key]||[]),Object.fromEntries(Object.keys(dataset.rows?.[0]||{}).map(c=>[c,'']))]}))}>Add mock row</button></div><div className="table-responsive"><table className="table table-sm table-bordered"><thead><tr>{Object.keys(dataset.rows?.[0]||{}).map(c=><th key={c}>{c}</th>)}<th>Action</th></tr></thead><tbody>{rows.map((r,ri)=><tr key={ri}>{Object.keys(dataset.rows?.[0]||{}).map(c=><td key={c}><input aria-label={c} className="form-control form-control-sm" value={String(r[c]??'')} onChange={e=>setPreviewRows(prev=>({...prev,[key]:prev[key].map((item,k)=>k===ri?{...item,[c]:e.target.value}:item)}))}/></td>)}<td><button className="btn btn-sm btn-outline-danger" onClick={()=>setPreviewRows(prev=>({...prev,[key]:prev[key].filter((_,k)=>k!==ri)}))}>Remove</button></td></tr>)}</tbody></table></div></div>})}
          <div className="d-flex gap-2 flex-wrap">{(plan.screens[previewScreen].navigation||[]).map((nav,i)=><button key={i} className="btn btn-sm btn-outline-secondary" onClick={()=>{const next=plan.screens.findIndex(sc=>sc.name===nav.targetScreen);if(next>=0&&(!previewRole||plan.screens[next].role===previewRole))setPreviewScreen(next);}}>{nav.label} → {nav.targetScreen}</button>)}</div>
        </>}
      </div>}
      <div className="mt-3 small text-muted">AI project import creates Draft screens only. Generated mock datasets remain in exported blueprint JSON; database-backed mock preview and navigation simulation are not yet implemented. No live actions are generated.</div>
      <button type="button" className="btn btn-outline-secondary mt-2 me-2" onClick={exportReview}>Export review JSON (includes mock data)</button>
      {projectMode && aiAllowed && plan.format === 'RNLCS_AI_PROJECT_BLUEPRINT' && <div className="mt-3 border rounded p-2">
        <label className="form-check"><input className="form-check-input" type="checkbox" checked={globalAccepted} onChange={e => setGlobalAccepted(e.target.checked)} /><span className="form-check-label">I reviewed and globally accept the proposed screens, rules and mock datasets for this UAT blueprint.</span></label>
        <button type="button" className="btn btn-outline-primary mt-2" disabled={!globalAccepted || exportingSql} onClick={exportMockSql}>{exportingSql ? 'Preparing SQL…' : 'Download MockDB SQL + Manifest'}</button>
        <div className="small text-muted mt-2">Export includes mock tables, sample rows, parameterized CRUD and list procedures. Review and execute manually in isolated MockDB; no production access or executable business workflows.</div>
      </div>}
      {projectMode && aiAllowed && plan.format === 'RNLCS_AI_PROJECT_BLUEPRINT' && <button type="button" className="btn btn-primary mt-2 me-2" disabled={importing} onClick={importDraftScreens}>{importing ? 'Creating Draft screens…' : 'Create Draft screens in Studio'}</button>}
      {importResult && <div className="alert alert-info mt-3"><strong>{importResult.complete ? 'Draft import completed' : 'Partial draft import'}</strong><ul className="mb-0">{importResult.created.map(x => <li key={x.screenId}>#{x.screenId} {x.name}: {x.saved ? 'Design saved' : 'Screen created, design not saved'}</li>)}</ul></div>}
      {projectId && <Link className="btn btn-outline-primary mt-2" to={`/projects/${projectId}/screens`}>Open project screens</Link>}
    </div>}
  </>;
}
