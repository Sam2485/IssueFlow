import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pagination({ meta, onPageChange }) {
  if (!meta || meta.total === 0) {
    return null;
  }

  const { page, limit, total, totalPages, hasPrevPage, hasNextPage } = meta;
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);
  const rangeLabel = start <= end ? `Showing ${start}–${end} of ${total}` : `${total} total`;

  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="pagination__info">{rangeLabel}</span>
      <div className="pagination__controls">
        <button
          type="button"
          className="pagination__btn"
          disabled={!hasPrevPage}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} />
        </button>
        <span className="pagination__info" aria-live="polite">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="pagination__btn"
          disabled={!hasNextPage}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}
