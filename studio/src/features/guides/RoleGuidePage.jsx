import { Navigate } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';

const GUIDES = {
  Developer: { title: 'Developer Handbook', file: '/guides/developer.html' },
  'Project Manager': { title: 'Project Manager Handbook', file: '/guides/project-manager.html' },
  Admin: { title: 'Administrator Handbook', file: '/guides/admin.html' },
};

export default function RoleGuidePage() {
  const { user } = useAuth();
  const guide = GUIDES[user?.role];
  if (!guide) return <Navigate to="/" replace />;
  return (
    <section aria-label={guide.title} style={{ width: '100%', minHeight: 'calc(100vh - 135px)' }}>
      <iframe title={guide.title} src={guide.file} style={{ width: '100%', height: 'calc(100vh - 145px)', minHeight: 650, border: 0, borderRadius: 10, background: '#fff' }} />
    </section>
  );
}
