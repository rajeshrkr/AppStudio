import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { componentService } from './componentService';
import PageHeader from '../../shared/components/layout/PageHeader';
import ErrorAlert from '../../shared/components/feedback/ErrorAlert';
import { InlineLoading } from '../../shared/components/feedback/LoadingOverlay';
import { useToast } from '../../shared/components/feedback/ToastContext';
import { ADDED_EDITORS, customizationProblems } from '@app-template/shared/componentCustomization';
import ComponentLivePreview from './ComponentLivePreview';

const CodeEditor = lazy(() => import('../screenDesigner/actions/CodeEditor'));

const SIMPLE = ['text', 'textarea', 'number', 'boolean', 'select', 'color'];
const TYPE_LABEL = { text: 'Text', number: 'Number', boolean: 'Yes / No', select: 'List', color: 'Colour' };
const listOf = (text) =>
  String(text || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** Input for a default value, by property type. Empty = no default. */
function DefaultInput({ editor, options, value, onChange, label }) {
  if (editor === 'boolean')
    return (
      <select className="form-select form-select-sm" aria-label={label} value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'true')}>
        <option value="">—</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  if (editor === 'select')
    return (
      <select className="form-select form-select-sm" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}>
        <option value="">—</option>
        {(options || []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  if (editor === 'number')
    return <input type="number" className="form-control form-control-sm" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
  if (editor === 'color')
    return (
      <div className="d-flex gap-1">
        <input type="color" className="form-control form-control-sm form-control-color" aria-label={`${label} picker`} value={value || '#1a5fd0'} onChange={(e) => onChange(e.target.value)} />
        <input className="form-control form-control-sm" aria-label={label} placeholder="#RRGGBB" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} />
      </div>
    );
  return <input className="form-control form-control-sm" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />;
}

/**
 * Built-in component editor (Admin). Configure the standard properties (label, default for new components, hidden,
 * list choices), extend the component (added properties and events) and change its React Native code for the app.
 * Saving makes a Draft revision; publishing it and a library version brings it to projects.
 */
export default function ComponentEditorPage() {
  const { componentId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [previewWidth, setPreviewWidth] = useState(360);
  const [codeOpen, setCodeOpen] = useState(false);
  const [props, setProps] = useState({});
  const [addedProps, setAddedProps] = useState([]);
  const [events, setEvents] = useState([]);
  const [source, setSource] = useState(null); // null = the standard code
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    componentService
      .editor(componentId, controller.signal)
      .then((d) => {
        setData(d);
        const c = d.customization || {};
        setProps(c.props || {});
        setAddedProps((c.addedProps || []).map((p) => ({ ...p, optionsText: (p.options || []).join(', ') })));
        setEvents(c.events || []);
        setSource(c.source || null);
        setCodeOpen(Boolean(c.source)); // edited code: shown open
      })
      .catch((e) => e.name !== 'AbortError' && setLoadError(e));
    return () => controller.abort();
  }, [componentId]);

  const customization = useMemo(
    () => ({
      props,
      addedProps: addedProps.map(({ optionsText, ...p }) => {
        const clean = { ...p };
        if (p.editor === 'select') clean.options = listOf(optionsText);
        else delete clean.options;
        if (clean.default === undefined || clean.default === '') delete clean.default;
        if (!clean.help) delete clean.help;
        return clean;
      }),
      events,
      ...(source !== null ? { source } : {}),
    }),
    [props, addedProps, events, source],
  );
  const problems = useMemo(() => (data ? customizationProblems(customization, { propDefs: data.standard.propDefs, events: data.standard.events }) : []), [customization, data]);

  if (loadError)
    return (
      <>
        <PageHeader breadcrumbs={[{ label: 'Component Library', to: '/components' }, { label: 'Edit' }]} title="Edit component" />
        <ErrorAlert error={loadError} title="Could not open the component" />
      </>
    );
  if (!data) return <InlineLoading text="Loading the component..." />;

  const { component, standard } = data;
  // One row per property: a component's own definition replaces an input property of the same name (e.g. label).
  const propDefs = standard.propDefs.filter((d, i, all) => all.findLastIndex((x) => x.key === d.key) === i);
  const hasChoices = propDefs.some((d) => d.editor === 'select');
  const setProp = (key, field, value) =>
    setProps((all) => {
      const next = { ...(all[key] || {}), [field]: value };
      Object.keys(next).forEach((k) => (next[k] === undefined || next[k] === '' || (k === 'hidden' && next[k] === false)) && delete next[k]);
      const out = { ...all, [key]: next };
      if (!Object.keys(next).length) delete out[key];
      return out;
    });
  const changeAdded = (i, field, value) => setAddedProps((list) => list.map((p, j) => (j === i ? { ...p, [field]: value, ...(field === 'editor' ? { default: undefined } : {}) } : p)));
  const changeEvent = (i, field, value) => setEvents((list) => list.map((e, j) => (j === i ? { ...e, [field]: value } : e)));
  const problemsOf = (prefix) => problems.filter((p) => p.field === prefix || p.field.startsWith(`${prefix}.`));

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await componentService.saveCustomization(component.componentId, customization);
      toast.success(`Saved as draft ${saved.componentKey} (version ${saved.versionNumber}). Publish it in the Library, then publish a library version.`);
      if (Number(saved.componentId) !== Number(component.componentId)) navigate(`/components/${saved.componentId}/edit`, { replace: true });
      else setData((d) => ({ ...d, customization }));
    } catch (e) {
      setSaveError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Component Library', to: '/components' }, { label: component.displayName }]}
        title={
          <>
            {component.displayName}
            <span className="badge text-bg-light border fw-normal">{component.componentKey} · v{component.versionNumber}</span>
            <span className={`badge ${component.publishStatus === 'Published' ? 'text-bg-success' : 'text-bg-warning'}`}>{component.publishStatus}</span>
          </>
        }
        subtitle={`Type ${component.type} · app code ${data.codeFile}`}
        actions={
          <>
            <Link to="/components" className="btn btn-light-cancel">
              Back
            </Link>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving || problems.length > 0}>
              <i className="bi bi-save me-1" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save as draft'}
            </button>
          </>
        }
      />
      <div className="alert alert-info py-2 small">
        {component.publishStatus === 'Published'
          ? 'This version is published and never changes: saving makes a new draft version of it.'
          : 'This is a draft: saving updates it.'}{' '}
        To use the changes: <strong>Publish</strong> the draft in the Library, publish a <strong>library version</strong>, and the Project Manager
        chooses that version for the project (Project › Component Library).
      </div>
      <ErrorAlert error={saveError} title="Not saved" onDismiss={() => setSaveError(null)} />
      {problems.length ? (
        <div className="alert alert-warning py-2 small" role="alert">
          <strong>Fix before saving:</strong>
          <ul className="mb-0 ps-3">
            {problems.slice(0, 8).map((p) => (
              <li key={`${p.field}-${p.message}`}>{p.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="row g-3 component-editor">
        <div className="col-xl-7">
          <section className="surface-card mb-3" aria-labelledby="ce-props">
            <div className="card-section border-bottom py-2">
              <h2 id="ce-props" className="section-title mb-0">
                Properties
                {Object.keys(props).length ? <span className="badge rounded-pill text-bg-primary ms-2">{Object.keys(props).length}</span> : null}
              </h2>
            </div>
            <div className="card-section">
            <p className="small text-muted mb-2">
              The standard properties of {standard.label}. Change how they appear in the Inspector: label, default for new components, hidden,
              and the choices of list properties. Empty = standard.
            </p>
            <div className="grid-scroll" style={{ '--grid-height': 'auto', maxHeight: '46vh' }}>
              <table className="data-grid">
                <thead>
                  <tr>
                    <th>Property</th>
                    <th>Label</th>
                    <th>Default</th>
                    {hasChoices ? <th>Choices (list)</th> : null}
                    <th className="text-center">Hidden</th>
                  </tr>
                </thead>
                <tbody>
                  {propDefs.map((d) => {
                    const o = props[d.key] || {};
                    const options = o.options || d.options;
                    const rowProblems = problemsOf(`props.${d.key}`);
                    return (
                      <tr key={d.key} className={rowProblems.length ? 'table-warning' : ''}>
                        <td>
                          <code>{d.key}</code>
                          {d.required ? <span className="badge text-bg-light border ms-1">required</span> : null}
                        </td>
                        <td style={{ minWidth: 120 }}>
                          <input className="form-control form-control-sm" aria-label={`${d.key} label`} placeholder={d.label} value={o.label ?? ''} onChange={(e) => setProp(d.key, 'label', e.target.value)} />
                        </td>
                        <td style={{ minWidth: 120 }}>
                          {SIMPLE.includes(d.editor) ? (
                            <DefaultInput editor={d.editor} options={options} label={`${d.key} default`} value={o.default} onChange={(v) => setProp(d.key, 'default', v)} />
                          ) : (
                            <span className="text-muted small">set in the Inspector</span>
                          )}
                          {d.default !== undefined && o.default === undefined && SIMPLE.includes(d.editor) ? <div className="form-text">Standard: {String(d.default)}</div> : null}
                        </td>
                        {hasChoices ? (
                        <td style={{ minWidth: 120 }}>
                          {d.editor === 'select' ? (
                            <input
                              className="form-control form-control-sm"
                              aria-label={`${d.key} choices`}
                              placeholder={(d.options || []).join(', ')}
                              value={o.options ? o.options.join(', ') : ''}
                              onChange={(e) => setProp(d.key, 'options', e.target.value.trim() ? listOf(e.target.value) : undefined)}
                            />
                          ) : (
                            <span className="text-muted small">—</span>
                          )}
                        </td>
                        ) : null}
                        <td className="text-center">
                          <input type="checkbox" className="form-check-input" aria-label={`Hide ${d.key}`} disabled={Boolean(d.required)} checked={Boolean(o.hidden)} onChange={(e) => setProp(d.key, 'hidden', e.target.checked)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </div>
          </section>

          <section className="surface-card mb-3" aria-labelledby="ce-added">
            <div className="card-section border-bottom py-2">
              <h2 id="ce-added" className="section-title mb-0">
                Added properties
                {addedProps.length ? <span className="badge rounded-pill text-bg-primary ms-2">{addedProps.length}</span> : null}
              </h2>
            </div>
            <div className="card-section">
            <p className="small text-muted mb-2">
              New properties shown in the Inspector (group <em>Custom</em>). The app passes them to the component, e.g.{' '}
              <code>{'<TextBox countryCode="+91" />'}</code>; the component&apos;s code uses them as <code>props.countryCode</code> (Code, below).
            </p>
            {addedProps.map((p, i) => {
              const rowProblems = problemsOf(`addedProps.${i}`);
              return (
                <div key={i} className={`border rounded p-2 mb-2 ${rowProblems.length ? 'border-warning' : ''}`}>
                  <div className="row g-2 align-items-end">
                    <div className="col-md-2">
                      <label className="form-label small mb-1">Name</label>
                      <input className="form-control form-control-sm" placeholder="countryCode" value={p.key || ''} onChange={(e) => changeAdded(i, 'key', e.target.value.replace(/[^A-Za-z0-9]/g, ''))} />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small mb-1">Label</label>
                      <input className="form-control form-control-sm" placeholder="Country code" value={p.label || ''} onChange={(e) => changeAdded(i, 'label', e.target.value)} />
                    </div>
                    <div className="col-md-2">
                      <label className="form-label small mb-1">Type</label>
                      <select className="form-select form-select-sm" value={p.editor} onChange={(e) => changeAdded(i, 'editor', e.target.value)}>
                        {ADDED_EDITORS.map((ed) => (
                          <option key={ed} value={ed}>
                            {TYPE_LABEL[ed]}
                          </option>
                        ))}
                      </select>
                    </div>
                    {p.editor === 'select' ? (
                      <div className="col-md-2">
                        <label className="form-label small mb-1">Choices</label>
                        <input className="form-control form-control-sm" placeholder="+91, +971" value={p.optionsText || ''} onChange={(e) => changeAdded(i, 'optionsText', e.target.value)} />
                      </div>
                    ) : null}
                    <div className="col-md-2">
                      <label className="form-label small mb-1">Default</label>
                      <DefaultInput editor={p.editor} options={listOf(p.optionsText)} label={`${p.key || 'property'} default`} value={p.default} onChange={(v) => changeAdded(i, 'default', v)} />
                    </div>
                    <div className="col-md-1 text-end">
                      <button type="button" className="btn btn-sm btn-outline-danger" aria-label={`Remove ${p.key || 'property'}`} onClick={() => setAddedProps((list) => list.filter((_, j) => j !== i))}>
                        <i className="bi bi-trash" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="col-12">
                      <input className="form-control form-control-sm" placeholder="Help shown under the property (optional)" maxLength={200} value={p.help || ''} onChange={(e) => changeAdded(i, 'help', e.target.value)} />
                    </div>
                  </div>
                  {rowProblems.map((x) => (
                    <div key={x.field + x.message} className="small text-danger mt-1">
                      {x.message}
                    </div>
                  ))}
                </div>
              );
            })}
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setAddedProps((list) => [...list, { key: '', label: '', editor: 'text', optionsText: '' }])}>
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              Add property
            </button>
            </div>
          </section>

          <section className="surface-card mb-3" aria-labelledby="ce-events">
            <div className="card-section border-bottom py-2">
              <h2 id="ce-events" className="section-title mb-0">
                Events
                {events.length ? <span className="badge rounded-pill text-bg-primary ms-2">{events.length}</span> : null}
              </h2>
            </div>
            <div className="card-section">
            <p className="small text-muted mb-1">Standard events: {standard.events.length ? standard.events.map((e) => <code key={e} className="me-2">{e}</code>) : 'none'}</p>
            <p className="small text-muted mb-2">
              New events the component raises: in the designer they appear in the Events tab (&ldquo;When txtMobileNo is <em>long pressed</em>&rdquo;) and can
              run an action. The component&apos;s code raises one with <code>props.onLongPress?.(data)</code> (Code, below).
            </p>
            {events.map((e, i) => {
              const rowProblems = problemsOf(`events.${i}`);
              return (
                <div key={i} className="row g-2 align-items-end mb-2">
                  <div className="col-md-3">
                    <label className="form-label small mb-1">Event name</label>
                    <input className="form-control form-control-sm" placeholder="onLongPress" value={e.key || ''} onChange={(ev) => changeEvent(i, 'key', ev.target.value.replace(/[^A-Za-z0-9]/g, ''))} />
                  </div>
                  <div className="col-md-5">
                    <label className="form-label small mb-1">Wording: When … is</label>
                    <input className="form-control form-control-sm" placeholder="long pressed" value={e.label || ''} onChange={(ev) => changeEvent(i, 'label', ev.target.value)} />
                  </div>
                  <div className="col-md-1">
                    <button type="button" className="btn btn-sm btn-outline-danger" aria-label={`Remove ${e.key || 'event'}`} onClick={() => setEvents((list) => list.filter((_, j) => j !== i))}>
                      <i className="bi bi-trash" aria-hidden="true" />
                    </button>
                  </div>
                  {rowProblems.map((x) => (
                    <div key={x.field + x.message} className="col-12 small text-danger">
                      {x.message}
                    </div>
                  ))}
                </div>
              );
            })}
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setEvents((list) => [...list, { key: '', label: '' }])}>
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              Add event
            </button>
            </div>
          </section>
        </div>

        {/* The component as it shows on the canvas and in Preview, beside its settings. */}
        <div className="col-xl-5">
          <div className="component-preview-sticky">
            <section className="surface-card" aria-labelledby="ce-preview">
              <div className="card-section border-bottom py-2 d-flex justify-content-between align-items-center gap-2">
                <h2 id="ce-preview" className="section-title mb-0">
                  Live preview
                </h2>
                <select className="form-select form-select-sm w-auto" aria-label="Preview width" value={previewWidth} onChange={(e) => setPreviewWidth(Number(e.target.value))}>
                  <option value={320}>Small phone · 320</option>
                  <option value={360}>Phone · 360</option>
                  <option value={420}>Large phone · 420</option>
                </select>
              </div>
              <div className="card-section">
                <div className="component-preview-stage">
                  <div className="component-preview-phone" style={{ width: previewWidth + 26 }}>
                    <ComponentLivePreview type={component.type} customization={customization} width={previewWidth} />
                  </div>
                </div>
                <p className="small text-muted mt-2 mb-2">
                  A new {standard.label} with the defaults set here, as on the designer canvas and in Preview.
                  {source !== null ? ' The app (APK) uses your edited code; this preview shows the standard code.' : ''}
                </p>
                <div className="d-flex flex-wrap gap-1">
                  {Object.keys(props).length ? <span className="badge text-bg-light border">{Object.keys(props).length} propert{Object.keys(props).length === 1 ? 'y' : 'ies'} set</span> : null}
                  {addedProps.length ? <span className="badge text-bg-light border">{addedProps.length} added</span> : null}
                  {events.length ? <span className="badge text-bg-light border">{events.length} event{events.length === 1 ? '' : 's'}</span> : null}
                  {source !== null ? <span className="badge text-bg-warning">Code edited</span> : null}
                  {!Object.keys(props).length && !addedProps.length && !events.length && source === null ? <span className="badge text-bg-light border">Standard</span> : null}
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* The component's code in the app: full width, opened on request (open when it was edited). */}
        <div className="col-12">
          <section className="surface-card" aria-labelledby="ce-code">
            <div className="card-section border-bottom py-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <h2 id="ce-code" className="section-title mb-0">
                Code <span className="text-muted fw-normal small">{data.codeFile}</span>
              </h2>
              <button type="button" className="btn btn-sm btn-outline-primary" aria-expanded={codeOpen} onClick={() => setCodeOpen((o) => !o)}>
                <i className={`bi ${codeOpen ? 'bi-chevron-up' : 'bi-code-slash'} me-1`} aria-hidden="true" />
                {codeOpen ? 'Hide code' : 'Show code'}
              </button>
            </div>
            {codeOpen ? (
            <div className="card-section">
            <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
              <div className="small text-muted" style={{ maxWidth: 760 }}>
                The React Native code of this component in the app (<code>{data.codeFile}</code>).
                {addedProps.length || events.length ? (
                  <>
                    {' '}
                    Available: {[...addedProps.map((p) => p.key), ...events.map((e) => e.key)].filter(Boolean).map((k) => (
                      <code key={k} className="me-1">
                        props.{k}
                      </code>
                    ))}
                  </>
                ) : null}
                <div className="mt-1">
                  The APK uses this code; every build checks that it compiles. The designer canvas and Preview keep showing the standard component.
                </div>
              </div>
              <div className="d-flex gap-2 align-items-center">
                <span className={`badge ${source !== null ? 'text-bg-warning' : 'text-bg-light border'}`}>{source !== null ? 'Edited' : 'Standard code'}</span>
                <button type="button" className="btn btn-sm btn-outline-secondary" disabled={source === null} onClick={() => window.confirm('Go back to the standard code? Your edits are removed.') && setSource(null)}>
                  Reset to standard
                </button>
              </div>
            </div>
            {problemsOf('source').map((x) => (
              <div key={x.message} className="alert alert-warning py-1 small">
                {x.message}
              </div>
            ))}
            <Suspense fallback={<InlineLoading text="Loading the code editor..." />}>
              <CodeEditor
                value={source ?? data.standardSource ?? ''}
                onChange={(text) => setSource(text === data.standardSource ? null : text)}
                ariaLabel={`${component.displayName} component code`}
                path={`file:///${data.codeFile}`}
                height="56vh"
              />
            </Suspense>
            </div>
            ) : null}
          </section>
        </div>
      </div>
    </>
  );
}
