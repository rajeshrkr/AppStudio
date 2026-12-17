import { useState } from 'react';
import { http } from '../../shared/api/httpClient';
import { useAuth } from '../../shared/auth/AuthContext';
import { setProjectPlugins, useProjectPlugins } from '../../shared/plugins/useProjectPlugins';

/** One plugin: on/off, permission messages (Project Manager), what it offers and who uses it. */
function PluginCard({ projectId, plugin, manager, onSaved }) {
  const [draft, setDraft] = useState(() => ({ ...plugin.settings }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const changed = plugin.settingFields.some((f) => (draft[f.key] || '') !== (plugin.settings[f.key] || ''));
  const used = plugin.usedBy.length > 0;

  const save = async (enabled) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const r = await http.put(`/projects/${projectId}/plugins/${plugin.key}`, { enabled, settings: draft });
      onSaved(r.items);
      setMessage(enabled === plugin.enabled ? 'Saved.' : enabled ? `${plugin.label} is on. Developers can call it with the "Call plugin" step.` : `${plugin.label} is off.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const id = (k) => `plugin-${plugin.key}-${k}`;
  return (
    <div className={`card plugin-card h-100 ${plugin.enabled ? 'plugin-on' : ''}`}>
      <div className="card-body">
        <div className="d-flex align-items-start gap-2 mb-2">
          <span className="plugin-icon" aria-hidden="true">
            <i className={`bi ${plugin.icon || 'bi-plug'}`} />
          </span>
          <div className="flex-grow-1">
            <div className="d-flex align-items-center gap-2">
              <h2 className="h6 mb-0">{plugin.label}</h2>
              <span className={`badge ${plugin.enabled ? 'text-bg-success' : 'text-bg-secondary'}`}>{plugin.enabled ? 'On' : 'Off'}</span>
            </div>
            <div className="small text-muted">{plugin.description}</div>
          </div>
          {manager && (
            <div className="form-check form-switch m-0" title={used && plugin.enabled ? 'Used by screens: remove those steps to turn it off' : undefined}>
              <input
                id={id('on')}
                className="form-check-input"
                type="checkbox"
                role="switch"
                aria-label={`${plugin.label} on`}
                checked={plugin.enabled}
                disabled={busy || (used && plugin.enabled)}
                onChange={(e) => save(e.target.checked)}
              />
            </div>
          )}
        </div>

        <div className="small mb-2">
          <span className="text-muted">Methods: </span>
          {plugin.methods.map((m) => m.label).join(' · ')}
        </div>
        <div className="small mb-2">
          <span className="text-muted">Packages: </span>
          {Object.entries(plugin.packages).map(([n, v]) => (
            <code key={n} className="me-2">
              {n}@{v}
            </code>
          ))}
        </div>
        <div className="small mb-2">
          <span className="text-muted">Used by: </span>
          {used ? plugin.usedBy.map((u) => `${u.screen} (${plugin.methods.find((m) => m.key === u.method)?.label || u.method})`).join(', ') : 'no screen yet'}
        </div>

        {plugin.settingFields.length > 0 && (
          <fieldset className="plugin-settings" disabled={!manager || busy}>
            <legend className="small text-muted mb-1">Permission messages (shown by the phone when it asks)</legend>
            {plugin.settingFields.map((f) => (
              <div key={f.key} className="mb-2">
                <label className="form-label small mb-0" htmlFor={id(f.key)}>
                  {f.label}
                </label>
                <input
                  id={id(f.key)}
                  className="form-control form-control-sm"
                  value={draft[f.key] ?? ''}
                  placeholder={f.default}
                  maxLength={f.maxLength}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                />
              </div>
            ))}
            {manager && (
              <button type="button" className="btn btn-sm btn-primary" disabled={!changed || busy} onClick={() => save(plugin.enabled)}>
                <i className="bi bi-save me-1" aria-hidden="true" />
                Save messages
              </button>
            )}
          </fieldset>
        )}

        <details className="small mt-2">
          <summary>What a step gets back</summary>
          {plugin.methods.map((m) => (
            <div key={m.key} className="mt-1">
              <strong>{m.label}</strong>: {m.help}
              <ul className="mb-1 ps-3">
                {m.outputs.map((o) => (
                  <li key={o.key}>
                    <code>{o.key}</code> {o.label}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {plugin.docs && (
            <a href={plugin.docs} target="_blank" rel="noreferrer noopener">
              Expo documentation <i className="bi bi-box-arrow-up-right" aria-hidden="true" />
            </a>
          )}
        </details>

        {error && (
          <div className="alert alert-danger py-1 px-2 mt-2 mb-0 small" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className="alert alert-success py-1 px-2 mt-2 mb-0 small" role="status">
            {message}
          </div>
        )}
      </div>
    </div>
  );
}

/** The plugins of one project as cards. */
export default function ProjectPlugins({ projectId }) {
  const { user } = useAuth();
  const manager = user?.role === 'Project Manager';
  const plugins = useProjectPlugins(projectId);
  if (plugins.loading && !plugins.items.length) return <p className="text-muted">Loading plugins…</p>;
  return (
    <>
      {plugins.error && (
        <div className="alert alert-danger py-2" role="alert">
          {plugins.error}
        </div>
      )}
      {!manager && <div className="alert alert-info py-2 small">The Project Manager turns plugins on. Use them in Actions with the step <strong>Call plugin</strong>.</div>}
      {[...new Set(plugins.items.map((p) => p.group || 'Plugins'))].map((g) => (
        <section key={g} className="mb-3">
          <h2 className="h6 text-muted text-uppercase small fw-semibold mb-2">
            {g} <span className="fw-normal">· {plugins.items.filter((p) => (p.group || 'Plugins') === g && p.enabled).length} on</span>
          </h2>
          <div className="row g-3">
            {plugins.items
              .filter((p) => (p.group || 'Plugins') === g)
              .map((p) => (
                <div key={p.key} className="col-12 col-lg-6 col-xxl-4">
                  <PluginCard key={`${p.key}-${p.updatedAt || ''}`} projectId={projectId} plugin={p} manager={manager} onSaved={(items) => setProjectPlugins(projectId, items)} />
                </div>
              ))}
          </div>
        </section>
      ))}
    </>
  );
}
