import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '../../shared/components/layout/PageHeader';
import { http } from '../../shared/api/httpClient';
import {
  METHODS,
  BODY_METHODS,
  emptyRow,
  withBlankRow,
  splitUrl,
  joinUrl,
  buildHeaders,
  buildBody,
  jsonProblem,
  isSecretHeader,
  mask,
  toCurl,
  formatBytes,
  statusTone,
  prettyJson,
  jsonTokens,
} from './apiTesterModel';

const METHOD_COLOR = { GET: 'success', POST: 'warning', PUT: 'primary', PATCH: 'info', DELETE: 'danger', HEAD: 'secondary', OPTIONS: 'secondary' };

/** Key / value rows with on/off, as in Postman; one empty row at the end for typing. */
function KeyValueTable({ id, rows, onChange, keyLabel = 'Key', valueLabel = 'Value', secretValues = false }) {
  const set = (i, patch) => onChange(withBlankRow(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))));
  const remove = (i) => onChange(withBlankRow(rows.filter((_, j) => j !== i)));
  return (
    <table className="table table-sm align-middle mb-0 api-kv">
      <thead>
        <tr>
          <th style={{ width: 34 }} aria-label="On" />
          <th>{keyLabel}</th>
          <th>{valueLabel}</th>
          <th style={{ width: 34 }} aria-label="Remove" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const blank = i === rows.length - 1 && !r.key && !r.value;
          return (
            <tr key={i} className={r.enabled ? '' : 'api-kv-off'}>
              <td>
                {!blank && <input className="form-check-input" type="checkbox" aria-label={`Use ${r.key || 'row'}`} checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} />}
              </td>
              <td>
                <input id={`${id}-k${i}`} className="form-control form-control-sm font-monospace" placeholder={keyLabel} value={r.key} onChange={(e) => set(i, { key: e.target.value })} />
              </td>
              <td>
                <input
                  className="form-control form-control-sm font-monospace"
                  placeholder={valueLabel}
                  type={secretValues && isSecretHeader(r) ? 'password' : 'text'}
                  value={r.value}
                  onChange={(e) => set(i, { value: e.target.value })}
                  aria-label={`${r.key || keyLabel} value`}
                />
              </td>
              <td>
                {!blank && (
                  <button type="button" className="btn btn-sm btn-link text-danger p-0" aria-label={`Remove ${r.key || 'row'}`} onClick={() => remove(i)}>
                    <i className="bi bi-x-lg" aria-hidden="true" />
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function JsonView({ text }) {
  const tokens = useMemo(() => jsonTokens(text), [text]);
  return (
    <pre className="api-body mb-0">
      {tokens.map(([kind, t], i) => (kind === 'punct' ? t : <span key={i} className={`api-json-${kind}`}>{t}</span>))}
    </pre>
  );
}

function Tabs({ tabs, active, onChange, small }) {
  return (
    <ul className={`nav nav-tabs ${small ? 'api-tabs-sm' : ''}`} role="tablist">
      {tabs.map(([key, label, badge]) => (
        <li className="nav-item" key={key} role="presentation">
          <button type="button" role="tab" aria-selected={active === key} className={`nav-link py-1 px-3 ${active === key ? 'active' : ''}`} onClick={() => onChange(key)}>
            {label}
            {badge ? <span className="badge rounded-pill text-bg-light border ms-1">{badge}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

const copy = async (text, done) => {
  try {
    await navigator.clipboard.writeText(text);
    done('Copied');
  } catch {
    done('Copy failed');
  }
};

/** The response: status, time, size; body (pretty / raw), headers, the request that was sent. */
function ResponsePanel({ result, sent, error, busy }) {
  const [tab, setTab] = useState('body');
  const [raw, setRaw] = useState(false);
  const [note, setNote] = useState('');
  const [showSecrets, setShowSecrets] = useState(false);
  useEffect(() => setNote(''), [result, error]);
  if (busy) return <div className="api-empty"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Sending…</div>;
  if (error) return <div className="alert alert-danger m-0 py-2" role="alert">{error}</div>;
  if (!result) return <div className="api-empty text-muted"><i className="bi bi-send me-2" aria-hidden="true" />Enter an address and press Send (Ctrl+Enter).</div>;
  if (!result.ok)
    return (
      <div className="alert alert-danger m-0 py-2" role="alert">
        <strong>Request failed</strong> after {result.timeMs} ms ({result.code}): {result.error}
      </div>
    );
  const pretty = result.body != null ? prettyJson(result.body) : null;
  const curl = sent ? toCurl(sent, { showSecrets }) : '';
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-3 mb-2 small">
        <span className={`badge text-bg-${statusTone(result.status)} fs-6`}>
          {result.status} {result.statusText}
        </span>
        <span title={`Waiting for the first byte: ${result.waitMs} ms`}>
          <i className="bi bi-stopwatch me-1" aria-hidden="true" />
          {result.timeMs} ms
        </span>
        <span title={result.wireBytes !== result.sizeBytes ? `${formatBytes(result.wireBytes)} on the wire (compressed)` : undefined}>
          <i className="bi bi-hdd me-1" aria-hidden="true" />
          {formatBytes(result.sizeBytes)}
        </span>
        {result.contentType && <code className="text-muted">{result.contentType.split(';')[0]}</code>}
        {result.redirects.length > 0 && (
          <span className="text-muted" title={result.redirects.map((r) => `${r.status} → ${r.to}`).join('\n')}>
            <i className="bi bi-arrow-return-right me-1" aria-hidden="true" />
            {result.redirects.length} redirect{result.redirects.length > 1 ? 's' : ''}
          </span>
        )}
        {result.remoteAddress && <span className="text-muted">from {result.remoteAddress}</span>}
        {note && <span className="text-success ms-auto">{note}</span>}
      </div>
      {result.truncated && <div className="alert alert-warning py-1 px-2 small">The answer was larger than 5 MB; only the first 5 MB are shown.</div>}
      <Tabs tabs={[['body', 'Body'], ['headers', 'Headers', result.headers.length], ['request', 'Request']]} active={tab} onChange={setTab} small />
      <div className="api-pane">
        {tab === 'body' && (
          <>
            <div className="d-flex gap-2 mb-2">
              {pretty && (
                <div className="btn-group btn-group-sm" role="group" aria-label="Body view">
                  <button type="button" className={`btn ${raw ? 'btn-outline-secondary' : 'btn-secondary'}`} onClick={() => setRaw(false)}>
                    Pretty
                  </button>
                  <button type="button" className={`btn ${raw ? 'btn-secondary' : 'btn-outline-secondary'}`} onClick={() => setRaw(true)}>
                    Raw
                  </button>
                </div>
              )}
              {result.body != null && (
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => copy(pretty && !raw ? pretty : result.body, setNote)}>
                  <i className="bi bi-clipboard me-1" aria-hidden="true" />
                  Copy
                </button>
              )}
            </div>
            {result.body == null ? (
              result.bodyBase64 && result.contentType.startsWith('image/') ? (
                <img className="api-image" alt="Response" src={`data:${result.contentType.split(';')[0]};base64,${result.bodyBase64}`} />
              ) : (
                <p className="text-muted small mb-0">Binary answer ({formatBytes(result.sizeBytes)}), not shown.</p>
              )
            ) : result.body === '' ? (
              <p className="text-muted small mb-0">Empty body.</p>
            ) : pretty && !raw ? (
              <JsonView text={pretty} />
            ) : (
              <pre className="api-body mb-0">{result.body}</pre>
            )}
          </>
        )}
        {tab === 'headers' && (
          <table className="table table-sm small mb-0">
            <tbody>
              {result.headers.map(([k, v], i) => (
                <tr key={i}>
                  <th className="font-monospace fw-semibold text-nowrap" style={{ width: '30%' }}>{k}</th>
                  <td className="font-monospace text-break">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === 'request' && sent && (
          <>
            <div className="small mb-2">
              <span className={`badge text-bg-${METHOD_COLOR[result.method]} me-2`}>{result.method}</span>
              <code className="text-break">{result.finalUrl}</code>
            </div>
            <table className="table table-sm small mb-2">
              <tbody>
                {sent.headers.map((h, i) => (
                  <tr key={i}>
                    <th className="font-monospace fw-semibold text-nowrap" style={{ width: '30%' }}>{h.key}</th>
                    <td className="font-monospace text-break">{!showSecrets && isSecretHeader(h) ? mask(h.value) : h.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="d-flex align-items-center gap-2 mb-1">
              <strong className="small">cURL</strong>
              <div className="form-check form-switch small m-0">
                <input id="api-show-secrets" className="form-check-input" type="checkbox" checked={showSecrets} onChange={(e) => setShowSecrets(e.target.checked)} />
                <label className="form-check-label" htmlFor="api-show-secrets">Show secrets</label>
              </div>
              <button type="button" className="btn btn-sm btn-outline-secondary ms-auto" onClick={() => copy(curl, setNote)}>
                <i className="bi bi-clipboard me-1" aria-hidden="true" />
                Copy cURL
              </button>
            </div>
            <pre className="api-body mb-0">{curl}</pre>
          </>
        )}
      </div>
    </>
  );
}

/**
 * API Tester: a small Postman inside the Studio. Calls go from the Studio server (no browser CORS limits), so it can
 * check the company Generic API, REST endpoints, or any internal service the server can reach. Admin and Project
 * Manager only; every call is in the audit log (address only); nothing is saved - closing the page clears it.
 */
export default function ApiTesterPage() {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('');
  const [params, setParams] = useState([emptyRow()]);
  const [headers, setHeaders] = useState([emptyRow()]);
  const [bodyType, setBodyType] = useState('json');
  const [bodyText, setBodyText] = useState('');
  const [formRows, setFormRows] = useState([emptyRow()]);
  const [auth, setAuth] = useState({ type: 'none', token: '', user: '', password: '', keyName: 'X-API-Key', keyValue: '' });
  const [settings, setSettings] = useState({ timeoutSeconds: 30, followRedirects: true, allowSelfSigned: false });
  const [tab, setTab] = useState('params');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [sent, setSent] = useState(null);
  const [error, setError] = useState('');
  const [showToken, setShowToken] = useState(false);
  const abort = useRef(null);

  // Address and Params tab stay in step.
  const onUrl = (value) => {
    setUrl(value);
    setParams(withBlankRow(splitUrl(value).params));
  };
  const onParams = (rows) => {
    setParams(rows);
    const { base, hash } = splitUrl(url);
    setUrl(joinUrl(base, rows, hash));
  };

  const sendHeaders = buildHeaders({ headers, auth, bodyType, method });
  const hasBody = BODY_METHODS.includes(method);
  const bodyError = hasBody && bodyType === 'json' ? jsonProblem(bodyText) : null;

  const send = async () => {
    if (busy || !url.trim()) return;
    const target = /^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    if (target !== url) onUrl(target);
    const request = { method, url: target, headers: sendHeaders, body: buildBody({ method, bodyType, bodyText, formRows }) };
    setBusy(true);
    setError('');
    setResult(null);
    abort.current = new AbortController();
    try {
      const r = await http.post(
        '/api-tester/send',
        { method, url: target, headers: sendHeaders.map(({ key, value }) => ({ key, value })), body: request.body, ...settings },
        { signal: abort.current.signal },
      );
      setSent(request);
      setResult(r);
    } catch (e) {
      setError(e.name === 'AbortError' ? 'Cancelled.' : e.message);
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        send();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const count = (rows) => rows.filter((r) => r.enabled && r.key).length || null;
  const clearAll = () => {
    setMethod('GET');
    setUrl('');
    setParams([emptyRow()]);
    setHeaders([emptyRow()]);
    setBodyText('');
    setFormRows([emptyRow()]);
    setAuth((a) => ({ ...a, type: 'none', token: '', user: '', password: '', keyValue: '' }));
    setResult(null);
    setSent(null);
    setError('');
  };

  return (
    <div className="container-fluid py-2 api-tester">
      <PageHeader
        breadcrumbs={[{ label: 'API Tester' }]}
        title="API Tester"
        subtitle="Check any API like Postman. Calls go from the Studio server; each call is recorded in the audit log (method and address only, never headers or body). Nothing is saved."
        actions={
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={clearAll}>
            <i className="bi bi-eraser me-1" aria-hidden="true" />
            Clear
          </button>
        }
      />
      <div className="card mb-2">
        <div className="card-body p-2">
          <form
            className="d-flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <select aria-label="Method" className={`form-select form-select-sm api-method text-${METHOD_COLOR[method]} fw-bold`} value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input aria-label="Address" className="form-control form-control-sm font-monospace" placeholder="https://api.example.com/orders?id=1" value={url} onChange={(e) => onUrl(e.target.value)} spellCheck={false} />
            {busy ? (
              <button type="button" className="btn btn-sm btn-outline-danger px-3" onClick={() => abort.current && abort.current.abort()}>
                Cancel
              </button>
            ) : (
              <button type="submit" className="btn btn-sm btn-primary px-3" disabled={!url.trim() || Boolean(bodyError)} title="Ctrl+Enter">
                <i className="bi bi-send me-1" aria-hidden="true" />
                Send
              </button>
            )}
          </form>
        </div>
      </div>

      <div className="row g-2">
        <div className="col-12 col-xl-5">
          <div className="card h-100">
            <div className="card-body p-2">
              <Tabs
                tabs={[
                  ['params', 'Params', count(params)],
                  ['headers', 'Headers', count(headers)],
                  ['body', 'Body', hasBody && bodyType !== 'none' ? '•' : null],
                  ['auth', 'Auth', auth.type !== 'none' ? '•' : null],
                  ['settings', 'Settings'],
                ]}
                active={tab}
                onChange={setTab}
              />
              <div className="api-pane">
                {tab === 'params' && <KeyValueTable id="api-param" rows={params} onChange={onParams} keyLabel="Parameter" />}
                {tab === 'headers' && (
                  <>
                    <KeyValueTable id="api-header" rows={headers} onChange={setHeaders} keyLabel="Header" secretValues />
                    {sendHeaders.filter((h) => !headers.some((x) => x.enabled && x.key.trim().toLowerCase() === h.key.toLowerCase())).length > 0 && (
                      <div className="small text-muted mt-2">
                        Added automatically:{' '}
                        {sendHeaders
                          .filter((h) => !headers.some((x) => x.enabled && x.key.trim().toLowerCase() === h.key.toLowerCase()))
                          .map((h) => `${h.key}: ${isSecretHeader(h) ? mask(h.value) : h.value}`)
                          .join(' · ')}
                      </div>
                    )}
                  </>
                )}
                {tab === 'body' &&
                  (!hasBody ? (
                    <p className="text-muted small mb-0">{method} requests have no body.</p>
                  ) : (
                    <>
                      <div className="d-flex flex-wrap align-items-center gap-3 mb-2 small">
                        {[
                          ['none', 'None'],
                          ['json', 'JSON'],
                          ['form', 'Form (urlencoded)'],
                          ['text', 'Text'],
                          ['xml', 'XML'],
                        ].map(([k, l]) => (
                          <div className="form-check m-0" key={k}>
                            <input id={`api-bt-${k}`} className="form-check-input" type="radio" name="api-body-type" checked={bodyType === k} onChange={() => setBodyType(k)} />
                            <label className="form-check-label" htmlFor={`api-bt-${k}`}>{l}</label>
                          </div>
                        ))}
                        {bodyType === 'json' && (
                          <button type="button" className="btn btn-sm btn-outline-secondary ms-auto" disabled={!bodyText.trim() || Boolean(bodyError)} onClick={() => setBodyText(JSON.stringify(JSON.parse(bodyText), null, 2))}>
                            <i className="bi bi-braces me-1" aria-hidden="true" />
                            Format
                          </button>
                        )}
                      </div>
                      {bodyType === 'form' && <KeyValueTable id="api-form" rows={formRows} onChange={setFormRows} keyLabel="Field" />}
                      {['json', 'text', 'xml'].includes(bodyType) && (
                        <>
                          <textarea
                            aria-label="Body"
                            className={`form-control form-control-sm font-monospace api-textarea ${bodyError ? 'is-invalid' : ''}`}
                            rows={12}
                            spellCheck={false}
                            placeholder={bodyType === 'json' ? '{\n  "procedureName": "MyProc_sp",\n  "parameters": { "Id": 1 }\n}' : ''}
                            value={bodyText}
                            onChange={(e) => setBodyText(e.target.value)}
                          />
                          {bodyError && <div className="invalid-feedback d-block">Not valid JSON: {bodyError}</div>}
                        </>
                      )}
                    </>
                  ))}
                {tab === 'auth' && (
                  <div className="small">
                    <select aria-label="Auth type" className="form-select form-select-sm mb-2" style={{ maxWidth: 260 }} value={auth.type} onChange={(e) => setAuth({ ...auth, type: e.target.value })}>
                      <option value="none">No auth</option>
                      <option value="bearer">Bearer token</option>
                      <option value="basic">Basic (user and password)</option>
                      <option value="apikey">API key header</option>
                    </select>
                    {auth.type === 'bearer' && (
                      <div className="input-group input-group-sm">
                        <span className="input-group-text">Token</span>
                        <input aria-label="Token" className="form-control font-monospace" type={showToken ? 'text' : 'password'} value={auth.token} onChange={(e) => setAuth({ ...auth, token: e.target.value })} />
                        <button type="button" className="btn btn-outline-secondary" aria-label={showToken ? 'Hide' : 'Show'} onClick={() => setShowToken(!showToken)}>
                          <i className={`bi ${showToken ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                    {auth.type === 'basic' && (
                      <div className="d-flex gap-2">
                        <input aria-label="User" className="form-control form-control-sm" placeholder="User" value={auth.user} onChange={(e) => setAuth({ ...auth, user: e.target.value })} />
                        <input aria-label="Password" className="form-control form-control-sm" placeholder="Password" type="password" value={auth.password} onChange={(e) => setAuth({ ...auth, password: e.target.value })} />
                      </div>
                    )}
                    {auth.type === 'apikey' && (
                      <div className="d-flex gap-2">
                        <input aria-label="Header name" className="form-control form-control-sm font-monospace" placeholder="Header" value={auth.keyName} onChange={(e) => setAuth({ ...auth, keyName: e.target.value })} />
                        <input aria-label="Key" className="form-control form-control-sm font-monospace" placeholder="Key" type="password" value={auth.keyValue} onChange={(e) => setAuth({ ...auth, keyValue: e.target.value })} />
                      </div>
                    )}
                    <p className="text-muted mt-2 mb-0">Keys stay in this page only: they are not saved, and the audit log never records them.</p>
                  </div>
                )}
                {tab === 'settings' && (
                  <div className="small">
                    <div className="input-group input-group-sm mb-2" style={{ maxWidth: 260 }}>
                      <span className="input-group-text">Timeout</span>
                      <input aria-label="Timeout in seconds" type="number" min={1} max={120} className="form-control" value={settings.timeoutSeconds} onChange={(e) => setSettings({ ...settings, timeoutSeconds: Math.max(1, Math.min(120, Number(e.target.value) || 30)) })} />
                      <span className="input-group-text">seconds</span>
                    </div>
                    <div className="form-check form-switch">
                      <input id="api-follow" className="form-check-input" type="checkbox" checked={settings.followRedirects} onChange={(e) => setSettings({ ...settings, followRedirects: e.target.checked })} />
                      <label className="form-check-label" htmlFor="api-follow">Follow redirects (at most 5)</label>
                    </div>
                    <div className="form-check form-switch">
                      <input id="api-selfsigned" className="form-check-input" type="checkbox" checked={settings.allowSelfSigned} onChange={(e) => setSettings({ ...settings, allowSelfSigned: e.target.checked })} />
                      <label className="form-check-label" htmlFor="api-selfsigned">Allow self-signed certificates (internal servers)</label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="col-12 col-xl-7">
          <div className="card h-100">
            <div className="card-body p-2">
              <h2 className="h6 mb-2">Response</h2>
              <ResponsePanel result={result} sent={sent} error={error} busy={busy} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
