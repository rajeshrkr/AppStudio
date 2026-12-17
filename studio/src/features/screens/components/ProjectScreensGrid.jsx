import { useState } from 'react';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { screenService } from '../screenService';
import { useApiQuery } from '../../../shared/hooks/useApiQuery';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue';
import { useToast } from '../../../shared/components/feedback/ToastContext';
import DataGrid from '../../../shared/components/data/DataGrid';
import GridToolbar from '../../../shared/components/data/GridToolbar';
import Pagination from '../../../shared/components/data/Pagination';
import StatusBadge from '../../../shared/components/data/StatusBadge';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { DEFAULT_PAGE_SIZE, formatDate } from '../../../shared/utils/format';

/**
 * Screens grid. With projectId: screens of that project. Without: all screens, optionally
 * filtered by `filterProjectId`, and a Project column is shown.
 */
export default function ProjectScreensGrid({ projectId, filterProjectId, onChanged, gridHeight, toolbarExtra }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = user?.role === 'Project Manager';
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const scoped = Boolean(projectId);

  const { data, loading, error, reload } = useApiQuery(
    (signal) => {
      const filters = { page, pageSize: DEFAULT_PAGE_SIZE, search: debouncedSearch, status };
      return scoped ? screenService.listForProject(projectId, filters, signal) : screenService.listAll({ ...filters, projectId: filterProjectId }, signal);
    },
    [projectId, filterProjectId, page, debouncedSearch, status],
  );

  const [lastFilterProject, setLastFilterProject] = useState(filterProjectId);
  if (lastFilterProject !== filterProjectId) {
    setLastFilterProject(filterProjectId);
    setPage(1);
  }

  const confirmDelete = async () => {
    setDeleting(true);
    setActionError(null);
    try {
      await screenService.remove(pendingDelete.screenId);
      toast.success(`Screen "${pendingDelete.screenName}" was deleted.`);
      setPendingDelete(null);
      if (data?.items.length === 1 && page > 1) setPage(page - 1);
      else reload();
      onChanged?.();
    } catch (err) {
      setPendingDelete(null);
      setActionError(err);
    } finally {
      setDeleting(false);
    }
  };

  const base = (r) => `/projects/${r.projectId}/screens/${r.screenId}`;
  const columns = [
    { key: 'screenId', header: 'Screen ID', className: 'col-id' },
    {
      key: 'screenName',
      header: 'Screen Name',
      render: (r) => (
        <Link className="entity-link" to={`${base(r)}/designer`}>
          {r.screenName}
        </Link>
      ),
    },
    ...(scoped
      ? []
      : [
          {
            key: 'projectName',
            header: 'Project',
            render: (r) => (
              <Link to={`/projects/${r.projectId}`} className="text-decoration-none">
                {r.projectName} (ID: {r.projectId})
              </Link>
            ),
          },
        ]),
    {
      key: 'description',
      header: 'Description',
      render: (r) => (
        <div className="cell-truncate" title={r.description || ''}>
          {r.description || '—'}
        </div>
      ),
    },
    { key: 'screenType', header: 'Type' },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'lastUpdated', header: 'Last Updated', render: (r) => formatDate(r.lastUpdated) },
    {
      key: 'actions',
      header: 'Actions',
      className: 'col-actions',
      render: (r) => (
        <>
          <button
            type="button"
            className="row-action view"
            title="Open designer"
            aria-label={`Open designer for ${r.screenName}`}
            onClick={() => navigate(`${base(r)}/designer`)}
            disabled={deleting}
          >
            <i className="bi bi-eye" />
          </button>
          {canManage && <button
            type="button"
            className="row-action"
            title="Edit"
            aria-label={`Edit ${r.screenName}`}
            onClick={() => navigate(`${base(r)}/edit`)}
            disabled={deleting}
          >
            <i className="bi bi-pencil" />
          </button>}
          {canManage && <button
            type="button"
            className="row-action danger"
            title="Delete"
            aria-label={`Delete ${r.screenName}`}
            onClick={() => setPendingDelete(r)}
            disabled={deleting}
          >
            <i className="bi bi-trash" />
          </button>}
        </>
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
        searchPlaceholder="Search screens"
        status={status}
        onStatusChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
      >
        {toolbarExtra}
      </GridToolbar>
      {(error || actionError) && (
        <div className="grid-alerts">
          <ErrorAlert error={error} title="Could not load screens" onRetry={reload} retrying={loading} />
          <ErrorAlert error={actionError} title="Delete failed" onDismiss={() => setActionError(null)} />
        </div>
      )}
      <DataGrid
        columns={columns}
        rows={data?.items}
        rowKey="screenId"
        loading={loading}
        height={gridHeight}
        emptyIcon="bi-phone"
        emptyText={debouncedSearch || status ? 'No screens match your filters.' : 'No screens yet. Click "New Screen" to add one.'}
        caption="Screens"
      />
      <Pagination pagination={data?.pagination} onPageChange={setPage} itemLabel="screens" disabled={loading} />

      <ConfirmDialog
        show={Boolean(pendingDelete)}
        title="Delete screen"
        confirmLabel="Delete Screen"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      >
        Delete screen <strong>{pendingDelete?.screenName}</strong> (ID {pendingDelete?.screenId}) from <strong>{pendingDelete?.projectName}</strong>? The action
        is recorded in the audit log.
      </ConfirmDialog>
    </>
  );
}
