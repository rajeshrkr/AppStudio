/**
 * Tabbed side panel shared by the visual workspace and JSON mode, so Issues and History
 * look and behave the same whichever editor is active.
 * tabs: [[key, label]]
 */
export default function DesignerSidePanel({ tabs, active, onChange, ariaLabel, className = '', children }) {
  return (
    <aside className={`designer-panel ${className}`.trim()} aria-label={ariaLabel}>
      <div className="detail-tabs mb-0 px-2" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={active === key} className={active === key ? 'active' : ''} onClick={() => onChange(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="designer-scroll">{children}</div>
    </aside>
  );
}
