import { useEffect, useState } from 'react';
import { componentService } from './componentService';
import WhyDisabled from '../../shared/components/feedback/WhyDisabled';
export default function ComponentReleasesPanel(){
 const [releases,setReleases]=useState([]),[label,setLabel]=useState(''),[notes,setNotes]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(null),[items,setItems]=useState([]);
 const load=()=>componentService.releases().then(r=>setReleases(r.items||[])).catch(e=>setError(e.message));
 useEffect(()=>{load();},[]);
 const publish=async()=>{if(!window.confirm(`Publish immutable library ${label}? All currently published components will be snapshotted.`))return;setBusy(true);setError('');try{await componentService.publishRelease({versionLabel:label.trim(),releaseNotes:notes});setLabel('');setNotes('');load();}catch(e){setError(e.message);}finally{setBusy(false);}};
 const inspect=async r=>{setSelected(r);try{const result=await componentService.releaseItems(r.ReleaseID);setItems(result.items||[]);}catch(e){setError(e.message);}};
 return <div className="card mb-3"><div className="card-header fw-semibold d-flex justify-content-between"><span>Component Library Versions</span><span className="text-muted small">Immutable published releases</span></div><div className="card-body">
 {error&&<div className="alert alert-danger py-2">{error}</div>}
 <div className="row g-2 align-items-end mb-3"><div className="col-md-3"><label className="form-label small">New version</label><input className="form-control form-control-sm" placeholder="e.g. 1.0.0" value={label} maxLength={40} onChange={e=>setLabel(e.target.value)}/></div><div className="col-md-6"><label className="form-label small">Release notes</label><input className="form-control form-control-sm" value={notes} maxLength={1000} onChange={e=>setNotes(e.target.value)}/></div><div className="col-md-3"><WhyDisabled block reason={!label.trim()?'Enter the new version number first (e.g. 1.0.0)':null}><button className="btn btn-primary btn-sm w-100" disabled={!label.trim()||busy} onClick={publish}>Publish Library Version</button></WhyDisabled></div></div>
 <div className="row g-2">{releases.map(r=><div className="col-md-4" key={r.ReleaseID}><button type="button" className={`card w-100 text-start p-3 ${selected?.ReleaseID===r.ReleaseID?'border-primary':''}`} onClick={()=>inspect(r)}><div className="d-flex justify-content-between"><strong>v{r.VersionLabel}</strong><span className="badge bg-light text-dark">{r.ComponentCount} components</span></div><div className="text-muted small mt-1">{r.ReleaseNotes||'Published snapshot'}</div><div className="text-muted small">{new Date(r.PublishedAt).toLocaleDateString()}</div></button></div>)}</div>
 {!releases.length&&<div className="text-muted small">No library releases yet. Publish approved components first, then create a release.</div>}
 {selected&&<div className="mt-3"><strong className="small">v{selected.VersionLabel} — included components</strong><div className="d-flex flex-wrap gap-2 mt-2">{items.map(c=><span className="badge bg-light text-dark border" key={c.ComponentID}>{c.DisplayName} · component v{c.VersionNumber}</span>)}</div></div>}
 </div></div>;
}
