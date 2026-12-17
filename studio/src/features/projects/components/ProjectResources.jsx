import { useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useProjectAssets } from '../../../shared/theme/useProjectAssets';
import { ASSET_RULES, resourceKeyFromName } from '@app-template/shared/resourceRefs';

const kb = (n) => `${Math.max(1, Math.round((Number(n) || 0) / 1024))} KB`;
const readBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });

/**
 * Project assets (pictures). The Project Manager uploads, replaces and removes them; developers see them here and
 * choose them in the Screen Designer (Image, screen background, landing logo). Every upload is stored as WebP in its
 * category's fixed size - icons are all 192 x 192 - so the app gets small, consistent pictures.
 */
export default function ProjectResources({ projectId }) {
  const { user } = useAuth();
  const manager = user?.role === 'Project Manager';
  const assets = useProjectAssets(projectId);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('icon');
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const base = `/projects/${projectId}/resources`;
  const key = resourceKeyFromName(name);
  const old = assets.items.filter((x) => !x.converted);
  const shown = assets.items.filter((x) => (!filter || x.Category === filter));

  const run = async (fn, done) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await fn();
      await assets.reload();
      setMessage(typeof done === 'function' ? done(result) : done);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const upload = () =>
    run(async () => {
      if (!file || !key) throw new Error('Choose a picture and give it a name that starts with a letter.');
      if (file.size > 5 * 1024 * 1024) throw new Error('The picture must be 5 MB or smaller.');
      const r = await http.post(base, { name: name.trim(), category, data: await readBase64(file) });
      setName('');
      setFile(null);
      setFileKey((k) => k + 1);
      return r;
    }, (r) => `Uploaded as ${r.key}: WebP, ${r.width} x ${r.height}, ${kb(r.fileSize)}.`);
  const replace = (x, f) =>
    f &&
    run(async () => http.put(`${base}/${x.ResourceID}`, { data: await readBase64(f) }), (r) => `${x.ResourceName} replaced (${r.width} x ${r.height}, ${kb(r.fileSize)}). Screens using it show the new picture.`);
  const remove = (x) => {
    if (!window.confirm(`Remove ${x.ResourceName}?`)) return;
    run(() => http.delete(`${base}/${x.ResourceID}`), `${x.ResourceName} removed.`);
  };
  const convert = () =>
    run(() => http.post(`${base}/convert`, {}), (r) => `${r.converted.length} converted to WebP${r.failed.length ? `; not converted: ${r.failed.map((f) => `${f.name} (${f.reason})`).join(', ')}` : ''}.`);

  return (
    <div className="project-assets">
      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
      {message && <div className="alert alert-success py-2" role="status">{message}</div>}
      {assets.error && <div className="alert alert-warning py-2">{assets.error}</div>}

      {manager && (
        <section className="surface-card p-3 mb-3" aria-label="Upload an asset">
          <div className="row g-2 align-items-end">
            <div className="col-md-4">
              <label className="form-label" htmlFor="asset-name">Name</label>
              <input id="asset-name" className="form-control form-control-sm" value={name} maxLength={120} placeholder="e.g. Home icon" onChange={(e) => setName(e.target.value)} />
              <div className="form-text">
                Developers and the app use it as <span className="text-mono">{key || 'home_icon'}</span>
              </div>
            </div>
            <div className="col-md-3">
              <label className="form-label" htmlFor="asset-category">Category</label>
              <select id="asset-category" className="form-select form-select-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
                {Object.entries(ASSET_RULES).map(([k, r]) => (
                  <option key={k} value={k}>
                    {r.label}
                  </option>
                ))}
              </select>
              <div className="form-text">{ASSET_RULES[category].note}</div>
            </div>
            <div className="col-md-3">
              <label className="form-label" htmlFor="asset-file">Picture (PNG, JPG or WebP, up to 5 MB)</label>
              <input key={fileKey} id="asset-file" className="form-control form-control-sm" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <div className="form-text">Stored as WebP in the size of its category.</div>
            </div>
            <div className="col-md-2">
              <button type="button" className="btn btn-primary btn-sm w-100" disabled={busy || !file || !key} onClick={upload}>
                <i className="bi bi-upload me-1" aria-hidden="true" />
                Upload
              </button>
            </div>
          </div>
        </section>
      )}

      {manager && old.length > 0 && (
        <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2 py-2">
          <span>
            {old.length} older upload{old.length === 1 ? ' is' : 's are'} not converted yet (kept as uploaded, no key): developers cannot choose {old.length === 1 ? 'it' : 'them'}.
          </span>
          <button type="button" className="btn btn-sm btn-warning ms-auto" disabled={busy} onClick={convert}>
            Convert to WebP
          </button>
        </div>
      )}

      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <h2 className="section-title mb-0">Assets ({assets.items.length})</h2>
        <select className="form-select form-select-sm ms-auto" style={{ maxWidth: 180 }} aria-label="Category filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All categories</option>
          {Object.entries(ASSET_RULES).map(([k, r]) => (
            <option key={k} value={k}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      {assets.loading && <p className="text-muted small">Loading assets…</p>}
      <div className="asset-grid">
        {shown.map((x) => (
          <article key={x.ResourceID} className="asset-card surface-card" aria-label={x.ResourceName}>
            <div className={`asset-card-img asset-${x.Category}`}>{x.ResourceKey && assets.urls[x.ResourceKey] ? <img src={assets.urls[x.ResourceKey]} alt={x.ResourceName} /> : <i className="bi bi-image" aria-hidden="true" />}</div>
            <div className="asset-card-body">
              <div className="d-flex justify-content-between align-items-start gap-1">
                <div className="fw-semibold text-truncate" title={x.ResourceName}>{x.ResourceName}</div>
                <span className="badge text-bg-light border">{ASSET_RULES[x.Category]?.label || x.Category}</span>
              </div>
              <div className="text-mono small text-truncate">{x.ResourceKey || <span className="text-warning-emphasis">not converted</span>}</div>
              <div className="small text-muted">
                {x.converted ? `WebP · ${x.Width} x ${x.Height} · ${kb(x.FileSize)}` : `${String(x.ContentType || '').replace('image/', '').toUpperCase()} · ${kb(x.FileSize)}`}
              </div>
              <div className="small text-truncate" title={x.usedBy.join(', ')}>
                {x.usedBy.length ? <>Used by {x.usedBy.join(', ')}</> : <span className="text-muted">Not used</span>}
              </div>
              {manager && (
                <div className="d-flex gap-1 mt-2">
                  <label className={`btn btn-sm btn-outline-primary flex-fill mb-0 ${busy ? 'disabled' : ''}`}>
                    Replace
                    <input type="file" hidden accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => replace(x, e.target.files?.[0])} />
                  </label>
                  <button type="button" className="btn btn-sm btn-outline-danger flex-fill" disabled={busy || x.usedBy.length > 0} title={x.usedBy.length ? 'Used by screens: change them first, or Replace the picture' : ''} onClick={() => remove(x)}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      {!assets.loading && !shown.length && <p className="text-muted small">{assets.items.length ? 'No assets in this category.' : manager ? 'No assets yet. Upload icons, logos and pictures for the app.' : 'No assets yet. The Project Manager uploads them.'}</p>}
    </div>
  );
}
