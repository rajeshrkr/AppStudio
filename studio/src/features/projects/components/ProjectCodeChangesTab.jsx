import { useRef, useState } from 'react';
import { http, saveBlob } from '../../../shared/api/httpClient';
import { useApiQuery } from '../../../shared/hooks/useApiQuery';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { InlineLoading } from '../../../shared/components/feedback/LoadingOverlay';
import { useToast } from '../../../shared/components/feedback/ToastContext';

/**
 * Code changes: files changed by hand after the app was downloaded (Export Expo Project) and tested with Expo.
 * The Project Manager uploads them; the Studio keeps only what differs from the app it generated and puts it on top of
 * the generated app for every export and build. A file the Studio changed since the download is a conflict.
 * Admin: read only (also shown with each build request).
 */
const indiaTime = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '-' : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
};
const size = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`);

/** Package lines: added or changed versions from the uploaded package.json. */
export function PackageList({ packages }) {
  if (!packages?.length) return null;
  return (
    <ul className="code-change-packages">
      {packages.map((p) => (
        <li key={`${p.section}-${p.name}`}>
          <code>{p.name}</code> {p.from ? <>{p.from} → <strong>{p.to}</strong></> : <strong>{p.to}</strong>}{' '}
          <span className={`badge ${p.from ? 'text-bg-warning' : 'text-bg-info'}`}>{p.from ? 'changed' : 'new'}</span>
          {p.section === 'devDependencies' ? <span className="text-muted small"> (dev)</span> : null}
        </li>
      ))}
    </ul>
  );
}

export default function ProjectCodeChangesTab({ projectId, canManage }) {
  const toast = useToast();
  const query = useApiQuery((signal) => http.get(`/projects/${projectId}/code-changes`, { signal }), [projectId]);
  const current = query.data?.current || null;
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const run = async (what, fn) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy('');
    }
  };
  const resetUpload = () => {
    setFile(null);
    setPreview(null);
    setNote('');
    if (fileRef.current) fileRef.current.value = '';
  };
  const check = () => run('check', async () => setPreview(await http.upload(`/projects/${projectId}/code-changes/preview`, file)));
  const save = () =>
    run('save', async () => {
      const saved = await http.upload(`/projects/${projectId}/code-changes`, file, { note: note.trim() || undefined });
      toast.success(`Code changes saved: ${saved.files.length} file(s)${saved.packages.length ? `, ${saved.packages.length} package change(s)` : ''}.`);
      resetUpload();
      query.reload();
    });
  const remove = () =>
    run('remove', async () => {
      await http.delete(`/projects/${projectId}/code-changes`);
      setConfirmRemove(false);
      toast.success('Code changes removed. Builds use the Studio app only.');
      query.reload();
    });
  const keepMine = (path) =>
    run(`keep:${path}`, async () => {
      await http.post(`/projects/${projectId}/code-changes/resolve`, { path });
      toast.success(`${path}: your version is used again.`);
      query.reload();
    });
  const download = () =>
    run('download', async () => {
      const { blob, fileName } = await http.download(`/projects/${projectId}/code-changes/download`);
      saveBlob(blob, fileName);
    });

  return (
    <div className="card-section code-changes">
      <p className="text-muted small mb-3">
        Files changed by hand after <strong>Export Expo Project</strong> and tested with Expo. The Studio keeps only the files that
        differ from the app it generates and puts them on top of it for every download and build, until they are removed or
        replaced. If a screen is redesigned after the download, its changed file is a <strong>conflict</strong>: download again and
        redo the change, or keep your version.
      </p>
      <ErrorAlert error={query.error} title="Could not load the code changes" onRetry={query.reload} retrying={query.loading} />
      <ErrorAlert error={error} title="Code changes" onDismiss={() => setError(null)} />
      {query.loading && !query.data ? <InlineLoading text="Comparing with the Studio app..." /> : null}

      {query.data && !current ? (
        <div className="code-change-empty">
          <i className="bi bi-file-earmark-diff" aria-hidden="true" />
          <div>
            <strong>No code changes.</strong> Builds use the app exactly as the Studio generates it.
          </div>
        </div>
      ) : null}

      {current ? (
        <div className="code-change-set">
          <div className="d-flex flex-wrap align-items-start justify-content-between gap-2 mb-2">
            <div>
              <div className="fw-semibold">
                Current code changes <span className="text-muted fw-normal">#{current.codeChangeSetId}</span>
              </div>
              <div className="small text-muted">
                {current.files.length} file(s){current.packages.length ? `, ${current.packages.length} package change(s)` : ''} · uploaded by {current.uploadedBy} on {indiaTime(current.uploadedAtUtc)} IST ·{' '}
                {current.comparedWith === 'Manifest' ? 'compared with the downloaded app' : 'compared with the Studio app at upload (no manifest in the ZIP)'}
              </div>
              {current.note ? <div className="small mt-1">“{current.note}”</div> : null}
            </div>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-outline-primary btn-sm" onClick={download} disabled={Boolean(busy)}>
                <i className="bi bi-download me-1" aria-hidden="true" />
                Download changes
              </button>
              {canManage ? (
                <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setConfirmRemove(true)} disabled={Boolean(busy)}>
                  <i className="bi bi-trash me-1" aria-hidden="true" />
                  Remove
                </button>
              ) : null}
            </div>
          </div>

          {current.conflictCount ? (
            <div className="alert alert-warning py-2" role="alert">
              <i className="bi bi-exclamation-triangle me-1" aria-hidden="true" />
              <strong>{current.conflictCount} conflict(s).</strong> A build cannot be requested until each is resolved: download the app
              again and redo the change (then upload), or keep your version.
            </div>
          ) : (
            <div className="alert alert-success py-2">
              <i className="bi bi-check-circle me-1" aria-hidden="true" />
              Fits the Studio app as it is now: every build includes these changes.
            </div>
          )}

          <div className="grid-scroll" style={{ '--grid-height': 'auto', maxHeight: 420 }}>
            <table className="data-grid">
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col">Change</th>
                  <th scope="col" className="text-end">Size</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {current.files.map((f) => (
                  <tr key={f.path}>
                    <td>
                      <code>{f.path}</code>
                    </td>
                    <td>
                      <span className={`badge ${f.changeType === 'Added' ? 'text-bg-info' : 'text-bg-light border'}`}>{f.changeType}</span>
                    </td>
                    <td className="text-end">{size(f.sizeBytes)}</td>
                    <td>
                      {f.conflict ? (
                        <div className="d-flex flex-wrap align-items-center gap-2">
                          <span className="text-danger small">
                            <i className="bi bi-exclamation-octagon me-1" aria-hidden="true" />
                            {f.conflict}
                          </span>
                          {canManage ? (
                            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => keepMine(f.path)} disabled={Boolean(busy)}>
                              Keep my version
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-success small">
                          <i className="bi bi-check2 me-1" aria-hidden="true" />
                          {f.resolvedBy ? `Kept by ${f.resolvedBy}` : 'OK'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {!current.files.length ? (
                  <tr>
                    <td colSpan={4} className="text-muted small">
                      No files: package changes only.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {current.packages.length ? (
            <div className="mt-3">
              <div className="fw-semibold small mb-1">Packages (package.json) — shown to the Admin with the build request</div>
              <PackageList packages={current.packages} />
            </div>
          ) : null}
        </div>
      ) : null}

      {canManage ? (
        <div className="code-change-upload mt-4">
          <h3 className="section-title mb-1">{current ? 'Upload new code changes (replaces the current ones)' : 'Upload code changes'}</h3>
          <p className="small text-muted mb-2">
            A ZIP with the changed files at their place in the app (e.g. <code>screens/permits.logic.js</code>), or the whole tested
            folder without <code>node_modules</code>. Include <code>mobilecode.manifest.json</code> from the download so the Studio
            knows which version you changed. Not taken: <code>app.json</code>, <code>eas.json</code> (change them in the project
            settings) and <code>package-lock.json</code>.
          </p>
          <div className="row g-2 align-items-end">
            <div className="col-md-5">
              <label className="form-label" htmlFor="code-change-file">
                ZIP file
              </label>
              <input
                ref={fileRef}
                id="code-change-file"
                type="file"
                accept=".zip,application/zip"
                className="form-control"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setPreview(null);
                }}
              />
            </div>
            <div className="col-md-5">
              <label className="form-label" htmlFor="code-change-note">
                Note (optional)
              </label>
              <input id="code-change-note" className="form-control" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was changed and why" />
            </div>
            <div className="col-md-2 d-grid">
              <button type="button" className="btn btn-outline-primary" onClick={check} disabled={!file || Boolean(busy)}>
                {busy === 'check' ? 'Checking...' : 'Check'}
              </button>
            </div>
          </div>

          {preview ? (
            <div className="code-change-preview mt-3">
              {preview.files.length || preview.packages.length ? (
                <>
                  <div className="fw-semibold mb-1">
                    The Studio will keep {preview.files.length} file(s){preview.packages.length ? ` and ${preview.packages.length} package change(s)` : ''}
                    <span className="text-muted fw-normal small">
                      {' '}
                      · {preview.comparedWith === 'Manifest' ? 'compared with the downloaded app' : 'no manifest in the ZIP: compared with the Studio app as it is now'}
                    </span>
                  </div>
                  <ul className="code-change-preview-list">
                    {preview.files.map((f) => (
                      <li key={f.path}>
                        <span className={`badge ${f.changeType === 'Added' ? 'text-bg-info' : 'text-bg-light border'} me-2`}>{f.changeType}</span>
                        <code>{f.path}</code> <span className="text-muted small">{size(f.sizeBytes)}</span>
                      </li>
                    ))}
                  </ul>
                  <PackageList packages={preview.packages} />
                </>
              ) : (
                <div className="alert alert-info py-2 mb-2">No changed files: the ZIP is the same as the Studio app.</div>
              )}
              {preview.ignored.length ? (
                <div className="small text-muted">
                  Not taken:{' '}
                  {preview.ignored.map((i) => (
                    <span key={i.path}>
                      <code>{i.path}</code> ({i.reason}){' '}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="d-flex gap-2 mt-2">
                <button type="button" className="btn btn-primary" onClick={save} disabled={Boolean(busy) || (!preview.files.length && !preview.packages.length)}>
                  {busy === 'save' ? 'Saving...' : current ? 'Replace code changes' : 'Save code changes'}
                </button>
                <button type="button" className="btn btn-light-cancel" onClick={resetUpload} disabled={Boolean(busy)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog show={confirmRemove} title="Remove code changes" confirmLabel="Remove" busy={busy === 'remove'} onConfirm={remove} onCancel={() => setConfirmRemove(false)}>
        Later builds use the app exactly as the Studio generates it. Build requests already made keep the changes they were
        requested with.
      </ConfirmDialog>
    </div>
  );
}
