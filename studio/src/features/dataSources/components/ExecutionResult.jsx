import { useState } from 'react';

const cellText = (v) => {
  if (v === null || v === undefined) return <span className="text-muted">NULL</span>;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** Shows a gateway response: one tab per result set, row counts and the 5,000-row limit (NFR-005). */
export default function ExecutionResult({ result, jsonFields = {} }) {
  const [active, setActive] = useState(0);
  if (!result) return null;
  const sets = result.resultSets || [];
  const set = sets[active];
  return (
    <div className="exec-result">
      <div className="exec-meta">
        <span>
          <i className="bi bi-check-circle-fill text-success me-1" aria-hidden="true" />
          {sets.length} result set{sets.length === 1 ? '' : 's'} in {result.durationMs} ms
        </span>
        {result.accessType === 'Read' && <span className="text-muted">Read-only: run inside a transaction that was rolled back.</span>}
      </div>
      {sets.length > 1 && (
        <div className="detail-tabs mb-0" role="tablist">
          {sets.map((s, i) => (
            <button key={i} type="button" role="tab" aria-selected={active === i} className={active === i ? 'active' : ''} onClick={() => setActive(i)}>
              Result set {i + 1} ({s.rowCount})
            </button>
          ))}
        </div>
      )}
      {set && (
        <>
          {set.truncated && (
            <div className="alert alert-warning py-1 px-2 small my-2">
              Showing the first {result.rowLimit.toLocaleString()} of {set.rowCount.toLocaleString()} rows (gateway limit).
            </div>
          )}
          <div className="exec-grid">
            <table className="data-grid">
              <thead>
                <tr>
                  {set.columns.map((c) => (
                    <th key={c.name} scope="col">
                      {c.name}
                      <span className="col-type">
                        {c.type}
                        {jsonFields[`${active}:${c.name}`] ? ' · JSON' : ''}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {set.rows.slice(0, 200).map((row, i) => (
                  <tr key={i}>
                    {set.columns.map((c) => (
                      <td key={c.name}>
                        <div className="cell-truncate" title={typeof row[c.name] === 'string' ? row[c.name] : undefined}>
                          {cellText(row[c.name])}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {set.rows.length === 0 && <div className="grid-empty">No rows.</div>}
          </div>
          {set.rows.length > 200 && <div className="small text-muted mt-1">Showing 200 of {set.rows.length} returned rows here.</div>}
        </>
      )}
      {sets.length === 0 && <p className="text-muted small my-2">The procedure returned no result sets.</p>}
    </div>
  );
}
