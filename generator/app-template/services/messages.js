/**
 * In-app messages for the "Show Message" and "Confirm" action steps (FR-WF-002).
 * Rendered by components/MessageHost.jsx, so toasts and dialogs look and behave the same on Android,
 * in web builds and in the Studio's browser preview. No dependencies.
 */
const TOAST_MS = 3500;
let state = { toasts: [], dialog: null };
const queue = [];
const listeners = new Set();
let nextId = 1;

function emit(next) {
  state = next;
  listeners.forEach((fn) => fn());
}

export function subscribeMessages(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getMessages = () => state;

function openNextDialog() {
  if (state.dialog || queue.length === 0) return;
  emit({ ...state, dialog: queue.shift() });
}

/** Closes the open dialog with a result (true = OK) and shows the next queued one. */
export function closeDialog(result) {
  const dialog = state.dialog;
  if (!dialog) return;
  emit({ ...state, dialog: null });
  dialog.resolve(result);
  openNextDialog();
}

export function dismissToast(id) {
  emit({ ...state, toasts: state.toasts.filter((t) => t.id !== id) });
}

/**
 * Shows a message. kind "toast" (default) disappears by itself and resolves at once;
 * kind "alert" is a dialog with an OK button and resolves when it is closed.
 */
export function showMessage({ title, message, kind = 'toast' } = {}) {
  const text = message === null || message === undefined ? '' : String(message);
  if (kind === 'alert') {
    return new Promise((resolve) => {
      queue.push({ id: nextId++, kind: 'alert', title: title || 'Message', message: text, okText: 'OK', resolve: () => resolve() });
      openNextDialog();
    });
  }
  const id = nextId++;
  emit({ ...state, toasts: [...state.toasts.slice(-2), { id, title: title || '', message: text }] });
  setTimeout(() => dismissToast(id), TOAST_MS);
  return Promise.resolve();
}

/** Asks a question; resolves true for OK and false for Cancel. */
export function confirmMessage({ title, message, okText, cancelText } = {}) {
  return new Promise((resolve) => {
    queue.push({
      id: nextId++,
      kind: 'confirm',
      title: title || 'Please confirm',
      message: message === null || message === undefined ? '' : String(message),
      okText: okText || 'OK',
      cancelText: cancelText || 'Cancel',
      resolve,
    });
    openNextDialog();
  });
}

/** Clears everything (the Studio preview calls this when it restarts). */
export function resetMessages() {
  const open = state.dialog;
  queue.splice(0).forEach((d) => d.resolve(false));
  emit({ toasts: [], dialog: null });
  if (open) open.resolve(false);
}
