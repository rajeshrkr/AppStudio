import { useEffect, useState } from 'react';
import ProjectResourcePicker from './ProjectResourcePicker';
import { describeExpression, isExpression } from '../model/catalogModel';
import { ColumnsEditor, OptionsEditor, RowActionsEditor, StepsEditor, TabsEditor } from './ListEditors';
import IconPicker from './IconPicker';
import ProcedureOptionsSetup from './ProcedureOptionsSetup';
import { sourceFilling } from '../model/dataSourceOps';
import { FormulaInput } from '../actions/ValueEditor';
import { theme as appTheme } from '@app-template/theme/theme';

/** The App Theme's colours, offered first so screens stay on brand. */
const SWATCHES = [
  ['primary', 'Primary'],
  ['secondary', 'Secondary'],
  ['heading', 'Heading'],
  ['text', 'Text'],
  ['muted', 'Muted'],
  ['border', 'Border'],
  ['surface', 'Surface'],
  ['background', 'Background'],
  ['success', 'Success'],
  ['warning', 'Warning'],
  ['danger', 'Danger'],
];

const HEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

function JsonField({ id, value, onChange }) {
  const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 2));
  const [error, setError] = useState(null);
  useEffect(() => {
    setText(JSON.stringify(value ?? null, null, 2));
    setError(null);
  }, [value]);
  const apply = () => {
    try {
      onChange(JSON.parse(text));
      setError(null);
    } catch (err) {
      setError(`Not valid JSON: ${err.message}`);
    }
  };
  return (
    <>
      <textarea
        id={id}
        className={`form-control form-control-sm text-mono ${error ? 'is-invalid' : ''}`}
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        spellCheck={false}
      />
      {error && <div className="invalid-feedback d-block">{error}</div>}
    </>
  );
}

/** Number input that allows empty (= remove) and keeps partial typing like "1." intact. */
function NumberField({ id, value, onChange, min, max, placeholder }) {
  return (
    <input
      id={id}
      type="number"
      className="form-control form-control-sm"
      value={value ?? ''}
      min={min}
      max={max}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
    />
  );
}

export function ColorField({ id, value, onChange }) {
  const valid = typeof value === 'string' && HEX.test(value);
  return (
    <div className="color-field">
    <div className="input-group input-group-sm">
      {/* Unset shows a "no colour" swatch, so a default is never mistaken for a chosen colour. */}
      <input
        type="color"
        className={`form-control form-control-color ${valid ? '' : 'color-unset'}`}
        value={valid && value.length === 7 ? value : '#ffffff'}
        onChange={(e) => onChange(e.target.value)}
        aria-label={valid ? `Pick colour (current ${value})` : 'Pick colour (not set)'}
        title={valid ? value : 'Not set - uses the theme default'}
      />
      <input
        id={id}
        className={`form-control ${value && !valid ? 'is-invalid' : ''}`}
        placeholder="Default"
        value={value ?? ''}
        maxLength={7}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
      />
    </div>
      <div className="theme-swatches" role="group" aria-label="App Theme colours">
        {SWATCHES.map(([key, label]) => {
          const hex = appTheme.colors[key];
          if (!hex) return null;
          const on = valid && value.toLowerCase() === hex.toLowerCase();
          return (
            <button key={key} type="button" className={`theme-swatch ${on ? 'is-on' : ''}`} style={{ background: hex }} title={`${label} (${hex})`} aria-label={`Theme ${label} ${hex}`} aria-pressed={on} onClick={() => onChange(hex)} />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Renders the right control for any catalog property definition (def.editor).
 * onChange(value) - undefined removes the property (falls back to the component default).
 */
export default function PropertyEditor({ def, value, onChange, node, ctx }) {
  const id = `prop-${node?.id || 'screen'}-${def.key}`;

  // A formula (Increment 81): edited in place; the list rows of a Card List / Data Grid can only be a formula.
  if ((value && typeof value === 'object' && value.type === 'formula') || def.editor === 'listFormula') {
    const expr = value && typeof value === 'object' && value.type === 'formula' ? value.expr : '';
    return (
      <FormulaInput
        id={id}
        value={expr}
        rows={def.editor === 'listFormula' ? 1 : 2}
        design={ctx.design}
        label={`${def.label} formula`}
        placeholder={def.editor === 'listFormula' ? 'e.g. app.cart' : "e.g. 'Cart (' + app.cartCount + ')'"}
        onChange={(text) => onChange(def.editor === 'listFormula' && !text.trim() ? undefined : { type: 'formula', expr: text })}
        optional={def.editor === 'listFormula'}
      />
    );
  }

  if (isExpression(value)) {
    return (
      <div className="bound-chip">
        <i className="bi bi-link-45deg" aria-hidden="true" />
        <span>
          Bound to <code>{describeExpression(value, ctx.nameById)}</code>
        </span>
        <button
          type="button"
          className="btn btn-sm btn-link p-0 ms-auto"
          onClick={() => onChange(def.default !== undefined ? structuredClone(def.default) : undefined)}
        >
          Unbind
        </button>
      </div>
    );
  }

  if (node?.type === 'Image' && def.key === 'source') return (
    <div id={id}>
      {/* Static pictures come only from Project Resources (Data > Assets); a picture that changes is bound to a data source. */}
      <ProjectResourcePicker value={value} onSelect={onChange} label="Image" categories={['image', 'logo', 'icon', 'fallback', 'background', 'animated']} />
    </div>
  );

  if (node?.type === 'Animation' && def.key === 'source') return (
    <div id={id}>
      {/* Lottie animations from Project Resources (category Animation), packaged with the app. */}
      <ProjectResourcePicker value={value} onSelect={onChange} label="Animation" categories={['animation']} />
    </div>
  );

  switch (def.editor) {
    case 'icon':
      return <IconPicker id={id} value={value} onChange={onChange} allowEmpty={!def.required} />;
    case 'text':
      return (
        <input
          id={id}
          className="form-control form-control-sm"
          value={value ?? ''}
          maxLength={def.maxLength}
          onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        />
      );
    case 'textarea':
      return (
        <textarea
          id={id}
          className="form-control form-control-sm"
          rows={3}
          value={value ?? ''}
          maxLength={def.maxLength}
          onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        />
      );
    case 'number':
      return <NumberField id={id} value={value} onChange={onChange} min={def.min} max={def.max} />;
    case 'boolean':
      return (
        <div className="form-check form-switch m-0">
          <input
            id={id}
            className="form-check-input"
            type="checkbox"
            role="switch"
            checked={value ?? def.default ?? false}
            onChange={(e) => onChange(e.target.checked)}
          />
        </div>
      );
    case 'select':
      return (
        <select
          id={id}
          className="form-select form-select-sm"
          value={value ?? ''}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') return onChange(undefined);
            const option = def.options.find((o) => String(o) === raw);
            return onChange(option);
          }}
        >
          {!def.required && <option value="">{def.default !== undefined ? `Default (${def.default})` : '—'}</option>}
          {def.options.map((o) => (
            <option key={String(o)} value={String(o)}>
              {String(o)}
            </option>
          ))}
        </select>
      );
    case 'color':
      return <ColorField id={id} value={value} onChange={onChange} />;
    case 'optionsList':
      return (
        <>
          {['Dropdown', 'CascadingDropdown', 'RadioGroup', 'ListBox'].includes(node.type) && ctx && <ProcedureOptionsSetup node={node} ctx={ctx} />}
          {ctx && sourceFilling(ctx.design, node.id, 'options') ? (
            <details className="options-static">
              <summary>Design-time options (replaced by the procedure&apos;s rows when the app runs)</summary>
              <OptionsEditor value={value} onChange={onChange} withParent={def.withParent} nodeId={node.id} />
            </details>
          ) : (
            <OptionsEditor value={value} onChange={onChange} withParent={def.withParent} nodeId={node.id} />
          )}
        </>
      );
    case 'columns':
      return <ColumnsEditor value={value} onChange={onChange} nodeId={node.id} />;
    case 'rowActions':
      return <RowActionsEditor value={value} onChange={onChange} nodeId={node.id} />;
    case 'tabs':
      return <TabsEditor value={value} onChange={onChange} nodeId={node.id} />;
    case 'steps':
      return <StepsEditor value={value} onChange={onChange} nodeId={node.id} />;
    case 'tabRef':
      return (
        <select id={id} className="form-select form-select-sm" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">First tab</option>
          {(node.props?.tabs || []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      );
    case 'componentRef': {
      const candidates = ctx.allNodes.filter((x) => def.refTypes.includes(x.node.type) && x.node.id !== node.id);
      return (
        <select
          id={id}
          className={`form-select form-select-sm ${def.required && !value ? 'is-invalid' : ''}`}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
        >
          <option value="">Select…</option>
          {candidates.map((x) => (
            <option key={x.node.id} value={x.node.id}>
              {x.node.name} ({x.node.type})
            </option>
          ))}
        </select>
      );
    }
    case 'pageSize':
      return (
        <NumberField
          id={id}
          value={value?.pageSize}
          min={1}
          max={500}
          placeholder="All rows"
          onChange={(n) => onChange(n === undefined ? undefined : { pageSize: n })}
        />
      );
    case 'stringList':
      return (
        <input
          id={id}
          className="form-control form-control-sm"
          value={(value || []).join(', ')}
          placeholder="image/*, application/pdf"
          onChange={(e) =>
            onChange(
              e.target.value.trim() === ''
                ? undefined
                : e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
            )
          }
        />
      );
    case 'numberList':
      return (
        <input
          id={id}
          className="form-control form-control-sm"
          value={(value || []).join(', ')}
          placeholder="e.g. 1, 2"
          onChange={(e) => {
            const parts = e.target.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            onChange(parts.length === 0 ? undefined : parts.map(Number).filter((n) => Number.isFinite(n)));
          }}
        />
      );
    case 'json':
    default:
      return <JsonField id={id} value={value} onChange={onChange} />;
  }
}
