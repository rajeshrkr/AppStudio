import { useMemo, useState } from 'react';
import { allNodes } from './model/treeOps';
import { addedEventPhrase, eventsForNode } from './model/catalogModel';
import { SCREEN_EVENT_PHRASE, EVENT_PHRASE } from './actions/stepMeta';

const SCREEN_EVENTS = ['onLoad', 'onFocus', 'onRefresh', 'onLeave'];

/** Read-only inventory of real saved/unsaved event bindings; never changes execution metadata. */
export default function ScreenLifecycleExplorer({ design, issues = [], onOpenWorkflow, previewHref }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [assignedOnly, setAssignedOnly] = useState(false);
  const rows = useMemo(() => {
    const workflows = new Map((design?.workflows || []).map((w) => [w.id, w]));
    const items = [];
    const add = (kind, owner, event, workflowId, componentId = null, phrase = null) => {
      const wf = workflows.get(workflowId);
      items.push({ key: `${kind}:${componentId || 'screen'}:${event}`, kind, owner, event, workflowId,
        workflow: wf, componentId, missing: Boolean(workflowId && !wf),
        label: kind === 'screen' ? (SCREEN_EVENT_PHRASE[event] || event) : (EVENT_PHRASE[event] || phrase || event) });
    };
    const screenBindings = design?.screen?.events || {};
    [...new Set([...SCREEN_EVENTS, ...Object.keys(screenBindings)])].forEach((event) => add('screen', 'Screen', event, screenBindings[event]));
    allNodes(design || {}).forEach(({ node }) => {
      const supported = eventsForNode(node); // with the events added in the component library
      const configured = node.events || {};
      [...new Set([...supported, ...Object.keys(configured)])].forEach((event) => add('component', node.props?.name || node.name || node.id || node.type, event, configured[event], node.id, addedEventPhrase(node, event)));
    });
    return items;
  }, [design]);
  const filtered = rows.filter((r) => (scope === 'all' || r.kind === scope) && (!assignedOnly || r.workflowId) &&
    `${r.owner} ${r.event} ${r.label} ${r.workflow?.name || ''}`.toLowerCase().includes(query.toLowerCase()));
  const assigned = rows.filter((r) => r.workflowId).length;
  return <section className="surface-card p-3 lifecycle-explorer" aria-label="Lifecycle and events explorer">
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h2 className="h6 mb-1">Lifecycle &amp; Events</h2><div className="text-muted small">Read-only overview of actual screen and component event bindings. Configure events in Actions Designer.</div></div>
      <div className="small text-muted">{assigned} assigned · {rows.length} available · {issues.length} validation issues</div>
    </div>
    <div className="d-flex flex-wrap gap-2 mb-3">
      <input className="form-control form-control-sm lifecycle-search" aria-label="Search screen events" placeholder="Search event, component or workflow" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select className="form-select form-select-sm lifecycle-filter" aria-label="Event category" value={scope} onChange={(e) => setScope(e.target.value)}><option value="all">All events</option><option value="screen">Screen lifecycle</option><option value="component">Component events</option></select>
      <label className="form-check-label small d-flex align-items-center gap-2"><input className="form-check-input mt-0" type="checkbox" checked={assignedOnly} onChange={(e) => setAssignedOnly(e.target.checked)} />Assigned only</label>
    </div>
    <div className="table-responsive lifecycle-table"><table className="table table-sm table-hover align-middle mb-0"><thead className="table-light"><tr><th>Source</th><th>Event</th><th>Assigned workflow</th><th>Steps</th><th>Status</th><th className="text-end">Inspect</th></tr></thead><tbody>
      {filtered.map((r) => <tr key={r.key}><td><span className="small fw-semibold">{r.owner}</span><div className="text-muted lifecycle-meta">{r.kind === 'screen' ? 'Lifecycle' : r.componentId}</div></td><td><span className="small">{r.event}</span><div className="text-muted lifecycle-meta">{r.label}</div></td><td className="small">{r.workflow?.name || r.workflowId || '—'}</td><td className="small">{r.workflow?.nodes?.length ?? '—'}</td><td><span className={`badge ${r.missing ? 'bg-danger' : r.workflow ? 'bg-success' : 'bg-secondary'}`}>{r.missing ? 'Missing workflow' : r.workflow ? 'Assigned' : 'Unassigned'}</span></td><td className="text-end"><div className="d-inline-flex gap-1"><button type="button" className="btn btn-sm btn-outline-primary" disabled={!r.workflow} onClick={() => onOpenWorkflow(r.workflowId)} title={r.workflow ? 'Open workflow flowchart' : 'No workflow assigned'}>View flow</button>{r.workflow && previewHref && <a className="btn btn-sm btn-outline-secondary" href={`${previewHref}&debug=1&workflow=${encodeURIComponent(r.workflowId)}`} title="Open Developer Preview with this workflow selected for trace inspection">Debug trace</a>}</div></td></tr>)}
      {!filtered.length && <tr><td colSpan={6} className="text-center text-muted py-4">No matching events.</td></tr>}
    </tbody></table></div>
    <div className="text-muted small mt-2">Only events supported by the current component catalog or already present in design metadata are shown. Debug trace opens the saved screen in Developer Preview and filters the live trace to the selected workflow. Run the event in Preview to capture actual values; unsaved edits are not executed. This view does not introduce new lifecycle triggers.</div>
  </section>;
}
