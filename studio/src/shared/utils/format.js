/** Formats an ISO timestamp as YYYY-MM-DD in local time. */
export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Formats an ISO timestamp as YYYY-MM-DD HH:mm:ss in local time. */
export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${formatDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const STATUS_OPTIONS = ['Active', 'Draft', 'Inactive'];
export const SCREEN_TYPE_OPTIONS = ['Screen', 'AnimatedLanding'];
export const DEFAULT_PAGE_SIZE = 10;
