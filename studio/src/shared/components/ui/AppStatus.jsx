const TYPES = { success: 'success', failure: 'danger', pending: 'warning', info: 'primary' };
export default function AppStatus({ status = 'pending', children }) {
  const tone = TYPES[String(status).toLowerCase()] || 'secondary';
  return <span className={`badge rounded-pill text-bg-${tone}`}>{children || status}</span>;
}
