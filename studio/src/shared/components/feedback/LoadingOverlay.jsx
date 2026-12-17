/** Full-screen blocking loader shown during write operations (prevents conflicting actions). */
export default function LoadingOverlay({ show, title = 'Loading...', message = 'Please wait while we process your request.' }) {
  if (!show) return null;
  return (
    <div className="loading-overlay" role="alertdialog" aria-busy="true" aria-live="assertive" aria-label={title}>
      <div className="loading-card">
        <div className="spinner-border" role="status" aria-hidden="true" />
        <p className="loading-title">{title}</p>
        <p className="loading-text">{message}</p>
      </div>
    </div>
  );
}

/** Inline loader for sections that are loading for the first time. */
export function InlineLoading({ text = 'Loading...' }) {
  return (
    <div className="inline-loading" role="status">
      <span className="spinner-border spinner-border-sm text-primary" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}
