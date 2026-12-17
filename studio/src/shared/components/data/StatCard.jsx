export default function StatCard({ icon, color, label, value, note }) {
  return (
    <div className="surface-card stat-card">
      <span className={`stat-icon ${color}`} aria-hidden="true">
        <i className={`bi ${icon}`} />
      </span>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value ?? '—'}</div>
        {note && <div className="stat-note">{note}</div>}
      </div>
    </div>
  );
}
