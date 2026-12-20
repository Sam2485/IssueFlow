import { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { APP_ROUTES } from '../../utils/constants.js';
import { Sidebar } from './Sidebar.jsx';
import { Topbar } from './Topbar.jsx';

const ROUTE_TITLES = {
  [APP_ROUTES.OVERVIEW]: 'Overview',
  [APP_ROUTES.PROJECTS]: 'Projects',
  [APP_ROUTES.TASKS]: 'Tasks',
  [APP_ROUTES.KANBAN]: 'Kanban Board',
  [APP_ROUTES.BUGS]: 'Bugs',
  [APP_ROUTES.ACTIVITY]: 'Activity',
  [APP_ROUTES.ADMIN_USERS]: 'Users',
  [APP_ROUTES.SETTINGS]: 'Settings',
};

export function AppShell() {
  const { user } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const openSidebar = useCallback(() => setSidebarOpen(true), []);

  useEffect(() => {
    if (!sidebarOpen) {
      return undefined;
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeSidebar();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen, closeSidebar]);

  const pageTitle = location.pathname.startsWith('/projects/')
    ? 'Project Details'
    : location.pathname.startsWith('/tasks/')
      ? 'Task Details'
      : location.pathname.startsWith('/bugs/')
        ? 'Bug Details'
        : (ROUTE_TITLES[location.pathname] ?? 'IssueFlow');

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={closeSidebar} aria-hidden="true" />
      )}

      <Sidebar user={user} isOpen={sidebarOpen} onClose={closeSidebar} />

      <div className="app-main">
        <Topbar title={pageTitle} onOpenMenu={openSidebar} />
        <main className="page-container">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
