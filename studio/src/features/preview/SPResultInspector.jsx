import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import './sp-result-inspector.css';

const SECRET = /password|secret|token|authorization|apikey|connectionstring|credential|privatekey/i;
function redact(value, key = '', depth = 0) {
  if (SECRET.test(key)) return '[MASKED]';
  if (depth > 12) return '[Nested data]';
  if (Array.isArray(value)) return value.map(v => redact(v, '', depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k, depth + 1)]));
  return value;
}
function JsonView({ value }) { return <pre className="sp-inspector-json">{JSON.stringify(redact(value), null, 2) ?? 'No captured data'}</pre>; }
function KvTable({ data, empty }) {
  if (!data || typeof data !== 'object' || !Object.keys(data).length) return <p className="text-muted small mb-0">{empty}</p>;
  return <div className="sp-inspector-scroll"><table className="table table-sm table-striped mb-0"><thead><tr><th>Parameter</th><th>Captured value</th></tr></thead><tbody>{Object.entries(redact(data)).map(([key, value]) => <tr key={key}><th scope="row">{key}</th><td className="sp-inspector-value">{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')}</td></tr>)}</tbody></table></div>;
}
export default function SPResultInspector({ entry, onClose }) {
  const [tab, setTab] = useState('summary');
  useEffect(() => { setTab('summary'); }, [entry?.id]);
  useEffect(() => {
    if (!entry) return undefined;
    const keydown = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [entry, onClose]);
  const detail = entry?.detail || {};
  const response = detail.response;
  const sets = Array.isArray(response?.resultSets) ? response.resultSets : [];
  const outputs = response?.outputParameters ?? response?.outputParams ?? response?.outputs ?? response?.parameters?.output;
  const message = response?.message ?? response?.messageText ?? response?.msgDesc ?? response?.MsgDesc;
  const code = response?.messageCode ?? response?.msgCode ?? response?.MsgCode ?? response?.errorId ?? response?.ErrorId;
  const duration = response?.durationMs ?? response?.executionTimeMs ?? detail.durationMs;
  const tabs = [{id:'summary',label:'Summary'},{id:'inputs',label:'Inputs'},{id:'outputs',label:'Outputs'},{id:'rows',label:`Result sets (${sets.length})`},{id:'raw',label:'Raw / Error'}];
  const counts = useMemo(() => sets.map(s => s.rowCount ?? s.rows?.length ?? 0), [response]);
  if (!entry) return null;
  return createPortal(<div className="sp-inspector-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="sp-inspector-modal" role="dialog" aria-modal="true" aria-label="Stored procedure result inspector">
      <header className="sp-inspector-head"><div><h2 className="h6 mb-1">SP Result Inspector</h2><div className="small text-muted">{entry.message || 'Captured datasource execution'} · Read-only development trace</div></div><button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose} aria-label="Close inspector"><i className="bi bi-x-lg" /></button></header>
      <nav className="sp-inspector-tabs" aria-label="Inspector sections">{tabs.map(t => <button key={t.id} type="button" className={`sp-inspector-tab ${tab===t.id?'active':''}`} aria-current={tab===t.id?'page':undefined} onClick={()=>setTab(t.id)}>{t.label}</button>)}</nav>
      <main className="sp-inspector-body">
        {tab==='summary' && <div className="sp-inspector-summary"><div><span>Message code</span><strong>{code ?? 'Not captured'}</strong></div><div><span>Message</span><strong>{message ?? 'Not captured'}</strong></div><div><span>Execution time</span><strong>{duration == null ? 'Not captured' : `${duration} ms`}</strong></div><div><span>Result rows</span><strong>{counts.length ? counts.join(' / ') : 'No result sets captured'}</strong></div>{detail.error && <div className="alert alert-danger mb-0">{detail.error}</div>}</div>}
        {tab==='inputs' && <><h3 className="h6">Input parameters</h3><KvTable data={detail.inputs || detail.request?.body || detail.request?.query} empty="No input parameters captured for this trace." /></>}
        {tab==='outputs' && <><h3 className="h6">Output parameters</h3><KvTable data={outputs} empty="No structured output parameters captured. Check Raw / Error for the complete response." /></>}
        {tab==='rows' && (sets.length ? sets.map((set,i) => { const rows=Array.isArray(set.rows)?set.rows:[]; const cols=Array.isArray(set.columns)&&set.columns.length ? set.columns.map(c=>typeof c==='string'?c:c.name).filter(Boolean) : Object.keys(rows[0]||{}); return <section key={i} className="mb-3"><h3 className="h6">Result set {i+1} <span className="text-muted fw-normal">({counts[i]} rows)</span></h3><div className="sp-inspector-scroll"><table className="table table-sm table-striped table-bordered"><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.slice(0,100).map((row,j)=><tr key={j}>{cols.map(c=><td key={c} className="sp-inspector-value">{String(redact(row?.[c],c) ?? '')}</td>)}</tr>)}</tbody></table></div>{rows.length>100&&<p className="small text-muted">Showing first 100 of {rows.length} captured rows.</p>}</section>; }) : <p className="text-muted small">No structured result sets captured.</p>)}
        {tab==='raw' && <><h3 className="h6">Captured response / error</h3><JsonView value={{request:detail.request, response, error:detail.error}} /></>}
      </main><footer className="sp-inspector-foot"><span className="small text-muted">Sensitive parameter names are masked. This inspector does not execute a stored procedure.</span><button type="button" className="btn btn-sm btn-primary" onClick={onClose}>Close</button></footer>
    </section>
  </div>, document.body);
}
