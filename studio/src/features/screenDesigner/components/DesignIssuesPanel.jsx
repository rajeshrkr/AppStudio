/** Validation result list. issues: [{ field, message }] with JSON pointers; clicking selects the component. */
export default function DesignIssuesPanel({ status, issues, onIssueClick, canLocate }) {
  if (status === 'idle') {
    return (
      <p className="designer-hint p-3">
        Press <strong>Validate</strong> to check the design, or <strong>Save</strong> to validate and save a new version.
      </p>
    );
  }
  if (status === 'valid') {
    return (
      <div className="issue-ok p-3">
        <i className="bi bi-check-circle-fill" aria-hidden="true" /> Design is valid.
      </div>
    );
  }
  return (
    <div className="p-3">
      <div className="issue-count">
        <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" /> {issues.length} issue{issues.length === 1 ? '' : 's'} found
      </div>
      <ul className="issue-list">
        {issues.map((issue, index) => {
          const locatable = canLocate && canLocate(issue.field);
          return (
            <li key={`${issue.field}-${index}`}>
              <code>{issue.field || '/'}</code>
              <span>{issue.message}</span>
              {locatable && (
                <button type="button" className="btn btn-sm btn-link p-0 text-start" onClick={() => onIssueClick(issue.field)}>
                  <i className="bi bi-cursor me-1" aria-hidden="true" />
                  {/^\/dataSources\//.test(issue.field) ? 'Open data source' : 'Select component'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
