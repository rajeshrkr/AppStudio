import { styleGroupsFor } from '../model/catalogModel';
import { contentAlignOf, contentAlignPatch, contentChoices, directionPatch, selfAlignOf, selfAlignValue } from '../model/layoutAlign';
import { ColorField } from './PropertyEditor';
import { isOnScale, scaleFor, snapTo, stepLabel } from '@app-template/shared/designSystem';

/** Icon buttons; clicking the chosen one again goes back to the default. */
function IconChoice({ label, options, value, onChange }) {
  return (
    <div className="btn-group btn-group-sm sv-choice" role="group" aria-label={label}>
      {options.map(([key, icon, text]) => (
        <button key={key} type="button" className={`btn ${value === key ? 'btn-primary' : 'btn-outline-secondary'}`} title={text} aria-label={`${label}: ${text}`} aria-pressed={value === key} onClick={() => onChange(value === key ? null : key)}>
          {icon ? <i className={`bi ${icon}`} aria-hidden="true" /> : <span className="sv-text">{text}</span>}
        </button>
      ))}
    </div>
  );
}

const H_OPTIONS = { left: ['bi-align-start', 'Left'], center: ['bi-align-center', 'Center'], right: ['bi-align-end', 'Right'], stretch: ['bi-arrows-expand-vertical', 'Stretch (full width)'], between: ['bi-distribute-horizontal', 'Space between'], around: [null, 'Spread'] };
const V_OPTIONS = { top: ['bi-align-top', 'Top'], middle: ['bi-align-middle', 'Middle'], bottom: ['bi-align-bottom', 'Bottom'], stretch: ['bi-arrows-expand', 'Stretch (full height)'], between: ['bi-distribute-vertical', 'Space between'] };
const opts = (keys, table) => keys.map((k) => [k, table[k][0], table[k][1]]);

/** Small picture of the container: three items placed as the alignment says. */
function AlignPreview({ props }) {
  const row = props.direction === 'horizontal';
  const a = contentAlignOf(props);
  const flex = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', 'space-between': 'space-between', 'space-around': 'space-around' };
  const main = row ? a.horizontal : a.vertical;
  const cross = row ? a.vertical : a.horizontal;
  const toFlex = (v, map) => flex[map[v]];
  const H = { left: 'start', center: 'center', right: 'end', stretch: 'stretch', between: 'space-between', around: 'space-around' };
  const V = { top: 'start', middle: 'center', bottom: 'end', stretch: 'stretch', between: 'space-between' };
  const style = {
    flexDirection: row ? 'row' : 'column',
    justifyContent: toFlex(main, row ? H : V) || 'flex-start',
    alignItems: toFlex(cross, row ? V : H) || (row ? 'center' : 'stretch'),
  };
  return (
    <div className="sv-preview" style={style} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={`sv-item ${row ? 'is-row' : ''}`} />
      ))}
    </div>
  );
}

/** Margin and padding as two nested boxes (outside: margin, inside: padding). */
function SpacingBox({ node, style, keys, onChange }) {
  // Steps of the 4-point spacing scale; a value off the scale (older screens) stays shown, marked with *.
  const box = (key, label) => {
    if (!keys.has(key)) return <span />;
    const v = style[key];
    const off = !isOnScale(key, v);
    return (
      <select
        className={`sv-num ${v !== undefined ? 'is-set' : ''} ${off ? 'is-off' : ''}`}
        aria-label={label}
        title={off ? `${label}: ${v} is off the spacing scale (nearest ${snapTo(scaleFor(key), v)})` : label}
        value={v ?? ''}
        onChange={(e) => onChange(key, e.target.value === '' ? undefined : Number(e.target.value))}
      >
        <option value="">-</option>
        {off && <option value={v}>{v}*</option>}
        {scaleFor(key).map((step) => (
          <option key={step} value={step}>
            {step}
          </option>
        ))}
      </select>
    );
  };
  return (
    <div className="sv-spacing" aria-label={`Spacing of ${node.name || node.id}`}>
      <div className="sv-margin">
        <span className="sv-box-label">Margin</span>
        <div className="sv-top">{box('marginTop', 'Margin top (dp)')}</div>
        <div className="sv-middle">
          {box('marginHorizontal', 'Margin left / right (dp)')}
          <div className="sv-padding">
            <span className="sv-box-label">Padding</span>
            <div className="sv-top">{box('paddingVertical', 'Padding top / bottom (dp)')}</div>
            <div className="sv-middle">
              {box('paddingHorizontal', 'Padding left / right (dp)')}
              <div className="sv-content">{node.type}</div>
              <span />
            </div>
          </div>
          <span />
        </div>
        <div className="sv-top">{box('marginBottom', 'Margin bottom (dp)')}</div>
      </div>
    </div>
  );
}

const WIDTHS = ['auto', '25%', '50%', '75%', '100%'];
const VISUAL_KEYS = ['width', 'alignSelf', 'textAlign', 'marginTop', 'marginBottom', 'marginHorizontal', 'paddingVertical', 'paddingHorizontal'];

/**
 * Layout at a glance (like OutSystems): direction and content alignment of a container, position in the parent,
 * width, text alignment and spacing, as buttons and a box picture instead of technical values.
 */
function VisualLayout({ node, parentRow, keys, onChange, onProps }) {
  const style = node.style || {};
  const props = node.props || {};
  const container = node.type === 'Container';
  const content = contentAlignOf(props);
  const choices = contentChoices(props);
  const self = selfAlignOf(style);
  const width = style.width;
  return (
    <fieldset className="prop-group style-visual">
      <legend>Layout</legend>
      {container && (
        <>
          <div className="sv-row">
            <span className="sv-label">Direction</span>
            <IconChoice
              label="Direction"
              options={[
                ['vertical', 'bi-arrow-down', 'Stack (one below the other)'],
                ['horizontal', 'bi-arrow-right', 'Row (side by side)'],
              ]}
              value={props.direction === 'horizontal' ? 'horizontal' : 'vertical'}
              onChange={(d) => onProps(directionPatch(props, d || 'vertical'))}
            />
          </div>
          <div className="sv-row sv-align">
            <div>
              <span className="sv-label">Align content</span>
              <IconChoice label="Align content horizontally" options={opts(choices.horizontal, H_OPTIONS)} value={content.horizontal} onChange={(v) => onProps(contentAlignPatch(props, 'horizontal', v))} />
              <IconChoice label="Align content vertically" options={opts(choices.vertical, V_OPTIONS)} value={content.vertical} onChange={(v) => onProps(contentAlignPatch(props, 'vertical', v))} />
            </div>
            <AlignPreview props={props} />
          </div>
        </>
      )}
      {keys.has('alignSelf') && (
        <div className="sv-row">
          <span className="sv-label">Position in {parentRow ? 'row' : 'parent'}</span>
          <IconChoice
            label="Position in parent"
            options={
              parentRow
                ? [['start', 'bi-align-top', 'Top'], ['center', 'bi-align-middle', 'Middle'], ['end', 'bi-align-bottom', 'Bottom'], ['stretch', 'bi-arrows-expand', 'Full height']]
                : [['start', 'bi-align-start', 'Left'], ['center', 'bi-align-center', 'Center'], ['end', 'bi-align-end', 'Right'], ['stretch', 'bi-arrows-expand-vertical', 'Full width']]
            }
            value={self}
            onChange={(v) => onChange('alignSelf', selfAlignValue(v))}
          />
        </div>
      )}
      {keys.has('width') && (
        <div className="sv-row">
          <span className="sv-label">Width</span>
          <div className="d-flex align-items-center gap-1 flex-wrap">
            <IconChoice label="Width" options={WIDTHS.map((w) => [w, null, w === 'auto' ? 'Auto' : w])} value={typeof width === 'string' ? width : null} onChange={(v) => onChange('width', v || undefined)} />
            <input
              type="number"
              min={20}
              max={1200}
              className={`sv-num sv-wide ${typeof width === 'number' ? 'is-set' : ''}`}
              aria-label="Fixed width (dp)"
              title="Fixed width (dp)"
              placeholder="dp"
              value={typeof width === 'number' ? width : ''}
              onChange={(e) => onChange('width', e.target.value === '' ? undefined : Number(e.target.value))}
            />
          </div>
        </div>
      )}
      {keys.has('textAlign') && (
        <div className="sv-row">
          <span className="sv-label">Text</span>
          <IconChoice
            label="Text alignment"
            options={[
              ['left', 'bi-text-left', 'Left'],
              ['center', 'bi-text-center', 'Center'],
              ['right', 'bi-text-right', 'Right'],
            ]}
            value={style.textAlign || null}
            onChange={(v) => onChange('textAlign', v || undefined)}
          />
        </div>
      )}
      {['marginTop', 'marginBottom', 'marginHorizontal', 'paddingVertical', 'paddingHorizontal'].some((k) => keys.has(k)) && <SpacingBox node={node} style={style} keys={keys} onChange={onChange} />}
    </fieldset>
  );
}

function SizeField({ id, def, value, onChange }) {
  const isKeyword = typeof value === 'string';
  return (
    <div className="input-group input-group-sm">
      <select
        className="form-select"
        style={{ maxWidth: 110 }}
        value={value === undefined ? '' : isKeyword ? value : 'custom'}
        onChange={(e) => {
          const v = e.target.value;
          if (v === '') onChange(undefined);
          else if (v === 'custom') onChange(typeof value === 'number' ? value : 200);
          else onChange(v);
        }}
        aria-label={`${def.label} mode`}
      >
        <option value="">Default</option>
        {def.keywords.map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
        <option value="custom">Fixed (dp)</option>
      </select>
      {typeof value === 'number' && (
        <input
          id={id}
          type="number"
          className="form-control"
          min={def.min}
          max={def.max}
          value={value}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        />
      )}
    </div>
  );
}

/** A design-scale value (spacing, corners, border, font size): the scale's steps, and Snap for an off-scale value. */
function ScaleField({ id, def, value, onChange }) {
  const scale = scaleFor(def.key);
  const off = !isOnScale(def.key, value);
  return (
    <div className="input-group input-group-sm">
      <select id={id} className={`form-select ${off ? 'is-off-scale' : ''}`} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}>
        <option value="">Default</option>
        {off && <option value={value}>{value} (off scale)</option>}
        {scale.map((step) => (
          <option key={step} value={step}>
            {stepLabel(def.key, step)}
          </option>
        ))}
      </select>
      {off && (
        <button type="button" className="btn btn-outline-warning" title={`Snap to ${snapTo(scale, value)}`} onClick={() => onChange(snapTo(scale, value))}>
          Snap
        </button>
      )}
      {def.unit && !off && <span className="input-group-text">{def.unit}</span>}
    </div>
  );
}

function StyleField({ id, def, value, onChange }) {
  if (def.editor === 'number' && scaleFor(def.key)) return <ScaleField id={id} def={def} value={value} onChange={onChange} />;
  switch (def.editor) {
    case 'color':
      return <ColorField id={id} value={value} onChange={onChange} />;
    case 'select':
      return (
        <select
          id={id}
          className="form-select form-select-sm"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        >
          <option value="">Default</option>
          {def.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case 'size':
      return <SizeField id={id} def={def} value={value} onChange={onChange} />;
    case 'number':
    default:
      return (
        <div className="input-group input-group-sm">
          <input
            id={id}
            type="number"
            className="form-control"
            min={def.min}
            max={def.max}
            placeholder="Default"
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          />
          {def.unit && <span className="input-group-text">{def.unit}</span>}
        </div>
      );
  }
}

/**
 * Style editor (Design JSON 1.1). Groups and properties come from the catalog for the component type,
 * so every component gets exactly the style options that apply to it.
 */
export default function StyleEditor({ node, onChange, onReset, onProps, parentRow = false }) {
  const style = node.style || {};
  const used = Object.keys(style).length;
  const groups = styleGroupsFor(node.type);
  const keys = new Set(groups.flatMap((g) => g.properties.map((p) => p.key)));
  return (
    <div className="style-editor">
      <div className="d-flex justify-content-between align-items-center mb-2">
        <span className="small text-muted">{used ? `${used} style override${used === 1 ? '' : 's'}` : 'Using theme defaults'}</span>
        <button type="button" className="btn btn-sm btn-link p-0" disabled={!used} onClick={onReset}>
          Reset all
        </button>
      </div>
      <VisualLayout node={node} parentRow={parentRow} keys={keys} onChange={onChange} onProps={onProps || (() => {})} />
      {groups
        .map((group) => ({ ...group, properties: group.properties.filter((def) => !VISUAL_KEYS.includes(def.key)) }))
        .filter((group) => group.properties.length)
        .map((group) => (
        <fieldset key={group.key} className="prop-group">
          <legend>{group.label}</legend>
          {group.properties.map((def) => {
            const id = `style-${node.id}-${def.key}`;
            const set = style[def.key] !== undefined;
            return (
              <div className={`prop-row ${set ? 'is-set' : ''}`} key={def.key}>
                <label htmlFor={id}>{def.label}</label>
                <div className="prop-control">
                  <StyleField id={id} def={def} value={style[def.key]} onChange={(v) => onChange(def.key, v)} />
                  {set && (
                    <button type="button" className="prop-clear" title="Reset to default" onClick={() => onChange(def.key, undefined)}>
                      <i className="bi bi-x-circle" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
