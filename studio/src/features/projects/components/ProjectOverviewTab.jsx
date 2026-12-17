import { formatDateTime } from '../../../shared/utils/format';
import StatusBadge from '../../../shared/components/data/StatusBadge';

export default function ProjectOverviewTab({ project }) {
  const rows = [
    ['Project ID', project.projectId],
    ['Project Name', project.projectName],
    ['Description', project.description || '—'],
    ['Current Version', project.currentVersion],
    ['Status', <StatusBadge key="s" status={project.status} />],
    ['Screens', project.screenCount],
    ['Created By', project.createdBy],
    ['Created Date', formatDateTime(project.createdDate)],
    ['Last Updated By', project.updatedBy || '—'],
    ['Last Updated', formatDateTime(project.lastUpdated)],
  ];
  return (
    <dl className="detail-list py-2">
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: 'contents' }}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
