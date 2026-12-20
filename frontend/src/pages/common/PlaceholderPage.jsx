import { PageHeader } from '../../components/layout/PageHeader.jsx';

/**
 * Reusable placeholder view for navigation destinations whose business modules
 * will be implemented in Phases 7–12.
 */
export function PlaceholderPage({ title, description, icon: Icon, phaseLabel }) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <section className="empty-state" aria-label={`${title} placeholder`}>
        <span className="empty-state__icon" aria-hidden="true">
          <Icon size={22} />
        </span>
        <h2 className="empty-state__title">{title} module coming soon</h2>
        <p className="empty-state__description">
          Navigation and layout foundations are ready. Full functionality is scheduled for{' '}
          {phaseLabel}.
        </p>
      </section>
    </div>
  );
}
