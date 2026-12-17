export default function AppPageTitle({ title, description, actions }) {
  return <header className="app-page-title"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="app-page-actions">{actions}</div>}</header>;
}
