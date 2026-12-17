export default function AppCard({ title, subtitle, actions, children, className = '' }) {
  return <section className={`surface-card app-ui-card ${className}`.trim()}>
    {(title || actions) && <div className="app-ui-card-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{actions && <div>{actions}</div>}</div>}
    {children}
  </section>;
}
