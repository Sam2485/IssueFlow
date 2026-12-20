import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader.jsx';

/**
 * Reusable empty-state view for navigation destinations not yet backed by a dedicated screen.
 */
export function PlaceholderPage({
  title,
  description,
  icon: Icon,
  heading,
  message,
  actionLabel,
  actionTo,
}) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <section className="empty-state" aria-label={`${title} status`}>
        <span className="empty-state__icon" aria-hidden="true">
          <Icon size={22} />
        </span>
        <h2 className="empty-state__title">{heading ?? `${title} is not available yet`}</h2>
        <p className="empty-state__description">{message}</p>
        {actionLabel && actionTo && (
          <Link to={actionTo} className="btn btn--secondary btn--sm mt-2">
            {actionLabel}
          </Link>
        )}
      </section>
    </div>
  );
}
