import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { gatewayService, ACCESS_TYPES } from './gatewayService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useAuth } from '../../shared/auth/AuthContext';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import DataGrid from '../../shared/components/data/DataGrid';
import GridToolbar from '../../shared/components/data/GridToolbar';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../shared/components/feedback/ConfirmDialog';
import { formatDate } from '../../shared/utils/format';
import { AccessBadge, EnvironmentBadge, RiskBadge, RolesList } from './components/OperationBadges';

/**
 * Gateway operation registry (FR-BND-006). Everyone can browse it to bind data sources;
 * only Administrators register, change or unregister operations (OD-01).
 */
export default function GatewayOperationListPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [search, setSearch] = useState('');
  const [environment, setEnvironment] = useState('');
  const [accessType, setAccessType] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState(null);
  const debouncedSearch = useDebouncedValue(search);

  const { data, loading, error, reload } = useApiQuery(
    (signal) => gatewayService.list({ search: debouncedSearch, environment, accessType }, signal),
    [debouncedSearch, environment, accessType],
  );
  const envs = useApiQuery((signal) => gatewayService.environments(signal), []);

  const confirmDelete = async () => {
    setDeleting(true);
    setActionError(null);
    try {
      await gatewayService.remove(pendingDelete.operationId);
      toast.success(`"${pendingDelete.operationKey}" (${pendingDelete.environment}) was unregistered.`);
      setPendingDelete(null);
      reload();
    } catch (err) {
      setPendingDelete(null);
      setActionError(err);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'operationKey',
      header: 'Operation',
      render: (r) => (
        <Link className="entity-link" to={`/data-sources/${r.operationId}`}>
          {r.operationKey}
        </Link>
      ),
    },
    {
      key: 'procedureName',
      header: 'Procedure',
      render: (r) => (
        <code className="cell-truncate d-block" title={r.procedureName}>
          {r.procedureName}
        </code>
      ),
    },
    { key: 'environment', header: 'Environment', render: (r) => <EnvironmentBadge environment={r.environment} /> },
    { key: 'accessType', header: 'Access', render: (r) => <AccessBadge accessType={r.accessType} /> },
    { key: 'riskLevel', header: 'Risk', render: (r) => <RiskBadge riskLevel={r.riskLevel} /> },
    { key: 'allowedRoles', header: 'Allowed roles', render: (r) => <RolesList roles={r.allowedRoles} /> },
    {
      key: 'fields',
      header: 'Fields',
      render: (r) => (r.hasResultSchema ? <span title="Result-set fields stored">{r.schemaSource}</span> : <span className="text-muted">Not discovered</span>),
    },
    { key: 'updated', header: 'Updated', render: (r) => formatDate(r.updatedDate || r.createdDate) },
    {
      key: 'actions',
      header: 'Actions',
      className: 'col-actions',
      render: (r) => (
        <>
          <button
            type="button"
            className="row-action view"
            title="View"
            aria-label={`View ${r.operationKey}`}
            onClick={() => navigate(`/data-sources/${r.operationId}`)}
          >
            <i className="bi bi-eye" />
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                className="row-action"
                title="Edit"
                aria-label={`Edit ${r.operationKey}`}
                onClick={() => navigate(`/data-sources/${r.operationId}/edit`)}
                disabled={deleting}
              >
                <i className="bi bi-pencil" />
              </button>
              <button
                type="button"
                className="row-action danger"
                title="Unregister"
                aria-label={`Unregister ${r.operationKey}`}
                onClick={() => setPendingDelete(r)}
                disabled={deleting}
              >
                <i className="bi bi-trash" />
              </button>
            </>
          )}
        </>
      ),
    },
  ];

  const unconfigured = (envs.data?.items || []).filter((e) => !e.configured);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Data Sources' }]}
        title="Data Sources"
        subtitle="Registered gateway operations: the only stored procedures screens and apps can run"
        actions={
          isAdmin && (
            <Link to="/data-sources/new" className="btn btn-primary">
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              Register Operation
            </Link>
          )
        }
      />
      <ErrorAlert error={error} title="Could not load gateway operations" onRetry={reload} retrying={loading} />
      <ErrorAlert error={actionError} title="Unregister failed" onDismiss={() => setActionError(null)} />
      {!isAdmin && (
        <div className="info-strip mb-2">
          <i className="bi bi-info-circle me-1" aria-hidden="true" />
          Only Administrators can register operations or change their classification. Bind registered operations to screens in the Screen Designer.
        </div>
      )}
      {unconfigured.length > 0 && (
        <div className="info-strip mb-2">
          <i className="bi bi-hdd-network me-1" aria-hidden="true" />
          {unconfigured.map((e) => e.name).join(' and ')} business database {unconfigured.length === 1 ? 'is' : 'are'} not configured on the server; operations
          there cannot run.
        </div>
      )}

      <div className="surface-card">
        <GridToolbar search={search} onSearchChange={setSearch} searchPlaceholder="Search by operation or procedure">
          <select
            className="form-select form-select-sm"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            aria-label="Filter by environment"
          >
            <option value="">All environments</option>
            <option value="Development">Development</option>
            <option value="Testing">Testing</option>
          </select>
          <select className="form-select form-select-sm" value={accessType} onChange={(e) => setAccessType(e.target.value)} aria-label="Filter by access">
            <option value="">Read and write</option>
            {ACCESS_TYPES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </GridToolbar>
        <DataGrid
          columns={columns}
          rows={data?.items}
          rowKey="operationId"
          loading={loading}
          emptyIcon="bi-database"
          emptyText={debouncedSearch || environment || accessType ? 'No operations match your filters.' : 'No gateway operations are registered yet.'}
          caption="Gateway operations"
        />
      </div>

      <ConfirmDialog
        show={Boolean(pendingDelete)}
        title="Unregister operation"
        confirmLabel="Unregister"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      >
        Unregister <strong>{pendingDelete?.operationKey}</strong> in {pendingDelete?.environment}? The gateway stops running it immediately, and screens bound
        to it fail validation until it is registered again. The procedure itself is not changed.
      </ConfirmDialog>
    </>
  );
}
