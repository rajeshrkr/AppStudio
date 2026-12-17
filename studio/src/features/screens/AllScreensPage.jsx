import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';
import { projectService } from '../projects/projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import PageHeader from '../../shared/components/layout/PageHeader';
import ProjectScreensGrid from './components/ProjectScreensGrid';

const PROJECT_LOOKUP_SIZE = 200;

/** Screens across all projects: /screens?projectId= */
export default function AllScreensPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isManager = user?.role === 'Project Manager';
  const [searchParams, setSearchParams] = useSearchParams();
  const projects = useApiQuery((signal) => projectService.list({ page: 1, pageSize: PROJECT_LOOKUP_SIZE }, signal), []);
  const projectId = searchParams.get('projectId') || String(projects.data?.items?.[0]?.projectId ?? '');

  const onProjectChange = (value) => setSearchParams(value ? { projectId: value } : {}, { replace: true });

  const projectFilter = (
    <select
      className="form-select form-select-sm"
      value={projectId}
      onChange={(e) => onProjectChange(e.target.value)}
      aria-label="Filter by project"
      disabled={projects.loading}
    >
      {!projectId && <option value="" disabled>{projects.loading ? 'Loading projects...' : 'No projects available'}</option>}
      {(projects.data?.items || []).map((p) => (
        <option key={p.projectId} value={p.projectId}>
          {p.projectName} (ID: {p.projectId})
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Screens' }]}
        title="Screens"
        subtitle={isManager ? "Select an assigned project to manage its screens" : "Your assigned screens"}
        actions={
          isManager && <button
            type="button"
            className="btn btn-primary"
            disabled={!projectId}
            title={projectId ? '' : 'Select a project to add a screen'}
            onClick={() => navigate(`/projects/${projectId}/screens/new`)}
          >
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            New Screen
          </button>
        }
      />
      <div className="surface-card">
        {projectId ? (
          <ProjectScreensGrid filterProjectId={projectId} toolbarExtra={projectFilter} />
        ) : (
          <div className="p-3">{projectFilter}</div>
        )}
      </div>
    </>
  );
}
