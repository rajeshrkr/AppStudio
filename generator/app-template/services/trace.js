/**
 * Debug trace: what each screen did, written to the console (Metro / adb logcat / browser console).
 *
 *   [seats] ▶ Hold seats
 *   [seats]   ✓ 1 Validate                       2 ms
 *   [seats]   → bookingHold  MobileCodeSample_CQ_Booking_Hold_sp   ✓ 320 ms
 *   [seats]   ✗ 2 Call & check result            Seats not available (MsgCode 1)
 *
 * On in development (Expo Go / dev client) and in Development / Testing builds; off in a production build.
 * Only names, results and times are written - never the values typed into fields.
 */
const APP_ENV = typeof process !== 'undefined' && process.env ? process.env.EXPO_PUBLIC_APP_ENV : undefined;
const DEV = typeof __DEV__ !== 'undefined' && __DEV__; // React Native sets __DEV__ in development

let enabled = DEV || APP_ENV === 'development' || APP_ENV === 'testing';

/** Turn the trace on or off at run time (e.g. from a hidden settings screen). */
export function setTraceEnabled(on) {
  enabled = Boolean(on);
}

export const traceEnabled = () => enabled;

const pad = (text, width) => (text.length >= width ? `${text} ` : text + ' '.repeat(width - text.length));
const ms = (start) => `${Math.round(Date.now() - start)} ms`;

function write(screen, line, isError) {
  if (!enabled) return;
  const text = `[${screen}] ${line}`;
  if (isError) console.warn(text);
  else console.log(text);
}

/** An action starts ("When Proceed is pressed"). */
export function traceAction(screen, name) {
  write(screen, `▶ ${name}`);
}

/** One step of an action finished. result: 'next' | 'onError' | 'nextTrue' | 'nextFalse' */
export function traceStep(screen, number, label, result, start, errorMessage) {
  const mark = result === 'onError' ? '✗' : '✓';
  const answer = result === 'nextTrue' ? ' → yes' : result === 'nextFalse' ? ' → no' : '';
  const detail = result === 'onError' && errorMessage ? `  ${errorMessage}` : '';
  write(screen, `  ${mark} ${pad(`${number} ${label}${answer}`, 34)}${ms(start)}${detail}`, result === 'onError');
}

/** A data call finished (stored procedure or API). */
export function traceData(screen, name, source, ok, start, info) {
  write(screen, `  → ${pad(name, 14)} ${pad(source || '', 36)} ${ok ? '✓' : '✗'} ${ms(start)}${info ? `  ${info}` : ''}`, !ok);
}

/** Free text (screen opened, parameters, ...). */
export function traceNote(screen, text) {
  write(screen, text);
}
