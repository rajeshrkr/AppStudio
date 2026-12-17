import { useEffect, useState } from 'react';
// Metadata-only inspection: never capture raw request or response bodies.
const listeners = new Set();
let captureShape = false;
const sensitive = /password|otp|secret|token|auth|cookie|key|email|phone|mobile|address|name|account|pin|user|customer|session/i;
function shapeOf(v, depth=0) {
  if (v === null) return 'null';
  if (depth >= 5) return '[max depth]';
  if (Array.isArray(v)) return { type:'array', count:v.length, sample:v.slice(0,5).map(x=>shapeOf(x,depth+1)) };
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0,30).map(([k,x])=>[k,sensitive.test(k)?'[redacted]':shapeOf(x,depth+1)]));
  return typeof v;
}
let wrapped = false;
function install() {
  if (wrapped || typeof window === 'undefined') return;
  wrapped = true;
  const original = window.fetch.bind(window);
  window.fetch = async (resource, options = {}) => {
    const raw = typeof resource === 'string' ? resource : resource?.url || '';
    let url;
    try { url = new URL(raw, window.location.origin); } catch { return original(resource, options); }
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return original(resource, options);
    const start = performance.now();
    const base = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, time: new Date().toISOString(), method: options.method || resource?.method || 'GET', path: url.pathname };
    try {
      const result = await original(resource, options);
      const event = { ...base, status: result.status, durationMs: Math.round(performance.now()-start) };
      if (captureShape && (result.headers.get('content-type')||'').includes('application/json')) {
        try { const body = await result.clone().text(); event.responseShape = body.length <= 131072 ? shapeOf(JSON.parse(body)) : '[too large]'; }
        catch { event.responseShape = '[unavailable]'; }
      }
      for (const cb of listeners) cb(event);
      return result;
    } catch (error) {
      for (const cb of listeners) cb({ ...base, status: 0, error: error?.name === 'AbortError' ? 'Cancelled' : 'Network error', durationMs: Math.round(performance.now()-start) });
      throw error;
    }
  };
}
export default function DebugConsole({ screenId }) {
  const [events, setEvents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [inspect, setInspect] = useState(false);
  useEffect(() => { install(); const cb = e => setEvents(old => [e, ...old].slice(0, 100)); listeners.add(cb); return () => { listeners.delete(cb); captureShape = false; }; }, []);
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({screenId, events},null,2)], {type:'application/json'}));
    const link = document.createElement('a'); link.href=url; link.download=`screen-${screenId}-debug.json`; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <section className="card mt-3"><div className="card-header d-flex align-items-center justify-content-between py-2"><strong><i className="bi bi-bug me-2"/>API Inspector</strong><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-secondary" onClick={()=>setEvents([])}>Clear</button><button className="btn btn-sm btn-outline-primary" onClick={download} disabled={!events.length}>Export</button></div></div>
    <div className="card-body"><label className="d-flex align-items-center gap-2 small mb-2"><input type="checkbox" checked={inspect} onChange={e=>{setInspect(e.target.checked);captureShape=e.target.checked;}}/>Inspect sanitized JSON response structure (types/counts, not values)</label><p className="small text-muted">Studio requests only. Metadata captured: endpoint path, HTTP status and duration. Headers, tokens, query parameters and response bodies are never recorded.</p><div className="table-responsive" style={{maxHeight:240,overflowY:'auto'}}><table className="table table-sm"><thead><tr><th>Time</th><th>Method</th><th>Endpoint</th><th>Status</th><th>ms</th></tr></thead><tbody>{events.length ? events.map(e=><tr key={e.id} onClick={()=>setSelected(e)} style={{cursor:'pointer'}}><td>{new Date(e.time).toLocaleTimeString()}</td><td>{e.method}</td><td>{e.path}</td><td className={e.status>=400||!e.status?'text-danger':'text-success'}>{e.status || e.error}</td><td>{e.durationMs}</td></tr>) : <tr><td colSpan="5">No requests captured yet.</td></tr>}</tbody></table></div>{selected && <pre className="bg-body-tertiary p-2 small mt-2" style={{maxHeight:240,overflow:'auto'}}>{JSON.stringify(selected,null,2)}</pre>}</div></section>;
}
