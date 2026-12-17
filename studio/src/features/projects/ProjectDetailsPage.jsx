import ProjectComponentLibraryTab from './components/ProjectComponentLibraryTab';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { projectService } from './projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import PageHeader from '../../shared/components/layout/PageHeader';
import StatusBadge from '../../shared/components/data/StatusBadge';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import ProjectOverviewTab from './components/ProjectOverviewTab';
import ProjectVersionsTab from './components/ProjectVersionsTab';
import ProjectScreensGrid from '../screens/components/ProjectScreensGrid';
import AuditLogGrid from '../audit/components/AuditLogGrid';
import ProjectSettingsTab from './components/ProjectSettingsTab';
import ProjectApiSettingsTab from './components/ProjectApiSettingsTab';
import ProjectExecutionModeTab from './components/ProjectExecutionModeTab';
import ProjectAppSignInPanel from './components/ProjectAppSignInPanel';
import BuildVariablesCard from '../expo/BuildVariablesCard';
import ProjectIconLibraryTab from './components/ProjectIconLibraryTab';
import { useAuth } from '../../shared/auth/AuthContext';
import ExportProjectDialog from '../exports/ExportProjectDialog';
import ProjectCodeChangesTab from './components/ProjectCodeChangesTab';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'screens', label: 'Screens' },
  { key: 'versions', label: 'Versions' },
  { key: 'settings', label: 'App Settings' },
  { key: 'api', label: 'API Settings' },
  { key: 'execution', label: 'Execution Mode' },
  { key: 'icons', label: 'Project Icons' },
  { key: 'component-library', label: 'Component Library' },
  { key: 'code-changes', label: 'Code Changes' },
  { key: 'audit', label: 'Audit Log' },
];

/** Tabs a role sees: API / Execution / Icons are for the Project Manager; Screens are not for the Admin. */
// Admin: no Screens (development work) and no Versions (Project Manager feature on the server).
// Code Changes: the Project Manager uploads; the Admin reviews (read only); not for Developers.
const tabVisible = (key, role) =>
  (!['api', 'execution', 'icons'].includes(key) || role === 'Project Manager') &&
  !(['screens', 'versions'].includes(key) && role === 'Admin') &&
  !(key === 'code-changes' && !['Admin', 'Project Manager'].includes(role));

export default function ProjectDetailsPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = TABS.some((t) => t.key === searchParams.get('tab')) && tabVisible(searchParams.get('tab'), user?.role) ? searchParams.get('tab') : 'overview';
  const [exporting, setExporting] = useState(false);
  const project = useApiQuery((signal) => projectService.get(projectId, signal), [projectId]);
  const p = project.data;

  const selectTab = (key) => setSearchParams(key === 'overview' ? {} : { tab: key }, { replace: true });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: p?.projectName || `Project ${projectId}` }]}
        title={p?.projectName || (project.loading ? 'Loading…' : 'Project')}
        badge={p && <StatusBadge status={p.status} />}
        subtitle={p ? `Project ID ${p.projectId} · Version ${p.currentVersion}` : null}
        actions={
          p && (
            <>
              {(user?.role === 'Project Manager' || user?.role === 'Developer') && (
                <Link to={`/projects/${projectId}/development-status`} className="btn btn-outline-primary">
                  <i className="bi bi-list-check me-1" aria-hidden="true" />
                  Status Updates
                </Link>
              )}
              <Link to={`/projects/${projectId}/edit`} className="btn btn-outline-primary">
                <i className="bi bi-pencil me-1" aria-hidden="true" />
                Edit
              </Link>
              <button type="button" className="btn btn-outline-primary" onClick={() => setExporting(true)}>
                <i className="bi bi-box-arrow-down me-1" aria-hidden="true" />
                Export Expo Project
              </button>
              {user?.role !== 'Admin' && (
              <Link to={`/projects/${projectId}/screens/new`} className="btn btn-primary">
                <i className="bi bi-plus-lg me-1" aria-hidden="true" />
                Add Screen
              </Link>
              )}
            </>
          )
        }
      />
      <ErrorAlert
        error={project.error}
        title={project.error?.status === 404 ? 'Unable to open project' : 'Could not load project'}
        onRetry={project.error?.status === 404 ? undefined : project.reload}
        retrying={project.loading}
      />
      {project.error?.status === 404 && (
        <button type="button" className="btn btn-outline-primary" onClick={() => navigate('/projects')}>
          Back to Projects
        </button>
      )}

      {project.loading && !p && (
        <div className="surface-card">
          <InlineLoading text="Loading project..." />
        </div>
      )}

      {p && (
        <div className="surface-card">
          <div className="card-section pb-0">
            <div className="detail-tabs" role="tablist">
              {TABS.filter((t) => tabVisible(t.key, user?.role)).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.key}
                  className={activeTab === t.key ? 'active' : ''}
                  onClick={() => selectTab(t.key)}
                >
                  {t.label}
                  {t.key === 'screens' ? ` (${p.screenCount})` : ''}
                </button>
              ))}
            </div>
          </div>
          <div className={activeTab === 'overview' ? 'card-section pt-1' : ''}>
            {activeTab === 'overview' && <ProjectOverviewTab project={p} />}
            {activeTab === 'screens' && <ProjectScreensGrid projectId={p.projectId} onChanged={project.reload} gridHeight="calc(100vh - 470px)" />}
            {activeTab === 'versions' && <ProjectVersionsTab project={p} onVersionCreated={project.reload} />}
            {activeTab === 'api' && user?.role === 'Project Manager' && <ProjectApiSettingsTab key={p.rowVersion} project={p} onSaved={project.reload} />}
            {activeTab === 'execution' && user?.role === 'Project Manager' && <><ProjectExecutionModeTab projectId={p.projectId} /><ProjectAppSignInPanel projectId={p.projectId} /><div className="mt-3"><BuildVariablesCard kind="project" id={p.projectId} /></div></>}
            {activeTab === 'icons' && user?.role === 'Project Manager' && <ProjectIconLibraryTab projectId={p.projectId} />}
            {activeTab === 'component-library' && <ProjectComponentLibraryTab projectId={p.projectId} canManage={user?.role === 'Project Manager'} />}
            {activeTab === 'code-changes' && <ProjectCodeChangesTab projectId={p.projectId} canManage={user?.role === 'Project Manager'} />}
            {activeTab === 'settings' && <ProjectSettingsTab key={p.rowVersion} project={p} onSaved={project.reload} />}
            {activeTab === 'audit' && <AuditLogGrid projectId={p.projectId} gridHeight="calc(100vh - 470px)" />}
          </div>
        </div>
      )}
      {p && <ExportProjectDialog project={p} show={exporting} onClose={() => setExporting(false)} />}
    </>
  );
}
