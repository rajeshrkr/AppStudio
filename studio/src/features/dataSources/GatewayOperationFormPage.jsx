import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { gatewayService, ACCESS_TYPES, RISK_LEVELS, ROLES, envKeyOf } from './gatewayService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useAuth } from '../../shared/auth/AuthContext';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import FormField from '../../shared/components/form/FormField';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import { typeLabel } from './components/ParameterInputs';

const KEY_PATTERN = /^[a-z][a-z0-9._-]{2,99}$/;
const EMPTY = {
  operationKey: '',
  procedureName: '',
  environment: 'Development',
  accessType: 'Read',
  riskLevel: 'Unclassified',
  allowedRoles: ['Developer', 'Admin'],
  timeoutSeconds: 30,
};

/** Suggests an identifier from a procedure name: dbo.MobileCodeSample_WorkOrder_Listsp -> workorder.list */
export function suggestKey(procedureName) {
  const name = String(procedureName || '')
    .split('.')
    .pop()
    .replace(/sp$/, '')
    .replace(/^(usp_|sp_|MobileCode[A-Za-z]*_)/i, '');
  const parts = name.split('_').filter(Boolean);
  if (parts.length === 0) return '';
  const action = parts.length > 1 ? parts.pop() : 'run';
  return `${parts.join('-')}.${action}`.toLowerCase().replace(/[^a-z0-9._-]/g, '');
}

function validate(form) {
  const errors = {};
  if (!KEY_PATTERN.test(form.operationKey)) errors.operationKey = 'Lowercase letters, digits, dots, hyphens or underscores, starting with a letter (3-100).';
  if (!form.procedureName) errors.procedureName = 'Choose a procedure.';
  if (!form.allowedRoles.length) errors.allowedRoles = 'Choose at least one allowed role.';
  const t = Number(form.timeoutSeconds);
  if (!Number.isInteger(t) || t < 1 || t > 30) errors.timeoutSeconds = 'Between 1 and 30 seconds.';
  return errors;
}

/** Register or change a gateway operation (Administrator). Discovery lists procedures; registering is the approval (OD-01). */
export default function GatewayOperationFormPage() {
  const { operationId } = useParams();
  const isEdit = Boolean(operationId);
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [procSearch, setProcSearch] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);

  const existing = useApiQuery((signal) => gatewayService.get(operationId, signal), [operationId], { enabled: isEdit && isAdmin });
  const envKey = envKeyOf(form.environment);
  const procedures = useApiQuery((signal) => gatewayService.procedures(envKey, signal), [envKey], { enabled: isAdmin });
  const params = useApiQuery((signal) => gatewayService.procedureParameters(envKey, form.procedureName, signal), [envKey, form.procedureName], {
    enabled: isAdmin && Boolean(form.procedureName),
  });

  useEffect(() => {
    if (existing.data) {
      const o = existing.data;
      setForm({
        operationKey: o.operationKey,
        procedureName: o.procedureName,
        environment: o.environment,
        accessType: o.accessType,
        riskLevel: o.riskLevel,
        allowedRoles: o.allowedRoles,
        timeoutSeconds: o.timeoutSeconds,
      });
      setKeyTouched(true);
    }
  }, [existing.data]);

  const filtered = useMemo(() => {
    const q = procSearch.trim().toLowerCase();
    return (procedures.data?.items || []).filter((p) => !q || p.procedureName.toLowerCase().includes(q));
  }, [procedures.data, procSearch]);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const chooseProcedure = (name) => {
    setForm((f) => ({ ...f, procedureName: name, operationKey: keyTouched ? f.operationKey : suggestKey(name) }));
    setErrors((e) => ({ ...e, procedureName: undefined, operationKey: undefined }));
  };
  const toggleRole = (role) =>
    set('allowedRoles', form.allowedRoles.includes(role) ? form.allowedRoles.filter((r) => r !== role) : [...form.allowedRoles, role]);

  const onSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    setSaveError(null);
    const body = { ...form, timeoutSeconds: Number(form.timeoutSeconds) };
    try {
      const saved = isEdit ? await gatewayService.update(operationId, { ...body, rowVersion: existing.data.rowVersion }) : await gatewayService.create(body);
      toast.success(isEdit ? `"${saved.operationKey}" updated.` : `"${saved.operationKey}" registered for ${saved.environment}.`);
      navigate(`/data-sources/${saved.operationId}`, { replace: true });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setSaveError(err);
      setSaving(false);
    }
  };

  const crumbs = [
    { label: 'Data Sources', to: '/data-sources' },
    { label: isEdit ? existing.data?.operationKey || `Operation ${operationId}` : 'Register Operation' },
  ];
  if (!isAdmin) {
    return (
      <>
        <PageHeader breadcrumbs={crumbs} title={isEdit ? 'Edit Operation' : 'Register Operation'} />
        <div className="surface-card card-section">
          <i className="bi bi-shield-lock me-1" aria-hidden="true" />
          Only Administrators can register or change gateway operations.
        </div>
      </>
    );
  }

  const writeWontRun = form.accessType === 'Write' && form.riskLevel !== 'Low';
  return (
    <>
      <PageHeader
        breadcrumbs={crumbs}
        title={isEdit ? 'Edit Operation' : 'Register Operation'}
        subtitle="Discovery only lists procedures; nothing runs until it is registered here (FR-BND-006)."
      />
      <ErrorAlert error={existing.error} title="Could not load the operation" onRetry={existing.reload} retrying={existing.loading} />
      <div className="surface-card form-card form-card-wide">
        <div className="card-section">
          {isEdit && existing.loading && !existing.data ? (
            <InlineLoading text="Loading operation..." />
          ) : (
            <form onSubmit={onSubmit} noValidate>
              <ErrorAlert error={saveError} title={saveError?.status === 409 ? 'Conflict' : 'Save failed'} onDismiss={() => setSaveError(null)} />
              <fieldset disabled={saving}>
                <div className="row g-3">
                  <div className="col-lg-6">
                    <FormField
                      id="environment"
                      label="Environment"
                      required
                      as="select"
                      options={['Development', 'Testing']}
                      value={form.environment}
                      onChange={(e) => {
                        set('environment', e.target.value);
                        set('procedureName', '');
                      }}
                      help="Production is not available in the POC."
                    />
                    <div className="mb-3">
                      <label htmlFor="procSearch" className="form-label">
                        Procedure<span className="required-mark">*</span>
                      </label>
                      <input
                        id="procSearch"
                        type="search"
                        className="form-control form-control-sm mb-1"
                        placeholder="Filter procedures visible to the gateway login"
                        value={procSearch}
                        onChange={(e) => setProcSearch(e.target.value)}
                      />
                      <ErrorAlert error={procedures.error} title="Could not list procedures" onRetry={procedures.reload} retrying={procedures.loading} />
                      <div className={`proc-list ${errors.procedureName ? 'is-invalid' : ''}`} role="listbox" aria-label="Procedures">
                        {procedures.loading && <InlineLoading text="Discovering procedures..." />}
                        {!procedures.loading &&
                          filtered.map((p) => (
                            <button
                              type="button"
                              key={p.procedureName}
                              role="option"
                              aria-selected={form.procedureName === p.procedureName}
                              className={`proc-item ${form.procedureName === p.procedureName ? 'active' : ''}`}
                              onClick={() => chooseProcedure(p.procedureName)}
                            >
                              <code>{p.procedureName}</code>
                              {p.registeredAs.length > 0 ? (
                                <span className="proc-registered">registered: {p.registeredAs.join(', ')}</span>
                              ) : (
                                <span className="proc-unregistered">not registered</span>
                              )}
                            </button>
                          ))}
                        {!procedures.loading && !procedures.error && filtered.length === 0 && <div className="grid-empty">No procedures match.</div>}
                      </div>
                      {errors.procedureName && <div className="invalid-feedback d-block">{errors.procedureName}</div>}
                    </div>
                  </div>
                  <div className="col-lg-6">
                    <FormField
                      id="operationKey"
                      label="Operation identifier"
                      required
                      value={form.operationKey}
                      onChange={(e) => {
                        setKeyTouched(true);
                        set('operationKey', e.target.value.trim());
                      }}
                      error={errors.operationKey}
                      help="Designs and apps refer to the operation by this name, e.g. workorders.list."
                      maxLength={100}
                    />
                    <div className="row g-2">
                      <div className="col-sm-6">
                        <FormField
                          id="accessType"
                          label="Classification"
                          required
                          as="select"
                          options={ACCESS_TYPES}
                          value={form.accessType}
                          onChange={(e) => set('accessType', e.target.value)}
                        />
                      </div>
                      <div className="col-sm-6">
                        <FormField
                          id="riskLevel"
                          label="Risk level"
                          required
                          as="select"
                          options={RISK_LEVELS}
                          value={form.riskLevel}
                          onChange={(e) => set('riskLevel', e.target.value)}
                        />
                      </div>
                    </div>
                    {writeWontRun && (
                      <div className="alert alert-warning py-1 px-2 small">
                        Write operations run only when classified Low risk in the POC (CLR-003). This one will be refused.
                      </div>
                    )}
                    {form.accessType === 'Read' && (
                      <div className="form-text mt-n2 mb-2">
                        Read operations always run inside a transaction that is rolled back, so they cannot persist changes.
                      </div>
                    )}
                    <fieldset className="mb-3">
                      <legend className="form-label">
                        Allowed roles<span className="required-mark">*</span>
                      </legend>
                      {ROLES.map((r) => (
                        <div className="form-check" key={r.value}>
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id={`role-${r.value}`}
                            checked={form.allowedRoles.includes(r.value)}
                            onChange={() => toggleRole(r.value)}
                          />
                          <label className="form-check-label" htmlFor={`role-${r.value}`}>
                            {r.value} <span className="text-muted small">— {r.help}</span>
                          </label>
                        </div>
                      ))}
                      {errors.allowedRoles && <div className="invalid-feedback d-block">{errors.allowedRoles}</div>}
                    </fieldset>
                    <FormField
                      id="timeoutSeconds"
                      label="Timeout (seconds)"
                      required
                      type="number"
                      min={1}
                      max={30}
                      value={form.timeoutSeconds}
                      onChange={(e) => set('timeoutSeconds', e.target.value)}
                      error={errors.timeoutSeconds}
                      help="1-30 s (NFR-005). Calls that take longer are cancelled."
                    />
                  </div>
                </div>
                {form.procedureName && (
                  <div className="mt-2">
                    <h2 className="section-title">Parameters of {form.procedureName}</h2>
                    {params.loading && <InlineLoading text="Reading parameters..." />}
                    <ErrorAlert error={params.error} title="Could not read the parameters" />
                    {params.data && (
                      <div className="param-chips">
                        {params.data.parameters.length === 0 && <span className="text-muted small">No parameters.</span>}
                        {params.data.parameters.map((p) => (
                          <span key={p.name} className="param-chip">
                            @{p.name} <span className="param-type">{typeLabel(p)}</span>
                            {p.direction !== 'in' && <span className="param-type"> · {p.direction}</span>}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </fieldset>
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-light-cancel"
                  onClick={() => navigate(isEdit ? `/data-sources/${operationId}` : '/data-sources')}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving || (isEdit && !existing.data)}>
                  {saving && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
                  {isEdit ? 'Save Changes' : 'Register Operation'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
