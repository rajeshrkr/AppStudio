import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { http, saveBlob } from '../../shared/api/httpClient';
import StatusBadge from '../../shared/components/data/StatusBadge';
import { profileLabel, ago, duration, isActive, stepStates } from './buildSteps';

const REFRESH_MS = 5000;

/** Text with its https links clickable (Expo's help links in error messages). */
function Linked({ text }) {
  return String(text)
    .split(/(https:\/\/[^\s)]+)/)
    .map((part, i) =>
      /^https:\/\//.test(part) ? (
        <a key={i} href={part} target="_blank" rel="noopener noreferrer">
          {part}
        </a>
      ) : (
        part
      ),
    );
}

const STEP_STYLE = {
  done: { icon: 'bi-check-circle-fill', cls: 'text-success' },
  current: { icon: 'bi-arrow-repeat', cls: 'text-primary' },
  failed: { icon: 'bi-x-circle-fill', cls: 'text-danger' },
  todo: { icon: 'bi-circle', cls: 'text-muted' },
};

function Steps({ build }) {
  return (
    <ol className="list-unstyled d-flex flex-wrap gap-3 small mb-2" aria-label="Build steps">
      {stepStates(build).map((s) => (
        <li key={s.key} className={`d-flex align-items-center gap-1 ${STEP_STYLE[s.state].cls}`} aria-current={s.state === 'current' ? 'step' : undefined}>
          <i className={`bi ${STEP_STYLE[s.state].icon}${s.state === 'current' ? ' spin' : ''}`} aria-hidden="true" />
          <span className={s.state === 'todo' ? '' : 'fw-semibold'}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Download link and a QR code a phone can scan to download the APK. */
function ApkReady({ url }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 140 }).then(setQr).catch(() => setQr(''));
  }, [url]);
  return (
    <div className="d-flex align-items-center gap-3 border rounded p-2 bg-light mb-2">
      {qr && <img src={qr} width={110} height={110} alt="QR code to download the APK on a phone" />}
      <div className="small">
        <div className="fw-semibold mb-1">The APK is ready.</div>
        <a className="btn btn-sm btn-success mb-1" href={url} target="_blank" rel="noopener noreferrer">
          <i className="bi bi-download me-1" aria-hidden="true" />
          Download APK
        </a>
        <div className="text-muted">On an Android phone: scan the code, download, open the file and allow the install.</div>
      </div>
    </div>
  );
}

function AttemptCard({ build, external, canCancel, onCancel, cancelling, onError }) {
  const active = isActive(build);
  const [saving, setSaving] = useState(false);
  // The exact source this build sent to Expo: unzip, npm install, npx expo start to run it locally.
  const downloadSource = async () => {
    setSaving(true);
    try {
      const { blob, fileName } = await http.download(`/expo/builds/${build.BuildRequestID}/attempts/${build.AttemptID}/source`);
      saveBlob(blob, fileName);
    } catch (e) {
      onError(e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="border rounded p-2 mb-2">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div className="small">
          <strong>Attempt #{build.AttemptNumber}</strong>
          <span className="text-muted"> · {profileLabel(build.ProfileName, external)}</span>
          {build.ExpoProject && <span className="text-muted"> · {build.ExpoProject}</span>}
          <span className="text-muted"> · {duration(build.StartedDate, build.FinishedDate)}</span>
        </div>
        <div className="d-flex align-items-center gap-2">
          <StatusBadge status={build.Status} />
          {build.HasSource && (
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={saving} onClick={downloadSource} title="The exact source sent to Expo (with package-lock.json)">
              <i className="bi bi-file-earmark-zip me-1" aria-hidden="true" />
              {saving ? 'Downloading…' : 'Download source'}
            </button>
          )}
          {build.LogsURL && (
            <a className="btn btn-sm btn-outline-secondary" href={build.LogsURL} target="_blank" rel="noopener noreferrer">
              Open on Expo
            </a>
          )}
          {canCancel && active && (
            <button type="button" className="btn btn-sm btn-outline-danger" disabled={cancelling || build.Phase === 'Cancelling'} onClick={() => onCancel(build)}>
              {cancelling || build.Phase === 'Cancelling' ? 'Cancelling…' : 'Cancel build'}
            </button>
          )}
        </div>
      </div>
      <Steps build={build} />
      {build.Phase && build.Status !== 'Completed' && (
        <div className={`small mb-2 ${build.Status === 'Failed' ? 'text-danger' : ''}`} aria-live="polite">
          {active && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
          {build.Phase}
          {build.LastCheckedAt && active && <span className="text-muted"> · checked {ago(build.LastCheckedAt)}</span>}
        </div>
      )}
      {build.Status === 'Completed' && build.ArtifactURL && <ApkReady url={build.ArtifactURL} />}
      {build.ErrorMessage && build.Status !== 'Completed' && (
        <div className={`alert ${build.Status === 'Cancelled' ? 'alert-secondary' : 'alert-danger'} py-1 px-2 small mb-2`} role="alert" style={{ whiteSpace: 'pre-wrap' }}>
          <Linked text={build.ErrorMessage} />
        </div>
      )}
      {build.LogTail && (
        <details open={build.Status === 'Failed'}>
          <summary className="small">Last log lines</summary>
          <pre className="small bg-dark text-light p-2 rounded mb-0" style={{ maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
            {build.LogTail}
          </pre>
        </details>
      )}
    </div>
  );
}

/**
 * Live view of the Expo APK builds of one build request: steps, current phase, queue, last log lines, APK link.
 * Refreshes every 5 seconds while a build runs (the server checks Expo every 15 seconds).
 */
export default function BuildMonitor({ request, isAdmin, onClose, onChanged }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState('');
  const [checking, setChecking] = useState(false);
  const wasActive = useRef(false);
  const id = request.BuildRequestID;

  const load = useCallback(async () => {
    try {
      const r = await http.get(`/expo/builds/${id}`);
      setItems(r.items || []);
      setError('');
      const active = isActive(r.items?.[0]);
      if (wasActive.current && !active) onChanged?.(); // finished: refresh the request list
      wasActive.current = active;
    } catch (e) {
      setError(e.message);
    }
  }, [id, onChanged]);

  useEffect(() => {
    load();
  }, [load]);
  const latest = items[0];
  useEffect(() => {
    if (!isActive(latest)) return undefined;
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [latest, load]);

  // Refresh: for a running build, ask Expo now (records "APK ready" / failure); then reload.
  const refresh = async () => {
    setChecking(true);
    setNotice('');
    try {
      if (isActive(latest)) await http.post(`/expo/builds/${id}/check`, {});
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  };

  const cancel = async (build) => {
    setCancelling(true);
    setNotice('');
    try {
      const r = await http.post(`/expo/builds/${id}/attempts/${build.AttemptID}/cancel`, {});
      if (r && r.alreadyEnded) setNotice(r.message);
      await load();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <section className="card card-body mb-3" aria-label={`Build monitor for request ${id}`}>
      <div className="d-flex justify-content-between align-items-center mb-2">
        <h6 className="mb-0">
          APK build — {request.ProjectName} <span className="text-muted fw-normal">(request #{id})</span>
        </h6>
        <div className="d-flex gap-2">
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={refresh} disabled={checking} title="Ask Expo now for the build status">
            {checking ? 'Checking…' : 'Refresh'}
          </button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      {error && <div className="alert alert-danger py-1 px-2 small">{error}</div>}
      {notice && <div className="alert alert-info py-1 px-2 small">{notice}</div>}
      {!items.length && !error && <div className="text-muted small">No Expo build yet for this request.</div>}
      {latest && <AttemptCard external={request.SourceKind === 'External'} build={latest} canCancel={isAdmin} onCancel={cancel} cancelling={cancelling} onError={setError} />}
      {items.length > 1 && (
        <details>
          <summary className="small">Earlier attempts ({items.length - 1})</summary>
          {items.slice(1).map((b) => (
            <div key={b.AttemptID} className="small border-bottom py-1">
              #{b.AttemptNumber} · <StatusBadge status={b.Status} /> · {profileLabel(b.ProfileName, request.SourceKind === 'External')} · {new Date(b.StartedDate).toLocaleString()}
              {b.ArtifactURL && (
                <a className="ms-2" href={b.ArtifactURL} target="_blank" rel="noopener noreferrer">
                  APK
                </a>
              )}
              {b.ErrorMessage && <div className="text-danger">{b.ErrorMessage}</div>}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
