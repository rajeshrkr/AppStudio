import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ComponentReleasesPanel from './ComponentReleasesPanel';
import { componentService } from './componentService';
import { useAuth } from '../../shared/auth/AuthContext';
import PageHeader from '../../shared/components/layout/PageHeader';

// Live previews use the canvas components: loaded on demand, drawn only when the row is on screen.
const ComponentLivePreview = lazy(() => import('./ComponentLivePreview'));
const ADAPTER_TYPES = { TextInput: 'TextBox', Label: 'DisplayField' };

/** Small picture of the component (the same code as the canvas), scaled down to fit the list. */
function ComponentThumb({ type, customization }) {
  const box = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !box.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: '200px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, [seen]);
  return (
    <div ref={box} className="component-thumb" aria-hidden="true">
      {seen ? (
        <Suspense fallback={null}>
          <div className="component-thumb-inner">
            <ComponentLivePreview type={type} customization={customization} width={320} />
          </div>
        </Suspense>
      ) : null}
    </div>
  );
}

/** What was changed in a built-in component (shown in the list). */
function customizationSummary(definition) {
  const c = (definition && definition.customization) || {};
  const parts = [];
  const configured = Object.keys(c.props || {}).length;
  if (configured) parts.push(`${configured} propert${configured === 1 ? 'y' : 'ies'} set`);
  if ((c.addedProps || []).length) parts.push(`${c.addedProps.length} added`);
  if ((c.events || []).length) parts.push(`${c.events.length} event${c.events.length === 1 ? '' : 's'}`);
  if (c.source) parts.push('code edited');
  return parts;
}

/**
 * Master Component Library: the built-in components every project uses. The Admin edits a built-in component
 * (Edit: properties, added properties, events, code), publishes the draft, then publishes a library version that
 * Project Managers choose for their project.
 */
export default function ComponentLibraryPage() {
  const { user } = useAuth();
  const admin = user?.role === 'Admin';
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const shown = term ? items.filter((c) => `${c.DisplayName} ${c.ComponentKey}`.toLowerCase().includes(term)) : items;
  const refresh = async () => {
    try {
      const result = await componentService.list(admin);
      setItems(result.items || []);
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin]);
  const publish = async (c) => {
    if (!window.confirm(`Publish ${c.DisplayName} (${c.ComponentKey})? It is included in the next library version.`)) return;
    setBusy(true);
    setError('');
    try {
      await componentService.publish(c.ComponentID);
      await refresh();
      setMessage(`${c.DisplayName} (${c.ComponentKey}) published. Publish a library version above, then Project Managers choose it for their project.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-fluid py-2">
      <PageHeader
        breadcrumbs={[{ label: 'Component Library' }]}
        title="Master Component Library"
        subtitle={admin ? 'Built-in components of every project. Edit a component to change its properties, add properties or events, or change its code.' : 'Built-in components of every project.'}
      />
      {admin && <ComponentReleasesPanel />}
      {error && (
        <div className="alert alert-danger py-2" role="alert">
          {error}
        </div>
      )}
      {message && <div className="alert alert-success py-2">{message}</div>}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h2 className="section-title mb-0">Components ({items.length})</h2>
        <input
          className="form-control form-control-sm"
          style={{ maxWidth: 260 }}
          placeholder="Search components..."
          aria-label="Search components"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="component-grid">
        {shown.map((c) => {
          const changes = customizationSummary(c.definition);
          return (
            <article key={c.ComponentID} className="component-card surface-card" aria-label={c.DisplayName}>
              {c.SourceType === 'BuiltIn' ? <ComponentThumb type={ADAPTER_TYPES[c.AdapterKey] || c.AdapterKey} customization={c.definition?.customization || null} /> : <div className="component-thumb" />}
              <div className="component-card-body">
                <div className="d-flex justify-content-between align-items-start gap-2">
                  <div className="min-w-0">
                    <div className="fw-semibold text-truncate">{c.DisplayName}</div>
                    <div className="text-muted small text-truncate">
                      {c.ComponentKey} · v{c.VersionNumber || 1}
                    </div>
                  </div>
                  <span className={`badge ${c.PublishStatus === 'Published' ? 'text-bg-success' : 'text-bg-warning'}`}>{c.PublishStatus}</span>
                </div>
                <div className="small mt-1 text-truncate" title={changes.join(' · ')}>
                  {changes.length ? changes.join(' · ') : <span className="text-muted">Standard</span>}
                </div>
                {admin && (
                  <div className="d-flex gap-1 mt-2">
                    {c.SourceType === 'BuiltIn' && (
                      <Link to={`/components/${c.ComponentID}/edit`} className="btn btn-sm btn-outline-primary flex-fill">
                        <i className="bi bi-pencil-square me-1" aria-hidden="true" />
                        Edit
                      </Link>
                    )}
                    {c.PublishStatus === 'Draft' && (
                      <button type="button" disabled={busy} className="btn btn-sm btn-primary flex-fill" onClick={() => publish(c)}>
                        Publish
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!shown.length && <div className="text-muted p-3">{items.length ? 'No component matches the search.' : 'No components available.'}</div>}
    </div>
  );
}
