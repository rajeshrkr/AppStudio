import { useEffect, useMemo, useState } from 'react';
import ConfirmDialog from '../../../shared/components/feedback/ConfirmDialog';
import { allNodes } from '../model/treeOps';

const CONTAINERS = ['Container', 'Columns', 'Tabs', 'Modal'];

/** Readable name of a data source: the stored procedure, or the REST method and path. */
export const dataSourceTitle = (d) => (d.kind === 'gateway' ? String(d.operationId || 'procedure not chosen').replace(/^\d+:/, '') : `${d.method} ${d.path}`);

/**
 * Options for the "Call SP with standard handling" template (workflowOps.insertSpCallTemplate).
 * Calls onInsert(options) with the choices; the chain is inserted where a single step would go.
 */
export default function SpTemplateDialog({ show, design, routes = [], afterSelected, onInsert, onCancel }) {
  const dataSources = useMemo(() => design.dataSources || [], [design]);
  const containers = useMemo(
    () =>
      allNodes(design)
        .map((x) => x.node)
        .filter((n) => CONTAINERS.includes(n.type)),
    [design],
  );
  const firstGateway = dataSources.find((d) => d.kind === 'gateway' && d.loadOn !== 'screenLoad') || dataSources[0];
  const [o, setO] = useState({});
  useEffect(() => {
    if (show)
      setO({
        dataSourceId: firstGateway?.id || '',
        check: 'screen',
        successCode: '0',
        showSuccess: true,
        resetForm: false,
        navigateTo: '',
      });
  }, [show, firstGateway?.id]);
  const set = (k, v) => setO((x) => ({ ...x, [k]: v }));
  const container = o.check && o.check !== 'screen' && o.check !== 'none' ? o.check : null;

  return (
    <ConfirmDialog
      show={show}
      variant="primary"
      title="Call SP with standard handling"
      confirmLabel={afterSelected ? 'Insert after selected step' : 'Insert steps'}
      onCancel={onCancel}
      onConfirm={() =>
        o.dataSourceId &&
        onInsert({
          dataSourceId: o.dataSourceId,
          validate: o.check !== 'none',
          container,
          successCode: o.successCode || '0',
          showSuccess: o.showSuccess,
          resetForm: o.resetForm,
          navigateTo: o.navigateTo || null,
        })
      }
    >
      <p className="small text-muted mb-2">
        Builds the usual chain for a procedure that returns <code>MsgCode</code> / <code>MsgDesc</code>: check the fields, call it, show its message, and handle
        server errors. Every step stays editable.
      </p>
      {dataSources.length === 0 ? (
        <div className="alert alert-warning small mb-0">Add a data source in the designer&apos;s Data tab first.</div>
      ) : (
        <div className="sp-template-form">
          <label className="form-label" htmlFor="tpl-ds">
            Call
          </label>
          <select id="tpl-ds" className="form-select form-select-sm" value={o.dataSourceId || ''} onChange={(e) => set('dataSourceId', e.target.value)}>
            {dataSources.map((d) => (
              <option key={d.id} value={d.id}>
                {dataSourceTitle(d)}
              </option>
            ))}
          </select>

          <label className="form-label" htmlFor="tpl-check">
            First check
          </label>
          <select id="tpl-check" className="form-select form-select-sm" value={o.check || 'screen'} onChange={(e) => set('check', e.target.value)}>
            <option value="screen">All fields on the screen</option>
            {containers.map((c) => (
              <option key={c.id} value={c.id}>
                Fields in {c.name}
              </option>
            ))}
            <option value="none">Nothing (call straight away)</option>
          </select>

          <label className="form-label" htmlFor="tpl-code">
            Success when MsgCode =
          </label>
          <input
            id="tpl-code"
            className="form-control form-control-sm"
            style={{ maxWidth: 90 }}
            value={o.successCode ?? '0'}
            onChange={(e) => set('successCode', e.target.value)}
          />

          <span className="form-label">On success</span>
          <div>
            <div className="form-check">
              <input
                id="tpl-show"
                className="form-check-input"
                type="checkbox"
                checked={Boolean(o.showSuccess)}
                onChange={(e) => set('showSuccess', e.target.checked)}
              />
              <label className="form-check-label" htmlFor="tpl-show">
                Show the procedure&apos;s message (MsgDesc)
              </label>
            </div>
            <div className="form-check">
              <input
                id="tpl-reset"
                className="form-check-input"
                type="checkbox"
                checked={Boolean(o.resetForm)}
                onChange={(e) => set('resetForm', e.target.checked)}
              />
              <label className="form-check-label" htmlFor="tpl-reset">
                Reset the form {container ? '(those fields)' : ''}
              </label>
            </div>
            <div className="d-flex align-items-center gap-2 mt-1">
              <label className="small text-nowrap" htmlFor="tpl-nav">
                Then go to
              </label>
              <select id="tpl-nav" className="form-select form-select-sm" value={o.navigateTo || ''} onChange={(e) => set('navigateTo', e.target.value)}>
                <option value="">Stay on this screen</option>
                {routes.map((r) => (
                  <option key={r.routeName} value={r.routeName}>
                    {r.title || r.routeName}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </ConfirmDialog>
  );
}
