import { useMemo } from 'react';
import { allNodes } from '../model/treeOps';
import { formulaProblems } from '../model/workflowOps';
import { appVariableId } from '@app-template/services/appVariables';
import { useProjectAppVariables } from '../../../shared/appVariables/projectAppVariables';
import { STATE_PROPERTIES } from './stepMeta';

const MODES = [
  ['text', 'Text'],
  ['number', 'Number'],
  ['boolean', 'Yes / No'],
  ['component', 'Component'],
  ['variable', 'Variable'],
  ['screenParam', 'Screen parameter'],
  ['eventArg', 'Event data'],
  ['response', 'Last API/SP response'],
  ['lastError', 'Last error message'],
  ['formula', 'Formula'],
];

const LAST_ERROR = { type: 'formula', expr: 'error.message' };
const isLastError = (value) => Boolean(value && typeof value === 'object' && value.type === 'formula' && String(value.expr || '').trim() === 'error.message');

/**
 * Picks a field of the last response (e.g. MsgCode, MsgDesc, or a column seen in Test SP / Preview),
 * or keeps a custom JSON path. `fields`: [{ path, label, group }].
 */
export function ResponseFieldPicker({ id, value, onChange, fields = [], label = 'Response field' }) {
  const known = fields.some((f) => f.path === value);
  const groups = [...new Set(fields.map((f) => f.group))];
  const choice = known ? value : '__custom';
  return (
    <div className="response-picker">
      <select
        id={id}
        className="form-select form-select-sm"
        aria-label={label}
        value={choice}
        onChange={(e) => onChange(e.target.value === '__custom' ? value || '$.' : e.target.value)}
      >
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {fields
              .filter((f) => f.group === g)
              .map((f) => (
                <option key={f.path} value={f.path}>
                  {f.label}
                </option>
              ))}
          </optgroup>
        ))}
        <option value="__custom">Custom JSON path…</option>
      </select>
      {choice === '__custom' ? (
        <input
          className="form-control form-control-sm text-mono mt-1"
          aria-label={`${label} JSON path`}
          value={value || ''}
          placeholder="$.resultSets[0].rows[0].MsgDesc"
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <div className="form-text text-mono">{value}</div>
      )}
    </div>
  );
}

export function modeOf(value) {
  if (isLastError(value)) return 'lastError';
  if (value && typeof value === 'object' && !Array.isArray(value)) return value.type;
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'text';
}

/** Problems shown under a formula as you type (same check as on save). */
export function FormulaInput({ id, value, onChange, design, label = 'Formula', placeholder, rows = 2, optional = false }) {
  const problems = useMemo(() => (value && value.trim() ? formulaProblems(value, design) : optional ? [] : ['Enter a formula.']), [value, design, optional]);
  return (
    <>
      <textarea
        id={id}
        className={`form-control form-control-sm text-mono ${problems.length ? 'is-invalid' : value && value.trim() ? 'is-valid' : ''}`}
        rows={rows}
        value={value || ''}
        placeholder={placeholder || "e.g. quantity > 0 and status = 'Open'"}
        aria-label={label}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      {problems.length ? (
        <div className="invalid-feedback d-block">{problems[0]}</div>
      ) : (
        <div className="form-text">Names: components by name, vars.name, app.name, params.name, event.…, error.message.</div>
      )}
    </>
  );
}

/**
 * Edits a Design JSON value: a literal, or an expression (component, variable, screen parameter, event data, formula).
 * `allow` limits the modes offered.
 */
export default function ValueEditor({ id, value, onChange, design, allow = MODES.map(([m]) => m), label = 'Value', responseFields = [] }) {
  const mode = modeOf(value);
  const components = useMemo(() => allNodes(design).map((x) => x.node), [design]);
  const variables = design.variables || [];
  const appVariables = useProjectAppVariables().list;
  const params = design.screen?.parameters || [];

  const switchMode = (next) => {
    switch (next) {
      case 'text':
        return onChange(typeof value === 'number' || typeof value === 'boolean' ? String(value) : '');
      case 'number':
        return onChange(Number.isFinite(Number(value)) && value !== '' && typeof value !== 'object' ? Number(value) : 0);
      case 'boolean':
        return onChange(true);
      case 'component':
        return onChange({ type: 'component', id: components[0]?.id || '', property: 'value' });
      case 'variable':
        return onChange({ type: 'variable', id: variables[0]?.id || '' });
      case 'screenParam':
        return onChange({ type: 'screenParam', name: params[0]?.name || '' });
      case 'eventArg':
        return onChange({ type: 'eventArg', path: 'value' });
      case 'response':
        return onChange({ type: 'response', path: '$.resultSets[0].rows[0].MsgDesc' });
      case 'lastError':
        return onChange({ ...LAST_ERROR });
      case 'formula':
        return onChange({ type: 'formula', expr: typeof value === 'string' && value ? `'${value.replace(/'/g, "\\'")}'` : '' });
      default:
        return undefined;
    }
  };

  const target = mode === 'component' ? components.find((c) => c.id === value.id) : null;
  const propertyOptions = target ? [...new Set(['value', ...(STATE_PROPERTIES[target.type] || []), value.property])].filter(Boolean) : ['value'];

  return (
    <div className="value-editor">
      <select className="form-select form-select-sm value-mode" aria-label={`${label} source`} value={mode} onChange={(e) => switchMode(e.target.value)}>
        {MODES.filter(([m]) => allow.includes(m) || m === mode).map(([m, text]) => (
          <option key={m} value={m}>
            {text}
          </option>
        ))}
      </select>
      <div className="value-input">
        {mode === 'text' && (
          <input id={id} className="form-control form-control-sm" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
        )}
        {mode === 'number' && (
          <input
            id={id}
            type="number"
            className="form-control form-control-sm"
            aria-label={label}
            value={value}
            onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
          />
        )}
        {mode === 'boolean' && (
          <select id={id} className="form-select form-select-sm" aria-label={label} value={String(value)} onChange={(e) => onChange(e.target.value === 'true')}>
            <option value="true">Yes (true)</option>
            <option value="false">No (false)</option>
          </select>
        )}
        {mode === 'component' && (
          <div className="d-flex gap-1">
            <select
              id={id}
              className="form-select form-select-sm"
              aria-label={`${label} component`}
              value={value.id}
              onChange={(e) => onChange({ ...value, id: e.target.value })}
            >
              {!target && <option value={value.id}>{value.id ? `missing ${value.id}` : 'Choose…'}</option>}
              {components.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              className="form-select form-select-sm value-prop"
              aria-label={`${label} property`}
              value={value.property}
              onChange={(e) => onChange({ ...value, property: e.target.value })}
            >
              {propertyOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode === 'variable' && (
          <select
            id={id}
            className="form-select form-select-sm"
            aria-label={`${label} variable`}
            value={value.id}
            onChange={(e) => onChange({ ...value, id: e.target.value })}
          >
            {!variables.some((v) => v.id === value.id) && <option value={value.id}>{value.id || 'No variables yet'}</option>}
            {variables.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id.replace(/^var_/, '')}
              </option>
            ))}
            {appVariables.length > 0 && (
              <optgroup label="App variables (all screens)">
                {appVariables.map((v) => (
                  <option key={v.name} value={appVariableId(v.name)}>
                    app.{v.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        )}
        {mode === 'screenParam' && (
          <select
            id={id}
            className="form-select form-select-sm"
            aria-label={`${label} parameter`}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          >
            {!params.some((p) => p.name === value.name) && <option value={value.name}>{value.name || 'No screen parameters'}</option>}
            {params.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {mode === 'eventArg' && (
          <input
            id={id}
            className="form-control form-control-sm text-mono"
            aria-label={`${label} event path`}
            placeholder="e.g. row.OrderID"
            value={value.path}
            onChange={(e) => onChange({ ...value, path: e.target.value })}
          />
        )}
        {mode === 'response' && (
          <ResponseFieldPicker
            id={id}
            label={`${label} response field`}
            value={value.path || ''}
            fields={responseFields}
            onChange={(path) => onChange({ ...value, path })}
          />
        )}
        {mode === 'lastError' && <div className="form-text mt-1">The message of the step that failed (server, network or validation error).</div>}
        {mode === 'formula' && (
          <FormulaInput id={id} value={value.expr} onChange={(expr) => onChange({ ...value, expr })} design={design} label={`${label} formula`} />
        )}
      </div>
    </div>
  );
}
