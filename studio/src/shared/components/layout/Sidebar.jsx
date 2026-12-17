import { NavLink, useLocation, matchPath } from 'react-router-dom';
import { navFor } from './navigation';
import { useAuth } from '../../auth/AuthContext';

export default function Sidebar({ onNavigate }) {
  const { user } = useAuth();
  const groups = navFor(user?.role);
  const { pathname } = useLocation();
  // Two entries can open the same page (e.g. Projects and Status Updates): only the first one is highlighted.
  const activeItem = groups.flatMap((g) => g.items).find((item) => matchPath({ path: item.to, end: Boolean(item.end) }, pathname));
  const activeKey = activeItem ? `${activeItem.to}-${activeItem.label}` : null;
  return (
    <aside className="app-sidebar" aria-label="Main navigation">
      <nav>
        {groups.map((group) => (
          <div key={group.key} className="nav-group" role="group" aria-label={group.label || 'Home'}>
            {group.label && <div className="nav-section">{group.label}</div>}
            {group.items.map((item) => (
              <NavLink
                key={`${item.to}-${item.label}`}
                to={item.to}
                end={item.end}
                className={() => `sidebar-link ${activeKey === `${item.to}-${item.label}` ? 'active' : ''}`}
                aria-current={activeKey === `${item.to}-${item.label}` ? 'page' : undefined}
                title={item.title || item.label}
                onClick={onNavigate}
              >
                <i className={`bi ${item.icon}`} aria-hidden="true" />
                <span>{item.label}</span>
                {item.phase && (
                  <em className="phase-tag" title={`Planned for Phase ${item.phase.slice(1)}`}>
                    {item.phase}
                  </em>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
