const WINDOW = 2;

/** "Showing x to y of z" summary plus first/prev/pages/next/last controls. */
export default function Pagination({ pagination, onPageChange, itemLabel = 'records', disabled = false }) {
  if (!pagination) return null;
  const { pageNumber, pageSize, totalCount, totalPages } = pagination;
  const from = totalCount === 0 ? 0 : (pageNumber - 1) * pageSize + 1;
  const to = Math.min(pageNumber * pageSize, totalCount);

  const pages = [];
  for (let p = Math.max(1, pageNumber - WINDOW); p <= Math.min(totalPages, pageNumber + WINDOW); p += 1) pages.push(p);

  const go = (p) => {
    if (!disabled && p >= 1 && p <= totalPages && p !== pageNumber) onPageChange(p);
  };
  const Item = ({ page, label, icon, isDisabled, active }) => (
    <li className={`page-item ${isDisabled ? 'disabled' : ''} ${active ? 'active' : ''}`}>
      <button
        type="button"
        className="page-link"
        onClick={() => go(page)}
        disabled={isDisabled || disabled}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
      >
        {icon ? <i className={`bi ${icon}`} aria-hidden="true" /> : page}
      </button>
    </li>
  );

  return (
    <div className="grid-footer">
      <span>
        Showing {from} to {to} of {totalCount} {itemLabel}
      </span>
      <nav aria-label="Pagination">
        <ul className="pagination pagination-sm pager mb-0">
          <Item page={1} label="First page" icon="bi-chevron-double-left" isDisabled={pageNumber <= 1} />
          <Item page={pageNumber - 1} label="Previous page" icon="bi-chevron-left" isDisabled={pageNumber <= 1} />
          {pages.length === 0 ? (
            <Item page={1} active isDisabled={false} />
          ) : (
            pages.map((p) => <Item key={p} page={p} label={`Page ${p}`} active={p === pageNumber} />)
          )}
          <Item page={pageNumber + 1} label="Next page" icon="bi-chevron-right" isDisabled={pageNumber >= totalPages} />
          <Item page={totalPages} label="Last page" icon="bi-chevron-double-right" isDisabled={pageNumber >= totalPages} />
        </ul>
      </nav>
    </div>
  );
}
