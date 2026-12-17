import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { gatewayService } from './gatewayService';
import { useApiQuery } from '../../shared/hooks/useApiQuery';
import { useAuth } from '../../shared/auth/AuthContext';
import { useToast } from '../../shared/components/feedback/ToastContext';
import PageHeader from '../../shared/components/layout/PageHeader';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import { formatDateTime } from '../../shared/utils/format';
import { AccessBadge, EnvironmentBadge, RiskBadge, RolesList } from './components/OperationBadges';
import ParameterInputs, { toParameterValues, typeLabel } from './components/ParameterInputs';
import ResultSetFieldsEditor from './components/ResultSetFieldsEditor';
import RunOperationPanel from './components/RunOperationPanel';

/** Operation details: registry fields, parameters, result-set fields (FR-BND-004) and a test run. */
export default function GatewayOperationDetailsPage() {
  const { operationId } = useParams();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const op = useApiQuery((signal) => gatewayService.get(operationId, signal), [operationId]);
  const o = op.data;

  const [draft, setDraft] = useState(null); // edited / discovered field list, not yet saved
  const [draftSource, setDraftSource] = useState('Manual');
  const [sampleValues, setSampleValues] = useState({});
  const [samples, setSamples] = useState(null);
  const [busy, setBusy] = useState(null);
  const [fieldError, setFieldError] = useState(null);

  useEffect(() => {
    setDraft(null);
    setSamples(null);
  }, [o?.operationId]);

  const discover = async () => {
    setBusy('discover');
    setFieldError(null);
    try {
      const r = await gatewayService.discoverSchema(o.operationId, toParameterValues(o.parameters, sampleValues));
      setDraft(r.resultSets);
      setDraftSource('Discovered');
      setSamples(r.samples);
    } catch (err) {
      setFieldError(err);
    } finally {
      setBusy(null);
    }
  };
  const saveFields = async () => {
    setBusy('save');
    setFieldError(null);
    try {
      await gatewayService.saveSchema(o.operationId, draft, draftSource);
      toast.success('Result-set fields saved. Designers can now map them.');
      setDraft(null);
      setSamples(null);
      op.reload();
    } catch (err) {
      setFieldError(err);
    } finally {
      setBusy(null);
    }
  };

  const crumbs = [{ label: 'Data Sources', to: '/data-sources' }, { label: o?.operationKey || `Operation ${operationId}` }];
  const canRun = o && o.allowedRoles.includes(user?.role);
  const jsonFields = Object.fromEntries((o?.resultSets || []).flatMap((rs, i) => rs.fields.filter((f) => f.isJson).map((f) => [`${i}:${f.name}`, true])));

  return (
    <>
      <PageHeader
        breadcrumbs={crumbs}
        title={o ? o.operationKey : 'Gateway Operation'}
        badge={o && <EnvironmentBadge environment={o.environment} />}
        subtitle={o && <code>{o.procedureName}</code>}
        actions={
          isAdmin &&
          o && (
            <Link to={`/data-sources/${o.operationId}/edit`} className="btn btn-outline-primary">
              <i className="bi bi-pencil me-1" aria-hidden="true" />
              Edit
            </Link>
          )
        }
      />
      <ErrorAlert error={op.error} title="Could not load the operation" onRetry={op.reload} retrying={op.loading} />
      {op.loading && !o && (
        <div className="surface-card">
          <InlineLoading text="Loading operation..." />
        </div>
      )}
      {o && (
        <div className="op-layout">
          <div className="surface-card">
            <div className="card-section">
              <h2 className="section-title">Registration</h2>
              <dl className="op-facts">
                <dt>Classification</dt>
                <dd>
                  <AccessBadge accessType={o.accessType} /> <RiskBadge riskLevel={o.riskLevel} />
                  {o.accessType === 'Write' && o.riskLevel !== 'Low' && (
                    <div className="small text-danger mt-1">Not Low risk: the gateway refuses to run it (CLR-003).</div>
                  )}
                </dd>
                <dt>Allowed roles</dt>
                <dd>
                  <RolesList roles={o.allowedRoles} />
                  {o.allowedRoles.includes('Anonymous') && <div className="small text-muted mt-1">Generated apps can call it without sign-in.</div>}
                </dd>
                <dt>Timeout</dt>
                <dd>{o.timeoutSeconds} s</dd>
                <dt>Registered</dt>
                <dd>
                  {o.createdBy}, {formatDateTime(o.createdDate)}
                </dd>
                {o.updatedBy && (
                  <>
                    <dt>Last changed</dt>
                    <dd>
                      {o.updatedBy}, {formatDateTime(o.updatedDate)}
                    </dd>
                  </>
                )}
              </dl>
              <h2 className="section-title">Parameters</h2>
              <div className="param-chips mb-2">
                {o.parameters.length === 0 && <span className="text-muted small">No parameters.</span>}
                {o.parameters.map((p) => (
                  <span key={p.name} className="param-chip">
                    @{p.name} <span className="param-type">{typeLabel(p)}</span>
                    {p.direction !== 'in' && <span className="param-type"> · {p.direction}</span>}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="surface-card">
            <div className="card-section">
              <div className="d-flex align-items-center gap-2 mb-2">
                <h2 className="section-title mb-0">Result-set fields</h2>
                {o.schemaSource && !draft && <span className="text-muted small">{o.schemaSource}</span>}
                {isAdmin && !draft && (
                  <button
                    type="button"
                    className="btn btn-sm btn-link ms-auto"
                    onClick={() => {
                      setDraft(o.resultSets || [{ index: 0, fields: [{ name: '', type: 'nvarchar', isJson: false }] }]);
                      setDraftSource('Manual');
                    }}
                  >
                    <i className="bi bi-pencil me-1" aria-hidden="true" />
                    {o.resultSets ? 'Edit fields' : 'Enter fields manually'}
                  </button>
                )}
              </div>
              <ErrorAlert error={fieldError} title="Field list problem" onDismiss={() => setFieldError(null)} />
              {draft ? (
                <>
                  <div className="info-strip mb-2">
                    {draftSource === 'Discovered' ? 'Proposed from a sample run (rolled back). Check JSON columns and paths, then save.' : 'Editing manually.'}
                  </div>
                  <ResultSetFieldsEditor
                    resultSets={draft}
                    onChange={(next) => (setDraft(next), setDraftSource((s) => (s === 'Discovered' ? 'Discovered' : 'Manual')))}
                    errors={fieldError?.fieldErrors}
                  />
                  {samples && (
                    <div className="small text-muted mt-2">
                      Sample run returned {samples.map((s, i) => `${s.rowCount} row(s) in result set ${i + 1}`).join(', ')}.
                    </div>
                  )}
                  <div className="form-actions">
                    <button type="button" className="btn btn-light-cancel" onClick={() => (setDraft(null), setSamples(null))} disabled={busy === 'save'}>
                      Cancel
                    </button>
                    <button type="button" className="btn btn-primary" onClick={saveFields} disabled={busy === 'save'}>
                      {busy === 'save' && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
                      Save Fields
                    </button>
                  </div>
                </>
              ) : (
                <ResultSetFieldsEditor resultSets={o.resultSets} readOnly />
              )}
              {isAdmin && !draft && o.accessType === 'Read' && (
                <div className="discover-box">
                  <h3 className="sub-title">Discover fields by a sample run</h3>
                  <p className="small text-muted mb-2">
                    Runs the procedure once with these values inside a rolled-back transaction, then lists each result set and detects JSON text columns.
                  </p>
                  <ParameterInputs
                    idPrefix="sample"
                    parameters={o.parameters}
                    values={sampleValues}
                    onChange={setSampleValues}
                    errors={fieldError?.fieldErrors}
                    disabled={busy === 'discover'}
                  />
                  <button type="button" className="btn btn-outline-primary btn-sm" onClick={discover} disabled={busy === 'discover'}>
                    {busy === 'discover' ? (
                      <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />
                    ) : (
                      <i className="bi bi-search me-1" aria-hidden="true" />
                    )}
                    Discover Fields
                  </button>
                </div>
              )}
              {isAdmin && !draft && o.accessType === 'Write' && (
                <p className="small text-muted mt-2">Write operations are not sample-run; enter their fields manually.</p>
              )}
            </div>
          </div>

          <div className="surface-card op-run">
            <div className="card-section">
              <h2 className="section-title">Test run</h2>
              {canRun ? (
                <RunOperationPanel operation={o} idPrefix="test" jsonFields={jsonFields} runLabel={o.accessType === 'Write' ? 'Run (changes data)' : 'Run'} />
              ) : (
                <p className="text-muted small mb-0">Your role ({user?.role}) is not in this operation&apos;s allowed roles.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
