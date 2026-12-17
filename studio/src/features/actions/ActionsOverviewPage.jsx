import { Link } from 'react-router-dom';
import PageHeader from '../../shared/components/layout/PageHeader';
import DataGrid from '../../shared/components/data/DataGrid';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { previewService } from '../preview/previewService';
import { ProjectPicker, useProjectChoice } from '../preview/useProjectChoice';
import { stepType, workflowUsage } from '../screenDesigner/model/workflowOps';
import { triggerText } from '../screenDesigner/actions/stepMeta';

/**
 * Actions across a project's screens (Phase 4). An action (Design JSON "workflow") belongs to one screen
 * and is edited in that screen's designer; this page lists them with what runs them.
 */
export default function ActionsOverviewPage() {
  const choice = useProjectChoice();
  const data = useApiQuery((signal) => previewService.get(choice.projectId, signal), [choice.projectId], { enabled: Boolean(choice.projectId) });
  const screens = data.data?.screens || [];
  const rows = screens.flatMap((s) =>
    (s.design.workflows || []).map((w) => ({
      key: `${s.screenId}:${w.id}`,
      screenId: s.screenId,
      screenName: s.screenName,
      workflow: w,
      triggers: workflowUsage(s.design, w.id).map(triggerText),
    })),
  );
  const columns = [
    { key: 'screen', header: 'Screen', render: (r) => r.screenName },
    {
      key: 'action',
      header: 'Action',
      render: (r) => (
        <Link
          to={`/projects/${choice.projectId}/screens/${r.screenId}/designer?mode=actions&action=${encodeURIComponent(r.workflow.id)}`}
          className="fw-semibold"
        >
          {r.workflow.name}
        </Link>
      ),
    },
    { key: 'runs', header: 'Runs when', render: (r) => (r.triggers.length ? r.triggers.join(', ') : <span className="text-muted">No trigger</span>) },
    {
      key: 'steps',
      header: 'Steps',
      render: (r) => (
        <span title={(r.workflow.nodes || []).map((n) => stepType(n.action).label).join(' → ')}>
          {(r.workflow.nodes || []).length}
          <span className="text-muted ms-2 small">{[...new Set((r.workflow.nodes || []).map((n) => stepType(n.action).label))].slice(0, 4).join(', ')}</span>
        </span>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Actions' }]}
        title="Actions"
        subtitle="What happens when a button is pressed, a value changes or a screen opens. Actions are edited in each screen's designer."
      />
      <div className="surface-card">
        <div className="grid-toolbar">
          <ProjectPicker choice={choice} />
          <span className="text-muted small ms-auto">
            {rows.length} action{rows.length === 1 ? '' : 's'} on {screens.length} screen{screens.length === 1 ? '' : 's'} with a saved design
          </span>
        </div>
        <ErrorAlert error={data.error} title="Could not load actions" onRetry={data.reload} retrying={data.loading} />
        <DataGrid
          columns={columns}
          rows={rows}
          rowKey="key"
          loading={data.loading}
          emptyIcon="bi-diagram-3"
          emptyText="No actions yet. Open a screen in the designer and choose Actions."
        />
      </div>
    </>
  );
}
