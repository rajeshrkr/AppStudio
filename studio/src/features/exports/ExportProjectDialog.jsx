import { useEffect, useState } from 'react';
import { exportService } from './exportService';
import { saveBlob } from '../../shared/api/httpClient';
import { useToast } from '../../shared/components/feedback/ToastContext';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';

/**
 * Export flow (FR-GEN): dry-run check -> show blocking issues or warnings -> download versioned ZIP.
 */
export default function ExportProjectDialog({ project, show, onClose, version = null }) {
  const toast = useToast();
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!show) return undefined;
    let cancelled = false;
    setCheck(null);
    setError(null);
    setChecking(true);
    exportService
      .check(project.projectId, version?.projectVersionId)
      .then((r) => {
        if (!cancelled) setCheck(r);
      })
      .catch((err) => {
        if (!cancelled) setError(err);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    const onKey = (e) => {
      if (e.key === 'Escape' && !downloading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, project.projectId, version?.projectVersionId]);

  if (!show) return null;

  const download = async () => {
    setDownloading(true);
    setError(null);
    try {
      const { blob, fileName, headers } = await exportService.download(project.projectId, version?.projectVersionId);
      saveBlob(blob, fileName);
      // The project's code changes (uploaded after an earlier download) are part of the downloaded app.
      const changes = Number(headers.get('X-Code-Changes') || 0);
      const conflicts = Number(headers.get('X-Code-Change-Conflicts') || 0);
      toast.success(
        `Exported ${fileName} (checksum ${String(headers.get('X-Content-Checksum')).slice(0, 12)}…)` +
          (changes ? `, with ${changes} code change(s)` : '') +
          (conflicts ? `; ${conflicts} conflicting change(s) left out (see CODE_CHANGES.md)` : '') +
          '.',
      );
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="app-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !downloading) onClose();
      }}
    >
      <div className="app-modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <div className="app-modal-header">
          <i className="bi bi-box-arrow-down text-primary fs-5" aria-hidden="true" />
          <h2 id="export-title">{version ? `Export version ${version.versionNumber}` : 'Export Expo project'}</h2>
        </div>
        <div className="app-modal-body">
          <p className="mb-2">
            {version ? (
              <>
                Generates <strong>{project.projectName}</strong> exactly as recorded in version <strong>{version.versionNumber}</strong>: the design versions
                and app settings saved with that version. Later changes are not included, so the result is reproducible.
              </>
            ) : (
              <>
                Generates a complete Expo SDK project for <strong>{project.projectName}</strong> version <strong>{project.currentVersion}</strong> from the
                latest saved designs.
              </>
            )}{' '}
            Each export is a new versioned ZIP; it never merges into earlier exports.
          </p>
          <ErrorAlert error={error} title="Export failed" />
          {checking && <InlineLoading text="Checking designs..." />}
          {check && !check.canExport && (
            <div className="error-panel mb-0">
              <span className="error-icon" aria-hidden="true">
                <i className="bi bi-exclamation-lg" />
              </span>
              <div>
                <p className="error-title">Fix these issues before exporting</p>
                <ul className="export-list">
                  {check.errors.map((e, i) => (
                    <li key={i}>
                      {e.message}
                      {e.field ? (
                        <>
                          {' '}
                          <code>{e.field}</code>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {check && check.canExport && (
            <>
              <div className="issue-ok mb-2">
                <i className="bi bi-check-circle-fill" aria-hidden="true" /> Ready to export {check.screens.length} screen
                {check.screens.length === 1 ? '' : 's'}.
              </div>
              <ul className="export-list">
                {check.screens.map((s) => (
                  <li key={s.screenId}>
                    <strong>{s.screenName}</strong> → <code>app/{s.routeName}.jsx</code> (design v{s.designVersionNo}){s.isInitial ? ' · initial screen' : ''}
                  </li>
                ))}
              </ul>
              {check.warnings.length > 0 && (
                <div className="alert alert-warning py-2 small mt-2 mb-0">
                  <ul className="mb-0 ps-3">
                    {check.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="small text-muted mt-2">
                File: <code>{check.fileName}</code> · generator {check.generatorVersion}
              </div>
              <div className="checksum mt-1" title="Content checksum (same designs always give the same checksum)">
                {check.checksum}
              </div>
            </>
          )}
        </div>
        <div className="app-modal-footer">
          <button type="button" className="btn btn-light-cancel" onClick={onClose} disabled={downloading}>
            Close
          </button>
          <button type="button" className="btn btn-primary" onClick={download} disabled={!check || !check.canExport || downloading}>
            {downloading ? (
              <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />
            ) : (
              <i className="bi bi-download me-1" aria-hidden="true" />
            )}
            Download ZIP
          </button>
        </div>
      </div>
    </div>
  );
}
