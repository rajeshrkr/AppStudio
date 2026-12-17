/**
 * Consistent labelled form control with required marker, help text and validation message.
 * as: 'input' | 'textarea' | 'select'
 */
export default function FormField({ id, label, required = false, error, help, as = 'input', options, className = 'mb-3', ...controlProps }) {
  const Control = as;
  const controlClass = `${as === 'select' ? 'form-select' : 'form-control'} ${error ? 'is-invalid' : ''}`;
  const describedBy = [error ? `${id}-error` : null, help ? `${id}-help` : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={className}>
      <label htmlFor={id} className="form-label">
        {label}
        {required && (
          <span className="required-mark" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <Control id={id} className={controlClass} aria-invalid={Boolean(error)} aria-required={required} aria-describedby={describedBy} {...controlProps}>
        {as === 'select'
          ? options.map((o) => (
              <option key={o.value ?? o} value={o.value ?? o}>
                {o.label ?? o}
              </option>
            ))
          : undefined}
      </Control>
      {help && !error && (
        <div id={`${id}-help`} className="form-text">
          {help}
        </div>
      )}
      {error && (
        <div id={`${id}-error`} className="invalid-feedback d-block">
          {error}
        </div>
      )}
    </div>
  );
}
