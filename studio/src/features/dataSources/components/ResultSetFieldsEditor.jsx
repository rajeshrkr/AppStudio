/**
 * Result-set field list (FR-BND-004): shown read-only to Developers; Administrators can correct it
 * (mark JSON text columns, edit JSON paths, add or remove fields and result sets).
 */
const blankField = () => ({ name: '', type: 'nvarchar', isJson: false });

export default function ResultSetFieldsEditor({ resultSets, onChange, readOnly, errors = {} }) {
  const sets = resultSets || [];
  const setField = (si, fi, patch) =>
    onChange(sets.map((rs, i) => (i !== si ? rs : { ...rs, fields: rs.fields.map((f, j) => (j === fi ? { ...f, ...patch } : f)) })));
  const removeField = (si, fi) => onChange(sets.map((rs, i) => (i !== si ? rs : { ...rs, fields: rs.fields.filter((_, j) => j !== fi) })));
  const addField = (si) => onChange(sets.map((rs, i) => (i !== si ? rs : { ...rs, fields: [...rs.fields, blankField()] })));

  if (!sets.length) {
    return <div className="text-muted small">No field list yet. Designers can still bind the operation; mappings are checked once fields are stored.</div>;
  }
  return (
    <div className="rs-editor">
      {sets.map((rs, si) => (
        <div className="rs-block" key={si}>
          <div className="rs-head">
            <strong>Result set {si + 1}</strong>
            <span className="text-muted small">{rs.fields.length} field(s)</span>
            {!readOnly && sets.length > 1 && (
              <button type="button" className="btn btn-link btn-sm text-danger ms-auto p-0" onClick={() => onChange(sets.filter((_, i) => i !== si))}>
                Remove result set
              </button>
            )}
          </div>
          <div className="rs-scroll">
            <table className="data-grid rs-table">
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">Type</th>
                  <th scope="col">JSON</th>
                  <th scope="col">JSON paths</th>
                  {!readOnly && <th scope="col" className="col-actions" aria-label="Actions" />}
                </tr>
              </thead>
              <tbody>
                {rs.fields.map((f, fi) => {
                  const at = `/resultSets/${si}/fields/${fi}`;
                  return (
                    <tr key={fi}>
                      <td>
                        {readOnly ? (
                          <code>{f.name}</code>
                        ) : (
                          <input
                            className={`form-control form-control-sm ${errors[`${at}/name`] ? 'is-invalid' : ''}`}
                            aria-label={`Result set ${si + 1} field ${fi + 1} name`}
                            value={f.name}
                            maxLength={128}
                            onChange={(e) => setField(si, fi, { name: e.target.value })}
                          />
                        )}
                      </td>
                      <td className="text-muted small">{f.type}</td>
                      <td>
                        <input
                          type="checkbox"
                          className="form-check-input"
                          aria-label={`${f.name || 'field'} holds JSON text`}
                          checked={Boolean(f.isJson)}
                          disabled={readOnly}
                          onChange={(e) => setField(si, fi, { isJson: e.target.checked, jsonPaths: e.target.checked ? f.jsonPaths || [] : undefined })}
                        />
                      </td>
                      <td>
                        {f.isJson &&
                          (readOnly ? (
                            <span className="json-paths">{(f.jsonPaths || []).join('  ') || '—'}</span>
                          ) : (
                            <textarea
                              className={`form-control form-control-sm json-paths-input ${errors[`${at}/jsonPaths`] ? 'is-invalid' : ''}`}
                              rows={Math.min(4, Math.max(1, (f.jsonPaths || []).length))}
                              aria-label={`${f.name} JSON paths, one per line`}
                              placeholder="$.totals.open"
                              value={(f.jsonPaths || []).join('\n')}
                              onChange={(e) =>
                                setField(si, fi, {
                                  jsonPaths: e.target.value
                                    .split('\n')
                                    .map((x) => x.trim())
                                    .filter(Boolean),
                                })
                              }
                            />
                          ))}
                        {errors[`${at}/jsonPaths`] && <div className="invalid-feedback d-block">{errors[`${at}/jsonPaths`]}</div>}
                      </td>
                      {!readOnly && (
                        <td className="col-actions">
                          <button
                            type="button"
                            className="row-action danger"
                            title="Remove field"
                            aria-label={`Remove ${f.name || 'field'}`}
                            onClick={() => removeField(si, fi)}
                          >
                            <i className="bi bi-x-lg" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!readOnly && (
            <button type="button" className="btn btn-outline-primary btn-sm mt-1" onClick={() => addField(si)}>
              <i className="bi bi-plus-lg me-1" aria-hidden="true" />
              Add field
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <button type="button" className="btn btn-light-cancel btn-sm" onClick={() => onChange([...sets, { index: sets.length, fields: [blankField()] }])}>
          <i className="bi bi-plus-lg me-1" aria-hidden="true" />
          Add result set
        </button>
      )}
    </div>
  );
}
