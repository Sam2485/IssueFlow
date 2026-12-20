export function PageHeader({ title, description, actions }) {
  return (
    <div className="page-header">
      <div className="page-header__meta">
        <h1>{title}</h1>
        {description && <p className="text-secondary">{description}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  );
}
