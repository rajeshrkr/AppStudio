import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { projectService } from './projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import DataGrid from '../../shared/components/data/DataGrid';
import GridToolbar from '../../shared/components/data/GridToolbar';
import Pagination from '../../shared/components/data/Pagination';
import StatusBadge from '../../shared/components/data/StatusBadge';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../shared/components/feedback/ConfirmDialog';
import { DEFAULT_PAGE_SIZE, formatDate } from '../../shared/utils/format';

export default function ProjectListPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState(null);
  const debouncedSearch = useDebouncedValue(search);

  const { data, loading, error, reload } = useApiQuery(
    (signal) => projectService.list({ page, pageSize: DEFAULT_PAGE_SIZE, search: debouncedSearch, status }, signal),
    [page, debouncedSearch, status],
  );

  const onSearch = (value) => {
    setSearch(value);
    setPage(1);
  };
  const onStatus = (value) => {
    setStatus(value);
    setPage(1);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    setActionError(null);
    try {
      await projectService.remove(pendingDelete.projectId);
      toast.success(`Project "${pendingDelete.projectName}" was deleted.`);
      setPendingDelete(null);
      if (data?.items.length === 1 && page > 1) setPage(page - 1);
      else reload();
    } catch (err) {
      setPendingDelete(null);
      setActionError(err);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    { key: 'projectId', header: 'Project ID', className: 'col-id' },
    {
      key: 'projectName',
      header: 'Project Name',
      render: (r) => (
        <Link className="entity-link" to={`/projects/${r.projectId}`}>
          {r.projectName}
        </Link>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      render: (r) => (
        <div className="cell-truncate" title={r.description || ''}>
          {r.description || '—'}
        </div>
      ),
    },
    { key: 'currentVersion', header: 'Version' },
    { key: 'screenCount', header: 'Screens' },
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
            title="View"
            aria-label={`View ${r.projectName}`}
            onClick={() => navigate(`/projects/${r.projectId}`)}
            disabled={deleting}
          >
            <i className="bi bi-eye" />
          </button>
          <button
            type="button"
            className="row-action"
            title="Edit"
            aria-label={`Edit ${r.projectName}`}
            onClick={() => navigate(`/projects/${r.projectId}/edit`)}
            disabled={deleting}
          >
            <i className="bi bi-pencil" />
          </button>
          <button
            type="button"
            className="row-action danger"
            title="Delete"
            aria-label={`Delete ${r.projectName}`}
            onClick={() => setPendingDelete(r)}
            disabled={deleting}
          >
            <i className="bi bi-trash" />
          </button>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Projects' }]}
        title="Projects"
        subtitle="Manage your mobile app projects"
        actions={
          <Link to="/projects/new" className="btn btn-primary">
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            New Project
          </Link>
        }
      />
      <ErrorAlert error={error} title="Could not load projects" onRetry={reload} retrying={loading} />
      <ErrorAlert error={actionError} title="Delete failed" onDismiss={() => setActionError(null)} />

      <div className="surface-card">
        <GridToolbar
          search={search}
          onSearchChange={onSearch}
          searchPlaceholder="Search by name, description or ID"
          status={status}
          onStatusChange={onStatus}
        />
        <DataGrid
          columns={columns}
          rows={data?.items}
          rowKey="projectId"
          loading={loading}
          emptyIcon="bi-folder2-open"
          emptyText={debouncedSearch || status ? 'No projects match your filters.' : 'No projects yet. Click "New Project" to create one.'}
          caption="Projects"
        />
        <Pagination pagination={data?.pagination} onPageChange={setPage} itemLabel="projects" disabled={loading} />
      </div>

      <ConfirmDialog
        show={Boolean(pendingDelete)}
        title="Delete project"
        confirmLabel="Delete Project"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      >
        Delete <strong>{pendingDelete?.projectName}</strong> (ID {pendingDelete?.projectId})? Its {pendingDelete?.screenCount ?? 0} screen(s) will also be
        removed from the Studio. The action is recorded in the audit log.
      </ConfirmDialog>
    </>
  );
}
