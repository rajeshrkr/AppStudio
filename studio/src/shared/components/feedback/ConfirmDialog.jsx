import { useEffect, useRef } from 'react';

/** Accessible confirmation dialog. Buttons are disabled while the action runs. */
export default function ConfirmDialog({ show, title, children, confirmLabel = 'Confirm', variant = 'danger', busy = false, onConfirm, onCancel }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!show) return undefined;
    cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, busy, onCancel]);

  if (!show) return null;
  return (
    <div
      className="app-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="app-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <div className="app-modal-header">
          <i
            className={`bi ${variant === 'danger' ? 'bi-exclamation-triangle-fill text-danger' : 'bi-question-circle-fill text-primary'} fs-5`}
            aria-hidden="true"
          />
          <h2 id="confirm-title">{title}</h2>
        </div>
        <div className="app-modal-body">{children}</div>
        <div className="app-modal-footer">
          <button ref={cancelRef} type="button" className="btn btn-light-cancel" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={`btn btn-${variant}`} onClick={onConfirm} disabled={busy}>
            {busy && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
