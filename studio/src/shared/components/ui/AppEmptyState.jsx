export default function AppEmptyState({ icon = 'bi-inbox', title = 'No records', description }) {
  return <div className="app-empty-state" role="status"><i className={`bi ${icon}`} aria-hidden="true"/><strong>{title}</strong>{description && <p>{description}</p>}</div>;
}
