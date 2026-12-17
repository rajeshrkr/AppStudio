import PageHeader from '../../shared/components/layout/PageHeader';
import { ProjectPicker, useProjectChoice } from '../preview/useProjectChoice';
import ProjectPlugins from './ProjectPlugins';

/**
 * Data > Plugins: device features from Expo packages (camera, gallery, ...). The Project Manager turns them on per
 * project; developers call them from any event with the "Call plugin" step. Only the plugins the screens call go into
 * the APK.
 */
export default function ProjectPluginsPage() {
  const choice = useProjectChoice();
  return (
    <div className="container-fluid py-2">
      <PageHeader
        breadcrumbs={[{ label: 'Plugins' }]}
        title="Plugins"
        subtitle="Device features for the app, like OutSystems plugins. Turn one on here, then call it from a button or any event with the step Call plugin. Only the plugins your screens call are packaged into the APK."
        actions={<ProjectPicker choice={choice} />}
      />
      {choice.projectId ? <ProjectPlugins key={choice.projectId} projectId={choice.projectId} /> : <p className="text-muted">{choice.projects.loading ? 'Loading projects…' : 'No projects available.'}</p>}
    </div>
  );
}
