import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import TopHeader from './TopHeader';
import Sidebar from './Sidebar';
import AdminErrorPanel from '../feedback/AdminErrorPanel';

const MOBILE_QUERY = '(max-width: 991.98px)';

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggle = () => {
    if (window.matchMedia(MOBILE_QUERY).matches) setMobileOpen((o) => !o);
    else setCollapsed((c) => !c);
  };
  const closeMobile = () => setMobileOpen(false);

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'sidebar-open' : ''}`}>
      <a href="#main-content" className="visually-hidden-focusable">
        Skip to content
      </a>
      <TopHeader onToggleSidebar={toggle} />
      <div className="app-body">
        <Sidebar onNavigate={closeMobile} />
        <div className="sidebar-backdrop" onClick={closeMobile} aria-hidden="true" />
        <main id="main-content" className="app-main">
          <Outlet />
        </main>
      </div>
      <AdminErrorPanel />
    </div>
  );
}
