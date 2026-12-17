import PageHeader from '../../shared/components/layout/PageHeader';
import { ProjectPicker, useProjectChoice } from '../preview/useProjectChoice';
import ProjectResources from '../projects/components/ProjectResources';
import { ASSET_RULES } from '@app-template/shared/resourceRefs';

/**
 * Data > Assets: the project's pictures (icons, logos, images, backgrounds, placeholders). Like the allowed stored
 * procedures, the Project Manager provides them and developers use them in the Screen Designer.
 */
export default function ProjectAssetsPage() {
  const choice = useProjectChoice();
  return (
    <div className="container-fluid py-2">
      <PageHeader
        breadcrumbs={[{ label: 'Assets' }]}
        title="Assets"
        subtitle="Pictures for the app. Every upload is stored as WebP in a fixed size per category; developers choose them in the Screen Designer."
        actions={<ProjectPicker choice={choice} />}
      />
      <div className="small text-muted mb-3">
        {Object.values(ASSET_RULES)
          .map((r) => `${r.label}: ${r.note}`)
          .join(' · ')}
      </div>
      {choice.projectId ? <ProjectResources key={choice.projectId} projectId={choice.projectId} /> : <p className="text-muted">{choice.projects.loading ? 'Loading projects…' : 'No projects available.'}</p>}
    </div>
  );
}
