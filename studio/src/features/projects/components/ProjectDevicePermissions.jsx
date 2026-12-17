import { useEffect,useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import ProjectLocationTracking from './ProjectLocationTracking';
import { withLocationPermissions } from '../locationSettings';
const items = [
 ['camera','Camera','QR/barcode scanning and capture'],
 ['location','Location','Location while the app is in use'],
 ['backgroundLocation','Background Location','Location when the app is not visible (restricted)'],
 ['contacts','Contacts','Select contacts from the address book'],
 ['notifications','Push Notifications','Request notification permission'],
 ['gallery','Photo Library','Choose photos or attachments'],
 ['microphone','Microphone','Record audio'],
 ['biometrics','Biometrics','Use biometric authentication'],
 ['phoneDialer','Phone Dialer','Open the system dialer; does not directly place calls'],
];
const empty={permissions:Object.fromEntries(items.map(([k])=>[k,false])),orientation:'portrait',reasons:{}};
export default function ProjectDevicePermissions({projectId}){
 const [form,setForm]=useState(empty),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 useEffect(()=>{let active=true;setError('');http.get(`/projects/${projectId}/device-permissions`).then(r=>{if(active)setForm(r.settings||empty);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[projectId]);
 const toggle=(key,checked)=>setForm(v=>({...v,permissions:{...v.permissions,[key]:checked,...(key==='location'&&!checked?{backgroundLocation:false}:{})}}));
 // Turning Location off also turns the location policy off (it needs the permission).
 const toggleWithPolicy=(key,checked)=>{toggle(key,checked);if(key==='location'&&!checked)setForm(v=>({...v,locationPolicy:undefined}));};
 const save=async()=>{setBusy(true);setError('');setSuccess('');try{const latest=(await http.get(`/projects/${projectId}/device-permissions`))?.settings||{};const body={...withLocationPermissions(form),appTheme:latest.appTheme,appVariables:latest.appVariables};if(!body.appTheme)delete body.appTheme;if(!body.appVariables)delete body.appVariables;const saved=await http.put(`/projects/${projectId}/device-permissions`,body);setForm(saved?.settings||body);setSuccess('Device settings saved. Regenerate the app for changes to take effect.');}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <section className="card card-body mt-3 settings-section">
 <h5><i className="bi bi-shield-check me-2"/>Device Permissions & System Settings</h5>
 <p className="small text-muted">Project Manager configuration for generated Android/iOS apps. These options configure native capabilities, not automatic consent. Permissions are requested on device when needed.</p>
 {error&&<div role="alert" className="alert alert-danger py-2">{error}</div>}{success&&<div role="status" className="alert alert-success py-2">{success}</div>}
 <label className="form-label" htmlFor="app-orientation">App orientation</label>
 <select id="app-orientation" className="form-select mb-3" style={{maxWidth:250}} value={form.orientation} onChange={e=>setForm(v=>({...v,orientation:e.target.value}))}><option value="portrait">Portrait</option><option value="landscape">Landscape</option><option value="default">Both / Device default</option></select>
 {items.map(([key,label,desc])=><div key={key} className="border-bottom py-2">
 <div className="form-check form-switch"><input className="form-check-input" type="checkbox" id={`permission-${key}`} checked={!!form.permissions[key]} onChange={e=>toggleWithPolicy(key,e.target.checked)}/><label className="form-check-label fw-semibold" htmlFor={`permission-${key}`}>{label}</label></div>
 <div className="small text-muted ms-4">{desc}</div>
 {form.permissions[key]&&key!=='phoneDialer'&&<div className="ms-4 mt-2"><label className="form-label small" htmlFor={`reason-${key}`}>Permission explanation</label><input id={`reason-${key}`} className="form-control form-control-sm" maxLength={240} placeholder={`Why does your app need ${label.toLowerCase()}?`} value={form.reasons[key]||''} onChange={e=>setForm(v=>({...v,reasons:{...v.reasons,[key]:e.target.value}}))}/></div>}
 </div>)}
 <ProjectLocationTracking projectId={projectId} value={form.locationPolicy} permissions={form.permissions} onChange={(locationPolicy)=>setForm(v=>({...v,locationPolicy}))}/>
 <div className="d-flex justify-content-end mt-3"><button type="button" className="btn btn-primary" disabled={busy||form.permissions.backgroundLocation&&!form.reasons.backgroundLocation?.trim()&&!(form.locationPolicy?.tracking?.background)} onClick={save}>{busy?'Saving...':'Save Device Settings'}</button></div>
 </section>;
}
