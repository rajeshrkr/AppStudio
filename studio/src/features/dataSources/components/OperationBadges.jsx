/** Small, consistent labels for gateway operations. */
export function AccessBadge({ accessType }) {
  return (
    <span className={`op-badge ${accessType === 'Write' ? 'op-write' : 'op-read'}`}>
      <i className={`bi ${accessType === 'Write' ? 'bi-pencil-square' : 'bi-eye'} me-1`} aria-hidden="true" />
      {accessType}
    </span>
  );
}

export function RiskBadge({ riskLevel }) {
  return <span className={`op-badge op-risk-${String(riskLevel).toLowerCase()}`}>{riskLevel}</span>;
}

export function EnvironmentBadge({ environment }) {
  return <span className={`op-badge op-env-${environment === 'Testing' ? 'test' : 'dev'}`}>{environment}</span>;
}

export function RolesList({ roles }) {
  return (
    <span className="op-roles">
      {(roles || []).map((r) => (
        <span
          key={r}
          className={`op-role ${r === 'Anonymous' ? 'op-role-anon' : ''}`}
          title={r === 'Anonymous' ? 'Callable by generated apps without sign-in' : undefined}
        >
          {r}
        </span>
      ))}
    </span>
  );
}
