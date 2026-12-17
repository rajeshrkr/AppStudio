import { useState } from 'react';
import { Link } from 'react-router-dom';
import { auditService, AUDIT_MODULES } from '../auditService';
import { useApiQuery } from '../../../shared/hooks/useApiQuery';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue';
import DataGrid from '../../../shared/components/data/DataGrid';
import GridToolbar from '../../../shared/components/data/GridToolbar';
import Pagination from '../../../shared/components/data/Pagination';
import StatusBadge from '../../../shared/components/data/StatusBadge';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';
import { formatDateTime } from '../../../shared/utils/format';

const PAGE_SIZE = 25;

function describeDetails(details) {
  if (!details) return '—';
  if (typeof details === 'string') return details;
  return Object.entries(details)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
}

/** Audit log grid; with projectId it is scoped to one project. */
export default function AuditLogGrid({ projectId, gridHeight }) {
  const [search, setSearch] = useState('');
  const [module, setModule] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);

  const { data, loading, error, reload } = useApiQuery(
    (signal) => {
      const filters = { page, pageSize: PAGE_SIZE, search: debouncedSearch, module };
      return projectId ? auditService.listForProject(projectId, filters, signal) : auditService.list(filters, signal);
    },
    [projectId, page, debouncedSearch, module],
  );

  const columns = [
    { key: 'createdDate', header: 'Date / Time', render: (r) => <span className="text-nowrap">{formatDateTime(r.createdDate)}</span> },
    { key: 'userName', header: 'User', render: (r) => r.userName || '—' },
    { key: 'module', header: 'Module' },
    { key: 'action', header: 'Action' },
    { key: 'entity', header: 'Entity', render: (r) => (r.entityType ? `${r.entityType} ${r.entityId ?? ''}` : '—') },
    ...(projectId
      ? []
      : [
          {
            key: 'projectName',
            header: 'Project',
            render: (r) =>
              r.projectId ? (
                <Link to={`/projects/${r.projectId}`} className="text-decoration-none">
                  {r.projectName || `#${r.projectId}`}
                </Link>
              ) : (
                '—'
              ),
          },
        ]),
    { key: 'outcome', header: 'Outcome', render: (r) => <StatusBadge status={r.outcome} /> },
    {
      key: 'details',
      header: 'Details',
      render: (r) => (
        <div className="cell-truncate" title={describeDetails(r.details)}>
          {describeDetails(r.details)}
        </div>
      ),
    },
    {
      key: 'correlationId',
      header: 'Correlation ID',
      render: (r) => (
        <span className="text-mono text-muted" title={r.correlationId || ''}>
          {r.correlationId ? `${r.correlationId.slice(0, 8)}…` : '—'}
        </span>
      ),
    },
  ];

  return (
    <>
      <GridToolbar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search action, entity, details or correlation ID"
      >
        <select
          className="form-select form-select-sm"
          value={module}
          onChange={(e) => {
            setModule(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by module"
        >
          <option value="">All modules</option>
          {AUDIT_MODULES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-sm btn-outline-primary" onClick={reload} disabled={loading} title="Refresh">
          <i className="bi bi-arrow-clockwise" aria-hidden="true" />
          <span className="visually-hidden">Refresh</span>
        </button>
      </GridToolbar>
      {error && (
        <div className="grid-alerts">
          <ErrorAlert error={error} title="Could not load audit log" onRetry={reload} retrying={loading} />
        </div>
      )}
      <DataGrid
        columns={columns}
        rows={data?.items}
        rowKey="auditId"
        loading={loading}
        height={gridHeight}
        emptyIcon="bi-journal"
        emptyText="No audit entries found."
        caption="Audit log"
      />
      <Pagination pagination={data?.pagination} onPageChange={setPage} itemLabel="entries" disabled={loading} />
    </>
  );
}
