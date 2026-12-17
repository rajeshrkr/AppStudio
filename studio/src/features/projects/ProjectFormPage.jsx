import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { projectService } from './projectService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import FormField from '../../shared/components/form/FormField';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import LoadingOverlay, { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import { STATUS_OPTIONS } from '../../shared/utils/format';
import { normalizeLocationPolicy, usesLocationRuntime } from '@app-template/shared/locationPolicy';
import { REQUIREMENT_OPTIONS, TRACKING_OPTIONS } from './locationSettings';

const NAME_MAX = 150;
const DESCRIPTION_MAX = 1000;
const EMPTY_FORM = { projectName: '', description: '', status: 'Active' };

function validate(form) {
  const errors = {};
  const name = form.projectName.trim();
  if (!name) errors.projectName = 'Project name is required.';
  else if (name.length > NAME_MAX) errors.projectName = `Project name must be ${NAME_MAX} characters or fewer.`;
  if (form.description.length > DESCRIPTION_MAX) errors.description = `Description must be ${DESCRIPTION_MAX} characters or fewer.`;
  if (!STATUS_OPTIONS.includes(form.status)) errors.status = 'Select a status.';
  return errors;
}

export default function ProjectFormPage() {
  const { projectId } = useParams();
  const isEdit = Boolean(projectId);
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Location & Tracking at create (Increment 76); procedures are chosen later in Settings, once SQL is connected.
  const [location, setLocation] = useState({ requirement: 'none', geofence: false, tracking: 'off', background: false });

  const existing = useApiQuery((signal) => projectService.get(projectId, signal), [projectId], { enabled: isEdit });

  useEffect(() => {
    if (existing.data) {
      setForm({ projectName: existing.data.projectName, description: existing.data.description || '', status: existing.data.status });
    }
  }, [existing.data]);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setSaveError(null);
    const body = { projectName: form.projectName.trim(), description: form.description.trim() || null, status: form.status };
    // Location & Tracking: saved with the new project (device settings); procedures are chosen later in Settings.
    const policy = normalizeLocationPolicy({
      requirement: location.requirement,
      geofence: { enabled: location.geofence && location.requirement !== 'none' },
      tracking: { mode: location.tracking, background: location.tracking !== 'off' && location.background },
    });
    const withLocation = !isEdit && usesLocationRuntime(policy);
    if (withLocation) body.locationPolicy = policy;
    try {
      const saved = isEdit ? await projectService.update(projectId, { ...body, rowVersion: existing.data.rowVersion }) : await projectService.create(body);
      const savedId = saved?.projectId ?? (isEdit ? projectId : null);
      if (!savedId) {
        // Saved, but the server did not return the project (see database/hotfix/2026-10-29_AuditLog_Insertsp_NoResultSet.sql).
        toast.success('Project saved. Open it from the project list.');
        navigate('/projects', { replace: true });
        return;
      }
      if (withLocation) {
        toast.success(`Project "${saved.projectName}" created (ID ${savedId}). Location & Tracking saved; the Project Manager chooses its stored procedures in Settings.`);
        navigate(`/projects/${savedId}`, { replace: true });
        return;
      }
      toast.success(isEdit ? 'Project updated.' : `Project "${saved.projectName}" created (ID ${savedId}).`);
      navigate(`/projects/${savedId}`, { replace: true });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setSaveError(err);
      setSaving(false);
    }
  };

  const projectLabel = existing.data?.projectName || `Project ${projectId}`;
  const breadcrumbs = isEdit
    ? [{ label: 'Projects', to: '/projects' }, { label: projectLabel, to: `/projects/${projectId}` }, { label: 'Edit' }]
    : [{ label: 'Projects', to: '/projects' }, { label: 'New Project' }];

  return (
    <>
      <PageHeader
        breadcrumbs={breadcrumbs}
        title={isEdit ? 'Edit Project' : 'Create Project'}
        subtitle={isEdit ? `Update project details for ID ${projectId}` : 'Create a new mobile app project'}
      />
      <ErrorAlert error={existing.error} title="Could not load project" onRetry={existing.reload} retrying={existing.loading} />

      <div className="surface-card form-card">
        <div className="card-section">
          {isEdit && existing.loading && !existing.data ? (
            <InlineLoading text="Loading project..." />
          ) : (
            <form onSubmit={onSubmit} noValidate>
              <ErrorAlert error={saveError} title={saveError?.status === 409 ? 'Conflict' : 'Save failed'} onDismiss={() => setSaveError(null)} />
              <fieldset disabled={saving || (isEdit && !existing.data)}>
                <FormField
                  id="projectName"
                  label="Project Name"
                  required
                  placeholder="Enter project name"
                  value={form.projectName}
                  onChange={update('projectName')}
                  error={errors.projectName}
                  maxLength={NAME_MAX}
                  autoFocus
                />
                <FormField
                  id="description"
                  label="Description"
                  as="textarea"
                  rows={3}
                  placeholder="Enter project description"
                  value={form.description}
                  onChange={update('description')}
                  error={errors.description}
                  maxLength={DESCRIPTION_MAX}
                  help={`${form.description.length}/${DESCRIPTION_MAX} characters`}
                />
                <div className="row">
                  <div className="col-sm-6">
                    <FormField
                      id="status"
                      label="Status"
                      required
                      as="select"
                      options={STATUS_OPTIONS}
                      value={form.status}
                      onChange={update('status')}
                      error={errors.status}
                    />
                  </div>
                  {isEdit && existing.data && (
                    <div className="col-sm-6">
                      <div className="mb-3">
                        <span className="form-label d-block">Current Version</span>
                        <div className="form-control-plaintext">
                          {existing.data.currentVersion} <span className="text-muted small">(change on the Versions tab)</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </fieldset>
              {!isEdit && (
                <fieldset className="mt-2">
                  <legend className="h6 mb-2">
                    <i className="bi bi-geo-alt me-2" aria-hidden="true" />
                    Location &amp; Tracking
                  </legend>
                  <div className="row g-3">
                    <div className="col-sm-6">
                      <label className="form-label" htmlFor="loc-requirement">
                        Location requirement
                      </label>
                      <select
                        id="loc-requirement"
                        className="form-select"
                        value={location.requirement}
                        onChange={(e) => setLocation((l) => ({ ...l, requirement: e.target.value, geofence: e.target.value === 'none' ? false : l.geofence }))}
                      >
                        {REQUIREMENT_OPTIONS.map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <div className="form-text">{REQUIREMENT_OPTIONS.find(([v]) => v === location.requirement)[2]}</div>
                      <div className="form-check mt-2">
                        <input
                          id="loc-geofence-new"
                          type="checkbox"
                          className="form-check-input"
                          disabled={location.requirement === 'none'}
                          checked={location.geofence}
                          onChange={(e) => setLocation((l) => ({ ...l, geofence: e.target.checked }))}
                        />
                        <label className="form-check-label" htmlFor="loc-geofence-new">
                          Only inside approved areas (geofence, e.g. attendance)
                        </label>
                      </div>
                    </div>
                    <div className="col-sm-6">
                      <label className="form-label" htmlFor="loc-tracking">
                        Tracking mode
                      </label>
                      <select id="loc-tracking" className="form-select" value={location.tracking} onChange={(e) => setLocation((l) => ({ ...l, tracking: e.target.value }))}>
                        {TRACKING_OPTIONS.map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <div className="form-text">{TRACKING_OPTIONS.find(([v]) => v === location.tracking)[2]}</div>
                      <div className="form-check mt-2">
                        <input
                          id="loc-background-new"
                          type="checkbox"
                          className="form-check-input"
                          disabled={location.tracking === 'off'}
                          checked={location.background}
                          onChange={(e) => setLocation((l) => ({ ...l, background: e.target.checked }))}
                        />
                        <label className="form-check-label" htmlFor="loc-background-new">
                          Background tracking (e.g. vehicle tracking)
                        </label>
                      </div>
                    </div>
                  </div>
                  <div className="form-text">
                    The Project Manager chooses the stored procedures for approved areas and GPS points later, in Settings &gt; Location &amp; Tracking (after the SQL connection is added).
                  </div>
                </fieldset>
              )}
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-light-cancel"
                  onClick={() => navigate(isEdit ? `/projects/${projectId}` : '/projects')}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving || (isEdit && !existing.data)}>
                  {saving && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
                  Save Project
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      <LoadingOverlay show={saving} title="Saving..." />
    </>
  );
}
