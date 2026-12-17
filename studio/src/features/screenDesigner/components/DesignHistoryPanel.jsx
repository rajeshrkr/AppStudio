import { formatDateTime } from '../../../shared/utils/format';
import { InlineLoading } from '../../../shared/components/feedback/LoadingOverlay';

/** Immutable design version history (FR-SCR-003). */
export default function DesignHistoryPanel({ versions, loading, viewingVersionNo, busy, onOpen }) {
  if (loading && !versions) return <InlineLoading text="Loading history..." />;
  const items = versions || [];
  if (items.length === 0) return <p className="designer-hint">No saved versions yet. The first save creates version 1.</p>;
  return (
    <ul className="history-list">
      {items.map((v) => (
        <li key={v.versionNo} className={viewingVersionNo === v.versionNo ? 'active' : ''}>
          <div className="d-flex justify-content-between align-items-center">
            <strong>v{v.versionNo}</strong>
            {v.isCurrent ? (
              <span className="status-badge status-active">Current</span>
            ) : (
              <button type="button" className="btn btn-sm btn-outline-primary py-0" onClick={() => onOpen(v.versionNo)} disabled={busy}>
                Open
              </button>
            )}
          </div>
          <div className="small text-muted">
            {v.createdBy} · {formatDateTime(v.createdDate)}
          </div>
          {v.comment && <div className="small">{v.comment}</div>}
        </li>
      ))}
    </ul>
  );
}
