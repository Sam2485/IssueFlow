export function DistributionCard({
  title,
  subtitle,
  items,
  total,
  progressVariant = '',
  emptyMessage = 'No records yet.',
}) {
  const maxVal = total > 0 ? total : 0;

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2 className="card__title">{title}</h2>
          {subtitle && <p className="card__subtitle">{subtitle}</p>}
        </div>
        <span className="badge badge--neutral text-tabular">{total} total</span>
      </div>
      <div className="card__body">
        {total === 0 ? (
          <p className="text-muted text-body-sm">{emptyMessage}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((item) => {
              const percent = maxVal > 0 ? Math.round((item.count / maxVal) * 100) : 0;
              return (
                <div key={item.label} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={item.className ?? 'text-label'}>{item.label}</span>
                    <span className="text-caption text-tabular">
                      {item.count} ({percent}%)
                    </span>
                  </div>
                  <progress
                    className={`progress-bar progress-bar--sm ${item.barVariant ?? progressVariant}`}
                    value={item.count}
                    max={maxVal}
                  >
                    {percent}%
                  </progress>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
