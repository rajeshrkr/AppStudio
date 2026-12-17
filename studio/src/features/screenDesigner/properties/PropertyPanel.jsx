import { useEffect, useState } from 'react';
import { useDesigner } from '../DesignerContext';
import { addedEventPhrase, commonPropDefs, eventsForNode, getDef, propDefsForNode } from '../model/catalogModel';
import PropertyEditor from './PropertyEditor';
import StyleEditor from './StyleEditor';
import ScreenSettingsPanel from './ScreenSettingsPanel';
import { EVENT_PHRASE } from '../actions/stepMeta';

import { COMPONENT_NAME_MAX, cleanComponentName, componentNameProblem } from '@app-template/shared/componentNameRules';

function NameField({ node }) {
  const ctx = useDesigner();
  const [text, setText] = useState(node.name);
  const [error, setError] = useState(null);
  const [hint, setHint] = useState(null); // why a typed character was left out
  useEffect(() => {
    setText(node.name);
    setError(null);
    setHint(null);
  }, [node.id, node.name]);
  // Spaces and special characters never get in: the generated code uses the name as it is (c.txtMobileNo).
  const type = (value) => {
    const clean = cleanComponentName(value);
    if (clean !== value) setHint('Spaces and special characters are not allowed: letters and digits only.'); // kept until the name is saved
    setText(clean);
    setError(null);
  };
  const commit = () => {
    if (text === node.name) return;
    const problem = componentNameProblem(text, ctx.allNodes.filter((x) => x.node.id !== node.id).map((x) => x.node.name));
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setHint(null);
    ctx.actions.rename(node.id, text);
  };
  return (
    <div className="mb-2">
      <label className="form-label" htmlFor={`name-${node.id}`}>
        Name
      </label>
      <input
        id={`name-${node.id}`}
        className={`form-control form-control-sm ${error ? 'is-invalid' : ''}`}
        value={text}
        maxLength={COMPONENT_NAME_MAX}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => type(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
      {error ? (
        <div className="invalid-feedback d-block">{error}</div>
      ) : hint ? (
        <div className="form-text text-warning-emphasis">{hint}</div>
      ) : (
        <div className="form-text">Used as is in the generated code, e.g. txtMobileNo, btnSubmit. Letters and digits only.</div>
      )}
    </div>
  );
}

/** Properties that can show a formula instead of a fixed value (Increment 81), e.g. Text = 'Cart (' + app.cartCount + ')'. */
const FORMULA_BINDABLE = ['text', 'textarea', 'number', 'boolean'];
// Column-name settings (titleField, keyField, rowKey...) stay plain text.

/** "fx" button: switches a property between a fixed value and a formula. */
function FormulaToggle({ def, value, onChange }) {
  const isFormula = Boolean(value && typeof value === 'object' && value.type === 'formula');
  const toFormula = () => {
    if (value === undefined || value === null || value === '') return onChange({ type: 'formula', expr: '' });
    const literal = typeof value === 'string' ? `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : String(value);
    return onChange({ type: 'formula', expr: literal });
  };
  return (
    <button
      type="button"
      className={`btn btn-sm ${isFormula ? 'btn-primary' : 'btn-outline-secondary'} px-1 py-0 text-mono`}
      title={isFormula ? 'Use a fixed value' : 'Use a formula (screen names, vars., app., params.)'}
      aria-label={`${def.label}: ${isFormula ? 'use a fixed value' : 'use a formula'}`}
      aria-pressed={isFormula}
      onClick={() => (isFormula ? onChange(def.default !== undefined ? structuredClone(def.default) : undefined) : toFormula())}
    >
      fx
    </button>
  );
}

function PropRows({ defs, values, node, onChange }) {
  const ctx = useDesigner();
  return defs.map((def) => {
    const id = `prop-${node.id}-${def.key}`;
    const wide = ['optionsList', 'columns', 'rowActions', 'tabs', 'steps', 'json'].includes(def.editor);
    const set = values?.[def.key] !== undefined;
    return (
      <div className={`prop-row ${wide ? 'prop-row-wide' : ''} ${set ? 'is-set' : ''}`} key={def.key}>
        <label htmlFor={id}>
          {def.label}
          {def.required && <span className="required-mark">*</span>}
          {def.help ? <span className="form-text d-block fw-normal">{def.help}</span> : null}
        </label>
        <div className="prop-control">
          {FORMULA_BINDABLE.includes(def.editor) && !/Field$|^rowKey$/.test(def.key) ? (
            <div className="d-flex gap-1 align-items-start">
              <div className="flex-grow-1 min-w-0">
                <PropertyEditor def={def} value={values?.[def.key]} node={node} ctx={ctx} onChange={(v) => onChange(def.key, v)} />
              </div>
              <FormulaToggle def={def} value={values?.[def.key]} onChange={(v) => onChange(def.key, v)} />
            </div>
          ) : (
            <PropertyEditor def={def} value={values?.[def.key]} node={node} ctx={ctx} onChange={(v) => onChange(def.key, v)} />
          )}
        </div>
      </div>
    );
  });
}

function EventsTab({ node }) {
  const ctx = useDesigner();
  const def = getDef(node.type);
  const workflows = ctx.design.workflows || [];
  const events = eventsForNode(node); // with the events added in the component library
  if (!events.length) return <p className="designer-hint">{def.label} has no events.</p>;
  return (
    <>
      {events.map((ev) => {
        const current = node.events?.[ev] || '';
        return (
          <div className="prop-row prop-row-event" key={ev}>
            <label htmlFor={`ev-${node.id}-${ev}`}>
              When {node.name} {EVENT_PHRASE[ev] || addedEventPhrase(node, ev) || ev}
              <span className="event-phrase text-mono">{ev}</span>
            </label>
            <div className="prop-control">
              <div className="d-flex gap-1">
                <select
                  id={`ev-${node.id}-${ev}`}
                  className="form-select form-select-sm"
                  value={current}
                  onChange={(e) => ctx.actions.setEvent(node.id, ev, e.target.value || null)}
                >
                  <option value="">Do nothing</option>
                  {workflows.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                {current ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary text-nowrap"
                    onClick={() => ctx.openAction(current)}
                    title="Open in the Action editor"
                  >
                    <i className="bi bi-diagram-3" aria-hidden="true" /> Edit
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary text-nowrap"
                    onClick={() => ctx.actions.newActionForEvent(node.id, ev)}
                    title="Create an action for this event"
                  >
                    <i className="bi bi-plus-lg" aria-hidden="true" /> New action
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <p className="designer-hint mt-2">An action is a set of steps (validate, call data, show a message, navigate…) built in the Actions view.</p>
    </>
  );
}

function NodeJsonTab({ node }) {
  const ctx = useDesigner();
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  useEffect(() => {
    setText(JSON.stringify(node, null, 2));
    setError(null);
  }, [node]);
  const apply = () => {
    try {
      const next = JSON.parse(text);
      if (next.id !== node.id || next.type !== node.type) {
        setError('id and type cannot be changed here.');
        return;
      }
      ctx.actions.replaceNode(node.id, next);
      setError(null);
    } catch (err) {
      setError(`Not valid JSON: ${err.message}`);
    }
  };
  return (
    <>
      <textarea
        className={`form-control form-control-sm text-mono node-json ${error ? 'is-invalid' : ''}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        aria-label="Component JSON"
      />
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <button type="button" className="btn btn-sm btn-primary mt-2" onClick={apply} disabled={text === JSON.stringify(node, null, 2)}>
        Apply JSON
      </button>
    </>
  );
}

/** Right-hand panel: edit any component's properties, style and events at any time. */
export default function PropertyPanel() {
  const ctx = useDesigner();
  const [tab, setTab] = useState('props');
  const hit = ctx.selectedId ? ctx.allNodes.find((x) => x.node.id === ctx.selectedId) : null;

  if (!hit) return <ScreenSettingsPanel />;
  const { node } = hit;
  const def = getDef(node.type);
  const tabs = [
    ['props', 'Properties'],
    ['style', 'Style'],
    ['events', 'Events'],
    ['json', 'JSON'],
  ];

  return (
    <div className="prop-panel">
      <div className="prop-head">
        <i className={`bi ${def.icon}`} aria-hidden="true" />
        <div>
          <div className="fw-semibold">{def.label}</div>
          <div className="text-mono text-muted" title="Component id (never changes)">
            {node.id}
          </div>
        </div>
        <button type="button" className="btn btn-sm btn-link ms-auto" onClick={() => ctx.select(null)} title="Close (Esc)">
          Screen
        </button>
      </div>
      {def.generated === false && (
        <div className="pending-note">
          Designable now. App generation for {def.label}
          {def.nativeLibrary ? ` (${def.nativeLibrary})` : ''} arrives in Phase {def.plannedPhase || 5}.
        </div>
      )}
      <div className="detail-tabs mb-0 px-2" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
            {key === 'style' && node.style && Object.keys(node.style).length ? ' •' : ''}
          </button>
        ))}
      </div>
      <div className="prop-body">
        {tab === 'props' && (
          <>
            <NameField node={node} />
            <fieldset className="prop-group">
              <legend>{def.label}</legend>
              <PropRows defs={propDefsForNode(node).filter((d) => !d.custom)} values={node.props} node={node} onChange={(key, v) => ctx.actions.setProp(node.id, key, v)} />
            </fieldset>
            {propDefsForNode(node).some((d) => d.custom) ? (
              <fieldset className="prop-group">
                <legend>Custom</legend>
                <PropRows defs={propDefsForNode(node).filter((d) => d.custom)} values={node.props} node={node} onChange={(key, v) => ctx.actions.setProp(node.id, key, v)} />
              </fieldset>
            ) : null}
            <fieldset className="prop-group">
              <legend>Visibility</legend>
              <PropRows defs={commonPropDefs()} values={node.common} node={node} onChange={(key, v) => ctx.actions.setCommon(node.id, key, v)} />
            </fieldset>
          </>
        )}
        {tab === 'style' && (
          <StyleEditor node={node} onChange={(key, v) => ctx.actions.setStyle(node.id, key, v)} onReset={() => ctx.actions.resetStyle(node.id)} />
        )}
        {tab === 'events' && <EventsTab node={node} />}
        {tab === 'json' && <NodeJsonTab node={node} />}
      </div>
    </div>
  );
}
