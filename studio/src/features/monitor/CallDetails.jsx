import { useEffect, useState } from 'react';
import { http } from '../../shared/api/httpClient';

const MASK = '***';
const show = (v) => (v === null || v === undefined ? <span className="text-muted">null</span> : v === MASK ? <span className="badge text-bg-secondary">masked</span> : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Name / value table (parameters, output parameters). */
function Values({ values, empty }) {
  const entries = Object.entries(values || {});
  if (!entries.length) return <p className="text-muted small mb-0">{empty}</p>;
  return (
    <table className="table table-sm table-bordered mb-0 call-values">
      <tbody>
        {entries.map(([k, v]) => (
          <tr key={k}>
            <th className="text-mono fw-normal" style={{ width: '35%' }}>{k}</th>
            <td className="text-break text-mono">{show(v)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResultSet({ set, index }) {
  const columns = set.columns && set.columns.length ? set.columns : Object.keys(set.rows[0] || {});
  return (
    <div className="mb-2">
      <div className="small fw-semibold mb-1">
        Result set {index + 1}: {set.rowCount} row{set.rowCount === 1 ? '' : 's'}
        {set.truncated && set.rows.length < set.rowCount ? <span className="text-muted fw-normal"> (first {set.rows.length} kept)</span> : null}
      </div>
      {set.rows.length ? (
        <div className="table-responsive" style={{ maxHeight: 260 }}>
          <table className="table table-sm table-striped table-bordered mb-0 call-rows">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} className="text-nowrap">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {set.rows.map((r, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c} className="text-nowrap">{show(r[c])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted small mb-0">No rows kept.</p>
      )}
    </div>
  );
}

const KEPT = {
  Development: 'Results kept: Development environment.',
  'Full capture': 'Results kept: Full capture was on.',
  No: 'Results not kept: outside Development they are kept only while Full capture is on (Capture settings, above). Row counts only.',
};

/**
 * Request / response of one app call (App Monitor). Loaded on demand by correlation ID; values were masked on the
 * server before they were stored.
 */
export default function CallDetails({ projectId, entry, date }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('request');
  useEffect(() => {
    let live = true;
    setData(null);
    setError('');
    setTab(entry.statusCode >= 400 ? 'response' : 'request');
    http
      .get(`/monitor/calls/${encodeURIComponent(entry.correlationId)}`, { params: { projectId, date: String(entry.timestamp || date).slice(0, 10) } })
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [projectId, entry, date]);

  if (error) return <div className="alert alert-warning py-2 small mb-0">{error}</div>;
  if (!data) return <p className="text-muted small mb-0">Loading call details…</p>;
  const tabs = [
    ['request', 'Request'],
    ['response', data.error ? 'Response (error)' : 'Response'],
    ['timing', 'Timing'],
  ];
  return (
    <div className="call-details" aria-label="Call details">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <span className="text-mono fw-semibold">{data.operation || '-'}</span>
        {data.mode && <span className="badge text-bg-light border">{data.mode}</span>}
        {data.environment && <span className="badge text-bg-light border text-capitalize">{data.environment}</span>}
        {data.appUser && <span className="small text-muted">User {data.appUser}</span>}
      </div>
      <ul className="nav nav-tabs nav-tabs-sm mb-2" role="tablist">
        {tabs.map(([key, label]) => (
          <li className="nav-item" key={key} role="presentation">
            <button type="button" role="tab" aria-selected={tab === key} className={`nav-link py-1 px-3 ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
              {label}
            </button>
          </li>
        ))}
      </ul>
      {tab === 'request' && (
        <>
          <div className="small fw-semibold mb-1">Parameters</div>
          {data.request && data.request.cut ? <p className="text-muted small">{data.request.cut}</p> : <Values values={data.request && data.request.parameters} empty="No parameters." />}
        </>
      )}
      {tab === 'response' && (
        <>
          {data.error && (
            <div className="alert alert-danger py-2 small">
              <span className="text-mono me-2">{data.error.code}</span>
              {data.error.message}
            </div>
          )}
          {data.response && data.response.cut && <p className="small text-muted">{data.response.cut}</p>}
          {data.response && data.response.resultSets ? (
            <>
              {data.response.resultSets.length ? data.response.resultSets.map((s, i) => <ResultSet key={i} set={s} index={i} />) : <p className="text-muted small">No result sets.</p>}
              <div className="small fw-semibold mb-1 mt-2">Output parameters / return value</div>
              <Values values={{ ...(data.response.outputParameters || {}), ...(data.response.returnValue !== null && data.response.returnValue !== undefined ? { 'Return value': data.response.returnValue } : {}) }} empty="None." />
            </>
          ) : (
            !data.error && <p className="small mb-1">Rows returned: {(data.rowCounts || (data.response && data.response.rowCounts) || []).join(', ') || '0'}</p>
          )}
          <p className="small text-muted mb-0 mt-2">{KEPT[data.resultsKept] || ''}</p>
        </>
      )}
      {tab === 'timing' && (
        <dl className="row small mb-0">
          <dt className="col-sm-4">Total time</dt>
          <dd className="col-sm-8">{entry.durationMs} ms (server)</dd>
          <dt className="col-sm-4">Procedure / API</dt>
          <dd className="col-sm-8">{data.durationMs} ms</dd>
          {data.upstreamStatus ? (
            <>
              <dt className="col-sm-4">Company API status</dt>
              <dd className="col-sm-8">{data.upstreamStatus}</dd>
            </>
          ) : null}
        </dl>
      )}
      <p className="small text-muted mb-0 mt-2">
        Passwords, OTP, PIN, tokens, Aadhaar, PAN, card and account numbers and the project&apos;s own sensitive fields are masked before they are stored.
      </p>
    </div>
  );
}
