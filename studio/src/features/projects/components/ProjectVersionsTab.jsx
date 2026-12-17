import { useState } from 'react';
import { projectService } from '../projectService';
import { useApiQuery } from '../../../shared/hooks/useApiQuery';
import { useToast } from '../../../shared/components/feedback/ToastContext';
import DataGrid from '../../../shared/components/data/DataGrid';
import ErrorAlert from '../../../shared/components/feedback/ErrorAlert';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import FormField from '../../../shared/components/form/FormField';
import { formatDateTime } from '../../../shared/utils/format';
import ExportProjectDialog from '../../exports/ExportProjectDialog';

const BUMP_OPTIONS = [
  { value: 'Patch', label: 'Patch (x.y.Z) - fixes' },
  { value: 'Minor', label: 'Minor (x.Y.0) - new screens/features' },
  { value: 'Major', label: 'Major (X.0.0) - breaking changes' },
];

function previewNext(current, bump) {
  let [ma, mi, pa] = String(current)
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  if (bump === 'Major') {
    ma += 1;
    mi = 0;
    pa = 0;
  } else if (bump === 'Minor') {
    mi += 1;
    pa = 0;
  } else {
    pa += 1;
  }
  return `${ma}.${mi}.${pa}`;
}

/** Version grid columns; snapshot = design versions + settings recorded with the version (FR-SCR-004). */
function versionColumns(onExport) {
  return [
    {
      key: 'versionNumber',
      header: 'Version',
      render: (r) => (
        <span className="fw-semibold">
          {r.versionNumber}
          {r.isCurrent && <span className="status-badge status-active ms-2">Current</span>}
        </span>
      ),
    },
    {
      key: 'releaseNotes',
      header: 'Release Notes',
      render: (r) => (
        <div className="cell-truncate" title={r.releaseNotes || ''}>
          {r.releaseNotes || '—'}
        </div>
      ),
    },
    {
      key: 'snapshot',
      header: 'Snapshot',
      render: (r) =>
        r.hasSnapshot ? (
          <span title="Screens with a saved design / screens in the version">
            {r.snapshotDesignCount} / {r.snapshotScreenCount} screens designed
          </span>
        ) : (
          <span className="text-muted" title="Created before design snapshots existed">
            No snapshot
          </span>
        ),
    },
    { key: 'createdBy', header: 'Created By' },
    { key: 'createdDate', header: 'Created', render: (r) => formatDateTime(r.createdDate) },
    {
      key: 'actions',
      header: 'Actions',
      className: 'col-actions',
      render: (r) => (
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          disabled={!r.hasSnapshot || r.snapshotDesignCount === 0}
          onClick={() => onExport(r)}
          title={r.snapshotDesignCount ? `Export version ${r.versionNumber} reproducibly` : 'This version has no saved designs to export'}
        >
          <i className="bi bi-box-arrow-down me-1" aria-hidden="true" />
          Export
        </button>
      ),
    },
  ];
}

export default function ProjectVersionsTab({ project, onVersionCreated }) {
  const toast = useToast();
  const versions = useApiQuery((signal) => projectService.listVersions(project.projectId, signal), [project.projectId]);
  const [form, setForm] = useState({ bumpType: 'Minor', releaseNotes: '' });
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [exportVersion, setExportVersion] = useState(null);
  const next = previewNext(project.currentVersion, form.bumpType);

  const create = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const v = await projectService.createVersion(project.projectId, { bumpType: form.bumpType, releaseNotes: form.releaseNotes.trim() || null });
      toast.success(`Version ${v.versionNumber} created.`);
      setForm({ bumpType: 'Minor', releaseNotes: '' });
      versions.reload();
      onVersionCreated();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  };

  return (
    <>
      <div className="card-section border-bottom">
        <ErrorAlert error={saveError} title="Could not create version" onDismiss={() => setSaveError(null)} />
        <div className="row g-2 align-items-end">
          <div className="col-md-4">
            <FormField
              id="bumpType"
              label="New Version Type"
              as="select"
              options={BUMP_OPTIONS}
              value={form.bumpType}
              onChange={(e) => setForm((f) => ({ ...f, bumpType: e.target.value }))}
              disabled={saving}
              className="mb-0"
            />
          </div>
          <div className="col-md-5">
            <FormField
              id="releaseNotes"
              label="Release Notes"
              placeholder="Optional summary of changes"
              value={form.releaseNotes}
              onChange={(e) => setForm((f) => ({ ...f, releaseNotes: e.target.value }))}
              maxLength={1000}
              disabled={saving}
              className="mb-0"
            />
          </div>
          <div className="col-md-3 d-grid">
            <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)} disabled={saving}>
              <i className="bi bi-tag me-1" aria-hidden="true" />
              Create {next}
            </button>
          </div>
        </div>
      </div>
      {versions.error && (
        <div className="grid-alerts">
          <ErrorAlert error={versions.error} title="Could not load versions" onRetry={versions.reload} retrying={versions.loading} />
        </div>
      )}
      <DataGrid
        columns={versionColumns(setExportVersion)}
        rows={versions.data?.items}
        rowKey="projectVersionId"
        loading={versions.loading}
        emptyIcon="bi-tags"
        emptyText="No versions recorded."
        height="calc(100vh - 560px)"
        caption="Project versions"
      />

      <ExportProjectDialog project={project} version={exportVersion} show={Boolean(exportVersion)} onClose={() => setExportVersion(null)} />
      <ConfirmDialog
        show={confirming}
        title="Create new version"
        variant="primary"
        confirmLabel={`Create ${next}`}
        busy={saving}
        onConfirm={create}
        onCancel={() => setConfirming(false)}
      >
        The project version will change from <strong>{project.currentVersion}</strong> to <strong>{next}</strong>. The version records every screen&apos;s
        current design version and the app settings, so it can be exported again later with identical results. Version history cannot be edited afterwards.
      </ConfirmDialog>
    </>
  );
}
