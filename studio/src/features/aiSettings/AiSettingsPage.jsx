import { useEffect, useState } from 'react';
import PageHeader from '../../shared/components/layout/PageHeader';
import { http } from '../../shared/api/httpClient';
export default function AiSettingsPage(){
 const [form,setForm]=useState({enabled:false,projectManagerAIEnabled:false,provider:'openai',model:'gpt-5.4',timeoutMs:60000,apiKey:''});
 const [hasKey,setHasKey]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 useEffect(()=>{http.get('/admin/ai-settings').then(v=>{setForm(f=>({...f,...v,apiKey:''}));setHasKey(v.hasKey);}).catch(e=>setError(e.message));},[]);
 const set=(key,value)=>setForm(f=>({...f,[key]:value}));
 async function save(){setBusy(true);setError('');setMessage('');try{const payload={enabled:form.enabled,projectManagerAIEnabled:form.projectManagerAIEnabled,provider:form.provider,model:form.model.trim(),timeoutMs:Number(form.timeoutMs)};if(form.apiKey)payload.apiKey=form.apiKey;const result=await http.put('/admin/ai-settings',payload);setHasKey(result.hasKey);set('apiKey','');setMessage('AI settings saved.');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function test(){setBusy(true);setError('');setMessage('');try{const result=await http.post('/admin/ai-settings/test',{});setMessage(result.message);}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <><PageHeader breadcrumbs={[{label:"AI Configuration"}]} title="AI Configuration" subtitle="Admin-only AI provider configuration. Keys remain encrypted on the server."/><div className="surface-card p-3" style={{maxWidth:720}}>
 <label className="form-check mb-3"><input className="form-check-input" type="checkbox" checked={form.enabled} onChange={e=>set('enabled',e.target.checked)}/><span className="form-check-label">Enable AI Integration (Global)</span></label>
 <label className="form-check mb-3"><input className="form-check-input" type="checkbox" checked={form.projectManagerAIEnabled} disabled={!form.enabled} onChange={e=>set('projectManagerAIEnabled',e.target.checked)}/><span className="form-check-label">Allow Project Manager to use AI Project Builder</span></label><div className="alert alert-secondary py-2">When disabled, Project Managers continue with Visual Designer. AI endpoints also enforce this permission.</div>
 <div className="mb-3"><label className="form-label">Provider</label><select className="form-select" value={form.provider} onChange={e=>set('provider',e.target.value)}><option value="openai">OpenAI</option></select></div>
 <div className="mb-3"><label className="form-label">Model</label><input className="form-control" maxLength={100} value={form.model} onChange={e=>set('model',e.target.value)}/></div>
 <div className="mb-3"><label className="form-label">API key {hasKey?'(saved; enter only to replace)':'(not configured)'}</label><input className="form-control" type="password" autoComplete="new-password" value={form.apiKey} onChange={e=>set('apiKey',e.target.value)}/><div className="form-text">Existing key is never returned to the browser.</div></div>
 <div className="mb-3"><label className="form-label">Timeout (milliseconds)</label><input className="form-control" type="number" min={5000} max={120000} value={form.timeoutMs} onChange={e=>set('timeoutMs',Number(e.target.value))}/></div>
 {error&&<div className="alert alert-danger" role="alert">{error}</div>}{message&&<div className="alert alert-success" role="status">{message}</div>}
 <div className="d-flex gap-2"><button className="btn btn-primary" disabled={busy} onClick={save}>Save Settings</button><button className="btn btn-outline-secondary" disabled={busy||!hasKey} onClick={test}>Test Connection</button></div>
 </div></>;
}
