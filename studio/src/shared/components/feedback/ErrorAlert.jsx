import TechnicalDetails from './TechnicalDetails';

/**
 * Standard error panel with optional Retry and the server correlation ID as a support reference.
 * Admin also sees the technical details (procedure, table, SQL error number) that the server sends to Admin only.
 */
export default function ErrorAlert({ error, title = 'Error', onRetry, onDismiss, retrying = false }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : error.message || 'An unexpected error occurred. Please try again.';
  const reference = typeof error === 'object' ? error.correlationId : null;
  const code = typeof error === 'object' ? error.code : null;
  const details = typeof error === 'object' && Array.isArray(error.details) ? error.details : [];

  return (
    <div className="error-panel" role="alert">
      <span className="error-icon" aria-hidden="true">
        <i className="bi bi-exclamation-lg" />
      </span>
      <div className="flex-grow-1">
        <p className="error-title">{title}</p>
        <p className="error-message">{message}</p>
        {code && <div className="small mt-1"><strong>Error code:</strong> <code>{code}</code></div>}
        {details.length > 0 && <ul className="small mt-2 mb-2">{details.map((item, i) => <li key={i}>{typeof item === 'string' ? item : item.message || item.reason || 'Validation failed'}</li>)}</ul>}
        {typeof error === 'object' && error.technical && <TechnicalDetails technical={error.technical} />}
        {reference && <div className="error-ref">Reference: {reference}</div>}
        {onRetry && (
          <button type="button" className="btn btn-sm btn-retry" onClick={onRetry} disabled={retrying}>
            {retrying ? (
              <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />
            ) : (
              <i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />
            )}
            Retry
          </button>
        )}
      </div>
      {onDismiss && (
        <button type="button" className="error-close" aria-label="Dismiss error" onClick={onDismiss}>
          <i className="bi bi-x-lg" />
        </button>
      )}
    </div>
  );
}
