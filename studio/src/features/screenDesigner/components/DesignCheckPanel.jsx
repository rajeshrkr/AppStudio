import { applyAllDesignFixes, applyDesignFix } from '@app-template/shared/designSystem';

const SEVERITY = {
  error: { icon: 'bi-x-octagon-fill', cls: 'text-danger', label: 'Must fix' },
  warning: { icon: 'bi-exclamation-triangle-fill', cls: 'text-warning', label: 'Should fix' },
  info: { icon: 'bi-info-circle-fill', cls: 'text-primary', label: 'Tip' },
};
const tone = (score) => (score >= 90 ? 'success' : score >= 75 ? 'primary' : score >= 50 ? 'warning' : 'danger');

/**
 * Design check: UX rules for the screen as the app user will see it (contrast, design scale, touch targets,
 * one main action, empty lists, alt text, title). A score out of 100, and a one-click fix for the common problems
 * (each fix is one undo step).
 */
export default function DesignCheckPanel({ design, theme, result, readOnly, onChange, onLocate, canLocate }) {
  if (!design) return null;
  const { score, grade, issues } = result;
  const fixable = issues.filter((i) => i.fix).length;
  return (
    <div className="p-3 design-check">
      <div className="dc-head">
        <div className={`dc-score dc-${tone(score)}`} style={{ '--dc-pct': `${score * 3.6}deg` }} aria-label={`Design score ${score} of 100`}>
          <span>{score}</span>
        </div>
        <div>
          <div className="fw-semibold">{grade}</div>
          <div className="small text-muted">{issues.length ? `${issues.length} suggestion${issues.length === 1 ? '' : 's'}` : 'Looks professional: on scale, readable and easy to tap.'}</div>
          {!readOnly && fixable > 0 && (
            <button type="button" className="btn btn-sm btn-primary mt-1" onClick={() => onChange(applyAllDesignFixes(design, theme), `${fixable} fixed`)}>
              <i className="bi bi-magic me-1" aria-hidden="true" />
              Fix all ({fixable})
            </button>
          )}
        </div>
      </div>
      {issues.length > 0 && (
        <ul className="issue-list dc-list">
          {issues.map((issue, index) => {
            const sev = SEVERITY[issue.severity];
            return (
              <li key={`${issue.code}-${issue.field}-${index}`}>
                <span className="dc-msg">
                  <i className={`bi ${sev.icon} ${sev.cls} me-1`} title={sev.label} aria-label={sev.label} />
                  {issue.message}
                </span>
                <span className="dc-actions">
                  {!readOnly && issue.fix && (
                    <button type="button" className="btn btn-sm btn-link p-0" onClick={() => onChange(applyDesignFix(design, issue, theme), 'Fixed')}>
                      <i className="bi bi-wrench-adjustable me-1" aria-hidden="true" />
                      Fix
                    </button>
                  )}
                  {issue.nodeId && canLocate(issue.field) && (
                    <button type="button" className="btn btn-sm btn-link p-0" onClick={() => onLocate(issue.field)}>
                      <i className="bi bi-cursor me-1" aria-hidden="true" />
                      Select
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="small text-muted mt-3 mb-0">
        Scales: spacing 0-4-8-12-16-20-24-32-40-48-64, corners 0-4-8-12-16-24-pill, text Caption 12 · Small 13 · Body 15 · Large 17 · Title 20 · H2 24 · H1 30. Colours: the App Theme (Project settings).
      </p>
    </div>
  );
}
