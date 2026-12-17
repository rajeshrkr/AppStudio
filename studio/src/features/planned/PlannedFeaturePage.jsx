import { Link } from 'react-router-dom';
import PageHeader from '../../shared/components/layout/PageHeader';

/** Placeholder for modules scheduled in later phases of the approved development plan. */
export default function PlannedFeaturePage({ title, icon, phase, description }) {
  return (
    <>
      <PageHeader breadcrumbs={[{ label: title }]} title={title} subtitle={`Planned for Phase ${phase}`} />
      <div className="surface-card planned-feature">
        <span className="planned-icon" aria-hidden="true">
          <i className={`bi ${icon}`} />
        </span>
        <h2>
          {title} — Phase {phase}
        </h2>
        <p>{description}</p>
        <Link to="/projects" className="btn btn-outline-primary mt-3">
          Go to Projects
        </Link>
      </div>
    </>
  );
}
