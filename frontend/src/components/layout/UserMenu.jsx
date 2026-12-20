import { useCallback, useRef, useState } from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import { APP_ROUTES, ROLE_LABELS } from '../../utils/constants.js';
import { getUserInitials } from '../../utils/validators.js';

export function UserMenu() {
  const { user, logout, isSubmitting } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  const closeMenu = useCallback(() => setOpen(false), []);
  useClickOutside(menuRef, open, closeMenu);

  const roleLabel = ROLE_LABELS[user?.role] ?? 'Member';

  async function handleLogout() {
    setOpen(false);
    await logout();
    navigate(APP_ROUTES.LOGIN, { replace: true });
  }

  return (
    <div className="dropdown" ref={menuRef}>
      <button
        type="button"
        className="profile-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Open user profile menu"
      >
        <span className="avatar avatar--sm" aria-hidden="true">
          {getUserInitials(user?.name)}
        </span>
        <span className="text-label hide-mobile truncate">{user?.name}</span>
        <ChevronDown size={15} className="text-muted hide-mobile" aria-hidden="true" />
      </button>

      {open && (
        <div className="dropdown__menu" role="menu" aria-label="User menu">
          <div className="profile-menu__header">
            <div className="text-label truncate">{user?.name}</div>
            <div className="text-caption truncate">{user?.email}</div>
            <div className="mt-2">
              <span className="badge badge--info">{roleLabel}</span>
            </div>
          </div>
          <div className="dropdown__divider" />
          <button
            type="button"
            className="dropdown__item dropdown__item--danger"
            role="menuitem"
            onClick={handleLogout}
            disabled={isSubmitting}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>{isSubmitting ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
