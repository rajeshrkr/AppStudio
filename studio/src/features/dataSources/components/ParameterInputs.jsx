/**
 * Inputs for a procedure's parameters (FR-BND-002). Empty inputs are not sent, so the procedure's
 * own default applies. Output parameters are listed but not editable.
 */
const NUMBER_TYPES = ['tinyint', 'smallint', 'int', 'bigint', 'decimal', 'numeric', 'money', 'smallmoney', 'float', 'real'];

function inputType(sqlType) {
  if (NUMBER_TYPES.includes(sqlType)) return 'number';
  if (sqlType === 'date') return 'date';
  if (['datetime', 'datetime2', 'smalldatetime'].includes(sqlType)) return 'datetime-local';
  return 'text';
}

export function typeLabel(p) {
  if (p.maxLength) return `${p.sqlType}(${p.maxLength})`;
  if (p.precision && ['decimal', 'numeric'].includes(p.sqlType)) return `${p.sqlType}(${p.precision},${p.scale ?? 0})`;
  return p.sqlType;
}

/** Drops empty values; converts numbers and bits to JSON types. */
export function toParameterValues(parameters, values) {
  const out = {};
  (parameters || []).forEach((p) => {
    const v = values[p.name];
    if (p.direction === 'out' || v === undefined || v === '') return;
    if (p.sqlType === 'bit') out[p.name] = v === 'true';
    else if (NUMBER_TYPES.includes(p.sqlType) && v !== '' && !Number.isNaN(Number(v))) out[p.name] = Number(v);
    else out[p.name] = v;
  });
  return out;
}

export default function ParameterInputs({ idPrefix, parameters, values, onChange, errors = {}, disabled }) {
  const inputs = (parameters || []).filter((p) => p.direction !== 'out');
  if (!parameters || parameters.length === 0) return <p className="text-muted small mb-2">This procedure has no parameters.</p>;
  return (
    <div className="param-inputs">
      {inputs.map((p) => {
        const id = `${idPrefix}-${p.name}`;
        const error = errors[`/parameters/${p.name}`];
        return (
          <div className="param-input" key={p.name}>
            <label htmlFor={id} className="form-label">
              @{p.name} <span className="param-type">{typeLabel(p)}</span>
            </label>
            {p.sqlType === 'bit' ? (
              <select
                id={id}
                className="form-select form-select-sm"
                value={values[p.name] ?? ''}
                onChange={(e) => onChange({ ...values, [p.name]: e.target.value })}
                disabled={disabled}
              >
                <option value="">(default)</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : (
              <input
                id={id}
                className={`form-control form-control-sm ${error ? 'is-invalid' : ''}`}
                type={inputType(p.sqlType)}
                placeholder="(default)"
                maxLength={p.maxLength || undefined}
                value={values[p.name] ?? ''}
                onChange={(e) => onChange({ ...values, [p.name]: e.target.value })}
                disabled={disabled || !p.supported}
                title={p.supported ? undefined : `The gateway cannot pass ${p.sqlType} values`}
              />
            )}
            {error && <div className="invalid-feedback d-block">{error}</div>}
          </div>
        );
      })}
      {parameters
        .filter((p) => p.direction === 'out')
        .map((p) => (
          <div className="param-input" key={p.name}>
            <span className="form-label d-block">
              @{p.name} <span className="param-type">{typeLabel(p)} · output</span>
            </span>
          </div>
        ))}
    </div>
  );
}
