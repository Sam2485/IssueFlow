import { FolderKanban, X } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { APP_ROUTES, ROLE_LABELS } from '../../utils/constants.js';
import { getUserInitials } from '../../utils/validators.js';
import { getVisibleNavSections } from './navConfig.js';

export function Sidebar({ user, isOpen, onClose }) {
  const sections = getVisibleNavSections(user?.role);
  const roleLabel = ROLE_LABELS[user?.role] ?? 'Member';

  return (
    <aside className={`sidebar ${isOpen ? 'sidebar--open' : ''}`} aria-label="Primary navigation">
      <div className="sidebar__brand">
        <Link to={APP_ROUTES.OVERVIEW} className="sidebar__brand-link" onClick={onClose}>
          <span className="sidebar__brand-mark" aria-hidden="true">
            <FolderKanban size={18} />
          </span>
          <span className="font-semibold truncate">IssueFlow</span>
        </Link>
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm sidebar__close-btn"
          onClick={onClose}
          aria-label="Close navigation menu"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="sidebar__nav">
        {sections.map((section) => (
          <div key={section.id} className="nav-section">
            <span className="nav-section__label">{section.label}</span>
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `nav-item ${isActive ? 'nav-item--active' : ''}`}
                  onClick={onClose}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar__footer">
        <div className="flex items-center gap-3">
          <span className="avatar" aria-hidden="true">
            {getUserInitials(user?.name)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-label truncate">{user?.name}</div>
            <div className="text-caption truncate">{roleLabel}</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
