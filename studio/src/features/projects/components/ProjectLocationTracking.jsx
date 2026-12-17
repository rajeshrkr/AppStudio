import { useEffect, useState } from 'react';
import { http } from '../../../shared/api/httpClient';
import { REQUIREMENT_OPTIONS, TRACKING_OPTIONS } from '../locationSettings';
import { GPS_INTERVALS, locationPolicyTodo, normalizeLocationPolicy, suggestLocationSource } from '@app-template/shared/locationPolicy';

const GEOFENCE_SOURCE_LABELS = [
  ['', 'Not sent'],
  ['userCode', 'User code (Save login session)'],
  ['sessionToken', 'Session token'],
];
const TRACKING_SOURCE_LABELS = [...GEOFENCE_SOURCE_LABELS, ['tripId', 'Trip ID'], ['pointsJson', 'GPS points (JSON)'], ['pointCount', 'Number of points']];
const opId = (r) => `${r.ConnectionID}:${r.SchemaName}.${r.ProcedureName}`;
const intervalLabel = (s) => (s < 60 ? `${s} seconds` : `${s / 60} minute${s === 60 ? '' : 's'}`);

/** Procedure picker with parameter mapping (parameters are read from the procedure's metadata). */
function ProcedureMapping({ idPrefix, projectId, allowed, value, parameters, sources, kind, onChange }) {
  const [params, setParams] = useState(null);
  const [error, setError] = useState('');
  const row = (allowed || []).find((r) => opId(r) === value);

  useEffect(() => {
    let active = true;
    setParams(null);
    setError('');
    if (!row) return undefined;
    http
      .get(`/project-sql-objects/${projectId}/allowed-procedures/${row.AllowedProcedureID}/metadata`)
      .then((m) => active && setParams((m.parameters || []).filter((p) => !p.isOutput).map((p) => String(p.name).replace(/^@/, ''))))
      .catch((e) => active && setError(e.message || 'Could not read the procedure parameters.'));
    return () => {
      active = false;
    };
  }, [projectId, row?.AllowedProcedureID]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (nextId) => onChange({ operationId: nextId, parameters: {} });
  // First load of a newly chosen procedure: suggest a source for each parameter by its name.
  useEffect(() => {
    if (!params || Object.keys(parameters || {}).length) return;
    const suggested = Object.fromEntries(params.map((p) => [p, suggestLocationSource(p, kind)]).filter(([, v]) => v));
    if (Object.keys(suggested).length) onChange({ operationId: value, parameters: suggested });
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSource = (param, source) => {
    const next = { ...(parameters || {}) };
    if (source) next[param] = source;
    else delete next[param];
    onChange({ operationId: value, parameters: next });
  };

  return (
    <div className="loc-proc">
      <label className="form-label small mb-1" htmlFor={`${idPrefix}-sp`}>
        Stored procedure
      </label>
      <select id={`${idPrefix}-sp`} className="form-select form-select-sm" value={value || ''} onChange={(e) => choose(e.target.value)}>
        <option value="">{allowed ? 'Choose an allowed procedure…' : 'Loading…'}</option>
        {value && !row && <option value={value}>{value} (not in the allowed list)</option>}
        {(allowed || []).map((r) => (
          <option key={r.AllowedProcedureID} value={opId(r)}>
            {r.SchemaName}.{r.ProcedureName}
          </option>
        ))}
      </select>
      {error && <div className="small text-danger mt-1">{error}</div>}
      {row && params && (
        <table className="table table-sm loc-params mt-2 mb-0">
          <thead>
            <tr>
              <th>Parameter</th>
              <th>Value from the app</th>
            </tr>
          </thead>
          <tbody>
            {params.length === 0 && (
              <tr>
                <td colSpan={2} className="small text-muted">
                  This procedure has no input parameters.
                </td>
              </tr>
            )}
            {params.map((p) => (
              <tr key={p}>
                <td className="text-mono small">@{p}</td>
                <td>
                  <select
                    className="form-select form-select-sm"
                    aria-label={`Value for @${p}`}
                    value={(parameters || {})[p] || ''}
                    onChange={(e) => setSource(p, e.target.value)}
                  >
                    {sources.map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/**
 * Location & Tracking (Increment 76): requirement (all / selected screens), geofence from a stored procedure,
 * GPS tracking (always / trip / both, optional background) sent to a stored procedure in batches.
 * Controlled: value = locationPolicy, onChange(nextPolicy).
 */
export default function ProjectLocationTracking({ projectId, value, onChange, permissions = {} }) {
  const p = normalizeLocationPolicy(value);
  const [allowed, setAllowed] = useState(null);
  useEffect(() => {
    let active = true;
    http
      .get(`/project-sql-objects/${projectId}/allowed-procedures`)
      .then((r) => active && setAllowed(Array.isArray(r) ? r : r.items || []))
      .catch(() => active && setAllowed([]));
    return () => {
      active = false;
    };
  }, [projectId]);

  const set = (part, patch) => onChange(part ? { ...p, [part]: { ...p[part], ...patch } } : { ...p, ...patch });
  const t = p.tracking;
  const g = p.geofence;

  return (
    <div className="loc-settings mt-3">
      <h6 className="mb-1">
        <i className="bi bi-geo-alt me-2" aria-hidden="true" />
        Location &amp; Tracking
      </h6>
      <p className="small text-muted mb-2">
        Applies to the generated app. Location, geofence and tracking switch on the Location permission automatically.
      </p>

      <fieldset className="loc-block">
        <legend className="form-label small fw-semibold mb-1">Location requirement</legend>
        {REQUIREMENT_OPTIONS.map(([v, label, help]) => (
          <div className="form-check" key={v}>
            <input
              className="form-check-input"
              type="radio"
              name="loc-requirement"
              id={`loc-req-${v}`}
              checked={p.requirement === v}
              onChange={() => set(null, { requirement: v, ...(v === 'none' ? { geofence: { ...g, enabled: false } } : {}) })}
            />
            <label className="form-check-label" htmlFor={`loc-req-${v}`}>
              {label} <span className="small text-muted">— {help}</span>
            </label>
          </div>
        ))}
      </fieldset>

      <fieldset className="loc-block" disabled={p.requirement === 'none'}>
        <div className="form-check form-switch">
          <input className="form-check-input" type="checkbox" id="loc-geofence" checked={g.enabled} onChange={(e) => set('geofence', { enabled: e.target.checked })} />
          <label className="form-check-label fw-semibold" htmlFor="loc-geofence">
            Geofence: only inside approved areas
          </label>
        </div>
        <div className="small text-muted ms-4">
          For attendance and site work. Screens that need location also need the user inside an approved site.
          {p.requirement === 'none' && ' Choose All screens or Selected screens first.'}
        </div>
        {g.enabled && (
          <div className="ms-4 mt-2">
            <ProcedureMapping
              idPrefix="loc-geo"
              projectId={projectId}
              allowed={allowed}
              value={g.operationId}
              parameters={g.parameters}
              sources={GEOFENCE_SOURCE_LABELS}
              kind="geofence"
              onChange={(next) => set('geofence', next)}
            />
            <div className="form-text">
              The procedure returns the user&apos;s sites: <code>SiteName</code>, <code>Latitude</code>, <code>Longitude</code>, <code>RadiusMeters</code>{' '}
              (100 m when missing).
            </div>
            <div className="row g-2 mt-1">
              <div className="col-sm-4">
                <label className="form-label small mb-1" htmlFor="loc-geo-refresh">
                  Reload sites every (minutes)
                </label>
                <input
                  id="loc-geo-refresh"
                  type="number"
                  min={5}
                  max={1440}
                  className="form-control form-control-sm"
                  value={g.refreshMinutes}
                  onChange={(e) => set('geofence', { refreshMinutes: Number(e.target.value) || 30 })}
                />
              </div>
              <div className="col-sm-8">
                <label className="form-label small mb-1" htmlFor="loc-geo-msg">
                  Message when outside
                </label>
                <input
                  id="loc-geo-msg"
                  className="form-control form-control-sm"
                  maxLength={200}
                  value={g.outsideMessage}
                  onChange={(e) => set('geofence', { outsideMessage: e.target.value })}
                />
              </div>
            </div>
          </div>
        )}
      </fieldset>

      <fieldset className="loc-block">
        <legend className="form-label small fw-semibold mb-1">Tracking mode</legend>
        {TRACKING_OPTIONS.map(([v, label, help]) => (
          <div className="form-check" key={v}>
            <input className="form-check-input" type="radio" name="loc-tracking" id={`loc-trk-${v}`} checked={t.mode === v} onChange={() => set('tracking', { mode: v })} />
            <label className="form-check-label" htmlFor={`loc-trk-${v}`}>
              {label} <span className="small text-muted">— {help}</span>
            </label>
          </div>
        ))}
        {t.mode !== 'off' && (
          <div className="ms-4 mt-2">
            <div className="form-check form-switch">
              <input className="form-check-input" type="checkbox" id="loc-bg" checked={t.background} onChange={(e) => set('tracking', { background: e.target.checked })} />
              <label className="form-check-label fw-semibold" htmlFor="loc-bg">
                Background tracking
              </label>
            </div>
            <div className="small text-muted ms-4 mb-2">
              Keeps recording while the app is not visible (vehicle tracking). Android shows a &quot;Location tracking is on&quot; notification; the phone may
              still limit it to save battery. Needs the Background Location explanation below.
            </div>
            <div className="row g-2">
              <div className="col-6 col-md-3">
                <label className="form-label small mb-1" htmlFor="loc-interval">
                  GPS interval
                </label>
                <select id="loc-interval" className="form-select form-select-sm" value={t.intervalSeconds} onChange={(e) => set('tracking', { intervalSeconds: Number(e.target.value) })}>
                  {GPS_INTERVALS.map((s) => (
                    <option key={s} value={s}>
                      {intervalLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label small mb-1" htmlFor="loc-distance">
                  Min. movement (m)
                </label>
                <input
                  id="loc-distance"
                  type="number"
                  min={0}
                  max={1000}
                  className="form-control form-control-sm"
                  value={t.distanceMeters}
                  onChange={(e) => set('tracking', { distanceMeters: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label small mb-1" htmlFor="loc-batch">
                  Send every (points)
                </label>
                <input
                  id="loc-batch"
                  type="number"
                  min={1}
                  max={200}
                  className="form-control form-control-sm"
                  value={t.batchSize}
                  onChange={(e) => set('tracking', { batchSize: Number(e.target.value) || 20 })}
                />
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label small mb-1" htmlFor="loc-flush">
                  …or every (minutes)
                </label>
                <input
                  id="loc-flush"
                  type="number"
                  min={1}
                  max={60}
                  className="form-control form-control-sm"
                  value={t.flushMinutes}
                  onChange={(e) => set('tracking', { flushMinutes: Number(e.target.value) || 5 })}
                />
              </div>
            </div>
            <div className="mt-2">
              <ProcedureMapping
                idPrefix="loc-trk"
                projectId={projectId}
                allowed={allowed}
                value={t.operationId}
                parameters={t.parameters}
                sources={TRACKING_SOURCE_LABELS}
                kind="tracking"
                onChange={(next) => set('tracking', next)}
              />
              <div className="form-text">
                Points are kept on the phone while offline and sent in batches. &quot;GPS points (JSON)&quot; is an array of{' '}
                <code>{'{ latitude, longitude, accuracy, speed, heading, altitude, capturedAt, tripId, background }'}</code> — read it in SQL with{' '}
                <code>OPENJSON</code>.
              </div>
            </div>
          </div>
        )}
      </fieldset>
      {locationPolicyTodo(p).length > 0 && (
        <div className="alert alert-warning small py-2 mb-2" role="status">
          Before exporting the app: {locationPolicyTodo(p).join(' ')}
        </div>
      )}
      {(p.requirement !== 'none' || t.mode !== 'off') && !permissions.location && (
        <div className="small text-muted">The Location permission will be switched on when you save.</div>
      )}
    </div>
  );
}
