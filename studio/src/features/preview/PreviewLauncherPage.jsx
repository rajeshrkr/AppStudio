import { Link } from 'react-router-dom';
import PageHeader from '../../shared/components/layout/PageHeader';
import DataGrid from '../../shared/components/data/DataGrid';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { previewService } from './previewService';
import { ProjectPicker, useProjectChoice } from './useProjectChoice';

/** Sidebar "Preview": choose a project and the screen to start from (browser preview, Phase 4). */
export default function PreviewLauncherPage() {
  const choice = useProjectChoice();
  const data = useApiQuery((signal) => previewService.get(choice.projectId, signal), [choice.projectId], { enabled: Boolean(choice.projectId) });
  const screens = data.data?.screens || [];
  const columns = [
    { key: 'title', header: 'Screen', render: (s) => <span className="fw-semibold">{s.design.screen.title}</span> },
    { key: 'route', header: 'Route', className: 'text-mono', render: (s) => s.design.screen.routeName },
    { key: 'version', header: 'Saved design', render: (s) => `v${s.designVersionNo}` },
    {
      key: 'initial',
      header: 'Initial',
      render: (s) => (s.design.screen.isInitial ? <i className="bi bi-check-circle-fill text-success" aria-label="Initial screen" /> : ''),
    },
    {
      key: 'open',
      header: '',
      className: 'text-end',
      render: (s) => (
        <Link className="btn btn-sm btn-outline-primary" to={`/projects/${choice.projectId}/preview?screen=${s.screenId}`}>
          <i className="bi bi-play-circle me-1" aria-hidden="true" />
          Preview from here
        </Link>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Preview' }]}
        title="Preview"
        subtitle="Run a project's saved screens in the browser with live Development or Testing data."
        actions={
          choice.projectId && screens.length ? (
            <Link className="btn btn-primary" to={`/projects/${choice.projectId}/preview`}>
              <i className="bi bi-play-circle me-1" aria-hidden="true" />
              Preview app
            </Link>
          ) : null
        }
      />
      <div className="surface-card">
        <div className="grid-toolbar">
          <ProjectPicker choice={choice} />
          <span className="text-muted small ms-auto">Device preview on a phone (Expo) follows in Phase 6.</span>
        </div>
        <ErrorAlert error={data.error} title="Could not load screens" onRetry={data.reload} retrying={data.loading} />
        <DataGrid
          columns={columns}
          rows={screens}
          rowKey="screenId"
          loading={data.loading}
          emptyIcon="bi-play-circle"
          emptyText="No saved screen designs in this project yet."
        />
      </div>
    </>
  );
}
