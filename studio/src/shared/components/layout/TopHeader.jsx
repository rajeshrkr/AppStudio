import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

/** Two-letter initials for the avatar (e.g. "Rajesh Kumar" -> "RK"). */
function initialsOf(user) {
  const name = String(user?.displayName || user?.userName || '').trim();
  if (!name) return '';
  const parts = name.split(/\s+/);
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] || '')).toUpperCase();
}

export default function TopHeader({ onToggleSidebar }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <header className="app-header">
      <button type="button" className="header-icon-btn" onClick={onToggleSidebar} aria-label="Toggle navigation">
        <i className="bi bi-list" />
      </button>
      <Link to="/" className="brand">
        <i className="bi bi-phone-fill" aria-hidden="true" />
        <span className="brand-full">React Native Low-Code Studio</span>
        <span className="brand-short">RN Low-Code Studio</span>
      </Link>
      <div className="user-menu" ref={menuRef}>
        <button type="button" className="user-menu-toggle" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
          <span className="user-avatar" aria-hidden="true">
            {initialsOf(user) || <i className="bi bi-person-fill" />}
          </span>
          <span className="user-menu-name">
            <strong>{user?.displayName || user?.userName || user?.role || 'Developer'}</strong>
            <small>{user?.role || 'Developer'}</small>
          </span>
          <i className="bi bi-chevron-down small" aria-hidden="true" />
        </button>
        {open && (
          <div className="user-menu-panel" role="menu">
            <div className="user-meta">
              <span className="user-avatar" aria-hidden="true">
                {initialsOf(user) || <i className="bi bi-person-fill" />}
              </span>
              <div className="min-w-0">
                <div className="fw-semibold">{user?.displayName}</div>
                <div className="small text-muted">
                  {user?.userName} · {user?.role}
                </div>
              </div>
            </div>
            <button type="button" role="menuitem" onClick={() => logout()}>
              <i className="bi bi-box-arrow-right me-2" aria-hidden="true" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
