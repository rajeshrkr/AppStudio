import { useEffect, useState } from 'react';
import { API_ERROR_EVENT } from '../../api/httpClient';
import { useAuth } from '../../auth/AuthContext';
import TechnicalDetails from './TechnicalDetails';

/**
 * Admin only: the technical details of the last failed call, on every screen (also screens that show only the
 * message). Other roles never receive these details from the server and see only the screen's message.
 */
export default function AdminErrorPanel() {
  const { user } = useAuth();
  const [last, setLast] = useState(null);
  const isAdmin = user?.role === 'Admin';

  useEffect(() => {
    if (!isAdmin) return undefined;
    const onError = (event) => setLast({ error: event.detail, at: new Date() });
    window.addEventListener(API_ERROR_EVENT, onError);
    return () => window.removeEventListener(API_ERROR_EVENT, onError);
  }, [isAdmin]);

  if (!isAdmin || !last) return null;
  const { error, at } = last;
  return (
    <aside className="admin-error-panel shadow" role="status" aria-live="polite" aria-label="Last error technical details">
      <div className="d-flex align-items-start gap-2">
        <i className="bi bi-bug text-danger mt-1" aria-hidden="true" />
        <div className="flex-grow-1 min-w-0">
          <div className="fw-semibold small">
            {error.method} {error.path?.split('?')[0]} <span className="text-muted">· HTTP {error.status} · {error.code}</span>
          </div>
          <div className="small">{error.message}</div>
          <TechnicalDetails technical={error.technical} open title="Technical details" />
          <div className="error-ref mt-1">
            Reference: {error.correlationId || '-'} · {at.toLocaleTimeString()}
          </div>
        </div>
        <button type="button" className="btn-close btn-sm" aria-label="Close technical details" onClick={() => setLast(null)} />
      </div>
    </aside>
  );
}
