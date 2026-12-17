import { useEffect, useState } from 'react';
import { projectService } from '../projectService';
export default function ProjectIconLibraryTab({projectId}) {
 const [items,setItems]=useState([]),[name,setName]=useState(''),[source,setSource]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){try{setItems((await projectService.listIcons(projectId)).items||[]);}catch(e){setError(e.message||'Could not load icons');}}
 useEffect(()=>{load();},[projectId]);
 async function add(e){e.preventDefault();setBusy(true);setError('');try{await projectService.addIcon(projectId,{iconName:name,sourceLibrary:'bootstrap',sourceIconName:source});setName('');setSource('');await load();}catch(e){setError(e.message||'Unable to add icon');}finally{setBusy(false);}}
 async function remove(id){setBusy(true);setError('');try{await projectService.removeIcon(projectId,id);await load();}catch(e){setError(e.message||'Unable to remove icon');}finally{setBusy(false);}}
 return <div className="p-3"><h6>Project Icon Library</h6><p className="small text-muted">These aliases belong to this project only. No Admin approval is needed. Currently supports installed Bootstrap icons; custom uploads and other packages are planned.</p>
 {error&&<div className="alert alert-danger py-2">{error}</div>}
 <form className="row g-2 align-items-end mb-3" onSubmit={add}><div className="col-md-4"><label className="form-label">Project icon alias</label><input className="form-control form-control-sm" value={name} onChange={e=>setName(e.target.value)} placeholder="factory-user" required pattern="[a-z][a-z0-9-]*" /></div><div className="col-md-4"><label className="form-label">Bootstrap icon name</label><input className="form-control form-control-sm" value={source} onChange={e=>setSource(e.target.value)} placeholder="person-fill" required pattern="[a-z][a-z0-9-]*" /></div><div className="col-md-4"><button disabled={busy} className="btn btn-primary btn-sm">Add project icon</button></div></form>
 <table className="table table-sm"><thead><tr><th>Preview</th><th>Alias</th><th>Source</th><th></th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td><i className={`bi bi-${x.sourceIconName}`}/></td><td>{x.iconName}</td><td>{x.sourceLibrary}: {x.sourceIconName}</td><td><button disabled={busy} onClick={()=>remove(x.id)} className="btn btn-outline-danger btn-sm">Remove</button></td></tr>)}</tbody></table></div>;
}
