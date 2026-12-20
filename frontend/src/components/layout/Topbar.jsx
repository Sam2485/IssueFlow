import { Menu } from 'lucide-react';
import { UserMenu } from './UserMenu.jsx';

export function Topbar({ title, onOpenMenu }) {
  return (
    <header className="topbar">
      <div className="topbar__left">
        <button
          type="button"
          className="btn btn--ghost btn--icon topbar__menu-btn"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>
        <span className="font-semibold truncate">{title}</span>
      </div>

      <div className="topbar__right">
        <UserMenu />
      </div>
    </header>
  );
}
