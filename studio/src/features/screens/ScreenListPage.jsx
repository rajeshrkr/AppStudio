import ScreenGroupsPanel from './ScreenGroupsPanel';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';
import { projectService } from '../projects/projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import PageHeader from '../../shared/components/layout/PageHeader';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import ProjectScreensGrid from './components/ProjectScreensGrid';

/** Screens of one project: /projects/:projectId/screens */
export default function ScreenListPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const project = useApiQuery((signal) => projectService.get(projectId, signal), [projectId]);
  const name = project.data?.projectName || `Project ${projectId}`;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: name, to: `/projects/${projectId}` }, { label: 'Screens' }]}
        title="Screens"
        subtitle={`Manage screens for ${name}`}
        actions={
          user?.role === 'Project Manager' && <Link to={`/projects/${projectId}/screens/new`} className="btn btn-primary">
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            New Screen
          </Link>
        }
      />
      <ErrorAlert error={project.error} title="Could not load project" onRetry={project.reload} retrying={project.loading} />
      {!project.error && (
        <div className="surface-card">
          <ScreenGroupsPanel projectId={projectId} canManage={user?.role === 'Project Manager'} />
          <ProjectScreensGrid projectId={projectId} />
        </div>
      )}
    </>
  );
}
