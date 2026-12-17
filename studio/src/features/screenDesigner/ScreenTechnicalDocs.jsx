import { useMemo, useState } from 'react';

const SENSITIVE = /password|secret|token|authorization|credential|api.?key/i;
function safe(value, key = '', depth = 0) {
  if (SENSITIVE.test(key)) return '[REDACTED]';
  if (depth > 12) return '[DEPTH LIMIT]';
  if (Array.isArray(value)) return value.map((v) => safe(v, '', depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, safe(v, k, depth + 1)]));
  return value;
}
function nodes(items, path = 'components', output = []) {
  (Array.isArray(items) ? items : []).forEach((node, i) => {
    if (!node || typeof node !== 'object') return;
    const at = `${path}[${i}]`;
    output.push({ path: at, id: node.id ?? node.componentId ?? null, masterComponentId: node.masterComponentId ?? node.componentId ?? null, type: node.type, name: node.name, version: node.componentVersion ?? null, properties: safe(node.props ?? node.properties ?? {}), bindings: safe(node.bindings ?? {}) });
    nodes(node.children, `${at}.children`, output);
    Object.entries(node.slots ?? {}).forEach(([slot, children]) => nodes(children, `${at}.slots.${slot}`, output));
  });
  return output;
}
export function describeScreen(design) {
  if (!design || typeof design !== 'object') return null;
  return {
    screen: safe(design.screen ?? {}),
    schemaVersion: design.schemaVersion,
    variables: safe(design.variables ?? []),
    components: nodes(design.components),
    dataSources: safe(design.dataSources ?? []),
    workflows: safe(design.workflows ?? []),
    validations: safe(design.validations ?? []),
  };
}
const pretty = (value) => JSON.stringify(value, null, 2);
function Section({ title, data, search }) {
  const filtered = Array.isArray(data) ? data.filter((item) => pretty(item).toLowerCase().includes(search)) : data;
  return <section className="card mb-3"><div className="card-header fw-semibold">{title}{Array.isArray(filtered) ? ` (${filtered.length})` : ''}</div><div className="card-body p-2">{Array.isArray(filtered) && filtered.length === 0 ? <span className="text-muted small">No matching entries</span> : <pre className="small mb-0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 360, overflowY: 'auto' }}>{pretty(filtered)}</pre>}</div></section>;
}
export default function ScreenTechnicalDocs({ design, screenId, screenName, versionNo, dirty, onOpenActions }) {
  const [search, setSearch] = useState('');
  const doc = useMemo(() => describeScreen(design), [design]);
  if (!doc) return <div className="alert alert-info">No screen configuration available.</div>;
  return <div className="surface-card p-3" aria-label="Live screen technical documentation">
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h5 className="mb-1">Live Technical Documentation</h5><div className="text-muted small">{screenName} · ScreenID {screenId} · Saved version {versionNo || 'none'}</div></div>
      <span className={`badge ${dirty ? 'text-bg-warning' : 'text-bg-success'}`}>{dirty ? 'Draft / Unsaved changes' : 'Current saved design'}</span>
    </div>
    <p className="small text-muted">Automatically derived from the current designer state. API and stored procedure names appear only when configured in screen metadata. No export is required.</p>
    <div className="d-flex gap-2 align-items-center mb-3"><input className="form-control form-control-sm" aria-label="Search technical documentation" placeholder="Search components, actions, API names, properties..." value={search} onChange={(e) => setSearch(e.target.value)} /><button type="button" className="btn btn-sm btn-outline-primary" onClick={onOpenActions}>Open Actions</button></div>
    <Section title="Screen Properties and Events" data={doc.screen} search={search.toLowerCase()} />
    <Section title="Components, Properties and Bindings" data={doc.components} search={search.toLowerCase()} />
    <Section title="Variables" data={doc.variables} search={search.toLowerCase()} />
    <Section title="Data Sources / API and SP References" data={doc.dataSources} search={search.toLowerCase()} />
    <Section title="Workflows / Events / Actions" data={doc.workflows} search={search.toLowerCase()} />
    <Section title="Validation Rules" data={doc.validations} search={search.toLowerCase()} />
  </div>;
}
