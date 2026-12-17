/**
 * Technical details of a failed call: procedure, table, column, SQL error number and the original message.
 * The server sends them to Admin only, so this renders nothing for other roles.
 */
const LABELS = [
  ['source', 'Where'],
  ['procedure', 'Procedure'],
  ['table', 'Table / object'],
  ['column', 'Column'],
  ['constraint', 'Constraint / index'],
  ['parameter', 'Parameter'],
  ['duplicateValue', 'Duplicate value'],
  ['database', 'Database'],
  ['environment', 'Environment'],
  ['host', 'Host'],
  ['operation', 'Operation'],
  ['httpStatus', 'HTTP status'],
  ['sqlNumber', 'SQL error number'],
  ['sqlState', 'SQL state'],
  ['sqlSeverity', 'Severity'],
  ['sqlLine', 'Line'],
  ['driverCode', 'Driver code'],
  ['exceptionType', 'Exception'],
];

export function technicalRows(technical) {
  if (!technical || typeof technical !== 'object') return [];
  return LABELS.filter(([key]) => technical[key] !== undefined && technical[key] !== null && technical[key] !== '').map(([key, label]) => [label, String(technical[key])]);
}

export default function TechnicalDetails({ technical, open = false, title = 'Technical details (Admin)' }) {
  const rows = technicalRows(technical);
  if (!rows.length && !technical?.originalMessage) return null;
  return (
    <details className="tech-details mt-2" open={open}>
      <summary>
        <i className="bi bi-tools me-1" aria-hidden="true" />
        {title}
      </summary>
      <dl className="tech-grid mb-1">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <code>{value}</code>
            </dd>
          </div>
        ))}
      </dl>
      {technical.originalMessage && (
        <div className="tech-message">
          <div className="tech-label">Original message</div>
          <code>{technical.originalMessage}</code>
        </div>
      )}
    </details>
  );
}
