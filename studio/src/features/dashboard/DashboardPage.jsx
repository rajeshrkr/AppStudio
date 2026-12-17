import { Link } from 'react-router-dom';
import { http } from '../../shared/api/httpClient';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useAuth } from '../../shared/auth/AuthContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import StatCard from '../../shared/components/data/StatCard';
import DataGrid from '../../shared/components/data/DataGrid';
import StatusBadge from '../../shared/components/data/StatusBadge';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { formatDate } from '../../shared/utils/format';

const COLUMNS = [
  { key: 'projectId', header: 'Project ID', className: 'col-id' },
  {
    key: 'projectName',
    header: 'Project Name',
    render: (r) => (
      <Link className="entity-link" to={`/projects/${r.projectId}`}>
        {r.projectName}
      </Link>
    ),
  },
  { key: 'currentVersion', header: 'Version' },
  { key: 'screenCount', header: 'Screens' },
  { key: 'lastUpdated', header: 'Last Updated', render: (r) => formatDate(r.lastUpdated) },
  { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
];

/**
 * Admin: studio-wide summary (MobileCode_Dashboard_GetSummarysp).
 * Project Manager / Developer: the summary endpoint returns nothing for them by design (it is studio-wide),
 * so their dashboard is built from the projects and screens they are assigned to (the same lists as the
 * Projects and Screens pages), plus pending build requests for Project Managers.
 */
async function loadDashboard(role, signal) {
  if (role === 'Admin') {
    const [summary, builds] = await Promise.all([
      http.get('/dashboard/summary', { signal }),
      http.get('/roles/build-requests', { signal }).catch(() => null),
    ]);
    return { ...summary, pendingBuilds: pendingOf(builds) };
  }
  const [projects, screens, builds] = await Promise.all([
    http.get('/projects', { signal, params: { pageSize: 200 } }),
    http.get('/screens', { signal, params: { pageSize: 1 } }),
    role === 'Project Manager' ? http.get('/roles/build-requests', { signal }).catch(() => null) : Promise.resolve(null),
  ]);
  const items = projects?.items || [];
  return {
    counts: {
      projects: projects?.pagination?.totalCount ?? items.length,
      activeProjects: items.filter((p) => p.status === 'Active').length,
      screens: screens?.pagination?.totalCount ?? (screens?.items || []).length,
    },
    recentProjects: [...items].sort((x, y) => String(y.lastUpdated || '').localeCompare(String(x.lastUpdated || ''))).slice(0, 8),
    pendingBuilds: pendingOf(builds),
  };
}
const pendingOf = (builds) => {
  const list = Array.isArray(builds) ? builds : builds?.items;
  return Array.isArray(list) ? list.filter((b) => b.Status === 'Pending').length : null;
};

export default function DashboardPage() {
  const { user } = useAuth();
  const role = user?.role;
  const isAdmin = role === 'Admin';
  const { data, loading, error, reload } = useApiQuery((signal) => loadDashboard(role, signal), [role]);
  const counts = data?.counts;
  const show = (value) => (loading && !counts ? '…' : value);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Dashboard' }]}
        title="Dashboard"
        subtitle={`Welcome to React Native Low-Code Studio${user?.displayName ? `, ${user.displayName}` : ''}`}
        actions={
          isAdmin ? (
            <Link to="/projects/new" className="btn btn-primary">
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              New Project
            </Link>
          ) : null
        }
      />
      <ErrorAlert error={error} title="Could not load dashboard" onRetry={reload} retrying={loading} />

      <div className="row g-3 mb-3">
        <div className="col-6 col-xl">
          <StatCard
            icon="bi-folder-fill"
            color="blue"
            label={isAdmin ? 'Projects' : 'My projects'}
            value={show(counts?.projects)}
            note={counts ? `${counts.activeProjects} active` : null}
          />
        </div>
        <div className="col-6 col-xl">
          <StatCard icon="bi-phone" color="green" label={isAdmin ? 'Screens' : role === 'Developer' ? 'My screens' : 'Screens'} value={show(counts?.screens)} />
        </div>
        {isAdmin && (
          <div className="col-6 col-xl">
            <StatCard icon="bi-database" color="violet" label="Data Sources" value={show(counts?.dataSources)} note="Registered gateway operations" />
          </div>
        )}
        {role !== 'Developer' && (
          <div className="col-6 col-xl">
            <Link to="/builds" className="stat-card-link" aria-label="Build requests">
              <StatCard
                icon="bi-box-seam"
                color="orange"
                label="Build requests"
                value={show(data?.pendingBuilds)}
                note={data?.pendingBuilds === null || data?.pendingBuilds === undefined ? null : 'pending approval'}
              />
            </Link>
          </div>
        )}
      </div>

      <div className="surface-card">
        <div className="card-section d-flex justify-content-between align-items-center border-bottom">
          <h2 className="section-title">{isAdmin ? 'Recent Projects' : 'My Projects'}</h2>
          <Link to="/projects" className="small text-decoration-none">
            View all <i className="bi bi-arrow-right" aria-hidden="true" />
          </Link>
        </div>
        <DataGrid
          columns={COLUMNS}
          rows={data?.recentProjects}
          rowKey="projectId"
          loading={loading}
          emptyIcon="bi-folder2-open"
          emptyText={
            isAdmin
              ? 'No projects yet. Create your first project to get started.'
              : role === 'Project Manager'
                ? 'No projects are assigned to you yet. Ask an Admin to assign one (Assign Project).'
                : 'No projects are assigned to you yet. Ask your Project Manager to assign you (Assignments).'
          }
          height="360px"
          caption={isAdmin ? 'Recent projects' : 'My projects'}
        />
      </div>
    </>
  );
}
