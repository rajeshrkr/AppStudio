import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="surface-card planned-feature">
      <span className="planned-icon" aria-hidden="true">
        <i className="bi bi-signpost-split" />
      </span>
      <h2>Page not found</h2>
      <p>The page you requested does not exist.</p>
      <Link to="/" className="btn btn-primary mt-3">
        Back to Dashboard
      </Link>
    </div>
  );
}
