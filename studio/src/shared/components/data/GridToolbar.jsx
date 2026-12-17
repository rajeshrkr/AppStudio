import { STATUS_OPTIONS } from '../../utils/format';

/** Search box + status filter used above grids. */
export default function GridToolbar({ search, onSearchChange, searchPlaceholder = 'Search...', status, onStatusChange, children }) {
  return (
    <div className="grid-toolbar">
      <div className="search-box">
        <i className="bi bi-search" aria-hidden="true" />
        <input
          type="search"
          className="form-control form-control-sm"
          placeholder={searchPlaceholder}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={searchPlaceholder}
          maxLength={100}
        />
      </div>
      {onStatusChange && (
        <select className="form-select form-select-sm" value={status} onChange={(e) => onStatusChange(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      )}
      {children}
    </div>
  );
}
