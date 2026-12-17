/** RNLCS generated-app diagnostics: safe, bounded in-memory telemetry.
 * No raw request/response bodies, tokens, user IDs or query strings are stored.
 * Disabled by default in production; opt-in by setting EXPO_PUBLIC_DIAGNOSTICS_ENABLED=true.
 * Events remain on-device unless an application explicitly integrates an authenticated collector.
 */
const capacity = 120;
const events = [];
const enabled = process.env.EXPO_PUBLIC_DIAGNOSTICS_ENABLED === 'true' || process.env.EXPO_PUBLIC_APP_ENV === 'development';
export function recordDiagnostic(input) {
  if (!enabled) return;
  const event = { at: new Date().toISOString(), category: String(input.category || 'runtime'),
    method: String(input.method || ''), path: String(input.path || '').split('?')[0],
    status: Number(input.status) || 0, durationMs: Math.max(0, Math.round(Number(input.durationMs)||0)),
    errorType: String(input.errorType || '') };
  events.push(event);
  if (events.length > capacity) events.shift();
}
export function getDiagnostics() { return events.map(e => ({...e})); }
export function clearDiagnostics() { events.length = 0; }
