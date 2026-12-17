import { InlineLoading } from '../feedback/LoadingOverlay';

/**
 * Fixed-height, scrollable data grid with sticky header.
 * columns: [{ key, header, className, render(row) }]
 * While refreshing (rows already shown) a translucent busy layer blocks interaction.
 */
export default function DataGrid({ columns, rows, rowKey, loading = false, emptyIcon = 'bi-inbox', emptyText = 'No records found.', height, caption }) {
  const hasRows = rows && rows.length > 0;
  const style = height ? { '--grid-height': height } : undefined;

  return (
    <div className="grid-scroll" style={style} aria-busy={loading}>
      {loading && hasRows && (
        <div className="grid-busy">
          <span className="spinner-border spinner-border-sm text-primary" role="status" aria-label="Refreshing" />
        </div>
      )}
      <table className="data-grid">
        {caption && <caption className="visually-hidden">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.className}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hasRows &&
            rows.map((row) => (
              <tr key={row[rowKey]}>
                {columns.map((c) => (
                  <td key={c.key} className={c.className}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      {!hasRows && loading && <InlineLoading />}
      {!hasRows && !loading && (
        <div className="grid-empty">
          <i className={`bi ${emptyIcon}`} aria-hidden="true" />
          {emptyText}
        </div>
      )}
    </div>
  );
}
