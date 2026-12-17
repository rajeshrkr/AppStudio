import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { projectService } from '../projects/projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';

const PROJECT_LOOKUP_SIZE = 200;

/** The project chosen in ?projectId= (defaults to the first project), plus the project list for a picker. */
export function useProjectChoice() {
  const [searchParams, setSearchParams] = useSearchParams();
  const projects = useApiQuery((signal) => projectService.list({ page: 1, pageSize: PROJECT_LOOKUP_SIZE }, signal), []);
  const items = useMemo(() => projects.data?.items || [], [projects.data]);
  const projectId = searchParams.get('projectId') || '';
  useEffect(() => {
    if (!projectId && items.length) setSearchParams({ projectId: String(items[0].projectId) }, { replace: true });
  }, [projectId, items, setSearchParams]);
  const choose = (value) => setSearchParams(value ? { projectId: value } : {}, { replace: true });
  return { projects, items, projectId, choose };
}

/** Project picker for pages that work on one project. */
export function ProjectPicker({ choice }) {
  return (
    <select
      className="form-select form-select-sm project-picker"
      value={choice.projectId}
      onChange={(e) => choice.choose(e.target.value)}
      aria-label="Project"
      disabled={choice.projects.loading}
    >
      {choice.items.map((p) => (
        <option key={p.projectId} value={p.projectId}>
          {p.projectName}
        </option>
      ))}
    </select>
  );
}
