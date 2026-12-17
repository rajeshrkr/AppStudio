import { useState } from 'react';
import { useProjectAppVariables } from '../../../shared/appVariables/projectAppVariables';

const TYPES = ['string', 'number', 'boolean', 'object', 'array'];
const CAMEL = /^[a-z][A-Za-z0-9]*$/;

function defaultText(v) {
  if (v.default === undefined || v.default === null) return '';
  return typeof v.default === 'object' ? JSON.stringify(v.default) : String(v.default);
}

function parseDefault(type, text) {
  if (text === '') return null;
  if (type === 'number') return Number.isFinite(Number(text)) ? Number(text) : null;
  if (type === 'boolean') return text === 'true';
  if (type === 'object' || type === 'array') {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  return text;
}

/** Screen variables (Design JSON `variables`): values actions can keep while the screen is open. */
export default function VariablesPanel({ design, onChange, isUsed, readOnly }) {
  const variables = design.variables || [];
  const appVariables = useProjectAppVariables().list;
  const [name, setName] = useState('');
  const [error, setError] = useState(null);

  const add = () => {
    if (!CAMEL.test(name)) return setError('Use a camelCase name, e.g. "selectedOrderId".');
    if (variables.some((v) => v.id === `var_${name}`)) return setError(`"${name}" already exists.`);
    onChange([...variables, { id: `var_${name}`, type: 'string', default: null }]);
    setName('');
    return setError(null);
  };
  const update = (i, patch) => onChange(variables.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  return (
    <div className="variables-panel">
      {variables.length === 0 && <p className="designer-hint">No variables. Actions can keep values here, e.g. the selected order id.</p>}
      {variables.map((v, i) => (
        <div className="variable-row" key={v.id}>
          <span className="text-mono variable-name" title={v.id}>
            {v.id.replace(/^var_/, '')}
          </span>
          <select
            className="form-select form-select-sm"
            aria-label={`Type of ${v.id.replace(/^var_/, '')}`}
            value={v.type}
            disabled={readOnly}
            onChange={(e) => update(i, { type: e.target.value, default: parseDefault(e.target.value, defaultText(v)) })}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            className="form-control form-control-sm"
            aria-label={`Starting value of ${v.id.replace(/^var_/, '')}`}
            placeholder="empty"
            defaultValue={defaultText(v)}
            key={`${v.id}:${v.type}`}
            disabled={readOnly}
            onBlur={(e) => update(i, { default: parseDefault(v.type, e.target.value) })}
          />
          <button
            type="button"
            className="btn btn-sm btn-link text-danger p-0"
            aria-label={`Delete variable ${v.id.replace(/^var_/, '')}`}
            title={isUsed(v.id) ? 'Used by a step or a data source: deleting it shows an issue until you change those.' : 'Delete'}
            disabled={readOnly}
            onClick={() => onChange(variables.filter((_, j) => j !== i))}
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>
      ))}
      {!readOnly && (
        <div className="d-flex gap-1 mt-2">
          <input
            className={`form-control form-control-sm ${error ? 'is-invalid' : ''}`}
            placeholder="newVariable"
            aria-label="New variable name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <button type="button" className="btn btn-sm btn-outline-primary text-nowrap" onClick={add}>
            <i className="bi bi-plus-lg" aria-hidden="true" /> Add
          </button>
        </div>
      )}
      {error && <div className="invalid-feedback d-block">{error}</div>}
      <div className="designer-hint mt-3 mb-1">
        <strong>App variables</strong> (all screens; read as <span className="text-mono">app.name</span>, changed with Set variable). Edit them in
        Project &gt; App Settings &gt; App variables.
      </div>
      {appVariables.length === 0 && <p className="designer-hint">None defined.</p>}
      {appVariables.map((v) => (
        <div className="variable-row" key={v.name} title={v.description || undefined}>
          <span className="text-mono variable-name">app.{v.name}</span>
          <span className="text-muted small">{v.type}</span>
          <span className="text-muted small text-truncate">{defaultText(v) || 'empty'}</span>
        </div>
      ))}
    </div>
  );
}
