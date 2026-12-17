import { useMemo, useState } from 'react';
import { inspectWorkflow } from './workflowDiagnostics';

const FILTERS = [{ key: 'all', name: 'All issues' }, { key: 'errors', name: 'Validation' }, { key: 'disconnected', name: 'Disconnected' }, { key: 'broken', name: 'Broken links' }, { key: 'missingStart', name: 'Start' }];
export default function WorkflowDebugInspector({ workflow, issuesByStep, onNavigate, onClose }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const report = useMemo(() => inspectWorkflow(workflow, issuesByStep), [workflow, issuesByStep]);
  const visible = report.rows.filter((r) => (filter === 'all' || r.kind === filter) && `${r.title} ${r.detail} ${r.id}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="workflow-debug-inspector" aria-label="Workflow debug inspector">
    <header className="workflow-debug-head"><strong><i className="bi bi-bug me-1" /> Workflow inspector</strong><span className="small text-muted">Static analysis · {report.total} steps</span><button type="button" className="btn btn-sm btn-light-cancel ms-auto" onClick={onClose} aria-label="Close inspector"><i className="bi bi-x-lg" /></button></header>
    <div className="workflow-debug-controls"><select className="form-select form-select-sm" aria-label="Filter workflow issues" value={filter} onChange={(e) => setFilter(e.target.value)}>{FILTERS.map((f) => <option key={f.key} value={f.key}>{f.name}{f.key === 'all' ? ` (${report.rows.length})` : ` (${report.counts[f.key]})`}</option>)}</select><input className="form-control form-control-sm" aria-label="Search workflow issues" placeholder="Search ID or issue..." value={query} onChange={(e) => setQuery(e.target.value)} /></div>
    <div className="workflow-debug-results" role="list">{visible.map((r, i) => <button key={`${r.id}-${r.kind}-${i}`} type="button" role="listitem" className="workflow-debug-row" onClick={() => onNavigate(r.id === 'start' ? null : r.id)} title="Select step in workflow"><i className={`bi ${r.severity === 'danger' ? 'bi-exclamation-circle text-danger' : 'bi-exclamation-triangle text-warning'}`} /><span><strong>{r.title}</strong><small>{r.detail}</small><code>{r.id}</code></span><i className="bi bi-crosshair ms-auto" /></button>)}{!visible.length && <p className="small text-muted m-3">{report.rows.length ? 'No issues match this filter.' : 'No static graph issues found. This does not guarantee successful execution.'}</p>}</div>
    <footer className="workflow-debug-footer">Checks current workflow connectivity and supplied validation messages. Does not execute steps, SQL or APIs.</footer>
  </section>;
}
