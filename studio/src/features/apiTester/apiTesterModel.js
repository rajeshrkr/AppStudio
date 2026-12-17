/**
 * API Tester (like Postman): pure helpers for the page - address <-> query parameters, headers from the tabs,
 * the request body, cURL, sizes, and JSON tokens for colouring. Nothing here is saved.
 */
export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
export const BODY_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const emptyRow = () => ({ enabled: true, key: '', value: '' });

/** Keeps exactly one empty row at the end of a key / value table. */
export function withBlankRow(rows) {
  const filled = rows.filter((r, i) => r.key !== '' || r.value !== '' || i === rows.length - 1);
  const last = filled[filled.length - 1];
  return !last || last.key !== '' || last.value !== '' ? [...filled, emptyRow()] : filled;
}

/** "https://h/p?a=1&b=2#x" -> { base: "https://h/p", params: [{ key: 'a', value: '1' }, ...], hash: "#x" }. */
export function splitUrl(url) {
  const text = String(url || '');
  const hashAt = text.indexOf('#');
  const hash = hashAt >= 0 ? text.slice(hashAt) : '';
  const noHash = hashAt >= 0 ? text.slice(0, hashAt) : text;
  const q = noHash.indexOf('?');
  if (q < 0) return { base: noHash, params: [], hash };
  const dec = (s) => {
    try {
      return decodeURIComponent(s.replace(/\+/g, ' '));
    } catch {
      return s;
    }
  };
  const params = noHash
    .slice(q + 1)
    .split('&')
    .filter((p) => p !== '')
    .map((p) => {
      const eq = p.indexOf('=');
      return { enabled: true, key: dec(eq < 0 ? p : p.slice(0, eq)), value: eq < 0 ? '' : dec(p.slice(eq + 1)) };
    });
  return { base: noHash.slice(0, q), params, hash };
}

/** The address with the enabled parameters. */
export function joinUrl(base, params, hash = '') {
  const enc = (s) => encodeURIComponent(s).replace(/%20/g, '+');
  const q = params.filter((p) => p.enabled && p.key !== '').map((p) => `${enc(p.key)}${p.value === '' ? '' : `=${enc(p.value)}`}`);
  return `${base}${q.length ? `?${q.join('&')}` : ''}${hash}`;
}

const utf8Base64 = (s) => btoa(unescape(encodeURIComponent(s)));

/** Headers from the Headers tab, the Auth tab and the body type (a header typed by hand wins). */
export function buildHeaders({ headers, auth, bodyType, method }) {
  const out = headers.filter((h) => h.enabled && h.key.trim()).map((h) => ({ key: h.key.trim(), value: h.value }));
  const has = (name) => out.some((h) => h.key.toLowerCase() === name.toLowerCase());
  if (auth.type === 'bearer' && auth.token && !has('Authorization')) out.push({ key: 'Authorization', value: `Bearer ${auth.token.trim()}`, secret: true });
  if (auth.type === 'basic' && (auth.user || auth.password) && !has('Authorization')) out.push({ key: 'Authorization', value: `Basic ${utf8Base64(`${auth.user || ''}:${auth.password || ''}`)}`, secret: true });
  if (auth.type === 'apikey' && auth.keyName && auth.keyValue && !has(auth.keyName)) out.push({ key: auth.keyName.trim(), value: auth.keyValue, secret: true });
  if (BODY_METHODS.includes(method) && !has('Content-Type')) {
    if (bodyType === 'json') out.push({ key: 'Content-Type', value: 'application/json' });
    if (bodyType === 'form') out.push({ key: 'Content-Type', value: 'application/x-www-form-urlencoded' });
    if (bodyType === 'text') out.push({ key: 'Content-Type', value: 'text/plain' });
    if (bodyType === 'xml') out.push({ key: 'Content-Type', value: 'application/xml' });
  }
  return out;
}

/** Body text to send, or null. */
export function buildBody({ method, bodyType, bodyText, formRows }) {
  if (!BODY_METHODS.includes(method) || bodyType === 'none') return null;
  if (bodyType === 'form') return new URLSearchParams(formRows.filter((r) => r.enabled && r.key).map((r) => [r.key, r.value])).toString();
  return bodyText;
}

/** Problem with a JSON body, or null. */
export function jsonProblem(text) {
  if (!String(text || '').trim()) return null;
  try {
    JSON.parse(text);
    return null;
  } catch (e) {
    return e.message;
  }
}

const SECRET = /^(authorization|proxy-authorization|cookie|x-api-key|api-key|apikey|x-auth-token|x-access-token)$/i;
export const isSecretHeader = (h) => Boolean(h.secret) || SECRET.test(h.key);
export const mask = (v) => (v.length <= 8 ? '••••' : `${v.slice(0, 4)}••••${v.slice(-2)}`);

/** cURL command for the request (secrets shown only when asked). */
export function toCurl({ method, url, headers, body }, { showSecrets = false } = {}) {
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  const parts = [`curl -X ${method} ${q(url)}`];
  headers.forEach((h) => parts.push(`-H ${q(`${h.key}: ${!showSecrets && isSecretHeader(h) ? mask(h.value) : h.value}`)}`));
  if (body != null && body !== '') parts.push(`--data-raw ${q(body)}`);
  return parts.join(' \\\n  ');
}

export function formatBytes(n) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export const statusTone = (s) => (s >= 500 ? 'danger' : s >= 400 ? 'warning' : s >= 300 ? 'info' : s >= 200 ? 'success' : 'secondary');

/** Pretty JSON, or null when the text is not JSON. */
export function prettyJson(text) {
  if (typeof text !== 'string' || !/^\s*[[{"\d-]|^\s*(true|false|null)\s*$/.test(text)) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

/** Splits pretty JSON into [kind, text] tokens for colouring (key, string, number, literal, punct). */
export function jsonTokens(pretty) {
  const out = [];
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],])|(\s+)/g;
  let last = 0;
  let m;
  while ((m = re.exec(pretty))) {
    if (m.index > last) out.push(['punct', pretty.slice(last, m.index)]);
    if (m[1]) {
      out.push([m[2] ? 'key' : 'string', m[1]]);
      if (m[2]) out.push(['punct', m[2]]);
    } else if (m[3]) out.push(['number', m[3]]);
    else if (m[4]) out.push(['literal', m[4]]);
    else out.push(['punct', m[0]]);
    last = re.lastIndex;
  }
  if (last < pretty.length) out.push(['punct', pretty.slice(last)]);
  return out;
}
